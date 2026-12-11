import { useSyncExternalStore } from 'react'

/**
 * Hover shared by the canvas, the model tree and the map overview: pointing at an object in one
 * place highlights it in the others. Kept outside React state so a hover never rebuilds the graph.
 */
let hovered: string | null = null
const listeners = new Set<() => void>()

export function setLinkedHover(id: string | null) {
  if (hovered === id) return
  hovered = id
  for (const listener of listeners) listener()
}

export function linkedHover() {
  return hovered
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function subscribeLinked(listener: (id: string | null) => void) {
  const wrapped = () => listener(hovered)
  listeners.add(wrapped)
  return () => { listeners.delete(wrapped) }
}

/** Id of the object hovered anywhere in the workspace. */
export function useLinkedHover() {
  return useSyncExternalStore(subscribe, linkedHover, linkedHover)
}

/**
 * Наведение на связь. Живёт отдельно от наведения на карточку и не попадает в `toGraph`:
 * иначе каждый hover пересобирал бы все рёбра и подписи мигали.
 */
let hoveredEdge: string | null = null
const edgeListeners = new Set<() => void>()

export function setHoveredEdge(id: string | null) {
  if (hoveredEdge === id) return
  hoveredEdge = id
  for (const listener of edgeListeners) listener()
}

export function currentHoveredEdge() {
  return hoveredEdge
}

function subscribeEdge(listener: () => void) {
  edgeListeners.add(listener)
  return () => { edgeListeners.delete(listener) }
}

export function useHoveredEdge() {
  return useSyncExternalStore(subscribeEdge, currentHoveredEdge, currentHoveredEdge)
}
