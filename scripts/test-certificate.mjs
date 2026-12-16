// Certificate checks: (1) hostile on-chain strings are escaped/sanitized in the rendered SVG,
// (2) the QR code decodes to the proof URL.  Run: node scripts/test-certificate.mjs
import { build } from 'esbuild'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const jsQR = require('jsqr')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outfile = path.join(os.tmpdir(), `ely-cert-test-${process.pid}.mjs`)

await build({
  entryPoints: [path.join(root, 'scripts/cert-entry.tsx')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  logLevel: 'error',
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  absWorkingDir: root,
})
const { markup, qr } = await import(pathToFileURL(outfile).href)

let failed = 0
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok || !detail ? '' : `\n    ${detail}`}`)
  if (!ok) failed++
}

const base = {
  variant: 'lock',
  lockId: 2n,
  amountText: '1,000',
  symbol: 'ELYTEST',
  tokenName: 'ElyLock Test',
  label: 'smoke test',
  pctText: '0.1%',
  status: 'LOCKED',
  unlockTime: 1794000000,
  issuedAt: 1793400000,
  owner: '0x52a274E21cc3B9b77507Bd2644b1315459F73318',
  lockContract: '0x97c850a9f8a02BC248f9d986F6840Ca0df51Dfc7',
  token: '0x6746587DE3e387c822e1CFbDc0EED081159FEC2F',
  proofUrl: 'https://elylock.com/proof/2',
}
const ALLOWED = new Set(['svg', 'title', 'rect', 'image', 'path', 'text', 'textPath', 'g', 'circle', 'clipPath', 'defs', 'use', 'linearGradient', 'radialGradient', 'stop', 'filter', 'feTurbulence', 'feColorMatrix', 'feDropShadow', 'feComponentTransfer', 'feFuncA', 'feGaussianBlur', 'feOffset', 'feFlood', 'feComposite', 'feMerge', 'feMergeNode', 'feDisplacementMap'])

function audit(tag, html) {
  const tags = [...html.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)].map((m) => m[1])
  const bad = [...new Set(tags.filter((t) => !ALLOWED.has(t)))]
  check(`${tag}: only SVG drawing elements in output`, bad.length === 0, `unexpected: ${bad.join(', ')}`)
  // Inspect real tags only (escaped payload text legitimately contains the characters "onerror=").
  const realTags = [...html.matchAll(/<[^>]*>/g)].map((m) => m[0])
  // Strip quoted attribute VALUES first: escaped payload text inside aria-label/title legitimately contains "onerror=".
  const noValues = (t) => t.replace(/"[^"]*"/g, '""')
  check(`${tag}: no <script> / event-handler attributes in any tag`, !realTags.some((t) => /^<script/i.test(t) || /\son[a-z]+\s*=/i.test(noValues(t))))
  check(`${tag}: balanced <title> tags`, (html.match(/<title>/g) || []).length === (html.match(/<\/title>/g) || []).length)
  check(`${tag}: no javascript: URLs`, !/javascript:/i.test(html))
}

// 1) The hostile strings from the audit, plus a hostile token name
const hostile = markup({
  ...base,
  symbol: '</title><img src=x onerror=alert(1)>',
  label: '"><script>alert(1)</script>',
  tokenName: '<svg onload=alert(1)>',
})
audit('hostile lock', hostile)
check('hostile: payload visible only as escaped text', hostile.includes('&lt;/title&gt;&lt;img') && hostile.includes('&lt;script&gt;'))

// 2) Burn variant, control chars + bidi override + very long label
const nasty = markup({
  ...base,
  variant: 'burn',
  status: 'BURNED',
  symbol: 'A\u0000B‮gnp',
  label: 'x'.repeat(500) + '<b>',
  burnedAt: 1793500000,
})
audit('nasty burn', nasty)
check('control + bidi characters removed', !/[\u0000-\u001F‪-‮]/.test(nasty.replace(/\n/g, '')))
check('label truncated (≤ 80 chars rendered)', !nasty.includes('x'.repeat(81)))

// 3) Normal certificate renders expected facts
const ok = markup(base)
check('certificate number is zero-padded', ok.includes('No. #000002'))
check('amount + symbol + chain shown', ok.includes('>1,000<') && ok.includes('$ELYTEST') && ok.includes('CHAIN 99901'))
check('lock variant title', ok.includes('CERTIFICATE OF LOCK'))
check('burn variant title', nasty.includes('CERTIFICATE OF BURN'))
check('full addresses available as tooltips', ok.includes(base.owner) && ok.includes(base.token))

// 4) QR decodes to the proof URL
for (const url of ['https://elylock.com/proof/2', 'https://elylock.com/proof/0', 'https://elylock.com/proof/123456']) {
  const m = qr(url)
  const scale = 8
  const quiet = 4
  const dim = (m.size + quiet * 2) * scale
  const px = new Uint8ClampedArray(dim * dim * 4).fill(255)
  for (let r = 0; r < m.size; r++)
    for (let c = 0; c < m.size; c++)
      if (m.get(r, c))
        for (let y = 0; y < scale; y++)
          for (let x = 0; x < scale; x++) {
            const i = (((r + quiet) * scale + y) * dim + (c + quiet) * scale + x) * 4
            px[i] = px[i + 1] = px[i + 2] = 0
          }
  const res = jsQR(px, dim, dim)
  check(`QR decodes to ${url}`, res?.data === url, `decoded: ${res?.data}`)
}

// ─────────────────────────────────────────────────────────────────────────────
// 5) DexScreener data is untrusted: only numbers and https dexscreener.com URLs survive
// ─────────────────────────────────────────────────────────────────────────────
const { bestPairs, formatUsd, aggregateTokens, computeStats, filterCounts, matchesFilter, matchesQuery, rankTokens, sortViews, toViews, ui } = await import(pathToFileURL(outfile).href)
const A = '0x71D3254b1d8792F51EB615DEbf594dB1f701c016'
const best = bestPairs([
  { url: 'https://dexscreener.com/elysium/0xlow', baseToken: { address: A }, priceUsd: '1', liquidity: { usd: 100 }, marketCap: 10 },
  {
    url: 'https://dexscreener.com/elysium/0xhigh',
    baseToken: { address: A },
    priceUsd: '0.000003338',
    liquidity: { usd: 5000 },
    fdv: 3338, // no marketCap: falls back to fdv
    info: { imageUrl: 'https://dd.dexscreener.com/ds-data/tokens/elysium/a.png' },
  },
  { baseToken: { address: '0xhostile' }, url: 'javascript:alert(1)', priceUsd: 'abc', liquidity: { usd: 1 }, info: { imageUrl: 'https://evil.example/x.png' } },
  { baseToken: { address: '0xother' }, url: 'https://dexscreener.com.evil.example/x', info: { imageUrl: 'http://dd.dexscreener.com/insecure.png' } },
  { quoteToken: { address: A }, priceUsd: '9' }, // quote-only pairs are ignored
])
const got = best.get(A.toLowerCase())
check('dex: highest-liquidity pair wins', got?.priceUsd === 0.000003338 && got?.url === 'https://dexscreener.com/elysium/0xhigh')
check('dex: market cap falls back to fdv', got?.marketCap === 3338)
check('dex: dexscreener CDN image accepted', got?.imageUrl === 'https://dd.dexscreener.com/ds-data/tokens/elysium/a.png')
const bad = best.get('0xhostile')
check('dex: javascript: URL and foreign image host dropped', bad?.url === undefined && bad?.imageUrl === undefined && bad?.priceUsd === undefined)
const lookalike = best.get('0xother')
check('dex: look-alike host and http image dropped', lookalike?.url === undefined && lookalike?.imageUrl === undefined)
check('dex: non-array payload yields nothing', bestPairs({ error: 'x' }).size === 0 && bestPairs(null).size === 0)
check('formatUsd: tiny price keeps its digits', formatUsd(0.000003338) === '$0.000003338', formatUsd(0.000003338))
check('formatUsd: compact market cap', formatUsd(3338) === '$3.34K' && formatUsd(2_500_000) === '$2.5M', `${formatUsd(3338)} ${formatUsd(2_500_000)}`)
check('formatUsd: normal + missing', formatUsd(74.58) === '$74.58' && formatUsd(undefined) === '—' && formatUsd(0) === '$0')

// ─────────────────────────────────────────────────────────────────────────────
// 6) Explorer model: stats, filters, search, sort, leaderboard ranking
// ─────────────────────────────────────────────────────────────────────────────
const NOW = 1_800_000_000
const DAYS = 86400
const T1 = '0x1111111111111111111111111111111111111111'
const T2 = '0x2222222222222222222222222222222222222222'
const T3 = '0x3333333333333333333333333333333333333333'
const T4 = '0x4444444444444444444444444444444444444444'
const T5 = '0x5555555555555555555555555555555555555555'
const W1 = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const mk = (id, token, over = {}) => ({ id: BigInt(id), owner: W1, token, amount: 100n * 10n ** 18n, unlockTime: NOW + 10 * DAYS, burned: false, withdrawn: false, label: '', ...over })
const records = [
  mk(0, T1), // locked, 10d
  mk(1, T1, { unlockTime: NOW + 60 * DAYS }), // locked, 60d
  mk(2, T2, { unlockTime: NOW - DAYS }), // claimable
  mk(3, T2, { withdrawn: true, unlockTime: NOW - 5 * DAYS }), // unlocked
  mk(4, T3, { burned: true }), // burned
  mk(5, T4, { unlockTime: NOW + 5 * DAYS }), // locked, 5d, no price
  mk(6, T5, { unlockTime: NOW + 400 * DAYS }), // locked, huge cap but 0 active? (active -> yes)
]
const meta = (a, symbol, supply) => [a.toLowerCase(), { address: a, symbol, name: symbol + ' token', decimals: 18, decimalsKnown: true, totalSupply: supply }]
const metas = new Map([
  meta(T1, 'AAA', 1000n * 10n ** 18n),
  meta(T2, 'BBB', 1000n * 10n ** 18n),
  meta(T3, 'CCC', 1000n * 10n ** 18n),
  meta(T4, 'DDD', 400n * 10n ** 18n),
  meta(T5, 'EEE', 100000n * 10n ** 18n),
])
const views = toViews(records, metas, NOW)
const stats = computeStats(views, 7, NOW)
check('stats: total / active / soon / burns / unique', stats.totalLocks === 7 && stats.activeLocks === 5 && stats.unlockingSoon === 2 && stats.totalBurns === 1 && stats.uniqueTokens === 5, JSON.stringify(stats))
const counts = filterCounts(views, NOW)
check('filter counts', counts.ALL === 7 && counts.LOCKED === 4 && counts.SOON === 2 && counts.CLAIMABLE === 1 && counts.UNLOCKED === 1 && counts.BURNED === 1, JSON.stringify(counts))
check('filter: unlocking ≤30d', views.filter((v) => matchesFilter(v, 'SOON', NOW)).map((v) => Number(v.id)).join() === '0,5')
check('search: lock id, token, owner, symbol', matchesQuery(views[2], '2') && matchesQuery(views[2], '#2') && !matchesQuery(views[2], '3') && matchesQuery(views[0], T1) && matchesQuery(views[0], W1.toUpperCase().replace('0X', '0x')) && matchesQuery(views[5], 'ddd'))
// Held locks (locked + claimable) first by unlock date: the already-claimable lock 2 has the earliest date.
check('sort: unlock soonest puts held locks first by date, settled last', sortViews(views, 'UNLOCK_SOONEST').map((v) => Number(v.id)).join() === '2,5,0,1,6,3,4', sortViews(views, 'UNLOCK_SOONEST').map((v) => Number(v.id)).join())
check('sort: newest first / oldest first', Number(sortViews(views, 'NEWEST')[0].id) === 6 && Number(sortViews(views, 'OLDEST')[0].id) === 0)

const aggs = aggregateTokens(views)
const byTok = Object.fromEntries(aggs.map((a) => [a.meta.symbol, a]))
check('aggregate: locked % of supply (AAA: 200 of 1000 = 20%)', Math.abs(byTok.AAA.lockedPct - 20) < 1e-9, String(byTok.AAA.lockedPct))
check('aggregate: burned % (CCC: 100 of 1000 = 10%)', Math.abs(byTok.CCC.burnedPct - 10) < 1e-9 && byTok.CCC.active === 0)

const dex = new Map([
  [T1.toLowerCase(), { marketCap: 5000, priceUsd: 0.5 }],
  [T2.toLowerCase(), { marketCap: 999999 }], // BBB: only claimable (still held) -> active
  [T3.toLowerCase(), { marketCap: 9e12 }], // CCC: burned only -> NOT active, must be excluded despite huge cap
  [T5.toLowerCase(), { marketCap: 100000 }],
])
const ranked = rankTokens(aggs, dex)
check('ranking: only active tokens, priced by market cap desc, then unpriced', ranked.map((r) => r.agg.meta.symbol).join() === 'BBB,EEE,AAA,DDD', ranked.map((r) => r.agg.meta.symbol).join())
check('ranking: burned-only token excluded', !ranked.some((r) => r.agg.meta.symbol === 'CCC'))
check('ranking: top-10 cap', rankTokens(Array.from({ length: 25 }, (_, i) => ({ ...aggs[0], meta: { ...aggs[0].meta, address: '0x' + String(i).padStart(40, '0') } })), new Map()).length === 10)

// ─────────────────────────────────────────────────────────────────────────────
// 7) Token / leaderboard / card UI with hostile on-chain strings
// ─────────────────────────────────────────────────────────────────────────────
const HS = '</title><img src=x onerror=alert(1)>'
const hm = { address: T1, symbol: HS, name: '"><script>alert(1)</script>', decimals: 18, decimalsKnown: true, totalSupply: 1000n * 10n ** 18n }
const hostileViews = [{ ...views[0], label: '<svg onload=alert(1)>', meta: hm }, { ...views[3], meta: hm, label: '"><b>x</b>' }]
const hostileAgg = aggregateTokens(hostileViews)
const dexMap = new Map([[T1.toLowerCase(), { marketCap: 3338, priceUsd: 0.000003338, url: 'https://dexscreener.com/elysium/0xabc' }]])
const pages = {
  lockers: ui.lockers(hostileViews, NOW),
  tokens: ui.tokens(hostileAgg, NOW, dexMap),
  header: ui.header(T1, hm),
  board: ui.board(rankTokens(hostileAgg, dexMap)),
  card: ui.card(hostileViews[0], NOW),
}
for (const [name, html] of Object.entries(pages)) {
  const realTags = [...html.matchAll(/<[^>]*>/g)].map((m) => m[0])
  check(`${name}: no <script>/<img>/<svg onload> injected`, !realTags.some((t) => /^<(script|img)\b/i.test(t) && !t.includes('/brand/logo-')) && !realTags.some((t) => /\son[a-z]+\s*=/i.test(t.replace(/"[^"]*"/g, '""'))))
  check(`${name}: hostile symbol appears only as escaped text`, !html.includes('<img src=x') && (html.includes('&lt;/title&gt;') || html.includes('&lt;')), html.slice(0, 120))
}
check('leaderboard: chart link is the validated DexScreener URL', pages.board.includes('href="https://dexscreener.com/elysium/0xabc"') && pages.board.includes('rel="noopener noreferrer"'))
check('leaderboard: unpriced token shows an em dash, not a number', ui.board(rankTokens(aggregateTokens(views.filter((v) => v.token === T4)), new Map())).includes('—'))

// ─────────────────────────────────────────────────────────────────────────────
// 8) Premium certificate + landing preview
// ─────────────────────────────────────────────────────────────────────────────
{
  const { bucketActivity, compactUsd, lockedTotals, guilloche } = await import(pathToFileURL(outfile).href)
  const big = markup({ ...base, amountText: '27,811,170.582', txHash: '0x' + 'ab'.repeat(32), tokenLogoUrl: 'https://cdn.dexscreener.com/x.png' })
  check('cert: amount shown with max 2 decimals, full value in tooltip', big.includes('27,811,170.58<') && big.includes('<title>27,811,170.582</title>'))
  check(
    'cert: microtext border + seal legend + stamp + signature + QR caption',
    big.includes('ELYLOCK · VERIFIED ON-CHAIN · ELYSIUM 99901') &&
      big.includes('CERTIFIED LOCK · ELYSIUM') &&
      big.includes('UNTIL ') &&
      big.includes('ISSUED BY ELYLOCK PROTOCOL') &&
      big.includes('SCAN TO VERIFY ON-CHAIN'),
  )
  check('cert: guilloche is generated and markup stays compact', guilloche().rosette.length > 1000 && big.length < 150000, String(big.length))
  const burnC = markup({ ...base, variant: 'burn', status: 'BURNED', burnedAt: 1793500000 })
  check('cert: burn stamp reads BURNED / PERMANENT', burnC.includes('>BURNED<') && burnC.includes('>PERMANENT<') && burnC.includes('CERTIFIED BURN'))
  audit('hostile + remote logo', markup({ ...base, tokenLogoUrl: 'https://cdn.dexscreener.com/x.png', symbol: '<script>alert(1)</script>' }))

  const D = 86400
  const T0 = 1_800_000_000 - (1_800_000_000 % D)
  const ev = [
    { t: T0 - 40 * D + 5, kind: 'lock' },
    { t: T0 - 2 * D + 9, kind: 'lock' },
    { t: T0 - 2 * D + 99, kind: 'burn' },
    { t: T0 + 100, kind: 'lock' },
  ]
  const b7 = bucketActivity(ev, T0 + 500, '7D')
  check('activity: 7D = 7 daily buckets, cumulative carries earlier events', b7.length === 7 && b7[0].cumulative === 1 && b7[6].cumulative === 4 && b7[4].locks === 1 && b7[4].burns === 1, JSON.stringify(b7.map((d) => d.cumulative)))
  check('activity: ALL spans from the first event', bucketActivity(ev, T0 + 500, 'ALL').length === 41)
  check('activity: empty log gives a flat zero series', bucketActivity([], T0, '30D').every((d) => d.cumulative === 0))
  const priced = lockedTotals(views, new Map([[T1.toLowerCase(), { priceUsd: 2 }]]))
  check('usd: only priced tokens are summed (AAA 200 x $2 = $400)', Math.abs(priced.usd - 400) < 1e-9 && priced.pricedTokens === 1 && priced.heldTokens === 4, JSON.stringify({ u: priced.usd, p: priced.pricedTokens, h: priced.heldTokens }))
  check('usd: no prices -> 0 priced tokens (UI falls back to counts)', lockedTotals(views, new Map()).pricedTokens === 0)
  check('compactUsd', compactUsd(1_250_000) === '$1.25M' && compactUsd(48_300) === '$48.3K' && compactUsd(912.4) === '$912' && compactUsd(0.4) === '$0.40', [compactUsd(1_250_000), compactUsd(48_300), compactUsd(912.4), compactUsd(0.4)].join(' '))
  const html = ui.preview(lockedTotals([{ ...views[0], meta: hm }], new Map()).rows)
  const ptags = [...html.matchAll(/<[^>]*>/g)].map((m) => m[0])
  check('preview rows: hostile symbol escaped, no injected tags', !ptags.some((t) => /^<(script|img)\b/i.test(t) && !t.includes('/brand/')) && !html.includes('<img src=x') && html.includes('&lt;'))
  const dexQuote = bestPairs([
    { baseToken: { address: '0xOTHER' }, quoteToken: { address: A }, priceUsd: '4', priceNative: '2', liquidity: { usd: 10 }, info: { imageUrl: 'https://dd.dexscreener.com/other.png' } },
    { baseToken: { address: A.toUpperCase().replace('0X', '0x') }, liquidity: { usd: 1 }, priceUsd: '1' },
    { baseToken: { address: A }, liquidity: { usd: 9000 }, priceUsd: '3', info: {} },
    { baseToken: { address: A }, liquidity: { usd: 5 }, priceUsd: '9', info: { imageUrl: 'https://dd.dexscreener.com/ds-data/tokens/elysium/a.png' } },
  ]).get(A.toLowerCase())
  check('dex: logo comes from any base-side pair (case-insensitive), price from the best-liquidity pair', dexQuote?.priceUsd === 3 && dexQuote?.imageUrl === 'https://dd.dexscreener.com/ds-data/tokens/elysium/a.png', JSON.stringify(dexQuote))
  const onlyQuote = bestPairs([{ baseToken: { address: '0xOTHER' }, quoteToken: { address: A }, priceUsd: '4', priceNative: '2', info: { imageUrl: 'https://dd.dexscreener.com/other.png' } }]).get(A.toLowerCase())
  check('dex: quote-side token gets a derived price but never the other token image', onlyQuote?.priceUsd === 2 && onlyQuote?.imageUrl === undefined)
}

// 10) logo resolver chain: override -> launchpads -> DexScreener -> on-chain metadata -> nothing
{
  const { logoProxy, LOGO_OVERRIDES, encodeAbiParameters } = await import(pathToFileURL(outfile).href)
  const A3 = '0x1111111111111111111111111111111111111234'
  const png2 = new Uint8Array([137, 80, 78, 71, 1]).buffer
  const realFetch2 = globalThis.fetch
  const log = []
  const abiStr = (s) => encodeAbiParameters([{ type: 'string' }], [s])
  /** routes: DexScreener has nothing; the RPC answers contractURI() (selector 0xe8a3d485) with `uri` */
  const net = (uri, extra = () => null) => async (url, init) => {
    const u = String(url)
    log.push(u)
    if (u.startsWith('https://rpc.elysium.kinetiq.xyz')) {
      const sel = JSON.parse(init.body).params[0].data
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: sel === '0xe8a3d485' && uri ? abiStr(uri) : '0x' }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const x = extra(u)
    if (x) return new Response(x.body, { status: 200, headers: { 'content-type': x.type } })
    return new Response('no', { status: 404 })
  }
  const run2 = async (addr) => logoProxy({ request: new Request('https://elylock.com/api/token-logo/' + addr), params: { address: addr } })

  // owner override wins and nothing else is asked
  LOGO_OVERRIDES[A3.toLowerCase()] = 'https://cdn.example.org/mine.png'
  globalThis.fetch = net(null, (u) => (u === 'https://cdn.example.org/mine.png' ? { type: 'image/png', body: png2 } : null))
  log.length = 0
  let r2 = await run2(A3)
  check('resolver: owner override wins and short-circuits the chain', r2.status === 200 && r2.headers.get('x-logo-source') === 'override' && !log.some((u) => u.includes('dexscreener') || u.includes('rpc.')), log.join(' | '))
  delete LOGO_OVERRIDES[A3.toLowerCase()]

  // on-chain: contractURI() -> ipfs JSON -> ipfs image
  globalThis.fetch = net('ipfs://bafyMETA/meta.json', (u) => (u === 'https://ipfs.io/ipfs/bafyMETA/meta.json' ? { type: 'application/json', body: JSON.stringify({ image: 'ipfs://bafyIMG' }) } : u === 'https://ipfs.io/ipfs/bafyIMG' ? { type: 'image/png', body: png2 } : null))
  r2 = await run2(A3)
  check('resolver: on-chain metadata (contractURI -> ipfs JSON -> image) is used after DexScreener finds nothing', r2.status === 200 && r2.headers.get('x-logo-source') === 'onchain' && r2.headers.get('cache-control').includes('604800'))

  // hostile metadata: non-gateway host, svg data URI and oversized JSON are all refused
  globalThis.fetch = net('ipfs://bafyMETA/meta.json', (u) => (u === 'https://ipfs.io/ipfs/bafyMETA/meta.json' ? { type: 'application/json', body: JSON.stringify({ image: 'https://evil.example/x.png' }) } : null))
  log.length = 0
  r2 = await run2(A3)
  check('resolver: image hosted outside the gateway allow-list is refused (204, never fetched)', r2.status === 204 && !log.some((u) => u.includes('evil.example')))
  globalThis.fetch = net('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+')
  r2 = await run2(A3)
  check('resolver: SVG data URIs are refused', r2.status === 204)
  globalThis.fetch = net('data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 2]).toString('base64'))
  r2 = await run2(A3)
  check('resolver: small base64 PNG on-chain is accepted', r2.status === 200 && r2.headers.get('content-type') === 'image/png')

  // nothing anywhere -> 204 with a 24 h miss TTL (re-checked daily)
  globalThis.fetch = net(null)
  r2 = await run2(A3)
  check('resolver: miss is 204 and cached for 24 h so it is re-checked daily', r2.status === 204 && r2.headers.get('cache-control').includes('max-age=86400'))
  globalThis.fetch = realFetch2
}

console.log(failed ? `\n${failed} FAILED` : '\nCERTIFICATE + EXPLORER CHECKS PASSED')
// Explicit exit: React Query schedules 5-minute GC timers while server-rendering components that use useQuery.
process.exit(failed ? 1 : 0)
