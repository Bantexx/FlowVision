import { useEffect, useState } from 'react'
import { Alert, Button, Group, Modal, NativeSelect, Stack, Text, TextInput } from '@mantine/core'
import { api } from '../../../shared/api/client'
import type { ChangeProposal, MergeChoice, MergeChange, ProposalApply, ProposalPreview } from '../../../shared/api/types'

const collections: Record<string, string> = {
  Blocks: 'Блоки', Components: 'Компоненты', Diagrams: 'Карты', Placements: 'Размещения', Relationships: 'Связи',
  Visibility: 'Видимость связей', Flows: 'Потоки', BlockPlacements: 'Положения блоков', BlockSizes: 'Размеры блоков',
  RelationshipBends: 'Траектории связей', RelationshipStyles: 'Оформление связей', TagGroups: 'Группы тегов', TagValues: 'Значения тегов',
  ComponentTags: 'Теги компонентов', RelationshipTags: 'Теги связей', Technologies: 'Технологии',
  ComponentTechnologies: 'Технологии компонентов', RelationshipTechnologies: 'Технологии связей',
  CodeBindings: 'Привязки к реализации',
}
const fields: Record<string, string> = {
  Name: 'Название', Description: 'Описание', Kind: 'Тип', Status: 'Статус', Steps: 'Шаги потока',
  C4Type: 'Тип C4', ViewKind: 'Уровень карты', IsPrimary: 'Основная карта', Direction: 'Направление',
  Protocol: 'Протокол', ParentId: 'Родитель', TeamId: 'Команда', ValueId: 'Значение',
  OwnerId: 'Владелец', Color: 'Цвет', Category: 'Категория', Documentation: 'Документация', Contact: 'Контакт',
}
const actions = { Added: 'Добавлено', Updated: 'Изменено', Removed: 'Удалено' }
const describe = ({ collection, name, field }: Pick<MergeChange, 'collection' | 'name' | 'field'>) => [collections[collection] ?? collection, name,
  ...(field ? [fields[field] ?? field] : [])].join(' · ')

export function ProposalDialog({ project, revision, active, close, openProposal, applied }: {
  project: string
  revision?: number
  active?: string
  close: () => void
  openProposal: (id: string) => void
  applied: () => void
}) {
  const path = '/' + project + '/proposals'
  const [proposals, setProposals] = useState<ChangeProposal[]>()
  const [previewId, setPreviewId] = useState<string>()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void api<ChangeProposal[]>(path, 'GET', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setProposals(result) })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message) })
    return () => controller.abort()
  }, [path])

  return <Modal opened size="lg" onClose={close} title="Предложения изменений"
    closeButtonProps={{ 'aria-label': 'Закрыть предложения изменений' }}>
    <Stack gap="sm">
      {error && <Alert color="red" role="alert">{error}</Alert>}
      {revision !== undefined && <form className="tag-fields" onSubmit={async event => {
        event.preventDefault()
        setError('')
        setBusy(true)
        try {
          const proposal = await api<ChangeProposal>(path, 'POST', { name, revision })
          openProposal(proposal.id)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Не удалось создать предложение')
        } finally { setBusy(false) }
      }}>
        <TextInput label="Название предложения" size="xs" required maxLength={120} value={name}
          onChange={event => setName(event.currentTarget.value)} />
        <Button type="submit" size="xs" disabled={busy || !name.trim()}>Создать предложение</Button>
      </form>}
      {proposals?.map(item => <Group key={item.id} justify="space-between" wrap="wrap">
        <div>
          <Text size="sm" fw={600}>{item.name}</Text>
          <Text size="xs" className="muted">
            {item.status === 'Merged' ? 'Применено в ревизии ' + item.mergedRevision
              : 'Основа ' + item.baseRevision + ' · ревизия предложения ' + item.revision}
          </Text>
        </div>
        <Group gap={4}>
          <Button type="button" size="compact-xs" variant="subtle" disabled={item.id === active}
            onClick={() => openProposal(item.id)}>Открыть</Button>
          {item.status === 'Open' && <Button type="button" size="compact-xs" variant="light"
            onClick={() => setPreviewId(item.id)}>Сравнить</Button>}
        </Group>
      </Group>)}
      {!proposals?.length && !error && <Text size="xs" role="status">{proposals ? 'Предложений пока нет' : 'Загрузка…'}</Text>}
      {previewId && <Comparison key={previewId} path={path + '/' + previewId} applied={applied} />}
    </Stack>
  </Modal>
}

