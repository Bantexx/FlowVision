import type { C4Type, C4ViewKind, Component } from '../api/types'

export const c4TypeLabel: Record<C4Type, string> = {
  Person: 'Человек', System: 'Система', Application: 'Приложение',
  DataStore: 'Хранилище', Component: 'Компонент',
}

export const c4ViewLabel: Record<C4ViewKind, string> = {
  Landscape: 'Ландшафт', SystemContext: 'Контекст системы · L1', Containers: 'Контейнеры системы · L2',
  Components: 'Компоненты контейнера · L3', ComponentDetail: 'Детализация компонента',
}

export function componentPath(component: Component, components: Component[]) {
  const names = [component.name]
  for (let parentId = component.parentId; parentId;) {
    const parent = components.find(item => item.id === parentId)
    if (!parent) break
    names.unshift(parent.name)
    parentId = parent.parentId
  }
  return names.join(' / ')
}
