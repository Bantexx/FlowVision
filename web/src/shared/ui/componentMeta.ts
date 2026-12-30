import type { Component, ComponentKind, ComponentStatus } from '../api/types'
import type { IconName } from './icons'
import { c4TypeLabel } from './c4Meta'

type KindMeta = { value: ComponentKind; label: string; icon: IconName; color: string }

export const componentKinds: KindMeta[] = [
  { value: 'Service', label: 'Сервис', icon: 'server', color: '#5986d3' },
  { value: 'Storage', label: 'Хранилище', icon: 'database', color: '#278984' },
  { value: 'Queue', label: 'Очередь', icon: 'flow', color: '#d97706' },
  { value: 'Gateway', label: 'Шлюз', icon: 'branch', color: '#7c5cff' },
  { value: 'Interface', label: 'Интерфейс', icon: 'monitor', color: '#0ea5e9' },
  { value: 'External', label: 'Внешняя система', icon: 'globe', color: '#64748b' },
  { value: 'Module', label: 'Модуль', icon: 'layers', color: '#16a34a' },
]

type StatusMeta = { value: ComponentStatus; label: string; short: string }

export const componentStatuses: StatusMeta[] = [
  { value: 'Active', label: 'Активный', short: 'активен' },
  { value: 'Deprecated', label: 'Устаревший', short: 'устарел' },
  { value: 'Planned', label: 'Будущая фича', short: 'план' },
  { value: 'Removed', label: 'Удалён', short: 'удалён' },
]

export const kindMeta = (kind: ComponentKind | undefined): KindMeta =>
  componentKinds.find(item => item.value === kind) ?? componentKinds[0]

export const statusMeta = (status: ComponentStatus | undefined): StatusMeta =>
  componentStatuses.find(item => item.value === status) ?? componentStatuses[0]

export function componentVisual({ c4Type, kind }: Pick<Component, 'c4Type' | 'kind'>) {
  const role = kindMeta(kind)
  if (!c4Type) return role
  const label = c4TypeLabel[c4Type]
  switch (c4Type) {
    case 'Person': return { ...role, label, icon: 'person' as const, color: '#8b72bc' }
    case 'System': return { ...role, label, icon: 'grid' as const, color: '#7661ba' }
    case 'DataStore': return { ...kindMeta('Storage'), label }
    case 'Application': return { ...role, label, icon: 'application' as const, color: '#457ad1' }
    case 'Component': return { ...role, label }
  }
}
