import { useState } from 'react'
import { Button, ColorInput, Group, Modal, Select, Stack, TextInput } from '@mantine/core'
import type { TagGroup, TagValue, Tree } from '../../../shared/api/types'
import { DeleteAction } from '../../../shared/access'
import type { Write } from '../types'
import { SliceSwatch } from './SliceSwatch'

export function TagCatalog({ tree, busy, close, write }: { tree: Tree; busy: boolean; close: () => void; write: Write }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const groups = tree.tagGroups ?? []
  const group = groups.find(item => item.id === selected)
  const values = tree.tagValues?.filter(item => item.groupId === group?.id) ?? []
  const groupPath = '/tag-groups' + (group ? '/' + group.id : '')

  return <Modal opened onClose={close} title="Теги проекта" closeButtonProps={{ 'aria-label': 'Закрыть теги проекта' }}>
    <Stack gap="sm">
      <Select label="Группа тегов" placeholder="Новая группа" clearable value={selected}
        data={groups.map(item => ({ value: item.id, label: item.name }))}
        onChange={id => { setSelected(id); setEditing(null) }} />
      <TagForm key={group?.id ?? 'new-group'} label="Название группы" name={group?.name} busy={busy}
        submit={async name => {
          const saved = await write<TagGroup>(groupPath, group ? 'PUT' : 'POST', { name })
          if (saved) setSelected(saved.id)
          return Boolean(saved)
        }}>
        {group && <DeleteAction><Button type="button" size="xs" variant="subtle" color="red" disabled={busy} onClick={async () => {
          if (window.confirm('Удалить группу и все её назначения?') && await write(groupPath, 'DELETE')) setSelected(null)
        }}>Удалить группу</Button></DeleteAction>}
      </TagForm>
      {group && <>
        {values.map(value => <Group key={value.id} justify="space-between" wrap="wrap">
          <span><SliceSwatch value={value} />{value.name}</span>
          <Group gap={4}>
            <Button type="button" size="compact-xs" variant="subtle" onClick={() => setEditing(value.id)}
              aria-label={'Изменить значение ' + value.name}>Изменить</Button>
            <DeleteAction><Button type="button" size="compact-xs" variant="subtle" color="red" disabled={busy}
              aria-label={'Удалить значение ' + value.name}
              onClick={() => {
                if (window.confirm('Удалить значение и снять его назначения?'))
                  void write(groupPath + '/values/' + value.id, 'DELETE')
              }}>Удалить</Button></DeleteAction>
          </Group>
        </Group>)}
        <ValueForm key={group.id + ':' + (editing ?? 'new-value')} value={values.find(item => item.id === editing)}
          busy={busy} cancel={() => setEditing(null)} submit={async (name, color) => {
            const saved = await write(groupPath + '/values' + (editing ? '/' + editing : ''), editing ? 'PUT' : 'POST', { name, color })
            if (saved) setEditing(null)
            return Boolean(saved)
          }} />
      </>}
    </Stack>
  </Modal>
}

function TagForm({ label, name, busy, submit, children }: {
  label: string; name?: string; busy: boolean; submit: (name: string) => Promise<boolean>; children?: React.ReactNode
}) {
  const [draft, setDraft] = useState(name ?? '')
  return <form className="tag-fields" onSubmit={event => { event.preventDefault(); void submit(draft) }}>
    <TextInput size="xs" required maxLength={120} label={label} value={draft} onChange={event => setDraft(event.currentTarget.value)} />
    <Group gap="xs">
      <Button type="submit" size="xs" disabled={busy || !draft.trim()}>{name ? 'Сохранить группу' : 'Добавить группу'}</Button>
      {children}
    </Group>
  </form>
}

function ValueForm({ value, busy, submit, cancel }: {
  value?: TagValue; busy: boolean; submit: (name: string, color: string) => Promise<boolean>; cancel: () => void
}) {
  const [name, setName] = useState(value?.name ?? '')
  const [color, setColor] = useState(value?.color ?? '#bb3344')
  return <form className="tag-fields" onSubmit={async event => {
    event.preventDefault()
    if (await submit(name, color) && !value) setName('')
  }}>
    <TextInput label="Название значения" size="xs" required maxLength={120} value={name} onChange={event => setName(event.currentTarget.value)} />
    <ColorInput label="Цвет значения" size="xs" value={color} format="hex" onChange={setColor} />
    <Group gap="xs">
      <Button type="submit" size="xs" disabled={busy || !name.trim() || !/^#[a-f0-9]{6}$/i.test(color)}>
        {value ? 'Сохранить значение' : 'Добавить значение'}
      </Button>
      {value && <Button type="button" size="xs" variant="subtle" onClick={cancel}>Отмена</Button>}
    </Group>
  </form>
}
