import type { SliceValue } from '../canvas/slice'

export function SliceSwatch({ value }: { value: SliceValue }) {
  return <span className="slice-swatch" role="img" aria-label={value.name}
    title={value.name} style={{ backgroundColor: value.color }} />
}
