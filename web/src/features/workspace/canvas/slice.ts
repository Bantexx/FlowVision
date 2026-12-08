export type SliceValue = { name: string; color: string }
export type MapSlice = {
  components: ReadonlyMap<string, SliceValue>
  relationships: ReadonlyMap<string, SliceValue>
}

export const noSliceValue: SliceValue = { name: 'Без значения', color: 'var(--fv-muted)' }
