import { beforeEach, describe, expect, it } from 'vitest'
import { resetEdgeSides, settleDirection, settleSide } from './edgeSides'

describe('edge sides', () => {
  beforeEach(() => resetEdgeSides())

  it('chooses the axis from the first measurement', () => {
    expect(settleSide('a', 10, 200)).toBe('v')
    expect(settleSide('b', 200, 10)).toBe('h')
  })

  it('keeps the axis while the diagonal wobbles around 45°', () => {
    expect(settleSide('a', 100, 60)).toBe('h')
    // dy уже больше dx, но перевес меньше 1.35× — маршрут не переключается
    expect(settleSide('a', 100, 120)).toBe('h')
    expect(settleSide('a', 100, 80)).toBe('h')
  })

  it('switches the axis on a decisive crossing', () => {
    expect(settleSide('a', 100, 60)).toBe('h')
    expect(settleSide('a', 100, 150)).toBe('v')
    expect(settleSide('a', 150, 60)).toBe('h')
  })

  it('does not flip the direction inside the dead band', () => {
    expect(settleDirection('d', 80)).toBe(1)
    expect(settleDirection('d', -4)).toBe(1)
    expect(settleDirection('d', 0)).toBe(1)
    expect(settleDirection('d', -40)).toBe(-1)
  })

  it('forgets everything on reset', () => {
    expect(settleSide('a', 100, 60)).toBe('h')
    resetEdgeSides()
    expect(settleSide('a', 100, 60)).toBe('h')
    expect(settleDirection('d', 5)).toBe(1)
    resetEdgeSides()
    expect(settleDirection('d', 5)).toBe(1)
  })
})
