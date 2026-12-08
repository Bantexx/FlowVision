import type { FormEvent } from 'react'
import { Button, Group, NativeSelect, TextInput } from '@mantine/core'
import { Icon } from '../../../shared/ui/icons'

export type Creating = 'map' | 'component' | 'publish' | 'block' | 'existing' | 'namedMap' | null

export function CreationCard({ creating, editing, name, setName, busy, submit, cancel, options, option, setOption }: {
  creating: Exclude<Creating, null>
  editing?: boolean
  options?: { value: string; label: string; disabled?: boolean }[]
  option?: string
  setOption?: (value: string) => void
  name: string
  setName: (value: string) => void
  busy: boolean
  submit: (event: FormEvent) => void
  cancel: () => void
}) {
  const title = creating === 'existing' ? 'Показать существующий объект'
    : creating === 'map' || creating === 'namedMap' ? 'Новая карта'
    : creating === 'component' ? 'Новый компонент'
      : creating === 'block' ? (editing ? 'Изменить блок' : 'Новый блок')
        : 'Публикация'
  const label = creating === 'publish' ? 'Название версии' : creating === 'block' ? 'Название блока' : 'Название'
  const action = creating === 'existing' ? 'Показать на карте' : creating === 'publish' ? 'Сохранить версию' : creating === 'block' ? 'Сохранить' : 'Создать'
  return <form onSubmit={submit} className="creation glass-inline">
    <div className="block-head">
      <h3><Icon name={creating === 'publish' ? 'publish' : creating === 'map' ? 'map' : creating === 'block' ? 'grid' : 'cube'} size={14} /> {title}</h3>
      <button type="button" className="icon-button is-small" onClick={cancel} aria-label="Отменить создание">
        <Icon name="close" size={14} />
      </button>
    </div>
    {options && <NativeSelect autoFocus required label={creating === 'existing' ? 'Объект модели' : 'Тип C4'}
      value={option ?? ''} data={options} onChange={event => setOption?.(event.currentTarget.value)} />}
    {creating !== 'existing' && <TextInput autoFocus={!options} label={label} value={name}
      onChange={event => setName(event.currentTarget.value)} maxLength={120} required />}
    <Group gap="xs">
      <Button type="submit" loading={busy} size="xs">{action}</Button>
      <Button variant="default" size="xs" onClick={cancel}>Отмена</Button>
    </Group>
  </form>
}
