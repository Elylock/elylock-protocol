// XSS regression test for the /proof/:lockId server-rendered meta tags.
// Run: node scripts/test-proof-xss.ts   (Node >= 23.6 strips TS types natively)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildProofMeta, injectProofMeta } from '../src/lib/proofMeta.ts'
import { cleanLabel, cleanSymbol, escapeHtml } from '../src/lib/sanitize.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const builtIndex = path.join(root, 'dist', 'index.html')
const template = fs.readFileSync(fs.existsSync(builtIndex) ? builtIndex : path.join(root, 'index.html'), 'utf8')

let failures = 0
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok || !detail ? '' : `\n    ${detail}`}`)
  if (!ok) failures++
}

const HOSTILE_LABEL = `"><script>alert(1)</script>`
const HOSTILE_SYMBOL = `</title><img src=x onerror=alert(1)>`

function render(label: string, symbol: string, burned = false) {
  const meta = buildProofMeta('https://elylock.com', '7', {
    lockId: '7',
    amount: '1,000,000',
    symbol,
    label,
    unlockTime: Date.UTC(2027, 0, 15) / 1000,
    burned,
  })
  return { meta, html: injectProofMeta(template, meta) }
}

function assertSafe(tag: string, html: string) {
  const head = html.slice(0, html.indexOf('</head>'))
  check(`${tag}: no <script> injected into <head>`, !/<script>alert/i.test(head))
  check(`${tag}: no <img ...onerror> injected`, !/<img[^>]*onerror/i.test(html))
  check(`${tag}: exactly one <title> open and one </title> close`, (head.match(/<title>/gi) || []).length === 1 && (head.match(/<\/title>/gi) || []).length === 1)
  check(`${tag}: no raw quote breaks out of a content attribute`, !/content="[^"]*"\s*>\s*<script/i.test(head))
  // Every meta content value must be free of raw < > ` and of unescaped quotes.
  const contents = [...head.matchAll(/<meta\s+(?:name|property)="([^"]+)"\s+content="([^"]*)"/gi)]
  const dynamic = contents.filter(([, k]) => /title|description|url|image$/.test(k))
  check(`${tag}: all 8 dynamic meta tags present`, dynamic.length === 8, `found ${dynamic.map((m) => m[1]).join(', ')}`)
  check(`${tag}: meta values contain no raw < > \` '`, dynamic.every(([, , v]) => !/[<>`']/.test(v)), dynamic.map((m) => m[2]).join(' | '))
  const title = head.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? ''
  check(`${tag}: <title> text contains no raw < > " ' \``, !/[<>"'`]/.test(title), title)
}

// 1) Hostile label + symbol from the audit
{
  const { meta, html } = render(HOSTILE_LABEL, HOSTILE_SYMBOL)
  assertSafe('hostile', html)
  check('hostile: escaped symbol text is present in <title>', html.includes('<title>1,000,000 $&lt;/title&gt;&lt;img sr…'), meta.title)
  check('hostile: escaped label text is present in description', html.includes('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;'))
  check('symbol truncated to 16 chars for display', Array.from(cleanSymbol(HOSTILE_SYMBOL)).length === 16)
  check('title keeps required format', /^1,000,000 \$.+ locked until 2027-01-15 UTC \| ElyLock$/.test(meta.title), meta.title)
}

// 2) Burned variant
{
  const { meta, html } = render(HOSTILE_LABEL, HOSTILE_SYMBOL, true)
  assertSafe('burned', html)
  check('burned: title format', / permanently burned \| ElyLock$/.test(meta.title), meta.title)
}

// 3) Control chars, bidi override, backtick, single quote, very long label
{
  const nasty = 'A\u0000B‮gnp.exe\u0007 `x` \'y\' ' + 'Z'.repeat(500)
  const { html } = render(nasty, "S'`‮")
  assertSafe('control/bidi', html)
  const l = cleanLabel(nasty)
  check('control + bidi chars stripped', !/[\u0000-\u001F‪-‮]/.test(l))
  check('label truncated to 80 chars', Array.from(l).length === 80, String(Array.from(l).length))
  check('escapeHtml covers & < > " \' `', escapeHtml(`&<>"'\``) === '&amp;&lt;&gt;&quot;&#39;&#96;')
}

// 4) Official X account survives the server-side rewrite
{
  const { html } = render('label', 'SYM')
  check('twitter:site = @Enter_Elylock', /<meta name="twitter:site" content="@Enter_Elylock"/.test(html))
  check('twitter:creator = @Enter_Elylock', /<meta name="twitter:creator" content="@Enter_Elylock"/.test(html))
}

// 5) Non-numeric lockId never reaches the URL meta
{
  const meta = buildProofMeta('https://elylock.com', '7"><script>', null)
  check('invalid lockId is dropped from og:url', meta.url === 'https://elylock.com/proof/')
}

console.log(failures ? `\n${failures} FAILED` : '\nALL XSS CHECKS PASSED')
process.exit(failures ? 1 : 0)
