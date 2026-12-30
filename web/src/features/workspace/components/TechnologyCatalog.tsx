import { useEffect, useState } from 'react'
import { Button, Group, Modal, Select, Stack, Text, TextInput } from '@mantine/core'
import { api } from '../../../shared/api/client'
import type { Technology, TechnologyUse, TechnologyView, Tree } from '../../../shared/api/types'
import { iconFor } from '../../../shared/ui/techIcons'
import { DeleteAction } from '../../../shared/access'
import type { Write } from '../types'

export function TechnologyCatalog({ tree, contextQuery, readonly, busy, close, write, openUsage }: {
  tree: Tree
  contextQuery: string
  readonly: boolean
  busy: boolean
  close: () => void
  write: Write
  openUsage: (use: TechnologyUse) => void
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const catalog = tree.technologies ?? []
  const technology = catalog.find(item => item.id === selected)
  const resource = '/technologies' + (technology ? '/' + technology.id : '')
  return <Modal opened onClose={close} title="Технологии проекта" closeButtonProps={{ 'aria-label': 'Закрыть каталог технологий' }}>
    <Stack gap="sm">
      <Select label="Технология" placeholder={readonly ? 'Выберите технологию' : 'Новая технология'}
        searchable clearable value={selected} data={catalog.map(item => ({ value: item.id, label: item.name }))}
        leftSection={technology ? iconFor(technology.name) : undefined}
        renderOption={({ option }) => <Group gap={8}>{iconFor(option.label)}{option.label}</Group>}
        nothingFoundMessage="Технологии не найдены"
        onChange={setSelected} />
      {!readonly && <TechnologyForm key={technology?.id ?? 'new'} item={technology} busy={busy}
        submit={async fields => {
          const saved = await write<Technology>(resource, technology ? 'PUT' : 'POST', fields)
          if (saved) setSelected(saved.id)
        }} remove={async () => {
          if (window.confirm('Удалить технологию и снять её назначения?') && await write(resource, 'DELETE')) setSelected(null)
        }} />}
      {technology && <>
        {readonly && <Text size="sm">{technology.category}</Text>}
        {technology.documentation && <a href={technology.documentation} target="_blank" rel="noreferrer">Документация</a>}
        <TechnologyUses key={tree.revision + ':' + technology.id} path={'/' + tree.id + resource + contextQuery}
          openUsage={openUsage} />
      </>}
    </Stack>
  </Modal>
}

function TechnologyUses({ path, openUsage }: { path: string; openUsage: (use: TechnologyUse) => void }) {
  const [result, setResult] = useState<TechnologyUse[] | null>()
  useEffect(() => {
    const controller = new AbortController()
    void api<TechnologyView>(path, 'GET', undefined, controller.signal)
      .then(view => { if (!controller.signal.aborted) setResult(view.uses) })
      .catch(() => { if (!controller.signal.aborted) setResult(null) })
    return () => controller.abort()
  }, [path])
  return <section className="tag-fields" aria-label="Места использования">
    <Text size="sm" fw={600}>Места использования</Text>
    {result === undefined ? <Text size="xs" role="status">Загрузка…</Text>
      : result === null ? <Text size="xs" role="alert">Не удалось загрузить места использования</Text>
      : !result.length ? <Text size="xs">Технология пока не используется</Text>
      : result.map(item => <Button key={item.kind + item.id} type="button" size="compact-sm" variant="default"
        onClick={() => openUsage(item)}>{item.kind === 'Component' ? 'Компонент' : 'Связь'} · {item.name}</Button>)}
  </section>
}

function TechnologyForm({ item, busy, submit, remove }: {
  item?: Technology
  busy: boolean
  submit: (fields: { name: string; category: string; documentation: string }) => Promise<void>
  remove: () => void
}) {
  const [fields, setFields] = useState({ name: item?.name ?? '', category: item?.category ?? '', documentation: item?.documentation ?? '' })
  return <form className="tag-fields" onSubmit={event => { event.preventDefault(); void submit(fields) }}>
    <TextInput label="Название технологии" size="xs" required maxLength={120} value={fields.name}
      onChange={event => setFields({ ...fields, name: event.currentTarget.value })} />
    <TextInput label="Категория" size="xs" required maxLength={120} value={fields.category}
      onChange={event => setFields({ ...fields, category: event.currentTarget.value })} />
    <TextInput label="Ссылка на документацию" type="url" size="xs" maxLength={2048} value={fields.documentation}
      onChange={event => setFields({ ...fields, documentation: event.currentTarget.value })} />
    <Group gap="xs">
      <Button type="submit" size="xs" disabled={busy || !fields.name.trim() || !fields.category.trim()}>
        {item ? 'Сохранить технологию' : 'Добавить технологию'}
      </Button>
      {item && <DeleteAction><Button type="button" size="xs" variant="subtle" color="red" disabled={busy} onClick={remove}>Удалить</Button></DeleteAction>}
    </Group>
  </form>
}
