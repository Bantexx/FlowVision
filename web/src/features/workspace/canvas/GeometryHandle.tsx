import { useRef, type CSSProperties, type PointerEvent, type ReactNode, type Ref } from 'react'
import { useReactFlow } from '@xyflow/react'
import type { Point } from '../../../shared/api/types'

type Props = {
  label: string
  title?: string
  ref?: Ref<HTMLButtonElement>
  className: string
  value: Point
  preview: (value: Point | null) => void
  save: (value: Point) => void
  reset?: () => void
  activate?: () => void
  disabled?: boolean
  style?: CSSProperties
  children?: ReactNode
}

const arrows: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
}

export function GeometryHandle({ label, title = label, ref, className, value, preview, save, reset, activate, disabled, style, children }: Props) {
  const { getZoom } = useReactFlow()
  const drag = useRef<{ id: number; clientX: number; clientY: number; value: Point } | null>(null)

  function pointAt(event: PointerEvent<HTMLButtonElement>) {
    const start = drag.current
    if (!start || start.id !== event.pointerId) return
    const zoom = getZoom()
    return {
      x: start.value.x + (event.clientX - start.clientX) / zoom,
      y: start.value.y + (event.clientY - start.clientY) / zoom,
    }
  }

  function cancel() {
    if (!drag.current) return
    drag.current = null
    preview(null)
  }

  return <button ref={ref} type="button" className={className + ' geometry-handle nodrag nopan'} style={style}
    aria-label={label} aria-disabled={disabled} title={title}
    onClick={event => { event.stopPropagation(); activate?.() }}
    onDoubleClick={event => { event.stopPropagation(); if (!disabled) reset?.() }}
    onPointerDown={event => {
      if (disabled || event.button !== 0 || drag.current) return
      event.stopPropagation()
      drag.current = { id: event.pointerId, clientX: event.clientX, clientY: event.clientY, value }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event => {
      const next = pointAt(event)
      if (next) preview(next)
    }}
    onPointerUp={event => {
      const next = pointAt(event)
      if (!next) return
      const start = drag.current!.value
      drag.current = null
      if (!disabled && (next.x !== start.x || next.y !== start.y)) save(next)
      else preview(null)
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel}
    onKeyDown={event => {
      if (event.key === 'Escape' && drag.current) {
        event.stopPropagation()
        cancel()
        return
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && reset) {
        event.preventDefault()
        event.stopPropagation()
        if (!disabled) reset()
        return
      }
      const direction = arrows[event.key]
      if (!direction) return
      event.preventDefault()
      event.stopPropagation()
      const step = event.shiftKey ? 24 : 8
      if (!disabled) save({ x: value.x + direction.x * step, y: value.y + direction.y * step })
    }}>{children}</button>
}
