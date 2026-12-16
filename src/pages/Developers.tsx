import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/icons/Icon'
import { PageHeader } from '../components/PageHeader'
import { copyText } from '../components/ui'
import { setMeta } from '../lib/meta'
import { ELYLOCK_CONTRACT_ADDRESS, ELYSIUM_CHAIN_ID, SITE_URL } from '../config/constants'

const BASE = `${SITE_URL}/api/v1`
const SAMPLE_OWNER = '0x52a274E21cc3B9b77507Bd2644b1315459F73318'
const SAMPLE_TOKEN = '0xBD4FDBCa0996E7717A218Df05E1543962477d0a0'

/** Real response of GET /api/v1/locks/3 (12 Nov 2026). */
const LOCK_SAMPLE = `{
  "data": {
    "id": 3,
    "chainId": 99901,
    "token": {
      "address": "0xBD4FDBCa0996E7717A218Df05E1543962477d0a0",
      "name": "eaccrab",
      "symbol": "EACCRAB",
      "decimals": 18,
      "logo": "https://elylock.com/api/token-logo/0xBD4FDBCa0996E7717A218Df05E1543962477d0a0"
    },
    "owner": "0x2848639F7b01f422Ad74FbEE525a8f164C691bff",
    "amount": "29766938555518902628178023",
    "amountFormatted": "29766938.555518902628178023",
    "percentOfSupply": "2.9766",
    "lockedAt": { "unix": 1794294930, "iso": "2026-11-10T07:15:30.000Z" },
    "unlockTime": { "unix": 1796601600, "iso": "2026-12-07T00:00:00.000Z" },
    "status": "LOCKED",
    "label": "",
    "proofUrl": "https://elylock.com/proof/3",
    "ogImage": "https://elylock.com/api/og/3.png",
    "explorerUrl": "https://elysium.kinetiq.xyz/tx/0x14c98c16359349c96081b5fbc800e6b1bcc04e82e6d917b6f8ba6fcf415c52ce"
  },
  "meta": {
    "chainId": 99901,
    "contract": "0x97c850a9f8a02BC248f9d986F6840Ca0df51Dfc7",
    "blockNumber": "5395379",
    "updatedAt": "2026-11-12T14:45:18.000Z",
    "stale": false
  }
}`

const STATS_SAMPLE = `{
  "data": {
    "totalLocks": 13,
    "activeLocks": 7,
    "lockedLocks": 6,
    "claimableLocks": 1,
    "unlockedLocks": 0,
    "burnedLocks": 6,
    "uniqueTokens": 7,
    "tokensWithActiveLocks": 7,
    "uniqueOwners": 7,
    "fee": { "amount": "200000000000000000", "amountFormatted": "0.2", "symbol": "HYPE", "decimals": 18 },
    "feeRecipient": "0x52a274E21cc3B9b77507Bd2644b1315459F73318",
    "contract": "0x97c850a9f8a02BC248f9d986F6840Ca0df51Dfc7",
    "chainId": 99901,
    "explorer": "https://elysium.kinetiq.xyz",
    "site": "https://elylock.com"
  },
  "meta": { "chainId": 99901, "blockNumber": "5395379", "updatedAt": "2026-11-12T14:45:18.000Z", "stale": false }
}`

const LIST_SAMPLE = `{
  "data": [ { "id": 12, "status": "BURNED", "token": { "symbol": "ELYLOCK", … }, … } ],
  "pagination": { "page": 1, "limit": 20, "total": 13, "totalPages": 1, "hasMore": false },
  "meta": { "chainId": 99901, "blockNumber": "5395379", … }
}`

const TOKEN_SAMPLE = `{
  "data": {
    "address": "0xBD4FDBCa0996E7717A218Df05E1543962477d0a0",
    "name": "eaccrab",
    "symbol": "EACCRAB",
    "decimals": 18,
    "logo": "https://elylock.com/api/token-logo/0xBD4F…d0a0",
    "totalSupply": "999999999999999999999996174",
    "totalSupplyFormatted": "999999999.999999999999996174",
    "locked": { "amount": "29766938555518902628178023", "amountFormatted": "29766938.555518902628178023", "percentOfSupply": "2.9766" },
    "burned": { "amount": "0", "amountFormatted": "0", "percentOfSupply": "0" },
    "lockCount": { "total": 1, "active": 1, "locked": 1, "claimable": 0, "unlocked": 0, "burned": 0 },
    "nextUnlock": { "lockId": 3, "unix": 1796601600, "iso": "2026-12-07T00:00:00.000Z" },
    "locks": [ { "id": 3, … } ]
  },
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1, "hasMore": false }
}`

