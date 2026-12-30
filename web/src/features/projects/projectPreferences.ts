export type RecentMap = { projectId: string; diagramId: string; name: string }

export function readRecentMap(): RecentMap | null {
  try {
    const value = JSON.parse(localStorage.getItem('flowvision-recent-map') ?? 'null')
    return typeof value?.projectId === 'string' && typeof value.diagramId === 'string' && typeof value.name === 'string'
      ? value : null
  } catch { return null }
}

export function rememberMap(map: RecentMap) {
  try { localStorage.setItem('flowvision-recent-map', JSON.stringify(map)) } catch { /* optional preference */ }
}

export function readFavorites(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem('flowvision-project-favorites') ?? '[]')
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
  } catch { return [] }
}

export function saveFavorites(ids: string[]) {
  try { localStorage.setItem('flowvision-project-favorites', JSON.stringify(ids)) } catch { /* optional preference */ }
}
