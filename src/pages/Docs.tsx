import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatEther } from 'viem'
import { Icon } from '../components/icons/Icon'
import { PageHeader } from '../components/PageHeader'
import { useProtocolStats } from '../hooks/useGetLock'
import { setMeta } from '../lib/meta'
import { DEAD_ADDRESS, ELYLOCK_CONTRACT_ADDRESS, ELYSIUM_CHAIN_ID, SITE_URL, X_HANDLE, explorerAddress } from '../config/constants'

const SECTIONS = [
  ['what', 'What is ElyLock'],
  ['lock', 'How to lock'],
  ['unlock', 'Unlock'],
  ['extend', 'Extend'],
  ['burn', 'Burn'],
  ['verify', 'Verify a lock'],
  ['security', 'Security'],
  ['contracts', 'Smart contract owners'],
  ['tokens', 'Supported tokens'],
  ['faq', 'FAQ'],
  ['api', 'API'],
] as const

type SectionId = (typeof SECTIONS)[number][0]

const CONTRACT_URL = explorerAddress(ELYLOCK_CONTRACT_ADDRESS)
const SOURCE_URL = `${CONTRACT_URL}?tab=contract`
const shortDead = `${DEAD_ADDRESS.slice(0, 4)}…${DEAD_ADDRESS.slice(-4)}`

function Section({ id, n, title, children }: { id: SectionId; n: number; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 border-t border-line pt-10 first:border-t-0 first:pt-0">
      <div className="font-mono text-[11px] tracking-[0.16em] text-brass">{String(n).padStart(2, '0')}</div>
      <h2 id={`${id}-h`} className="mt-2 text-2xl font-semibold tracking-tight sm:text-[28px] sm:leading-9">{title}</h2>
      <div className="mt-4 space-y-4 text-[15px] leading-7 text-ink-2">{children}</div>
    </section>
  )
}

function Steps({ items }: { items: [string, ReactNode][] }) {
  return (
    <ol className="space-y-3">
      {items.map(([t, b], i) => (
        <li key={t} className="card flex gap-4 p-4">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-cyan/40 font-mono text-[12px] text-cyan">{i + 1}</span>
          <div className="min-w-0">
            <div className="font-semibold text-ink">{t}</div>
            <div className="mt-1 text-sm leading-6 text-ink-2">{b}</div>
          </div>
        </li>
      ))}
    </ol>
  )
}

function Rule({ tone = 'teal', children }: { tone?: 'teal' | 'amber' | 'ember'; children: ReactNode }) {
  const color = tone === 'ember' ? 'text-ember' : tone === 'amber' ? 'text-amber' : 'text-teal'
  return (
    <li className="flex items-start gap-3">
      <Icon name={tone === 'teal' ? 'check' : 'alert'} size={17} className={`mt-1 shrink-0 ${color}`} />
      <span>{children}</span>
    </li>
  )
}

const Code = ({ children }: { children: ReactNode }) => <code className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[13px] text-ink">{children}</code>
const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-cyan underline decoration-cyan/30 underline-offset-4 hover:decoration-cyan">
    {children}
  </a>
)

function useActiveSection(): SectionId {
  const [active, setActive] = useState<SectionId>('what')
  useEffect(() => {
    const els = SECTIONS.map(([id]) => document.getElementById(id)).filter((e): e is HTMLElement => !!e)
    if (!('IntersectionObserver' in window) || !els.length) return
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (vis) setActive(vis.target.id as SectionId)
      },
      { rootMargin: '-90px 0px -65% 0px' },
    )
    els.forEach((e) => io.observe(e))
    return () => io.disconnect()
  }, [])
  return active
}

