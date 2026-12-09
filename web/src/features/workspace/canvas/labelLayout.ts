import { createContext } from 'react'
import type { BlockFrame } from '../../../shared/api/types'

type PlaceLabel = (occupied: BlockFrame[], reveal: boolean) => BlockFrame | undefined

export function createLabelLayout() {
  const labels = new Map<string, PlaceLabel>()
  let queued = false
  function schedule() {
    if (queued) return
    queued = true
    queueMicrotask(() => {
      queued = false
      const occupied: BlockFrame[] = []
      const unplaced: PlaceLabel[] = []
      for (const [, place] of [...labels].sort(([a], [b]) => a.localeCompare(b))) {
        const box = place(occupied, false)
        if (box) occupied.push(box)
        else unplaced.push(place)
      }
      // Hover reveals only the blocked label; existing labels keep their positions.
      for (const place of unplaced) {
        const box = place(occupied, true)
        if (box) occupied.push(box)
      }
    })
  }

  return {
    schedule,
    register(id: string, place: PlaceLabel) {
      labels.set(id, place)
      schedule()
      return () => {
        labels.delete(id)
        schedule()
      }
    },
  }
}

export const LabelLayout = createContext<ReturnType<typeof createLabelLayout> | null>(null)
