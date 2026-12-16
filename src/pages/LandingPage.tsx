import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { formatEther } from 'viem'
import { Navbar } from '../components/Navbar'
import { Footer } from '../components/Footer'
import { Reveal } from '../components/Reveal'
import { Icon, type IconName } from '../components/icons/Icon'
import { StatsPanel } from '../components/StatsPanel'
import { TopLockedTokens } from '../components/TopLockedTokens'
import { LivePreview } from '../components/landing/LivePreview'
import { HeroCarousel, PriceCard, TokenMarquee, TrustBadges } from '../components/landing/HeroShowcase'
import { AmbientFog } from '../components/motion/AmbientFog'
import { useAllLocks, useLatestBlock, useTokenMetas } from '../hooks/useExplorerData'
import { useProtocolStats } from '../hooks/useGetLock'
import { explorerAddress } from '../config/chain'
import { ELYLOCK_CONTRACT_ADDRESS, isContractDeployed } from '../contract/config'
import { computeStats, toViews } from '../lib/explorerModel'
import { shortAddr } from '../lib/format'
import { DEFAULT_DESC, DEFAULT_TITLE, setMeta } from '../lib/meta'
import { useNow } from '../lib/useNow'

const FEATURES: { icon: IconName; title: string; body: string }[] = [
  { icon: 'lock', title: 'Token lock', body: 'Lock any ERC20 until a date you choose. Only your wallet can withdraw, and only after the date.' },
  { icon: 'flame', title: 'Token burn', body: 'Send tokens to the dead address for good. The certificate shows the burn to anyone who asks.' },
  { icon: 'shield', title: 'Certificate', body: 'Every lock gets a public certificate with a QR code, a live countdown and a downloadable PNG.' },
]

const FACTS: { k: string; v: string; href?: string }[] = [
  { k: 'Contract', v: '', href: 'contract' },
  { k: 'Source', v: 'verified · full match', href: 'source' },
  { k: 'Admin over locked funds', v: 'none' },
  { k: 'Unlock', v: 'lock owner only, after unlockTime' },
  { k: 'Extend', v: 'later only, never earlier' },
  { k: 'Owner powers', v: 'lock fee (max 1 HYPE) and fee recipient' },
]

