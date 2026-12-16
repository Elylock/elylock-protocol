// Branded loading states shaped like each page, used as Suspense fallbacks while a route chunk loads
// (and by pages while their first RPC reads resolve). Never a blank screen.
import { useLocation } from 'react-router-dom'

const Bar = ({ className = '' }: { className?: string }) => <div className={`skeleton ${className}`} />

/** Certificate-shaped skeleton (same 3:4 aspect ratio as the real certificate). */
export function CertificateSkeleton() {
  return (
    <div className="card relative overflow-hidden rounded-3xl p-8" style={{ aspectRatio: '3 / 4' }} aria-busy="true" aria-label="Loading certificate">
      <div className="flex items-center justify-between">
        <Bar className="h-10 w-32" />
        <Bar className="h-10 w-24" />
      </div>
      <Bar className="mx-auto mt-10 h-6 w-2/3" />
      <Bar className="mx-auto mt-3 h-3 w-1/2" />
      <Bar className="mx-auto mt-16 h-4 w-40" />
      <Bar className="mx-auto mt-6 h-14 w-3/4" />
      <Bar className="mx-auto mt-4 h-6 w-32" />
      <Bar className="mx-auto mt-12 h-4 w-2/3" />
      <Bar className="mx-auto mt-4 h-7 w-1/2" />
      <div className="mt-14 grid grid-cols-2 gap-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Bar className="h-3 w-20" />
            <Bar className="h-4 w-40" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function SidePanelsSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      {[120, 96, 140].map((h, i) => (
        <div key={i} className="card space-y-3 p-5">
          <Bar className="h-3 w-24" />
          <div className="skeleton w-full" style={{ height: h }} />
          <Bar className="h-10 w-full" />
        </div>
      ))}
    </div>
  )
}

/** Full proof-page skeleton (certificate + side panels). */
export function ProofSkeleton() {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,640px)_minmax(0,1fr)] lg:gap-8">
      <CertificateSkeleton />
      <SidePanelsSkeleton />
    </div>
  )
}

function ProofPageSkeleton() {
  return (
    <div className="container-x py-8 sm:py-12">
      <Bar className="mb-6 h-3 w-36" />
      <ProofSkeleton />
    </div>
  )
}

function CreateSkeleton() {
  return (
    <div className="container-x py-8 sm:py-12" aria-busy="true" aria-label="Loading">
      <div className="mx-auto max-w-2xl">
        <Bar className="h-3 w-32" />
        <Bar className="mt-4 h-9 w-56" />
        <Bar className="mt-3 h-4 w-80 max-w-full" />
        <div className="card mt-8 divide-y divide-line">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-3 p-5 sm:p-7">
              <Bar className="h-5 w-28" />
              <Bar className="h-12" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function GridSkeleton() {
  return (
    <div className="container-x py-8 sm:py-12" aria-busy="true" aria-label="Loading">
      <Bar className="h-3 w-32" />
      <Bar className="mt-4 h-9 w-72 max-w-full" />
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card space-y-3 p-6">
            <Bar className="h-10 w-10 rounded-full" />
            <Bar className="h-5 w-32" />
            <Bar className="h-4 w-full" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Picks the skeleton matching the route being loaded. */
export function RouteSkeleton() {
  const { pathname } = useLocation()
  if (pathname.startsWith('/proof')) return <ProofPageSkeleton />
  if (pathname.startsWith('/app/create') || pathname.startsWith('/admin')) return <CreateSkeleton />
  return <GridSkeleton />
}
