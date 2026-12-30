import { createContext, useContext, type ReactNode } from 'react'
import { Menu } from '@mantine/core'
import { Icon } from './ui/icons'
import { request } from './api/client'

export type Level = 'Read' | 'Edit' | 'Delete'
export type Grant = { projectId: string; diagramId: string | null; level: Level }
export type Account = { id: string; login: string; name: string; admin: boolean; enabled: boolean; grants: Grant[] }
export type Session = { user: Account | null; open: boolean }
export const SessionContext = createContext<Session>({ user: null, open: true })
export const DeleteContext = createContext(true)
export const useCanDelete = () => useContext(DeleteContext)
export function DeleteAction({ children }: { children: ReactNode }) {
  return useCanDelete() ? children : null
}
export const useSession = () => useContext(SessionContext)

export function levelFor(user: Account | null, projectId: string, diagramId?: string) {
  if (!user || user.admin) return 'Delete'
  return user.grants.find(g => g.projectId === projectId && (!g.diagramId || g.diagramId === diagramId))?.level
}

export function MainMenu({ children }: { children?: ReactNode }) {
  const { user } = useSession()
  return <Menu position="bottom-start" shadow="md" width={248}>
    <Menu.Target>
      <button type="button" className="dock-button main-menu" aria-label="Меню" title="Меню">
        <Icon name="menu" size={17} /><span>Меню</span>
      </button>
    </Menu.Target>
    <Menu.Dropdown className="main-menu-list">
      <Menu.Item component="a" href="/" leftSection={<Icon name="folder" />}>Проекты</Menu.Item>
      {children}
      <Menu.Divider />
      {user && <Menu.Label>{user.name} · {user.admin ? 'Администратор' : 'Пользователь'}</Menu.Label>}
      {(user?.admin || !user) && <Menu.Item component="a" href="/admin" leftSection={<Icon name="grid" />}>Администрирование</Menu.Item>}
      {user ? <Menu.Item leftSection={<Icon name="person" />} onClick={async () => {
        await request('/logout', 'POST')
        location.assign('/login')
      }}>Выйти</Menu.Item> : <Menu.Item component="a" href="/login" leftSection={<Icon name="person" />}>Вход</Menu.Item>}
    </Menu.Dropdown>
  </Menu>
}