const HEALTH_SAMPLE = `{
  "status": "ok",
  "chainId": 99901,
  "latestBlock": "5395484",
  "latestBlockTime": { "unix": 1794494735, "iso": "2026-11-12T14:45:35.000Z" },
  "rpcs": [ { "url": "https://rpc.elysium.kinetiq.xyz", "ok": true, "latencyMs": 231, "blockNumber": "5395481" }, … ],
  "apiVersion": "1.0.0"
}`

interface Param {
  name: string
  where: 'path' | 'query'
  desc: string
}

interface Endpoint {
  id: string
  path: string
  example: string
  title: string
  desc: string
  params: Param[]
  sample: string
  cache: string
}

const LIST_PARAMS: Param[] = [
  { name: 'status', where: 'query', desc: 'locked · claimable · unlocked · burned · active (locked + claimable)' },
  { name: 'page', where: 'query', desc: 'Page number, from 1. Default 1.' },
  { name: 'limit', where: 'query', desc: 'Items per page, 1 to 100. Default 20.' },
]

const ENDPOINTS: Endpoint[] = [
  {
    id: 'stats',
    path: '/stats',
    example: '/stats',
    title: 'Protocol totals',
    desc: 'Every lock counted by status, unique tokens and owners, the current lock fee, contract and chain.',
    params: [],
    sample: STATS_SAMPLE,
    cache: '30 s',
  },
  {
    id: 'locks',
    path: '/locks',
    example: '/locks?status=active&limit=20',
    title: 'List locks',
    desc: 'All locks, newest first. Combine filters freely.',
    params: [
      LIST_PARAMS[0],
      { name: 'token', where: 'query', desc: 'Token address. Only locks of this token.' },
      { name: 'owner', where: 'query', desc: 'Wallet address. Only locks it created.' },
      LIST_PARAMS[1],
      LIST_PARAMS[2],
    ],
    sample: LIST_SAMPLE,
    cache: '30 s',
  },
  {
    id: 'lock',
    path: '/locks/{id}',
    example: '/locks/3',
    title: 'One lock',
    desc: 'The full record behind a certificate. Ids start at 0, exactly as in the contract.',
    params: [{ name: 'id', where: 'path', desc: 'Lock id (integer). 404 LOCK_NOT_FOUND if it was never created.' }],
    sample: LOCK_SAMPLE,
    cache: '30 s, 1 h once unlocked or burned',
  },
  {
    id: 'token',
    path: '/tokens/{address}',
    example: `/tokens/${SAMPLE_TOKEN}`,
    title: 'Token',
    desc: 'Name, symbol, decimals, total supply and logo, the share of supply locked and burned through ELYLOCK, and its locks.',
    params: [{ name: 'address', where: 'path', desc: 'Token contract address.' }, ...LIST_PARAMS],
    sample: TOKEN_SAMPLE,
    cache: '60 s',
  },
  {
    id: 'owner',
    path: '/owners/{address}/locks',
    example: `/owners/${SAMPLE_OWNER}/locks`,
    title: 'Locks by wallet',
    desc: 'Every lock a wallet created, newest first. Same shape as /locks.',
    params: [{ name: 'address', where: 'path', desc: 'Wallet address.' }, ...LIST_PARAMS],
    sample: LIST_SAMPLE.replace('"data"', '"owner": "0x52a274E21cc3B9b77507Bd2644b1315459F73318",\n  "data"'),
    cache: '30 s',
  },
  {
    id: 'health',
    path: '/health',
    example: '/health',
    title: 'Health',
    desc: 'Each Elysium RPC probed for chain id and latest block. 503 when all of them are down.',
    params: [],
    sample: HEALTH_SAMPLE,
    cache: '10 s',
  },
]

