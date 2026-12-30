import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Loader } from '@mantine/core'
import { ProjectIndex } from '../features/projects/ProjectIndex'
import { SignIn } from '../features/projects/SignIn'
import { BrandMark, BrandWord } from '../shared/ui/Brand'
import { ThemeToggle } from '../shared/ui/ThemeToggle'
import { href, readRoute, type Route } from './routing'
import { ApiError, request } from '../shared/api/client'
import { MainMenu, SessionContext, type Session } from '../shared/access'

const Admin = lazy(() => import('../features/admin/Admin'))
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

  const [session, setSession] = useState<Session | null>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    request<Session>('/session').then(setSession).catch(error => {
      if (error instanceof ApiError && error.code === '401') setSession(null)
      else setFailed(true)
    })
  }, [])
  const path = location.pathname.replace(/\/$/, '')
  if (failed) return <div className="boot">Сервер недоступен. <button onClick={() => location.reload()}>Повторить</button></div>
  if (session === undefined) return <div className="boot"><Loader /></div>
  if (!session || path === '/login' && session.open) return <SignIn local={!session} />
  const admin = path === '/admin'
  return <SessionContext.Provider value={session}>
    {!route.project && <header className="topbar index-topbar">
      <a className="brand-lockup" href="/" onClick={event => { event.preventDefault(); navigate({ version: null }) }}>
        <BrandMark size={28} /><BrandWord />
      </a>
      <span className="topbar-spacer" />
      <MainMenu />
      <ThemeToggle />
    </header>}
    {admin ? session.user && !session.user.admin
      ? <main className="boot">Доступ только для администраторов. <a href="/">К проектам</a></main>
      : <Suspense fallback={<Loader />}><Admin /></Suspense>
      : route.project ? <Suspense fallback={<div className="boot"><Loader aria-label="Загрузка редактора" /><span>Собираем карту…</span></div>}>
        <Workspace key={route.project} route={route} navigate={navigate} />
      </Suspense>
      : <ProjectIndex onOpen={(project, diagram) => navigate({ project: project.id, diagram, version: null })} />}
  </SessionContext.Provider>
}
