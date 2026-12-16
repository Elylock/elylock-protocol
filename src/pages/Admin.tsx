import { useEffect, useState } from 'react'
import { getAddress, isAddress, type Hash } from 'viem'
import { useAccount, useConfig, useWriteContract } from 'wagmi'
import { waitForTransactionReceipt } from 'wagmi/actions'
import { useQueryClient } from '@tanstack/react-query'
import { ConnectButton } from '../components/ConnectButton'
import { Icon } from '../components/icons/Icon'
import { Modal } from '../components/Modal'
import { useContractConfig } from '../hooks/useContractConfig'
import { readableError } from '../hooks/useLock'
import { elysium, explorerAddress, explorerTx } from '../config/chain'
import { ELYLOCK_ABI, ELYLOCK_CONTRACT_ADDRESS, ZERO_ADDRESS } from '../contract/config'
import {
  ADMIN_FEE_MAX_HYPE,
  ADMIN_FEE_MIN_HYPE,
  ADMIN_FEE_PRESETS_HYPE,
  ADMIN_FEE_STEP_WEI,
  formatHype,
  parseFeeInput,
} from '../lib/fee'
import { setMeta } from '../lib/meta'

type Phase = 'idle' | 'wallet' | 'pending' | 'done' | 'error'

/** One owner transaction with pending / success / error state; refreshes every contract read on success. */
function useOwnerTx() {
  const config = useConfig()
  const queryClient = useQueryClient()
  const { writeContractAsync } = useWriteContract()
  const [phase, setPhase] = useState<Phase>('idle')
  const [hash, setHash] = useState<Hash>()
  const [error, setError] = useState<string>()

  const send = async (fn: 'setLockFee' | 'setFeeRecipient', arg: bigint | `0x${string}`) => {
    setError(undefined)
    setHash(undefined)
    setPhase('wallet')
    try {
      const h = await writeContractAsync({
        address: ELYLOCK_CONTRACT_ADDRESS,
        abi: ELYLOCK_ABI,
        functionName: fn,
        args: [arg] as never,
        chainId: elysium.id,
      })
      setHash(h)
      setPhase('pending')
      const r = await waitForTransactionReceipt(config, { hash: h, chainId: elysium.id })
      if (r.status !== 'success') throw new Error('Transaction reverted on-chain.')
      // Every fee/recipient display (landing, dashboard, create, burn) re-reads the contract now.
      await queryClient.invalidateQueries()
      setPhase('done')
    } catch (e) {
      setError(readableError(e))
      setPhase('error')
    }
  }
  const reset = () => {
    setPhase('idle')
    setError(undefined)
    setHash(undefined)
  }
  return { send, reset, phase, hash, error, busy: phase === 'wallet' || phase === 'pending' }
}

export default function Admin() {
  const { address, isConnected } = useAccount()
  const cfg = useContractConfig()

  useEffect(() => {
    setMeta({ title: 'Admin | ELYLOCK' })
  }, [])

  return (
    <div className="container-x py-10 sm:py-14">
      <div className="mx-auto max-w-2xl">
        <div className="label">ELYLOCK / ADMIN</div>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Owner settings<span className="font-display text-gradient">.</span>
        </h1>
        <p className="mt-2 text-ink-2">
          Change the lock fee and where fees go. The owner can never touch anyone's locked tokens.
        </p>

        <ContractInfo cfg={cfg} />

        {!isConnected ? (
          <div className="card mt-6 flex flex-col items-center gap-4 p-10 text-center">
            <Icon name="wallet" size={32} className="mx-auto text-ink-2" />
            <h2 className="text-lg font-semibold">Connect the owner wallet</h2>
            <p className="max-w-sm text-sm text-ink-2">Only the contract owner can change settings.</p>
            <ConnectButton size="lg" />
          </div>
        ) : cfg.isLoading ? (
          <div className="card mt-6 space-y-3 p-8" aria-busy="true">
            <div className="skeleton h-6 w-48" />
            <div className="skeleton h-12 rounded-xl" />
          </div>
        ) : !cfg.isOwner ? (
          <div className="card mt-6 p-10 text-center">
            <Icon name="alert" size={32} className="mx-auto text-amber" />
            <h2 className="mt-3 text-lg font-semibold">This page is for the contract owner</h2>
            <p className="mt-2 text-sm text-ink-2">
              Connected: <span className="font-mono">{address}</span>
            </p>
          </div>
        ) : (
          <>
            <FeeEditor current={cfg.lockFee} maxFee={cfg.maxFee} />
            <RecipientEditor current={cfg.feeRecipient} />
          </>
        )}
      </div>
    </div>
  )
}

