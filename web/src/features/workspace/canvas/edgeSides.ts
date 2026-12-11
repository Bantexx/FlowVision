/**
 * Выбор стороны карточки для ортогональной связи.
 *
 * Сторона запоминается на связь и меняется только при явном перевесе по оси (1.35×) и со
 * мёртвой зоной 12 px по знаку. Без этого перетаскиваемая карточка заставляет линию
 * «прыгать» между маршрутами каждый раз, когда пересекается диагональ между концами.
 */
const sides = new Map<string, 'v' | 'h'>()
const directions = new Map<string, 1 | -1>()

/** Ось крепления: вертикальная или горизонтальная. */
export function settleSide(id: string, dx: number, dy: number): 'v' | 'h' {
  const horizontal = Math.abs(dx)
  const vertical = Math.abs(dy)
  const previous = sides.get(id)
  const ratio = vertical / (horizontal || 1)
  let axis: 'v' | 'h' = previous ?? (ratio >= 1 ? 'v' : 'h')
  if (previous === 'v' && ratio < 1 / 1.35) axis = 'h'
  else if (previous === 'h' && ratio > 1.35) axis = 'v'
  sides.set(id, axis)
  return axis
}

/** Знак направления: связь не переворачивается, пока смещение меньше мёртвой зоны. */
export function settleDirection(id: string, delta: number): 1 | -1 {
  const previous = directions.get(id) ?? (delta < 0 ? -1 : 1)
  const next: 1 | -1 = delta < 0 ? -1 : 1
  if (next !== previous && Math.abs(delta) > 12) {
    directions.set(id, next)
    return next
  }
  directions.set(id, previous)
  return previous
}

/** Сбросить запомненные стороны — вызывается при смене карты. */
export function resetEdgeSides() {
  sides.clear()
  directions.clear()
}
