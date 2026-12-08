import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Loader } from '@mantine/core'
import { ProjectIndex } from '../features/projects/ProjectIndex'
import { BrandWord } from '../shared/ui/Brand'
import { ThemeToggle } from '../shared/ui/ThemeToggle'
import { href, readRoute, type Route } from './routing'

const Workspace = lazy(() => import('../features/workspace/Workspace'))

export default function App() {
  const [route, setRoute] = useState(readRoute)

  const navigate = useCallback((next: Route) => {
    if (href(next) !== location.pathname + location.search) history.pushState(null, '', href(next))
    setRoute(next)
  }, [])

  useEffect(() => {
    const onPop = () => setRoute(readRoute())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  return <>
    {!route.project && <header className="topbar index-topbar">
      <a className="brand-lockup" href="/" onClick={event => { event.preventDefault(); navigate({ version: null }) }}>
        <BrandWord />
      </a>
      <span className="topbar-tag">Архитектурные карты</span>
      <span className="topbar-spacer" />
      <span className="topbar-note">Рабочее пространство архитектора</span>
      <ThemeToggle />
    </header>}
    {route.project
      ? <Suspense fallback={<div className="boot"><Loader aria-label="Загрузка редактора" /><span>Собираем карту…</span></div>}>
        <Workspace key={route.project} route={route} navigate={navigate} />
      </Suspense>
      : <ProjectIndex onOpen={project => navigate({ project: project.id, version: null })} />}
  </>
}
