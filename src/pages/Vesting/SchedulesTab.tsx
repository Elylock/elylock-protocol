import { useMemo, useState } from 'react'
import { useAccount } from 'wagmi'
import { ConnectButton } from '../../components/ConnectButton'
import { Icon } from '../../components/icons/Icon'
import { Modal } from '../../components/Modal'
import { EmptyState } from '../../components/PageHeader'
import { explorerTx } from '../../config/chain'
import { vestingReady } from '../../contract/vestingConfig'
import { useClaimVesting } from '../../hooks/vesting/useClaimVesting'
import { useRevokeVesting } from '../../hooks/vesting/useRevokeVesting'
import { useUserVestings, type VestingRecord } from '../../hooks/vesting/useUserVestings'
import { useTokenMetas } from '../../hooks/useExplorerData'
import { formatAmount } from '../../lib/format'
import { useNow } from '../../lib/useNow'
import { claimableAmount, vestedAmount } from '../../lib/vestingModel'
import { ScheduleCard, ScheduleCardSkeleton } from './ScheduleCard'

export function SchedulesTab({ onCreate }: { onCreate: () => void }) {
  const { address, isConnected } = useAccount()
  const now = useNow(30_000)
  const list = useUserVestings(address)
  const claimTx = useClaimVesting()
  const revokeTx = useRevokeVesting()
  const [claimingId, setClaimingId] = useState<bigint>()
  const [revokingId, setRevokingId] = useState<bigint>()
  const [confirming, setConfirming] = useState<VestingRecord>()

  const tokens = useMemo(() => list.schedules.map((s) => s.token), [list.schedules])
  const { metas } = useTokenMetas(tokens)
  const busy = claimTx.busy || revokeTx.busy
  const error = claimTx.error ?? revokeTx.error

  const onClaim = async (id: bigint) => {
    revokeTx.reset()
    setClaimingId(id)
    try {
      await claimTx.claim(id)
      list.refetch()
    } catch {
      /* shown above */
    } finally {
      setClaimingId(undefined)
    }
  }

  const onConfirmRevoke = async () => {
    const v = confirming
    if (!v) return
    claimTx.reset()
    setRevokingId(v.id)
    try {
      await revokeTx.revoke(v.id)
      setConfirming(undefined)
      list.refetch()
    } catch {
      /* shown in the dialog */
    } finally {
      setRevokingId(undefined)
    }
  }

  if (!isConnected) {
    return (
      <EmptyState icon={<Icon name="wallet" size={22} />} title="Connect your wallet" action={<ConnectButton size="lg" />}>
        Connect the wallet you created or receive vesting schedules with.
      </EmptyState>
    )
  }
  if (!vestingReady) {
    return (
      <EmptyState icon={<Icon name="clock" size={22} />} title="No schedules yet">
        Your vesting schedules will appear here as soon as the vesting contract is live.
      </EmptyState>
    )
  }
  if (list.isLoading) {
    return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <ScheduleCardSkeleton key={i} />)}</div>
  }
  if (list.isError) {
    return (
      <EmptyState icon={<Icon name="alert" size={22} />} title="Couldn't load your schedules" action={<button className="btn-primary" onClick={list.refetch}>Retry</button>}>
        The Elysium RPCs did not answer. Your schedules are safe on-chain.
      </EmptyState>
    )
  }
  if (list.schedules.length === 0) {
    return (
      <EmptyState icon={<Icon name="clock" size={22} />} title="No vesting schedules yet" action={<button className="btn-primary" onClick={onCreate}>Create a schedule</button>}>
        Schedules you create, or that someone creates for you, show up here.
      </EmptyState>
    )
  }

  const cm = confirming ? metas.get(confirming.token.toLowerCase()) : undefined
  const cDec = cm?.decimals ?? 0
  const fmt = (x: bigint) => (cm?.decimalsKnown ? formatAmount(x, cDec, 4) : x.toString())

  return (
    <div className="space-y-4">
      {error && !confirming && <p role="alert" className="rounded-xl border border-ember/30 bg-ember/10 px-4 py-3 text-sm text-ember">{error}</p>}
      {claimTx.txHash && claimTx.busy && (
        <a href={explorerTx(claimTx.txHash)} target="_blank" rel="noreferrer" className="block text-center font-mono text-xs text-ink-3 hover:text-cyan">view pending tx ↗</a>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.schedules.map((v) => (
          <ScheduleCard
            key={v.id.toString()}
            v={v}
            meta={metas.get(v.token.toLowerCase())}
            now={now}
            viewer={address}
            claiming={claimingId === v.id && claimTx.busy}
            revoking={revokingId === v.id && revokeTx.busy}
            busy={busy}
            onClaim={onClaim}
            onRevoke={(x) => {
              revokeTx.reset()
              setConfirming(x)
            }}
          />
        ))}
      </div>

      <Modal open={!!confirming} onClose={() => setConfirming(undefined)} title="Revoke this schedule?" tone="danger" locked={revokeTx.busy}>
        {confirming && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl border border-ember/30 bg-ember/10 p-4 text-ink-2">
              <p>
                The beneficiary <span className="text-ink">keeps what has already vested</span>
                {' '}({fmt(vestedAmount(confirming, now))} ${cm?.symbol ?? 'TOKEN'}) and can still claim it.
              </p>
              <p className="mt-2">
                The <span className="text-ink">unvested remainder</span> ({fmt(confirming.totalAmount - vestedAmount(confirming, now))} ${cm?.symbol ?? 'TOKEN'}) returns to you, the creator. Future releases stop. This cannot be undone.
              </p>
              {claimableAmount(confirming, now) > 0n && <p className="mt-2 text-ink-3">Anything vested but not yet claimed stays in the contract for the beneficiary.</p>}
            </div>
            {revokeTx.error && <p role="alert" className="rounded-xl border border-ember/30 bg-ember/10 px-4 py-3 text-ember">{revokeTx.error}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-ghost" disabled={revokeTx.busy} onClick={() => setConfirming(undefined)}>Cancel</button>
              <button className="btn-ember" disabled={revokeTx.busy} onClick={onConfirmRevoke}>
                {revokeTx.busy ? (revokeTx.phase === 'wallet' ? 'Confirm in wallet…' : 'Waiting…') : 'Revoke schedule'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
