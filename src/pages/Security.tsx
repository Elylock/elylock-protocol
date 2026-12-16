import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { formatEther } from 'viem'
import { Icon } from '../components/icons/Icon'
import { PageHeader } from '../components/PageHeader'
import { Reveal } from '../components/Reveal'
import { useHypePrice } from '../hooks/useHeaderData'
import { useProtocolStats } from '../hooks/useGetLock'
import { explorerAddress } from '../config/chain'
import { ELYLOCK_CONTRACT_ADDRESS, ELYLOCK_DEPLOY_BLOCK } from '../contract/config'
import { setMeta } from '../lib/meta'
import { shortAddr } from '../lib/format'

const GUARANTEES = [
  ['No admin key over locked funds', 'The contract owner can only change the lock fee (capped at 1 HYPE) and the fee recipient. There is no function that can move, pause or seize locked tokens.'],
  ['Only the lock owner can withdraw, after the date', 'unlock() reverts for everyone else and for everyone before unlockTime.'],
  ['The date can only move later', 'extendLock() rejects any date that is not strictly later than the current one.'],
  ['Not upgradeable', 'A plain contract with no proxy and no delegatecall. The code you read is the code that runs.'],
  ['Fee-on-transfer safe', 'The recorded amount is the balance the contract actually received, not the amount you typed.'],
  ['Reentrancy guarded', 'unlock(), burn() and lock() are protected by OpenZeppelin ReentrancyGuard.'],
] as const

const LIMITS = [
  'ElyLock has not had a third-party audit. The source is about 200 lines: read it on the explorer before you rely on it.',
  'A lock proves the tokens are held by ElyLock until the date. It does not stop the token itself from minting more, pausing transfers or blacklisting addresses.',
  'Rebasing and tokens with transfer hooks are not supported and may fail or be recorded at a different amount.',
  'The lock owner can burn their own locked tokens at any time. A burn is permanent.',
]

const FAQ: [string, string][] = [
  ['What does a lock actually do?', 'You approve the token, then lock() moves the amount into the ElyLock contract with an unlock date you choose. A numbered certificate page is created for it.'],
  ['Who can get the tokens back?', 'Only the wallet that created the lock, and only after the unlock date. ElyLock cannot release them early.'],
  ['Can I make the lock longer?', 'Yes. The owner can extend the date later. The date can never be moved earlier.'],
  ['What is a burn?', 'The tokens are sent to 0x…dEaD and cannot be recovered by anyone. The certificate shows the burn publicly.'],
  ['What does it cost?', 'A flat fee in HYPE per lock, paid in the same transaction. The current amount is shown on this page and is read from the contract each time you lock.'],
  ['How do I check a certificate is real?', 'Open the lock contract on the explorer and compare the owner, token, amount and unlock time with the certificate. Every value is also under "On-chain record" on the certificate page. You do not need to trust this website.'],
  ['Why is a token logo missing?', 'Logos come from DexScreener when it has one for the token. If none exists the certificate shows a monogram.'],
  ['Which networks are supported?', 'Elysium only (chain ID 99901).'],
]

export default function Security() {
  const { lockFee } = useProtocolStats()
  const { data: hype } = useHypePrice()
  const fee = lockFee === undefined ? undefined : Number(formatEther(lockFee))
  useEffect(() => {
    setMeta({ title: 'Fees & security | ElyLock', description: 'What ElyLock costs, what the contract can and cannot do, and how to verify every lock yourself.', url: 'https://elylock.com/security' })
  }, [])

  return (
    <div className="container-x py-10 sm:py-14">
      <PageHeader kicker="ELYLOCK / TRUST" title="Fees & security">
        What a lock costs, what the contract can and cannot do, and how to check all of it yourself.
      </PageHeader>

      <div className="mt-10 grid gap-4 lg:grid-cols-3">
        <Reveal>
          <div className="card h-full p-6">
            <div className="label">Price per lock</div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-sans text-5xl font-semibold tabular-nums">{fee === undefined ? '…' : fee}</span>
              <span className="font-mono text-sm text-ink-2">HYPE</span>
            </div>
            <p className="mt-1 text-sm text-ink-3">
              {fee !== undefined && hype ? `≈ $${(fee * hype).toFixed(2)} at the current HYPE price (CoinGecko).` : 'Read live from lockFee() on the contract.'}
            </p>
            <p className="mt-4 text-sm leading-6 text-ink-2">Burning uses the same fee. Withdrawing and extending cost only gas.</p>
          </div>
        </Reveal>
        <Reveal delay={60} className="lg:col-span-2">
          <div className="card h-full p-6">
            <div className="label">The contract</div>
            <dl className="mt-3 divide-y divide-line font-mono text-[13px]">
              {[
                ['Address', <a key="a" href={explorerAddress(ELYLOCK_CONTRACT_ADDRESS)} target="_blank" rel="noopener noreferrer" className="tap inline-flex items-center gap-1.5 text-cyan hover:text-ink">{shortAddr(ELYLOCK_CONTRACT_ADDRESS, 10, 8)} <Icon name="external" size={13} /></a>],
                ['Source', <a key="s" href={`${explorerAddress(ELYLOCK_CONTRACT_ADDRESS)}?tab=contract`} target="_blank" rel="noopener noreferrer" className="tap inline-flex items-center gap-1.5 text-cyan hover:text-ink">verified · full match <Icon name="external" size={13} /></a>],
                ['Network', 'Elysium · chain ID 99901'],
                ['Deployed at block', ELYLOCK_DEPLOY_BLOCK.toString()],
                ['Built with', 'Solidity 0.8.20 · OpenZeppelin 5.0.2'],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-6">
                  <dt className="text-ink-3 sm:w-48">{k}</dt>
                  <dd className="min-w-0 break-all text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Reveal>
      </div>

      <section className="mt-16" aria-labelledby="guarantees">
        <div className="label">What the code guarantees</div>
        <h2 id="guarantees" className="mt-2 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">Checked in the source, not promised</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {GUARANTEES.map(([t, b], i) => (
            <Reveal key={t} delay={i * 40}>
              <div className="card h-full p-5">
                <div className="flex items-start gap-3">
                  <Icon name="check" size={18} className="mt-0.5 shrink-0 text-teal" />
                  <div>
                    <h3 className="font-semibold">{t}</h3>
                    <p className="mt-1.5 text-sm leading-6 text-ink-2">{b}</p>
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="mt-16" aria-labelledby="limits">
        <div className="label">Read this too</div>
        <h2 id="limits" className="mt-2 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">What a lock does not do</h2>
        <ul className="mt-6 space-y-3">
          {LIMITS.map((l) => (
            <li key={l} className="card flex items-start gap-3 p-4 text-sm leading-6 text-ink-2">
              <Icon name="info" size={18} className="mt-0.5 shrink-0 text-amber" /> {l}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-16" aria-labelledby="faq">
        <div className="label">FAQ</div>
        <h2 id="faq" className="mt-2 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">Questions people ask</h2>
        <div className="card mt-6 divide-y divide-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 font-medium [&::-webkit-details-marker]:hidden">
                {q}
                <Icon name="chevron" size={16} className="shrink-0 text-ink-3 transition-transform duration-200 group-open:rotate-90" />
              </summary>
              <p className="px-5 pb-5 text-sm leading-6 text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="mt-14 flex flex-wrap gap-3">
        <Link to="/app/create" className="btn-primary px-7">Start locking</Link>
        <Link to="/app/explore" className="btn-ghost px-7">Check a lock</Link>
      </div>
    </div>
  )
}
