import { useEffect, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { PageHeader } from '../../components/PageHeader'
import { isVestingDeployed } from '../../config/constants'
import { setMeta } from '../../lib/meta'
import { CreateTab } from './CreateTab'
import { SchedulesTab } from './SchedulesTab'

type Tab = 'create' | 'schedules'

const TABS: { id: Tab; label: string }[] = [
  { id: 'create', label: 'Create' },
  { id: 'schedules', label: 'My Schedules' },
]

export default function Vesting() {
  const [tab, setTab] = useState<Tab>('create')

  useEffect(() => {
    setMeta({ title: 'Vesting | ElyLock', description: 'Create and manage token vesting schedules.' })
  }, [])

  return (
    <div className="container-x space-y-6 py-8 sm:py-10">
      <PageHeader kicker="ELYLOCK / VESTING" title="Vesting">
        Create and manage token vesting schedules
      </PageHeader>

      {!isVestingDeployed && (
        <div role="status" className="card flex items-start gap-4 border-amber/25 p-5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-amber/30 text-amber"><Icon name="clock" /></span>
          <div>
            <div className="font-semibold text-amber">Contract not yet deployed</div>
            <p className="mt-1 text-sm leading-6 text-ink-2">
              The vesting contract is coming soon to Elysium. Schedules can be created the moment it is deployed.
            </p>
          </div>
        </div>
      )}

      <div role="tablist" aria-label="Vesting" className="flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`vesting-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`vesting-panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`min-h-[44px] rounded-xl border px-4 text-sm transition-colors duration-150 sm:min-h-[40px] ${
              tab === t.id ? 'border-cyan bg-white/[0.05] text-ink' : 'border-line-2 text-ink-2 hover:bg-white/[0.03] hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`vesting-panel-${tab}`} aria-labelledby={`vesting-tab-${tab}`}>
        {tab === 'create' ? <CreateTab onOpenSchedules={() => setTab('schedules')} /> : <SchedulesTab onCreate={() => setTab('create')} />}
      </div>
    </div>
  )
}
