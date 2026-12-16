import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAccount } from 'wagmi'
import { NotDeployed } from '../components/NotDeployed'
import { VerifyForm } from '../components/VerifyForm'
import { Icon } from '../components/icons/Icon'
import { Certificate } from '../components/certificate/Certificate'
import { ChartsPanel, OwnerPanel, RecordPanel, SharePanel, StatusPanel, VerifyPanel } from '../components/certificate/Panels'
import { downloadCertificatePng, renderCertificatePng } from '../components/certificate/exportCertificate'
import { CertificateSkeleton, ProofSkeleton, SidePanelsSkeleton } from '../components/PageSkeletons'
import { useTokenLogoUrl } from '../components/TokenLogo'
import { useDexToken } from '../hooks/useDex'
import { useGetLock } from '../hooks/useGetLock'
import { useLockEvents } from '../hooks/useLockEvents'
import { explorerTx } from '../config/chain'
import { ELYLOCK_CONTRACT_ADDRESS, SITE_URL, isContractDeployed } from '../contract/config'
import { ELYSIUM_RPC_URLS, X_HANDLE } from '../config/constants'
import { deriveStatus } from '../lib/status'
import { formatAmount, formatAmountRound, formatDateShort, formatPct } from '../lib/format'
import { useNow } from '../lib/useNow'
import { setMeta } from '../lib/meta'
import { confetti } from '../lib/confetti'
import { buildProofMeta } from '../lib/proofMeta'

function parseId(raw?: string): bigint | undefined {
  if (!raw || !/^\d{1,30}$/.test(raw)) return undefined
  return BigInt(raw)
}

// The certificate only re-renders when its (primitive) props change, not on every clock tick.
const CertificateMemo = memo(Certificate)

/** Inline a remote token icon as a data URL (needed to embed it in the PNG); silently skipped if CORS blocks it. */
function useInlinedImage(url?: string | null) {
  const [data, setData] = useState<string>()
  useEffect(() => {
    if (!url) {
      setData(undefined)
      return
    }
    let alive = true
    fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('icon fetch failed'))))
      .then(
        (b) =>
          new Promise<string>((res, rej) => {
            const fr = new FileReader()
            fr.onload = () => res(String(fr.result))
            fr.onerror = () => rej(fr.error)
            fr.readAsDataURL(b)
          }),
      )
      .then((d) => {
        if (alive) setData(d)
      })
      .catch(() => {
        /* monogram is used instead */
      })
    return () => {
      alive = false
    }
  }, [url])
  return data
}