function ContractInfo({ cfg }: { cfg: ReturnType<typeof useContractConfig> }) {
  const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <dt className="text-ink-3">{k}</dt>
      <dd className="break-all text-ink-2 sm:text-right">{children}</dd>
    </div>
  )
  const addr = (a?: string) =>
    a ? (
      <a href={explorerAddress(a)} target="_blank" rel="noreferrer" className="font-mono text-xs hover:text-cyan">
        {a} ↗
      </a>
    ) : (
      <span className="skeleton inline-block h-4 w-48 align-middle" />
    )
  return (
    <dl className="card mt-8 divide-y divide-line px-5 text-sm sm:px-7">
      <Row k="Current lock fee">
        {cfg.lockFee !== undefined ? <span className="text-lg font-semibold text-cyan">{formatHype(cfg.lockFee)} HYPE</span> : <span className="skeleton inline-block h-5 w-24" />}
      </Row>
      <Row k="Fee recipient">{addr(cfg.feeRecipient)}</Row>
      <Row k="Owner">{addr(cfg.owner)}</Row>
      <Row k="Contract">{addr(ELYLOCK_CONTRACT_ADDRESS)}</Row>
      <Row k="Contract fee cap (MAX_FEE)">{cfg.maxFee !== undefined ? `${formatHype(cfg.maxFee)} HYPE` : '…'}</Row>
    </dl>
  )
}

function FeeEditor({ current, maxFee }: { current?: bigint; maxFee?: bigint }) {
  const tx = useOwnerTx()
  const [value, setValue] = useState(current !== undefined ? formatHype(current) : ADMIN_FEE_MIN_HYPE)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    if (current !== undefined && tx.phase === 'idle') setValue(formatHype(current))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current])

  const parsed = parseFeeInput(value)
  const overContract = parsed.wei !== undefined && maxFee !== undefined && parsed.wei > maxFee
  const unchanged = parsed.wei !== undefined && current !== undefined && parsed.wei === current
  const canSubmit = parsed.wei !== undefined && !overContract && !unchanged && !tx.busy

  // Slider works in 0.001-HYPE steps (integers) to avoid float rounding.
  const steps = Number(BigInt(parseFeeInput(ADMIN_FEE_MAX_HYPE).wei ?? 0n) / ADMIN_FEE_STEP_WEI)
  const sliderPos = parsed.wei !== undefined ? Math.min(steps, Math.max(1, Number(parsed.wei / ADMIN_FEE_STEP_WEI))) : 1

  return (
    <section className="card mt-6 p-5 sm:p-7">
      <h2 className="text-lg font-semibold">Lock fee</h2>
      <p className="mt-1 text-sm text-ink-2">
        Charged in HYPE on every new lock or burn.
      </p>

      <div className="mt-5 flex items-center gap-3">
        <input
          className="input max-w-[11rem] text-lg"
          inputMode="decimal"
          aria-label="New lock fee in HYPE"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(',', '.'))}
          disabled={tx.busy}
        />
        <span className="font-mono text-ink-2">HYPE</span>
      </div>
      <input
        type="range"
        className="mt-4 w-full accent-[#5FB8AE]"
        aria-label="Lock fee slider"
        min={1}
        max={steps}
        step={1}
        value={sliderPos}
        onChange={(e) => setValue(formatHype(BigInt(e.target.value) * ADMIN_FEE_STEP_WEI))}
        disabled={tx.busy}
      />
      <div className="flex justify-between font-mono text-[10px] text-ink-3">
        <span>{ADMIN_FEE_MIN_HYPE}</span>
        <span>{ADMIN_FEE_MAX_HYPE} HYPE</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {ADMIN_FEE_PRESETS_HYPE.map((p) => (
          <button
            key={p}
            className={`rounded-full border px-3.5 py-1.5 font-mono text-xs transition ${value === p ? 'border-cyan/60 bg-cyan/10 text-cyan' : 'border-line-2 text-ink-2 hover:text-ink'}`}
            onClick={() => setValue(p)}
            disabled={tx.busy}
          >
            {p}
          </button>
        ))}
      </div>

      <p className={`mt-4 text-sm ${parsed.error || overContract ? 'text-ember' : 'text-ink-2'}`}>
        {parsed.error ??
          (overContract ? 'Above the contract cap.' : unchanged ? 'This is already the current fee.' : `New fee: ${formatHype(parsed.wei!)} HYPE per lock`)}
      </p>

      <button className="btn-primary mt-4 w-full py-3" disabled={!canSubmit} onClick={() => setConfirm(true)}>
        Update fee…
      </button>
      <TxStatus tx={tx} success="Lock fee updated. Every page now shows the new fee." />

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirm fee change">
        <p className="text-sm text-ink-2">
          Change lock fee from <b className="text-ink">{current !== undefined ? formatHype(current) : '…'} HYPE</b> to{' '}
          <b className="text-cyan">{parsed.wei !== undefined ? formatHype(parsed.wei) : '…'} HYPE</b>?
        </p>
        <p className="mt-2 text-xs text-ink-3">Applies to new locks only. Existing locks are not affected.</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button className="btn-ghost" onClick={() => setConfirm(false)}>Cancel</button>
          <button
            className="btn-primary"
            onClick={() => {
              setConfirm(false)
              if (parsed.wei !== undefined) void tx.send('setLockFee', parsed.wei)
            }}
          >
            Change fee
          </button>
        </div>
      </Modal>
    </section>
  )
}