export default function Docs() {
  const { lockFee } = useProtocolStats()
  const fee = lockFee === undefined ? null : `${formatEther(lockFee)} HYPE`
  const feeText = fee ?? 'a flat HYPE fee (read live from the contract)'
  const active = useActiveSection()

  useEffect(() => {
    setMeta({
      title: 'Docs | ElyLock',
      description: 'How ElyLock works: lock, unlock, extend and burn tokens on Elysium, verify any lock on-chain, and what the contract guarantees.',
      url: `${SITE_URL}/docs`,
    })
  }, [])

  const FAQ: [string, ReactNode][] = [
    ['Can I unlock early?', 'No. unlock() reverts before the unlock date for everyone, including the lock owner and the ElyLock team.'],
    ['How much does it cost?', <>{fee ? <><span className="text-ink">{fee}</span> per lock</> : 'A flat HYPE fee per lock'}, paid in the same transaction, plus gas. Unlocking, extending and burning an existing lock cost only gas.</>],
    ['Can I lock more into an existing lock?', 'No. Each lock is a fixed amount. Create a second lock; every lock gets its own certificate.'],
    ['Can I move a lock to another wallet?', 'No. The owner is the wallet that created the lock and cannot be changed.'],
    ['What happens if this website goes down?', <>Nothing happens to your tokens. Call <Code>unlock(lockId)</Code> on the verified contract from the explorer after the date.</>],
    ['Which network?', `Elysium only (chain ID ${ELYSIUM_CHAIN_ID}).`],
  ]

  return (
    <div className="container-x py-10 sm:py-14">
      <PageHeader kicker="ELYLOCK / DOCS" title="Documentation">
        How locks work, what the contract guarantees, and how anyone can check a lock without trusting this site.
      </PageHeader>

      {/* mobile table of contents */}
      <nav aria-label="On this page" className="mt-8 lg:hidden">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="pill shrink-0 normal-case tracking-normal hover:border-cyan/50 hover:text-ink">
              {label}
            </a>
          ))}
        </div>
      </nav>

      <div className="mt-8 grid gap-12 lg:mt-12 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav aria-label="On this page" className="sticky top-24">
            <div className="label mb-3">On this page</div>
            <ol className="space-y-0.5 border-l border-line">
              {SECTIONS.map(([id, label], i) => {
                const on = active === id
                return (
                  <li key={id}>
                    <a
                      href={`#${id}`}
                      aria-current={on ? 'location' : undefined}
                      className={`-ml-px flex items-baseline gap-3 border-l py-1.5 pl-4 text-sm transition-colors ${on ? 'border-cyan text-ink' : 'border-transparent text-ink-3 hover:text-ink-2'}`}
                    >
                      <span className={`font-mono text-[10px] ${on ? 'text-brass' : 'text-ink-3'}`}>{String(i + 1).padStart(2, '0')}</span>
                      {label}
                    </a>
                  </li>
                )
              })}
            </ol>
          </nav>
        </aside>

        <article className="min-w-0 max-w-3xl space-y-10">
          <Section id="what" n={1} title="What is ElyLock">
            <p>
              ElyLock is the token locker of Elysium. You put ERC-20 tokens into a public contract until a date you choose, or burn them for good. Every lock gets a numbered
              certificate page that reads its data straight from the chain, so holders can verify it themselves.
            </p>
            <p>Teams use it to lock liquidity, team and treasury allocations, and to burn supply in public.</p>
          </Section>

          <Section id="lock" n={2} title="How to lock">
            <Steps
              items={[
                ['Connect your wallet', 'Use any EVM wallet on Elysium. The app adds the network for you if needed.'],
                ['Pick the token', 'Paste the token contract address. Name, symbol, decimals and your balance are read from the chain.'],
                ['Amount and unlock date', 'Choose how much to lock and the exact date (UTC) it becomes withdrawable.'],
                ['Label (optional)', 'A short public note such as "Team tokens" or "LP lock". It is stored on-chain and shown on the certificate.'],
                ['Approve, then lock', <>Two transactions: an ERC-20 approval, then <Code>lock()</Code>. The lock pays the fee of <span className="text-ink">{feeText}</span>.</>],
              ]}
            />
            <p>When the lock confirms you get its certificate link, ready to share.</p>
            <Link to="/app/create" className="btn-primary px-6">Create a lock</Link>
          </Section>

          <Section id="unlock" n={3} title="Unlock">
            <ul className="space-y-2.5">
              <Rule>Only the wallet that created the lock can unlock it.</Rule>
              <Rule>Only on or after the unlock date. Before that, the transaction reverts.</Rule>
              <Rule>The full locked amount goes back to the lock owner, and the certificate shows it as unlocked.</Rule>
            </ul>
          </Section>

          <Section id="extend" n={4} title="Extend">
            <p>The owner can push the unlock date later at any time while the lock is active. The contract rejects any date that is not strictly later than the current one, so a lock can never be shortened.</p>
          </Section>

          <Section id="burn" n={5} title="Burn">
            <ul className="space-y-2.5">
              <Rule tone="ember">
                Burning sends the locked tokens to <Code>{shortDead}</Code>, an address nobody controls.
              </Rule>
              <Rule tone="ember">It is permanent and cannot be undone, by you or by ElyLock.</Rule>
              <Rule>Only the lock owner can burn, at any time. The certificate shows the burn publicly.</Rule>
            </ul>
          </Section>

          <Section id="verify" n={6} title="Verify a lock">
            <p>
              Every lock has a certificate at <Code>/proof/&lt;id&gt;</Code> showing the token, amount, share of supply, owner, unlock date and status, with a live countdown.
            </p>
            <ul className="space-y-2.5">
              <Rule>Share it to X from the certificate. The preview card shows the amount and unlock date.</Rule>
              <Rule>
                Check it yourself: open the <A href={CONTRACT_URL}>locker contract</A> on the explorer and read <Code>getLock(id)</Code>. The values must match the certificate.
              </Rule>
              <Rule>Each certificate also links to the transaction that created the lock.</Rule>
            </ul>
            <Link to="/app/explore" className="btn-ghost px-6">Look up a lock</Link>
          </Section>

          <Section id="security" n={7} title="Security">
            <ul className="space-y-2.5">
              <Rule>No admin withdraw, no rescue function, no pause. Nobody but the lock owner can move locked tokens.</Rule>
              <Rule>The contract owner can only change the lock fee (capped at 1 HYPE) and the fee recipient.</Rule>
              <Rule>Not upgradeable: no proxy and no delegatecall. The code you read is the code that runs.</Rule>
              <Rule>
                Source verified on the explorer: <A href={SOURCE_URL}>read the contract</A>.
              </Rule>
              <Rule tone="amber">ElyLock has not had a third-party audit yet. A lock does not stop a token from minting, pausing or blacklisting by itself.</Rule>
            </ul>
            <p>
              More detail in <Link to="/security" className="text-cyan underline decoration-cyan/30 underline-offset-4 hover:decoration-cyan">Fees &amp; security</Link>.
            </p>
          </Section>

          <Section id="contracts" n={8} title="Smart contract owners">
            <p>
              A Safe or any other multisig can lock and unlock exactly like a normal wallet. The lock belongs to the address that called <Code>lock()</Code>, so the same Safe must
              sign the unlock later. Build the approve and lock calls in the Safe transaction builder, or connect the Safe through WalletConnect.
            </p>
          </Section>

          <Section id="tokens" n={9} title="Supported tokens">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="card p-5">
                <div className="label text-teal">Supported</div>
                <ul className="mt-3 space-y-2 text-sm">
                  <Rule>Standard ERC-20 tokens</Rule>
                  <Rule>Uniswap V2-style LP tokens</Rule>
                  <Rule>Fee-on-transfer tokens (the amount actually received is recorded)</Rule>
                </ul>
              </div>
              <div className="card p-5">
                <div className="label text-amber">Not supported</div>
                <ul className="mt-3 space-y-2 text-sm">
                  <Rule tone="amber">Rebasing tokens: the locked balance changes on its own</Rule>
                  <Rule tone="amber">V3 liquidity positions (NFTs)</Rule>
                  <Rule tone="amber">Native HYPE: wrap it first</Rule>
                </ul>
              </div>
            </div>
          </Section>

          <Section id="faq" n={10} title="FAQ">
            <div className="card divide-y divide-line">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group">
                  <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 font-medium text-ink [&::-webkit-details-marker]:hidden">
                    {q}
                    <Icon name="chevron" size={16} className="shrink-0 text-ink-3 transition-transform duration-200 group-open:rotate-90" />
                  </summary>
                  <p className="px-5 pb-5 text-sm leading-6 text-ink-2">{a}</p>
                </details>
              ))}
            </div>
            <p className="text-sm">
              More questions? Ask on X at <span className="text-ink">{X_HANDLE}</span>.
            </p>
          </Section>

          <Section id="api" n={11} title="API">
            <p>Every lock is also available as JSON through a free, keyless public API for bots, dashboards and trackers.</p>
            <Link to="/developers" className="btn-ghost px-6">
              API reference <Icon name="chevron" size={14} />
            </Link>
          </Section>
        </article>
      </div>
    </div>
  )
}