export default function ProofPage() {
  const { lockId: raw } = useParams()
  const [params, setParams] = useSearchParams()
  const lockId = parseId(raw)
  const now = useNow(15_000) // status flips within seconds; the countdown ticks inside StatusPanel only
  const { address } = useAccount()

  // Arriving from Create (?new=1&tx=0x..&kind=lock|burn): capture once, show a success banner immediately
  // (before any RPC read), then clean the URL.
  const [justCreated] = useState(() => {
    if (!params.get('new')) return null
    const t = params.get('tx') ?? ''
    return { tx: /^0x[0-9a-fA-F]{64}$/.test(t) ? t : undefined, kind: params.get('kind') === 'burn' ? 'burn' : 'lock' }
  })

  // Fresh from Create: poll every 2.5s until the lock (and its creation event) resolve; the RPC may lag a block.
  const g = useGetLock(lockId, !!justCreated)
  const { lock, notFound, isLoading, isError, symbol, tokenName, decimals, decimalsKnown, tokenLoading, totalSupply, refetch } = g
  const events = useLockEvents(lock ? lockId : undefined, true, !!justCreated)
  const logoUrl = useTokenLogoUrl(lock?.token).data
  const tokenLogo = useInlinedImage(logoUrl)
  const dex = useDexToken(lock?.token)
  const svgRef = useRef<SVGSVGElement>(null)
  const [dl, setDl] = useState<'idle' | 'busy' | 'error'>('idle')

  const status = lock ? deriveStatus(lock, now) : g.chainStatus
  const proofUrl = `${SITE_URL}/proof/${raw ?? ''}`

  useEffect(() => {
    if (params.has('new') || params.has('tx') || params.has('kind')) {
      const next = new URLSearchParams(params)
      ;['new', 'tx', 'kind'].forEach((k) => next.delete(k))
      setParams(next, { replace: true })
    }
  }, [params, setParams])
  const celebrated = useRef(false)
  useEffect(() => {
    if (justCreated && lock && !celebrated.current) {
      celebrated.current = true
      confetti()
    }
  }, [justCreated, lock])

  // Amounts are only formatted once decimals() is known; never guessed.
  const ready = !!lock && !tokenLoading
  const amountText = !lock ? '' : decimalsKnown ? formatAmount(lock.amount, decimals, 6) : `${lock.amount.toString()} (raw units)`
  const amountRound = ready && decimalsKnown ? formatAmountRound(lock!.amount, decimals) : ''
  const pctText = ready && decimalsKnown ? formatPct(lock!.amount, totalSupply) : ''

  useEffect(() => {
    setMeta(
      buildProofMeta(
        SITE_URL,
        raw ?? '',
        ready
          ? { lockId: raw ?? '', amount: amountRound, symbol, label: lock!.label, unlockTime: Number(lock!.unlockTime), burned: lock!.burned }
          : null,
      ),
    )
  }, [ready, lock, raw, amountRound, symbol])

  const shareText = useMemo(() => {
    if (!ready || !decimalsKnown) return ''
    const l = lock!
    return l.burned
      ? `${amountRound} $${symbol} permanently burned on ElyLock. Verified on-chain on Elysium. via ${X_HANDLE}`
      : `${amountRound} $${symbol} locked until ${formatDateShort(l.unlockTime)} on ElyLock. Verified on-chain on Elysium. via ${X_HANDLE}`
  }, [ready, decimalsKnown, lock, amountRound, symbol])

  // ───── no lock to show: not deployed / invalid / missing / RPC error ─────
  if (!isContractDeployed || lockId === undefined || notFound || isError) {
    return (
      <Shell id={raw} banner={justCreated}>
        <div className="card mx-auto max-w-xl p-8 text-center">
          {!isContractDeployed ? (
            <div className="text-left"><NotDeployed /></div>
          ) : (
            <>
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-line-2 text-ink-2"><Icon name={isError ? 'alert' : 'search'} size={22} /></span>
              <h1 className="mt-4 text-2xl font-semibold">
                {lockId === undefined ? 'Invalid lock ID' : isError ? "Couldn't reach Elysium" : `Lock #${raw} doesn't exist yet`}
              </h1>
              <p className="mt-2 text-ink-2">
                {isError
                  ? `Tried the official Elysium RPC and ${ELYSIUM_RPC_URLS.length - 1} fallback RPCs. Your lock is safe on-chain; try again in a moment.`
                  : 'Check the number and try another lock.'}
              </p>
              {isError && (
                <button className="btn-primary mt-5" onClick={() => refetch()}>
                  Retry
                </button>
              )}
            </>
          )}
          <VerifyForm className="mx-auto mt-6 max-w-sm" />
        </div>
      </Shell>
    )
  }

  if (isLoading || !lock || !status) {
    return (
      <Shell id={raw} banner={justCreated}>
        <ProofSkeleton />
      </Shell>
    )
  }

  const burn = lock.burned
  const isOwner = address?.toLowerCase() === lock.owner.toLowerCase()
  const created = events.data
  const fileName = `elylock-certificate-${(raw ?? '0').padStart(6, '0')}.png`

  const soon = status === 'LOCKED' && Number(lock.unlockTime) - now <= 3 * 86400
  const onDownload = async () => {
    if (!svgRef.current) return
    setDl('busy')
    try {
      await downloadCertificatePng(svgRef.current, fileName)
      setDl('idle')
    } catch {
      setDl('error')
    }
  }

  return (
    <Shell id={raw} banner={justCreated}>
      <h1 className="sr-only">{`Certificate of ${burn ? 'Burn' : 'Lock'} #${raw}`}</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[min(620px,46vw)_minmax(0,1fr)] lg:gap-8">
        {/* certificate (first on mobile) + on-chain record */}
        <div>
          {ready ? (
            <>
              <div className="animate-rise overflow-hidden rounded-3xl border border-line shadow-pop">
                <CertificateMemo
                  ref={svgRef}
                  variant={burn ? 'burn' : 'lock'}
                  lockId={lockId}
                  amountText={amountText}
                  symbol={symbol}
                  tokenName={tokenName}
                  label={lock.label}
                  pctText={pctText}
                  status={status}
                  soon={soon}
                  unlockTime={Number(lock.unlockTime)}
                  issuedAt={created?.createdAt}
                  burnedAt={created?.burnedAt}
                  owner={lock.owner}
                  lockContract={ELYLOCK_CONTRACT_ADDRESS}
                  token={lock.token}
                  proofUrl={proofUrl}
                  tokenLogo={tokenLogo}
                  tokenLogoUrl={logoUrl}
                  txHash={(burn ? created?.burnedTx ?? created?.createdTx : created?.createdTx) ?? justCreated?.tx}
                />
              </div>
              <RecordPanel
                lockId={lockId}
                lockContract={ELYLOCK_CONTRACT_ADDRESS}
                token={lock.token}
                owner={lock.owner}
                rawAmount={lock.amount}
                decimals={decimals}
                decimalsKnown={decimalsKnown}
                unlockTime={Number(lock.unlockTime)}
                createdBlock={created?.createdBlock}
                createdTx={created?.createdTx}
              />
            </>
          ) : (
            <CertificateSkeleton />
          )}
        </div>

        {/* right column: progressive, each panel appears as its data resolves */}
        {ready ? (
          <aside className="space-y-4">
            <StatusPanel status={status} unlockTime={Number(lock.unlockTime)} issuedAt={created?.createdAt} burnedAt={created?.burnedAt} />
            <SharePanel
              text={shareText}
              url={proofUrl}
              onDownload={onDownload}
              download={dl}
              fileName={fileName}
              getPng={() => (svgRef.current ? renderCertificatePng(svgRef.current) : Promise.reject(new Error('certificate not rendered')))}
              disabled={!shareText}
            />
            <VerifyPanel lockContract={ELYLOCK_CONTRACT_ADDRESS} token={lock.token} owner={lock.owner} />
            <ChartsPanel dexUrl={dex.data?.url} />
            <OwnerPanel
              lockId={lockId}
              status={status}
              unlockTime={Number(lock.unlockTime)}
              label={lock.label}
              amountText={amountText}
              symbol={symbol}
              isOwner={isOwner}
              onChanged={refetch}
            />
          </aside>
        ) : (
          <SidePanelsSkeleton />
        )}
      </div>
    </Shell>
  )
}

