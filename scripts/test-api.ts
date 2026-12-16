// Unit tests for the public API v1 formatters + validation (src/api/format.ts, src/api/http.ts).
// Run: node scripts/test-api.ts
import { ApiError, formatLock, formatTokenAmount, lockStatus, matchesStatus, paginate, parseAddress, parseListQuery, parseLockId, percentOf, timeField, type RawLock } from '../src/api/format.ts'
import { cacheKeyUrl, etagFor, rateLimit, RATE_LIMIT } from '../src/api/http.ts'

let failed = 0
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `  (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`}`)
  if (!ok) failed++
}
const throws = (name: string, fn: () => unknown, status: number, code: string) => {
  try {
    fn()
    eq(name, 'no throw', `${status} ${code}`)
  } catch (e) {
    eq(name, e instanceof ApiError ? `${e.status} ${e.code}` : String(e), `${status} ${code}`)
  }
}

const OWNER = '0x52a274E21cc3B9b77507Bd2644b1315459F73318'

// ---- addresses ----
eq('lowercase address -> checksum', parseAddress(OWNER.toLowerCase()), OWNER)
eq('checksum address accepted', parseAddress(OWNER), OWNER)
eq('uppercase hex accepted', parseAddress('0x' + OWNER.slice(2).toUpperCase()), OWNER)
eq('whitespace trimmed', parseAddress(`  ${OWNER} `), OWNER)
throws('bad checksum rejected', () => parseAddress('0x52A274E21cc3B9b77507Bd2644b1315459F73318'), 400, 'INVALID_ADDRESS')
throws('short address rejected', () => parseAddress('0x1234'), 400, 'INVALID_ADDRESS')
throws('no 0x rejected', () => parseAddress(OWNER.slice(2)), 400, 'INVALID_ADDRESS')
throws('non-hex rejected', () => parseAddress('0xZZ2a274E21cc3B9b77507Bd2644b1315459F7331'), 400, 'INVALID_ADDRESS')
throws('script injection rejected', () => parseAddress('<script>'), 400, 'INVALID_ADDRESS')

// ---- ids ----
eq('id 0', parseLockId('0'), 0)
eq('id 3', parseLockId('3'), 3)
throws('negative id', () => parseLockId('-1'), 400, 'INVALID_ID')
throws('float id', () => parseLockId('1.5'), 400, 'INVALID_ID')
throws('hex id', () => parseLockId('0x3'), 400, 'INVALID_ID')
throws('huge id', () => parseLockId('9999999999999999'), 400, 'INVALID_ID')
throws('empty id', () => parseLockId(''), 400, 'INVALID_ID')

// ---- list query ----
const q = (s: string) => parseListQuery(new URLSearchParams(s))
eq('defaults', q(''), { status: null, token: null, owner: null, page: 1, limit: 20 })
eq('status case-insensitive', q('status=Burned').status, 'BURNED')
eq('status active', q('status=active').status, 'ACTIVE')
eq('owner normalised', q(`owner=${OWNER.toLowerCase()}`).owner, OWNER)
eq('limit 100 ok', q('limit=100').limit, 100)
throws('limit 101 rejected', () => q('limit=101'), 400, 'INVALID_PARAMETER')
throws('limit 0 rejected', () => q('limit=0'), 400, 'INVALID_PARAMETER')
throws('page 0 rejected', () => q('page=0'), 400, 'INVALID_PARAMETER')
throws('page abc rejected', () => q('page=abc'), 400, 'INVALID_PARAMETER')
throws('bad status rejected', () => q('status=pending'), 400, 'INVALID_PARAMETER')
throws('bad token rejected', () => q('token=0xabc'), 400, 'INVALID_ADDRESS')

// ---- amounts / percent ----
eq('formatTokenAmount 18 dec', formatTokenAmount('1234500000000000000000', 18), '1234.5')
eq('formatTokenAmount whole', formatTokenAmount('1000000000000000000', 18), '1')
eq('formatTokenAmount 6 dec dust', formatTokenAmount('1', 6), '0.000001')
eq('formatTokenAmount 0 dec', formatTokenAmount('42', 0), '42')
eq('formatTokenAmount huge exact', formatTokenAmount('123456789012345678901234567890', 18), '123456789012.34567890123456789')
eq('formatTokenAmount unknown decimals', formatTokenAmount('1', null), null)
eq('percent 50', percentOf('50', '100'), '50')
eq('percent 2.78', percentOf('278', '10000'), '2.78')
eq('percent truncates to 4 dp', percentOf('1', '3'), '33.3333')
eq('percent dust', percentOf('1', '10000000'), '0')
eq('percent 0.0001', percentOf('1', '1000000'), '0.0001')
eq('percent 100', percentOf('7', '7'), '100')
eq('percent unknown supply', percentOf('1', null), null)
eq('percent zero supply', percentOf('1', '0'), null)

// ---- status ----
const base = { burned: false, withdrawn: false, unlockTime: 1000 }
eq('LOCKED before unlock', lockStatus(base, 999), 'LOCKED')
eq('CLAIMABLE at unlock time', lockStatus(base, 1000), 'CLAIMABLE')
eq('UNLOCKED when withdrawn', lockStatus({ ...base, withdrawn: true }, 0), 'UNLOCKED')
eq('BURNED wins', lockStatus({ ...base, burned: true }, 5000), 'BURNED')
eq('active filter matches CLAIMABLE', matchesStatus('CLAIMABLE', 'ACTIVE'), true)
eq('active filter excludes BURNED', matchesStatus('BURNED', 'ACTIVE'), false)
eq('null filter matches all', matchesStatus('UNLOCKED', null), true)

// ---- time ----
eq('timeField', timeField(1767225600), { unix: 1767225600, iso: '2026-01-01T00:00:00.000Z' })
eq('timeField null', timeField(null), null)

// ---- lock formatting + sanitising ----
const raw: RawLock = {
  id: 3,
  owner: OWNER.toLowerCase(),
  token: '0x5fbdb2315678afecb367f032d93f642f64180aa3',
  amount: '2500000000000000000000',
  unlockTime: 1767225600,
  burned: false,
  withdrawn: false,
  label: 'Team‮tokens\u0000  <b>x</b>',
  lockedAt: 1762732800,
  createdTx: '0xabc',
}
const f = formatLock(raw, { address: raw.token, name: 'My\u0007 Token', symbol: ' MTK ', decimals: 18, totalSupply: '10000000000000000000000' }, 'https://elylock.com', 1762732801)
eq('owner checksummed', f.owner, OWNER)
eq('token checksummed', f.token.address, '0x5FbDB2315678afecb367f032d93F642f64180aa3')
eq('amount stays raw string', f.amount, '2500000000000000000000')
eq('amountFormatted', f.amountFormatted, '2500')
eq('percentOfSupply', f.percentOfSupply, '25')
eq('label: control + bidi stripped, whitespace collapsed', f.label, 'Teamtokens <b>x</b>')
eq('name sanitised', f.token.name, 'My Token')
eq('symbol trimmed', f.token.symbol, 'MTK')
eq('status', f.status, 'LOCKED')
eq('proofUrl', f.proofUrl, 'https://elylock.com/proof/3')
eq('ogImage', f.ogImage, 'https://elylock.com/api/og/3.png')
eq('logo', f.token.logo, 'https://elylock.com/api/token-logo/0x5FbDB2315678afecb367f032d93F642f64180aa3')
eq('explorerUrl = LockCreated tx', f.explorerUrl, 'https://elysium.kinetiq.xyz/tx/0xabc')
eq('unknown token -> nulls', formatLock(raw, undefined, 'https://x.y', 0).amountFormatted, null)
eq('JSON has no bigint', typeof JSON.stringify(f), 'string')

// ---- pagination ----
const p = paginate([1, 2, 3, 4, 5], 2, 2)
eq('page 2 of 5/2', p, { data: [3, 4], pagination: { page: 2, limit: 2, total: 5, totalPages: 3, hasMore: true } })
eq('past last page empty', paginate([1], 3, 10).data, [])
eq('empty list totalPages 1', paginate([], 1, 10).pagination.totalPages, 1)

// ---- http helpers ----
eq('etag stable', etagFor('{"a":1}'), etagFor('{"a":1}'))
eq('etag differs', etagFor('{"a":1}') === etagFor('{"a":2}'), false)
eq('cache key sorts query', cacheKeyUrl(new URL('https://e.com/api/v1/locks?b=2&a=1')), 'https://e.com/api/v1/locks?a=1&b=2')
let last = rateLimit('t', 0)
for (let i = 1; i < RATE_LIMIT; i++) last = rateLimit('t', 0)
eq('rate limit allows the limit', last.ok, true)
eq('rate limit blocks the next', rateLimit('t', 0).ok, false)
eq('rate limit resets after window', rateLimit('t', 61_000).ok, true)

console.log(failed ? `\n${failed} FAILED` : '\nall API tests passed')
process.exit(failed ? 1 : 0)