const ERRORS: [string, string, string][] = [
  ['400', 'INVALID_ADDRESS', 'Not a 20-byte hex address, or a mixed-case address with a wrong checksum.'],
  ['400', 'INVALID_ID · INVALID_PARAMETER', 'Bad lock id, status, page or limit (limit max 100).'],
  ['404', 'LOCK_NOT_FOUND · TOKEN_NOT_FOUND', 'The id was never created, or no ERC-20 lives at that address.'],
  ['429', 'RATE_LIMITED', 'More than 120 requests a minute from one IP. Wait for Retry-After seconds.'],
  ['503', 'UPSTREAM_UNAVAILABLE', 'Every Elysium RPC failed and no recent copy was cached.'],
]

const FACTS: [string, string][] = [
  ['Access', 'Free. No key, no sign-up'],
  ['Format', 'JSON · CORS *'],
  ['Freshness', '30 s for lists and stats'],
  ['Limit', '120 req / min per IP'],
]

function CopyChip({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  const t = useRef<number>()
  useEffect(() => () => window.clearTimeout(t.current), [])
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true)
          window.clearTimeout(t.current)
          t.current = window.setTimeout(() => setDone(false), 1400)
        }
      }}
      aria-label={`Copy ${label}`}
      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-line-2 px-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-2 transition-colors hover:border-cyan/50 hover:text-ink"
    >
      <Icon name={done ? 'check' : 'copy'} size={13} className={done ? 'text-teal' : ''} />
      <span aria-live="polite">{done ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

function CodeBlock({ code, label, caption }: { code: string; label: string; caption?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-black/35">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
        <span className="label">{caption ?? label}</span>
        <CopyChip text={code} label={label} />
      </div>
      <pre className="max-h-[420px] overflow-auto px-4 py-3.5 font-mono text-[12.5px] leading-[1.65] text-ink-2">
        <code>{code}</code>
      </pre>
    </div>
  )
}

const curlFor = (e: Endpoint) => `curl -s "${BASE}${e.example}"`
const fetchFor = (e: Endpoint) =>
  `const res = await fetch("${BASE}${e.example}")\nconst json = await res.json()\nif (!res.ok) throw new Error(json.error.message)\nconsole.log(json.data)`

function EndpointCard({ e }: { e: Endpoint }) {
  const [tab, setTab] = useState<'curl' | 'fetch'>('curl')
  const snippet = tab === 'curl' ? curlFor(e) : fetchFor(e)
  return (
    <article id={e.id} className="card scroll-mt-24 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-md border border-brass/40 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-[0.12em] text-brass">GET</span>
        <code className="break-all font-mono text-[15px] text-ink">/api/v1{e.path}</code>
      </div>
      <h3 className="mt-4 text-lg font-semibold">{e.title}</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-2">{e.desc}</p>

      {e.params.length > 0 && (
        <dl className="mt-4 divide-y divide-line rounded-xl border border-line">
          {e.params.map((p) => (
            <div key={p.name} className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-baseline sm:gap-6">
              <dt className="flex shrink-0 items-baseline gap-2 sm:w-44">
                <code className="font-mono text-[13px] text-cyan">{p.name}</code>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-3">{p.where}</span>
              </dt>
              <dd className="text-sm text-ink-2">{p.desc}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-1" role="tablist" aria-label={`${e.title} example`}>
            {(['curl', 'fetch'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`min-h-[32px] rounded-md px-3 font-mono text-[12px] transition-colors ${tab === k ? 'bg-cyan/[0.12] text-cyan' : 'text-ink-3 hover:text-ink'}`}
              >
                {k}
              </button>
            ))}
            <span className="ml-auto font-mono text-[11px] text-ink-3">cache {e.cache}</span>
          </div>
          <CodeBlock code={snippet} label={`${e.title} ${tab} example`} caption={tab === 'curl' ? 'Shell' : 'JavaScript'} />
        </div>
        <div className="min-w-0 lg:pt-10">
          <CodeBlock code={e.sample} label={`${e.title} response`} caption="Response · 200" />
        </div>
      </div>
    </article>
  )
}

export default function Developers() {
  useEffect(() => {
    setMeta({
      title: 'Public API | ElyLock',
      description: 'Free, keyless JSON API for every ElyLock token lock on Elysium: locks, tokens, owners and protocol stats.',
      url: `${SITE_URL}/developers`,
    })
  }, [])

  return (
    <div className="container-x py-10 sm:py-14">
      <PageHeader
        kicker="ELYLOCK / DEVELOPERS"
        title="Public API"
        actions={
          <a href="/api/v1/openapi.json" className="btn-ghost px-5" target="_blank" rel="noopener">
            OpenAPI 3.1 <Icon name="external" size={14} />
          </a>
        }
      >
        Read every lock on Elysium as JSON: for bots, dashboards, trackers and aggregators. Read-only and served straight from the contract.
      </PageHeader>

      <div className="mt-10 card overflow-hidden">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0">
            <div className="label">Base URL</div>
            <code className="mt-2 block break-all font-mono text-[17px] text-ink sm:text-lg">{BASE}</code>
          </div>
          <CopyChip text={BASE} label="base URL" />
        </div>
        <div className="h-px bg-gradient-to-r from-transparent via-brass/40 to-transparent" aria-hidden />
        <dl className="grid grid-cols-2 gap-px bg-line lg:grid-cols-4">
          {FACTS.map(([k, v]) => (
            <div key={k} className="bg-card p-5 sm:p-6">
              <dt className="label">{k}</dt>
              <dd className="mt-2 text-sm text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <section className="mt-14" aria-labelledby="conventions">
        <div className="label">Conventions</div>
        <h2 id="conventions" className="mt-2 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">Exact numbers, checksummed addresses</h2>
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {[
            ['Amounts are strings', 'amount is the raw integer from the contract; amountFormatted is the exact decimal. Never parse them as JavaScript numbers.'],
            ['Addresses are EIP-55', 'Responses are checksummed. Inputs may be lowercase or checksummed; a wrong checksum is rejected.'],
            ['Times are { unix, iso }', 'lockedAt is the block time of LockCreated; unlockTime is read from the contract.'],
            ['Status follows the contract', 'LOCKED, CLAIMABLE (date passed, not withdrawn), UNLOCKED or BURNED, the same rules as getLockStatus().'],
            ['Text is cleaned', 'Labels, names and symbols are stripped of control and text-direction characters. Still escape them before rendering HTML.'],
            ['ETag and caching', 'Send If-None-Match to get 304. If every RPC fails, the last good copy is served with meta.stale = true.'],
          ].map(([t, b]) => (
            <li key={t} className="card p-5">
              <h3 className="font-semibold">{t}</h3>
              <p className="mt-1.5 text-sm leading-6 text-ink-2">{b}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-14" aria-labelledby="endpoints">
        <div className="label">Endpoints</div>
        <h2 id="endpoints" className="mt-2 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">Six GET routes</h2>
        <nav aria-label="Endpoints" className="mt-5 flex flex-wrap gap-2">
          {ENDPOINTS.map((e) => (
            <a key={e.id} href={`#${e.id}`} className="pill normal-case tracking-normal hover:border-cyan/50 hover:text-ink">
              {e.path}
            </a>
          ))}
        </nav>
        <div className="mt-6 space-y-4">
          {ENDPOINTS.map((e) => (
            <EndpointCard key={e.id} e={e} />
          ))}
        </div>
      </section>

      <section className="mt-14" aria-labelledby="errors">
        <div className="label">Errors</div>
        <h2 id="errors" className="mt-2 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">One error shape</h2>
        <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <CodeBlock code={`{\n  "error": {\n    "code": "LOCK_NOT_FOUND",\n    "message": "Lock #99999 does not exist"\n  }\n}`} label="error example" caption="Response · 404" />
          <dl className="card divide-y divide-line">
            {ERRORS.map(([s, c, d]) => (
              <div key={c} className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:gap-5">
                <dt className="flex shrink-0 items-baseline gap-3 sm:w-64">
                  <span className="font-mono text-[13px] text-brass">{s}</span>
                  <code className="font-mono text-[12px] text-ink">{c}</code>
                </dt>
                <dd className="text-sm text-ink-2">{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mt-14 card p-6" aria-labelledby="trust">
        <h2 id="trust" className="font-semibold">Do not trust the API either</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-2">
          Every value comes from the ELYLOCK contract <code className="break-all font-mono text-[12.5px] text-ink">{ELYLOCK_CONTRACT_ADDRESS}</code> on Elysium (chain {ELYSIUM_CHAIN_ID}). For anything that moves money, read getLock() from the
          contract yourself. <Link to="/security" className="text-cyan hover:text-ink">What the contract guarantees</Link>.
        </p>
      </section>
    </div>
  )
}