function Shell({ id, banner, children }: { id?: string; banner?: { tx?: string; kind: string } | null; children: React.ReactNode }) {
  return (
    <div className="container-x py-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="label mb-6 flex items-center gap-2">
        <Link to="/" className="transition-colors duration-150 hover:text-cyan">ELYLOCK</Link>
        <span aria-hidden>/</span>
        <span className="text-ink-2">PROOF #{id}</span>
      </nav>
      {banner && (
        <div role="status" className="mb-6 flex animate-rise flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal/30 bg-teal/[0.08] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-full border border-teal/40 text-teal"><Icon name={banner.kind === 'burn' ? 'flame' : 'check'} size={18} /></span>
            <div>
              <div className="font-semibold text-ink">{banner.kind === 'burn' ? 'Burn confirmed on-chain' : 'Lock created on-chain'}</div>
              <div className="text-sm text-ink-2">Your certificate is live. Share the link or download it below.</div>
            </div>
          </div>
          {banner.tx && (
            <a href={explorerTx(banner.tx)} target="_blank" rel="noopener noreferrer" className="btn-ghost px-4 py-2 font-mono text-xs">
              View tx {banner.tx.slice(0, 8)}… <Icon name="external" size={14} />
            </a>
          )}
        </div>
      )}
      {children}
      <div className="mt-10 text-center">
        <Link to="/app/create" className="tap text-sm text-ink-2 transition-colors duration-150 hover:text-cyan">
          Lock your own tokens on ELYLOCK →
        </Link>
      </div>
    </div>
  )
}
