import type { ComponentKind, ComponentStatus } from '../api/types'
import type { IconName } from './icons'

type KindMeta = { value: ComponentKind; label: string; icon: IconName; color: string }

export const componentKinds: KindMeta[] = [
  { value: 'Service', label: 'Сервис', icon: 'cube', color: '#2f6bff' },
  { value: 'Storage', label: 'Хранилище', icon: 'database', color: '#0f9f8f' },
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
