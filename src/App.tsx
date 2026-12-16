import { Suspense, useEffect } from 'react'
import { Link, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Navbar } from './components/Navbar'
import { Footer } from './components/Footer'
import { ErrorBoundary, RouteErrorBoundary } from './components/ErrorBoundary'
import { RouteSkeleton } from './components/PageSkeletons'
import { AmbientFog } from './components/motion/AmbientFog'
import { AppShell } from './shell/AppShell'
import LandingPage from './pages/LandingPage'
import { Admin, CreateLock, Dashboard, Developers, Docs, Explore, MyLocks, ProofPage, Security, TokenPage, Tokens, Vesting, prefetchAllRoutesWhenIdle } from './routes'

function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    // Block body on purpose: browsers may return a Promise from scrollTo, which must never
    // become this effect's cleanup (that crash blanked the whole app on every navigation).
    window.scrollTo(0, 0)
    // In-page anchors (e.g. /security#faq): the lazy page mounts a moment later, so retry once.
    if (hash) {
      const t = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 450)
      return () => window.clearTimeout(t)
    }
  }, [pathname, hash])
  return null
}

/** Public pages (certificates, token pages): top bar + footer, no sidebar. */
function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main id="main" className="flex-1">
        <RouteErrorBoundary>
          <Suspense fallback={<RouteSkeleton />}>
            <PageTransition><Outlet /></PageTransition>
          </Suspense>
        </RouteErrorBoundary>
      </main>
      <Footer />
    </div>
  )
}

function NotFound() {
  return (
    <div className="container-x flex flex-col items-center py-32 text-center">
      <div className="font-mono text-7xl font-medium text-cyan">404</div>
      <p className="mt-4 text-ink-2">This page is locked away somewhere else.</p>
      <Link to="/" className="btn-primary mt-8">Back home</Link>
    </div>
  )
}

/** Fade/slide on route change (240 ms, transform+opacity only; content is never fully transparent). */
function PageTransition({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation()
  return <div key={pathname} className="page-enter">{children}</div>
}

export default function App() {
  useEffect(() => {
    prefetchAllRoutesWhenIdle()
  }, [])

  return (
    <ErrorBoundary>
      <AmbientFog />
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<PageTransition><LandingPage /></PageTransition>} />
        {/* app: left sidebar */}
        <Route element={<AppShell />}>
          <Route path="/app" element={<Dashboard />} />
          <Route path="/app/create" element={<CreateLock />} />
          <Route path="/app/my-locks" element={<MyLocks />} />
          <Route path="/app/explore" element={<Explore />} />
          <Route path="/app/tokens" element={<Tokens />} />
          <Route path="/app/vesting" element={<Vesting />} />
          <Route path="/admin" element={<Admin />} />
        </Route>
        {/* public: top bar */}
        <Route element={<PublicLayout />}>
          <Route path="/proof/:lockId" element={<ProofPage />} />
          <Route path="/proof/lock/:lockId" element={<ProofPage />} />
          <Route path="/token/:address" element={<TokenPage />} />
          <Route path="/security" element={<Security />} />
          <Route path="/developers" element={<Developers />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </ErrorBoundary>
  )
}
