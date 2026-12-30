import { useState } from 'react'
import { Button, Group, Select, Text, TextInput } from '@mantine/core'
import type { Component, DiagramView, Flow } from '../../../shared/api/types'
import { Icon } from '../../../shared/ui/icons'
import { DeleteAction } from '../../../shared/access'
import type { Write } from '../types'

export function FlowInspector({ view, components, readonly, busy, write, setActiveStep }: {
  view: DiagramView
  components: Component[]
  readonly: boolean
  busy: boolean
  write: Write
  setActiveStep: (step: string | null) => void
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [stepIndex, setStepIndex] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [owner, setOwner] = useState<string | null>(null)
  const [steps, setSteps] = useState<string[]>([])
  const [next, setNext] = useState<string | null>(null)
  const flow = view.flows.find(item => item.id === selected)
  const relationships = new Map(view.relationships.map(item => [item.id, item.name]))

  function select(id: string | null) {
    setSelected(id)
    setStepIndex(null)
    setActiveStep(null)
    setEditing(false)
  }

  function edit(item?: Flow) {
    setName(item?.name ?? '')
    setOwner(item?.ownerId ?? null)
    setSteps(item?.steps ?? [])
    setNext(null)
    setEditing(true)
  }

  function reorder(index: number, direction: number) {
    const replacement = [...steps]
    const other = index + direction
    ;[replacement[index], replacement[other]] = [replacement[other], replacement[index]]
    setSteps(replacement)
  }

  return <div className="inspector-body flows">
    <p className="muted small">{view.flows.length ? 'Выберите шаг, чтобы подсветить участников на карте.'
      : readonly ? 'На этой карте ещё нет потоков.' : view.relationships.length
        ? 'Создайте поток, выбрав связи карты в нужном порядке.' : 'Чтобы создать поток, сначала соедините компоненты на карте.'}</p>

    <Select label="Поток" placeholder={view.flows.length ? 'Выберите поток' : 'Потоков пока нет'} disabled={!view.flows.length} data={view.flows.map(item => ({ value: item.id, label: item.name }))}
      value={selected} onChange={select} clearable />
    {flow && <>
      <div className="flow-meta"><span className="chip"><Icon name="cube" size={12} />{components.find(item => item.id === flow.ownerId)?.name ?? 'Проект'}</span>
        <span className="chip is-plain">{flow.steps.length} шагов</span></div>
      <ol className="steps">{flow.steps.map((id, index) => <li key={index}>
        <Button fullWidth variant={stepIndex === index ? 'filled' : 'light'} aria-pressed={stepIndex === index}
          onClick={() => { setStepIndex(index); setActiveStep(id) }}>{relationships.get(id)}</Button>
      </li>)}</ol>
      {!readonly && !editing && <Group gap="xs">
        <Button disabled={busy} size="xs" variant="default" onClick={() => edit(flow)}>Изменить поток</Button>
        <DeleteAction><Button disabled={busy} size="xs" variant="subtle" color="red" onClick={async () => {
          if (window.confirm('Удалить поток «' + flow.name + '»?') && await write('/flows/' + flow.id, 'DELETE')) select(null)
        }}>Удалить поток</Button></DeleteAction>
      </Group>}
    </>}
    {!readonly && !editing && <Button disabled={busy || !view.relationships.length} variant="light"
      leftSection={<Icon name="plus" size={15} />} onClick={() => { select(null); edit() }}>Новый поток</Button>}
    {!readonly && editing && <form className="inspector-form" onSubmit={async event => {
      event.preventDefault()
      const saved = await write<Flow>(flow ? '/flows/' + flow.id : '/flows', flow ? 'PUT' : 'POST',
        { name, diagramId: view.diagram.id, ownerId: owner, steps })
      if (saved) select(saved.id)
    }}>
      <TextInput required label="Название потока" maxLength={120} value={name} onChange={event => setName(event.currentTarget.value)} />
      <Select label="Владелец" placeholder="Проект" data={components.map(item => ({ value: item.id, label: item.name }))}
        clearable searchable value={owner} onChange={setOwner} />
      <ol className="steps">{steps.map((id, index) => <li key={index}>
        <Text size="sm">{relationships.get(id) ?? 'Связь недоступна'}</Text>
        <Group gap={4} mt={4}>
          <Button size="compact-xs" variant="light" disabled={index === 0} aria-label={'Поднять шаг ' + (index + 1)}
            onClick={() => reorder(index, -1)}>↑</Button>
          <Button size="compact-xs" variant="light" disabled={index === steps.length - 1} aria-label={'Опустить шаг ' + (index + 1)}
            onClick={() => reorder(index, 1)}>↓</Button>
          <Button size="compact-xs" variant="subtle" color="red" aria-label={'Удалить шаг ' + (index + 1)}
            onClick={() => setSteps(steps.filter((_, position) => position !== index))}>Удалить</Button>
        </Group>
      </li>)}</ol>
      <Select label="Связь для шага" data={view.relationships.map(item => ({ value: item.id, label: item.name }))}
        value={next} onChange={setNext} />
      <Button variant="light" disabled={!next} onClick={() => { if (next) setSteps([...steps, next]); setNext(null) }}>
        Добавить шаг
      </Button>
      <Group gap="xs"><Button disabled={busy || !steps.length} type="submit">Сохранить поток</Button>
        <Button variant="default" onClick={() => setEditing(false)}>Отмена</Button></Group>
    </form>}
  </div>
}
