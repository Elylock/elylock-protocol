// Pre-renders the per-lock X / Open Graph cards at build time: public/og/locks/<lockId>.png (1200 x 630).
// Runs before `vite build` (package.json "build"). Free-plan Workers cannot afford satori at runtime (Error 1102), so
// /proof/:id and /api/og/:id.png point at these static files instead.
//
// Layout: src/og/card.ts, drawn with satori + resvg-wasm (fonts in public/fonts/og, brand logo public/brand/logo-180.png). Lock data is read exactly like the runtime renderer (src/og/runtimeRender.ts);
// token logos come from the same resolver code as /api/token-logo/:address.
//
// Never fails the build: any RPC / logo / render problem is logged and that lock (or the whole step) is skipped,
// keeping whatever PNGs already exist. Usage: node scripts/og-prerender.mjs [--only=3,8]
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'public/og/locks')
const only = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean)
const TOTAL_BUDGET_MS = 180_000
const LOGO_TIMEOUT_MS = 10_000
const MAX_LOGO_BYTES = 512 * 1024

const log = (...a) => console.log('[og-prerender]', ...a)
const withTimeout = (p, ms, what) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what}: timeout after ${ms} ms`)), ms))])

async function main() {
  const started = Date.now()
  // inside node_modules so the bundle's external imports (viem) resolve
  const bundle = path.join(root, 'node_modules/.cache', `og-prerender-${process.pid}.mjs`)
  fs.mkdirSync(path.dirname(bundle), { recursive: true })
  const entry = `
    export { ogTree, OG_FONTS, OG_W, OG_H } from './src/og/card.ts'
    export { ELYLOCK_CONTRACT_ADDRESS, ELYSIUM_RPC_URLS, isContractDeployed } from './src/config/constants.ts'
    export { formatDateShort, formatPct } from './src/lib/format.ts'
    export { cleanSymbol } from './src/lib/sanitize.ts'
    export { onRequestGet as tokenLogo } from './functions/api/token-logo/[address].ts'
  `
  await build({
    stdin: { contents: entry, resolveDir: root, loader: 'ts' },
    outfile: bundle,
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    logLevel: 'error',
  })
  const m = await import(pathToFileURL(bundle).href)
  fs.rmSync(bundle, { force: true })

  if (!m.isContractDeployed) return log('contract not deployed, skipped')

  const { default: satori } = await import('satori')
  const { initWasm, Resvg } = await import('@resvg/resvg-wasm')
  const { createPublicClient, erc20Abi, fallback, formatUnits, http, parseAbi } = await import('viem')
  await initWasm(fs.readFileSync(path.join(root, 'node_modules/@resvg/resvg-wasm/index_bg.wasm')))
  const fonts = m.OG_FONTS.map((f) => ({ name: f.name, weight: f.weight, style: 'normal', data: fs.readFileSync(path.join(root, 'public/fonts/og', f.file)) }))
  const brand = 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'public/brand/logo-180.png')).toString('base64')

  const abi = parseAbi([
    'function lockCount() view returns (uint256)',
    'function getLock(uint256) view returns ((address owner, address token, uint256 amount, uint256 unlockTime, bool burned, bool withdrawn, string label))',
  ])
  const client = createPublicClient({ transport: fallback(m.ELYSIUM_RPC_URLS.map((u) => http(u, { timeout: 8000 }))) })
  const C = m.ELYLOCK_CONTRACT_ADDRESS

  const count = Number(await client.readContract({ address: C, abi, functionName: 'lockCount' }))
  const ids = only.length ? only.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < count) : Array.from({ length: count }, (_, i) => i)
  log(`lockCount ${count}, rendering ${ids.length}`)
  fs.mkdirSync(outDir, { recursive: true })

  const fmtAmount = (raw, dec) => {
    const n = Number(formatUnits(raw, dec))
    return Number.isFinite(n) && n < 9e15 ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : raw.toString()
  }
  const tokenInfo = new Map()
  const logos = new Map()

  async function token(addr) {
    const k = addr.toLowerCase()
    if (!tokenInfo.has(k)) {
      tokenInfo.set(
        k,
        Promise.all([
          client.readContract({ address: addr, abi: erc20Abi, functionName: 'symbol' }).catch(() => 'TOKEN'),
          client.readContract({ address: addr, abi: erc20Abi, functionName: 'decimals' }).catch(() => 18),
          client.readContract({ address: addr, abi: erc20Abi, functionName: 'totalSupply' }).catch(() => undefined),
        ]),
      )
    }
    return tokenInfo.get(k)
  }

  /** Token logo as a data URL (png/jpeg/gif: what satori draws), else undefined -> monogram. Same rules as the runtime. */
  async function logo(addr) {
    const k = addr.toLowerCase()
    if (!logos.has(k)) {
      logos.set(
        k,
        (async () => {
          const r = await withTimeout(m.tokenLogo({ request: new Request(`https://elylock.com/api/token-logo/${k}`), params: { address: k } }), LOGO_TIMEOUT_MS, `logo ${k}`)
          if (r.status !== 200) return undefined
          const type = (r.headers.get('content-type') ?? '').split(';')[0].trim()
          if (!/^image\/(png|jpeg|gif)$/.test(type)) return undefined
          const buf = Buffer.from(await r.arrayBuffer())
          if (!buf.length || buf.length > MAX_LOGO_BYTES) return undefined
          return `data:${type};base64,${buf.toString('base64')}`
        })().catch((e) => {
          log(`logo ${k} unavailable (${e.message ?? e}), monogram`)
          return undefined
        }),
      )
    }
    return logos.get(k)
  }

  const written = []
  for (const id of ids) {
    if (Date.now() - started > TOTAL_BUDGET_MS) {
      log('time budget used up, remaining locks skipped')
      break
    }
    try {
      const lock = await client.readContract({ address: C, abi, functionName: 'getLock', args: [BigInt(id)] })
      const [[symbol, decimals, supply], tokenLogo] = await Promise.all([token(lock.token), logo(lock.token)])
      const dec = Number(decimals) >= 0 && Number(decimals) <= 77 ? Number(decimals) : 18
      const now = Math.floor(Date.now() / 1000)
      const status = lock.burned ? 'BURNED' : lock.withdrawn ? 'UNLOCKED' : now >= Number(lock.unlockTime) ? 'CLAIMABLE' : 'LOCKED'
      const card = {
        kind: 'lock',
        lockId: String(id),
        symbol: m.cleanSymbol(String(symbol)),
        amount: fmtAmount(lock.amount, dec),
        pct: m.formatPct(lock.amount, supply),
        status,
        unlockDate: m.formatDateShort(lock.unlockTime),
        logo: tokenLogo,
        brand,
      }
      const svg = await satori(m.ogTree(card), { width: m.OG_W, height: m.OG_H, fonts })
      const png = new Resvg(svg, { fitTo: { mode: 'width', value: m.OG_W } }).render().asPng()
      fs.writeFileSync(path.join(outDir, `${id}.png`), png)
      written.push(`${id}.png`)
      log(`public/og/locks/${id}.png ${status} $${card.symbol} ${tokenLogo ? 'logo' : 'monogram'} ${(png.length / 1024).toFixed(0)} KB`)
    } catch (e) {
      log(`lock ${id} skipped: ${e?.shortMessage ?? e?.message ?? e}`)
    }
  }
  log(`done: ${written.length}/${ids.length} written in ${((Date.now() - started) / 1000).toFixed(1)} s`)
}

try {
  await main()
} catch (e) {
  log(`skipped (build continues): ${e?.shortMessage ?? e?.message ?? e}`)
}
process.exit(0)