function RecipientEditor({ current }: { current?: `0x${string}` }) {
  const tx = useOwnerTx()
  const [input, setInput] = useState('')
  const [confirm, setConfirm] = useState(false)
  const t = input.trim()
  // strict: a mixed-case address must have a valid EIP-55 checksum (catches typos).
  const valid = isAddress(t, { strict: true }) && t.toLowerCase() !== ZERO_ADDRESS
  const checksummed = valid ? getAddress(t) : undefined
  const same = !!checksummed && !!current && checksummed.toLowerCase() === current.toLowerCase()

  return (
    <details className="card mt-6 p-5 sm:p-7">
      <summary className="cursor-pointer select-none font-semibold">Advanced: change fee recipient</summary>
      <p className="mt-3 text-sm text-ink-2">Where lock fees are sent. Double-check the address: fees sent to a wrong address cannot be recovered.</p>
      <input
        className="input mt-4 font-mono text-sm"
        placeholder="0x… recipient address"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        spellCheck={false}
        autoComplete="off"
        disabled={tx.busy}
      />
      {t && !valid && <p className="mt-2 text-sm text-ember">Not a valid address (check the checksum / length).</p>}
      {checksummed && (
        <div className="mt-4 rounded-xl border border-line-2 bg-black/30 p-4 text-center">
          <div className="label">Verify visually</div>
          <div className="mt-2 font-mono text-2xl tracking-wider text-ink">
            {checksummed.slice(0, 6)}
            <span className="text-ink-3">…</span>
            {checksummed.slice(-4)}
          </div>
          <div className="mt-1 break-all font-mono text-[11px] text-ink-3">{checksummed}</div>
        </div>
      )}
      <button className="btn-ghost mt-4 w-full py-3" disabled={!valid || same || tx.busy} onClick={() => setConfirm(true)}>
        {same ? 'Already the fee recipient' : 'Change recipient…'}
      </button>
      <TxStatus tx={tx} success="Fee recipient updated." />

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirm new fee recipient">
        <p className="text-sm text-ink-2">Send all future lock fees to:</p>
        <div className="mt-3 rounded-xl border border-cyan/30 bg-cyan/5 p-4 text-center font-mono">
          <div className="text-2xl">
            {checksummed?.slice(0, 6)}…{checksummed?.slice(-4)}
          </div>
          <div className="mt-1 break-all text-[11px] text-ink-3">{checksummed}</div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button className="btn-ghost" onClick={() => setConfirm(false)}>Cancel</button>
          <button
            className="btn-primary"
            onClick={() => {
              setConfirm(false)
              if (checksummed) void tx.send('setFeeRecipient', checksummed)
            }}
          >
            Confirm
          </button>
        </div>
      </Modal>
    </details>
  )
}

function TxStatus({ tx, success }: { tx: ReturnType<typeof useOwnerTx>; success: string }) {
  if (tx.phase === 'idle') return null
  return (
    <div
      role="status"
      className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
        tx.phase === 'error' ? 'border-ember/30 bg-ember/10 text-ember' : tx.phase === 'done' ? 'border-mint/30 bg-mint/10 text-mint' : 'border-line-2 text-ink-2'
      }`}
    >
      {tx.phase === 'wallet' && 'Confirm in your wallet…'}
      {tx.phase === 'pending' && 'Waiting for confirmation on Elysium…'}
      {tx.phase === 'done' && `✓ ${success}`}
      {tx.phase === 'error' && tx.error}
      {tx.hash && (
        <a href={explorerTx(tx.hash)} target="_blank" rel="noreferrer" className="ml-2 font-mono text-xs underline">
          view tx ↗
        </a>
      )}
    </div>
  )
}