function Comparison({ path, applied }: { path: string; applied: () => void }) {
  const [preview, setPreview] = useState<ProposalPreview>()
  const [choices, setChoices] = useState<Record<string, MergeChoice>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [changed, setChanged] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void api<ProposalPreview>(path + '/preview', 'GET', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setPreview(result) })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message) })
    return () => controller.abort()
  }, [path])
  if (!preview) return error ? <Alert color="red" role="alert">{error}</Alert> : <Text size="xs" role="status">Сравнение…</Text>

  return <section className="tag-fields" aria-label="Сравнение предложения">
    <Text fw={600}>Сравнение</Text>
    <Text size="xs" className="muted">Черновик {preview.draftRevision} · предложение {preview.proposalRevision}</Text>
    {changed && <Alert color="blue" role="status">Ревизия изменилась. Проверьте обновлённое сравнение.</Alert>}
    {error && <Alert color="red" role="alert">{error}</Alert>}
    {preview.problem && <Alert color="red" role="alert">{preview.problem}</Alert>}
    <Text size="sm">Изменения · {preview.changes.length}</Text>
    {preview.changes.length > 0 && <ul className="proposal-changes">
      {preview.changes.map(item => <li key={item.collection + ':' + item.objectKey + ':' + item.field}>
        <details>
          <summary>{actions[item.action]} · {describe(item)}</summary>
          <dl>
            <dt>Черновик</dt><dd>{show(item.current)}</dd>
            <dt>Предложение</dt><dd>{show(item.proposal)}</dd>
          </dl>
        </details>
      </li>)}
    </ul>}
    {preview.conflicts.map(conflict => <fieldset key={conflict.key} className="merge-conflict">
      <legend>{describe(conflict)}</legend>
      <dl>
        <dt>Основа</dt><dd>{show(conflict.base)}</dd>
        <dt>Черновик</dt><dd>{show(conflict.current)}</dd>
        <dt>Предложение</dt><dd>{show(conflict.proposal)}</dd>
      </dl>
      <NativeSelect label="Решение конфликта" size="xs" value={choices[conflict.key] ?? ''} disabled={busy}
        data={[{ value: '', label: 'Выберите вариант' }, { value: 'Current', label: 'Черновик' }, { value: 'Proposal', label: 'Предложение' }]}
        onChange={event => {
          const selected = event.currentTarget.value
          setChoices(previous => {
            const next = { ...previous }
            if (selected === 'Current' || selected === 'Proposal') next[conflict.key] = selected
            else delete next[conflict.key]
            return next
          })
        }} />
    </fieldset>)}
    <Button type="button" size="xs" disabled={busy || (!preview.conflicts.length && Boolean(preview.problem)) ||
      preview.conflicts.some(conflict => !choices[conflict.key])}
      onClick={async () => {
        setBusy(true)
        setError('')
        try {
          const result = await api<ProposalApply>(path + '/apply', 'POST', {
            draftRevision: preview.draftRevision, proposalRevision: preview.proposalRevision, resolutions: choices,
          })
          if (result.merge) applied()
          else if (result.preview) {
            const revisionsChanged = result.preview.draftRevision !== preview.draftRevision ||
              result.preview.proposalRevision !== preview.proposalRevision
            setPreview(result.preview)
            setChanged(revisionsChanged)
            if (revisionsChanged) setChoices({})
          }
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Не удалось применить предложение')
        } finally { setBusy(false) }
      }}>Применить предложение</Button>
  </section>
}

function show(value: unknown) {
  if (value === null || value === undefined) return '—'
  return typeof value === 'string' ? value : JSON.stringify(value)
}
