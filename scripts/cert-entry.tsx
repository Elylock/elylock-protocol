// Bundled by scripts/test-certificate.mjs (esbuild) so the REAL components can be rendered in Node.
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import QRCode from 'qrcode'
import type { ReactElement } from 'react'
import { Certificate, type CertificateProps } from '../src/components/certificate/Certificate'
import { LockersTable, SupplyRing, TokenHeader, TokensTable } from '../src/components/token/TokenParts'
import { LeaderboardTable } from '../src/components/TopLockedTokens'
import { ChartsPanel, RecordPanel, SharePanel, VerifyPanel, progressColor } from '../src/components/certificate/Panels'
import { PreviewRows } from '../src/components/landing/LivePreview'
import { ExplorerCard } from '../src/components/ExplorerCard'
import type { LockView, RankedToken, TokenAggregate, TokenMeta } from '../src/lib/explorerModel'
import type { DexInfo } from '../src/lib/dex'

export { bestPairs, formatUsd } from '../src/lib/dex'
export { bucketActivity, compactUsd, lockedTotals } from '../src/lib/landingModel'
export { onRequestGet as logoProxy } from '../functions/api/token-logo/[address]'
export { progressColor }
export { LOGO_OVERRIDES } from '../src/config/logoOverrides'
export { encodeAbiParameters } from 'viem'
export { guilloche } from '../src/lib/guilloche'
export { aggregateTokens, computeStats, filterCounts, matchesFilter, matchesQuery, rankTokens, sortViews, toViews } from '../src/lib/explorerModel'

export const markup = (p: CertificateProps) => renderToStaticMarkup(<Certificate {...p} />)

const wrap = (el: ReactElement) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{el}</MemoryRouter>
    </QueryClientProvider>,
  )

export const ui = {
  lockers: (views: LockView[], now: number) => wrap(<LockersTable views={views} now={now} />),
  tokens: (rows: TokenAggregate[], now: number, dex?: Map<string, DexInfo>) => wrap(<TokensTable rows={rows} now={now} dex={dex} />),
  header: (address: string, meta: TokenMeta) => wrap(<TokenHeader address={address} meta={meta} />),
  board: (rows: RankedToken[]) => wrap(<LeaderboardTable rows={rows} />),
  card: (lock: LockView, now: number) => wrap(<ExplorerCard lock={lock} now={now} />),
  preview: (rows: import('../src/lib/landingModel').TokenValue[]) => wrap(<PreviewRows rows={rows} />),
  panels: (dexUrl: string, text: string, addr: string) =>
    wrap(
      <div>
        <ChartsPanel dexUrl={dexUrl} />
        <SharePanel text={text} url={'https://elylock.com/proof/1'} />
        <VerifyPanel lockContract={addr} token={addr} owner={addr} />
        <RecordPanel lockId={1n} lockContract={addr} token={addr} owner={addr} rawAmount={5n} decimals={18} decimalsKnown unlockTime={1794000000} createdBlock={7n} createdTx={'0x' + 'ab'.repeat(32)} />
      </div>,
    ),
  ring: (l: number, b: number) => wrap(<SupplyRing lockedPct={l} burnedPct={b} />),
}

export function qr(text: string) {
  const q = QRCode.create(text, { errorCorrectionLevel: 'M' })
  return { size: q.modules.size as number, get: (r: number, c: number) => !!q.modules.get(r, c) }
}