export default function LandingPage() {
  const { lockFee } = useProtocolStats()
  const now = useNow(30_000)
  const all = useAllLocks()
  const addrs = useMemo(() => all.records.map((r) => r.token), [all.records])
  const { metas } = useTokenMetas(addrs)
  const views = useMemo(() => toViews(all.records, metas, now), [all.records, metas, now])
  const stats = useMemo(() => computeStats(views, all.total ?? views.length, now), [views, all.total, now])
  const { block, updatedAt } = useLatestBlock()

  useEffect(() => {
    setMeta({ title: DEFAULT_TITLE, description: DEFAULT_DESC, url: 'https://elylock.com/' })
  }, [])

  const fee = lockFee === undefined ? '…' : lockFee === 0n ? '0' : formatEther(lockFee)

  const steps = [
    { n: '01', title: 'Choose a token', body: 'Paste an ERC20 address. Name, symbol and your balance load straight from the chain.' },
    { n: '02', title: 'Set amount and date', body: `Lock until a date, or burn for good. One approval, one confirmation, a ${fee} HYPE fee.` },
    { n: '03', title: 'Share the certificate', body: 'Every lock gets a public certificate with a QR code. Anyone can verify it, no wallet needed.' },
  ]

  return (
    <div className="relative overflow-x-clip">
      <Navbar />

      {/* hero: centered around the live stats; a single real lock joins it only when FEATURED_LOCK_ID is set */}
      <section className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[600px] overflow-hidden">
          <img src="/brand/scenery.jpg" alt="" className="h-full w-full object-cover opacity-40" />
          <div className="absolute inset-0 bg-gradient-to-b from-bg/30 via-bg/70 to-bg" />
          <AmbientFog local />
        </div>

        <div className="container-x relative grid items-center gap-10 pb-10 pt-12 text-center md:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:pb-14 lg:text-left">
          <div className="animate-rise mx-auto flex max-w-2xl flex-col items-center lg:mx-0 lg:items-start">
            <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
              <span className="pill border-cyan/30 text-cyan"><span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-cyan" aria-hidden /> Built on Elysium</span>
              <span className="pill">Fee {fee} HYPE</span>
            </div>
            <h1 className="mt-6 text-[44px] font-semibold leading-[48px] tracking-tight sm:text-[68px] sm:leading-[70px]">
              Lock tokens.
              <span className="block text-cyan">Prove it.</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-7 text-ink-2">
              The token locker of Elysium. Lock or burn any ERC20 and share a certificate anyone can verify on-chain.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
              <Link to="/app/create" className="btn-primary px-7">Start locking <Icon name="chevron" size={16} /></Link>
              <Link to="/app/explore" className="btn-ghost px-7">Verify a lock</Link>
            </div>
            <div className="mt-8"><TrustBadges /></div>
          </div>
          <div className="animate-rise [animation-delay:120ms]">
            <HeroCarousel />
          </div>
        </div>
      </section>

      <TokenMarquee />

      <section className="container-x mt-12 grid gap-4 lg:grid-cols-3">
        <Reveal><PriceCard /></Reveal>
        <Reveal delay={80} className="lg:col-span-2">
          <div className="card flex h-full flex-col justify-between p-6 sm:p-8">
            <div>
              <div className="label">Built to be checked</div>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">Don&apos;t trust the site. Read the chain.</h2>
              <p className="mt-3 max-w-xl text-ink-2">Every figure and every certificate on ElyLock is read from the contract on Elysium. The owner, token, amount and unlock time are public, and the explorer shows the same values.</p>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link to="/security" className="btn-ghost">Fees &amp; security</Link>
              <Link to="/app/explore" className="tap text-sm text-cyan hover:text-ink">Check a lock →</Link>
            </div>
          </div>
        </Reveal>
      </section>

      <LivePreview />

      {/* live statistics */}
      <section className="container-x mt-16">
        <Reveal>
          <StatsPanel stats={stats} loading={all.isLoading} block={block} updatedAt={updatedAt} truncated={all.truncated} />
        </Reveal>
      </section>

      <TopLockedTokens />

      {/* how it works */}
      <section id="how" className="container-x mt-24 scroll-mt-24">
        <Reveal>
          <div className="label">How it works</div>
          <h2 className="mt-2 max-w-2xl text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">Three steps to a verifiable lock</h2>
        </Reveal>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <Reveal key={s.n} delay={i * 80}>
              <div className="card h-full p-6">
                <div className="font-mono text-sm text-cyan">{s.n}</div>
                <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink-2">{s.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* features */}
      <section className="container-x mt-24">
        <div className="grid gap-4 md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 80}>
              <div className="card card-hover h-full p-6">
                <span className={`grid h-11 w-11 place-items-center rounded-xl border ${f.icon === 'flame' ? 'border-ember/40 text-ember' : 'border-cyan/40 text-cyan'}`}><Icon name={f.icon} /></span>
                <h3 className="mt-5 text-lg font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink-2">{f.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* security: real, linkable facts */}
      <section id="security" className="container-x mt-24 scroll-mt-24">
        <Reveal>
          <div className="label">Security</div>
          <h2 className="mt-2 max-w-2xl text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">Trust the contract, not the team</h2>
          <p className="mt-3 max-w-2xl text-ink-2">Locked tokens can leave the contract in only two ways: the lock owner withdraws after the date, or burns them. Read the verified source and check every line below yourself.</p>
        </Reveal>
        <Reveal delay={80}>
          <div className="card mt-8 overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-5 py-3 font-mono text-xs text-ink-3">
              <span className="flex gap-1.5" aria-hidden><i className="h-2.5 w-2.5 rounded-full bg-white/10" /><i className="h-2.5 w-2.5 rounded-full bg-white/10" /><i className="h-2.5 w-2.5 rounded-full bg-white/10" /></span>
              ElyLock.sol · Solidity 0.8.20 · OpenZeppelin 5.0.2 · Elysium 99901
            </div>
            <dl className="divide-y divide-line font-mono text-[13px]">
              {FACTS.map((f) => (
                <div key={f.k} className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:gap-6">
                  <dt className="flex items-center gap-2 text-ink-2 sm:w-64"><Icon name="check" size={16} className="text-teal" /> {f.k}</dt>
                  <dd className="text-ink">
                    {f.href === 'contract' ? (
                      isContractDeployed ? (
                        <a href={explorerAddress(ELYLOCK_CONTRACT_ADDRESS)} target="_blank" rel="noopener noreferrer" className="tap inline-flex items-center gap-1.5 text-cyan transition-colors duration-150 hover:text-ink">
                          {shortAddr(ELYLOCK_CONTRACT_ADDRESS, 8, 6)} <Icon name="external" size={13} />
                        </a>
                      ) : 'not deployed'
                    ) : f.href === 'source' ? (
                      <a href={`${explorerAddress(ELYLOCK_CONTRACT_ADDRESS)}?tab=contract`} target="_blank" rel="noopener noreferrer" className="tap inline-flex items-center gap-1.5 text-cyan transition-colors duration-150 hover:text-ink">
                        {f.v} <Icon name="external" size={13} />
                      </a>
                    ) : (
                      f.v
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </Reveal>
      </section>

      {/* closing call to action */}
      <section className="container-x mt-24">
        <Reveal>
          <div className="card flex flex-col items-center px-6 py-14 text-center">
            <img src="/brand/logo-180.png" alt="" width={56} height={56} className="h-14 w-14 rounded-2xl ring-1 ring-line-2" />
            <h2 className="mt-6 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">Ready to prove it?</h2>
            <p className="mt-3 max-w-md text-ink-2">Lock your first token on Elysium in under a minute and share the certificate everywhere.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link to="/app" className="btn-primary px-7">Launch App</Link>
              <Link to="/app/create" className="btn-ghost px-7">Create a lock</Link>
            </div>
          </div>
        </Reveal>
      </section>

      <Footer />
    </div>
  )
}
