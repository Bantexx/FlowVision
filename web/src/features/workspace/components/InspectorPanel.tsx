import { useState, type FormEvent, type ReactNode } from 'react'
import { Button, Menu, Select, Text } from '@mantine/core'
import type { Block, Component, Diagram, DiagramView, Placement, Relationship, Tree, Version } from '../../../shared/api/types'
import { c4TypeLabel } from '../../../shared/ui/c4Meta'
import { kindMeta, statusMeta } from '../../../shared/ui/componentMeta'
import { CompactComponentSummary, c4Level } from './CompactComponentSummary'
import { Icon } from '../../../shared/ui/icons'
import type { Write } from '../types'
import { ComponentInspector } from './ComponentInspector'
import { CreationCard, type Creating } from './CreationCard'
import { DependencyInspector } from './DependencyInspector'
import { FlowInspector } from './FlowInspector'
import { HistoryPanel } from './HistoryPanel'
import { MapOverview } from './MapOverview'
import { RelationshipInspector } from './RelationshipInspector'
import { RelationshipProfile } from './RelationshipProfile'
import { ActualityInspector } from './ActualityInspector'

type Props = {
  project: string
  tree: Tree
  blocks: Block[]
  view: DiagramView | null
  versions: Version[]
  relationships: Relationship[]
  version: string | null
  proposal?: string
  contextQuery: string
  selected: string | null
  component?: Component
  scope?: Component
  detail?: Diagram
  placement?: Placement
  tab: string | null
  setTab: (tab: string | null) => void
  creating: Creating
  editingBlock: boolean
  createOptions?: { value: string; label: string; disabled?: boolean }[]
  createOption?: string
  setCreateOption: (value: string) => void
  name: string
  setName: (value: string) => void
  begin: (action: Exclude<Creating, null>) => void
  cancelCreate: () => void
  create: (event: FormEvent) => void
  busy: boolean
  readonly: boolean
  onEditBlock: (block: Block) => void
  onDeleteBlock: (block: Block) => void
  onDeleteComponent?: (component: Component) => void
  mapDisplay?: ReactNode
  write: Write
  position: (id: string, point: { x: number; y: number }) => Promise<boolean>
  openMap: (id?: string, version?: string | null) => void
  openDependencyMap: (mapId: string, id: string) => void
  focusedRelationship?: Relationship
  selectRelationship: (id: string) => void
  clearFocusedRelationship: () => void
  select: (id: string) => void
  setActiveStep: (step: string | null) => void
  onClose: () => void
}

export function InspectorPanel(props: Props) {
  const { view, component, scope, detail, placement, version, readonly, tab, setTab, creating, onClose } = props
  const block = props.blocks.find(item => item.id === props.selected)
  const dependencyTarget = block ?? component
  const dependencies = dependencyTarget && <DependencyInspector key={dependencyTarget.id}
    project={props.project} revision={props.tree.revision} id={dependencyTarget.id} kind={block ? 'block' : 'component'} contextQuery={props.contextQuery}
    onSelect={props.select} onOpenMap={props.openDependencyMap} />
  const diagramPath = view ? '/diagrams/' + view.diagram.id : ''
  const openDetail = component && component.c4Type !== 'Person' && !readonly
    ? detail ? () => props.openMap(detail.id) : async () => {
        const map = await props.write<Diagram>('/components/' + component.id + '/detail', 'POST')
        if (map) props.openMap(map.id)
      }
    : detail ? () => props.openMap(detail.id) : undefined

  const kind = component && kindMeta(component.kind)
  const showComponentHeader = component && kind && tab === 'component'
  return <aside className="panel inspector" aria-label="Инспектор">
    <div className="inspector-shell">
      <header className="inspector-bar">
        <span className="inspector-glyph" style={{ color: showComponentHeader ? kind.color : undefined }}>
          <Icon name={block ? 'grid' : kind?.icon ?? 'map'} size={18} />
        </span>
        <div className="inspector-heading">
          <h2 className="inspector-context">{block?.name ?? component?.name ?? view?.diagram.name ?? 'Проект'}</h2>
          {showComponentHeader && <div className="inspector-subtitle">
            {component.c4Type ? c4TypeLabel[component.c4Type] : kind.label} · {statusMeta(component.status).short} · {c4Level(component.c4Type)}
          </div>}
        </div>
        <Menu position="bottom-end" shadow="md">
          <Menu.Target><button type="button" className="icon-button is-small" aria-label="Разделы инспектора">
            <Icon name="chevron-down" size={14} />
          </button></Menu.Target>
          <Menu.Dropdown>
            {[['component', block || component ? 'Детали' : 'Обзор'], ['relationships', 'Связи'],
              ['flows', 'Потоки'], ['history', 'История']].map(([value, label]) =>
              <Menu.Item key={value} leftSection={tab === value ? <Icon name="check" size={13} /> : undefined}
                onClick={() => { setTab(value); if (creating) props.cancelCreate() }}>{label}</Menu.Item>)}
          </Menu.Dropdown>
        </Menu>
        <button type="button" className="icon-button is-small" onClick={onClose} aria-label="Закрыть инспектор">
          <Icon name="close" size={15} />
        </button>
      </header>

      {creating && <CreationCard creating={creating} editing={props.editingBlock} name={props.name} setName={props.setName} busy={props.busy}
        submit={props.create} cancel={props.cancelCreate} options={props.createOptions} option={props.createOption}
        setOption={props.setCreateOption} />}

      <div className="inspector-sections">

        <div className="inspector-section" hidden={tab !== 'component'}>
          {block ? <BlockDetails key={block.id} block={block} props={props} dependencies={dependencies} /> : component
            ? <ComponentInspector key={component.id} component={component} components={props.tree.components} blocks={props.blocks}
              disabled={props.busy} readonly={readonly} placement={placement} diagram={view?.diagram.id}
              compactSummary={<CompactComponentSummary key={component.id} component={component} tree={props.tree}
                view={view} relationships={props.relationships} contextQuery={props.contextQuery}
                readonly={readonly} busy={props.busy} write={props.write} onSelect={props.select}
                onRelationship={props.selectRelationship} />}
              hasDetail={Boolean(detail)}
              onSelect={props.select} write={props.write} openDetail={openDetail}
              onDelete={component.c4Type && props.onDeleteComponent ? () => props.onDeleteComponent?.(component) : undefined}
              canShow={!view?.actions || Boolean(placement) || view.actions.show.some(item => item.componentId === component.id && !item.restriction)}
              openContext={component.c4Type === 'System' ? async () => {
                const context = props.tree.diagrams.find(map => map.scopeId === component.id && map.viewKind === 'SystemContext' && map.isPrimary)
                if (context) props.openMap(context.id)
                else if (!readonly) {
                  const map = await props.write<Diagram>('/components/' + component.id + '/context', 'POST')
                  if (map) props.openMap(map.id)
                }
              } : undefined} projectDetails={<>
                {dependencies}
                <ActualityInspector project={props.project} componentId={component.id} revision={props.tree.revision}
                  contextQuery={props.contextQuery} readonly={readonly} proposal={props.proposal} busy={props.busy} write={props.write} />
              </>}
              position={point => props.position(component.id, point)} />
            : view
              ? <MapOverview view={view} tree={props.tree} scopeName={view.diagram.scopeId ? scope?.name : undefined}
                onSelect={props.select} onOpenFlows={() => setTab('flows')} display={props.mapDisplay} />
              : <div className="empty-note">
                <span className="empty-note-icon"><Icon name="map" size={20} /></span>
                <p className="muted small">Откройте карту, чтобы увидеть состав и детали компонентов.</p>
              </div>}
        </div>

        <div className="inspector-section" hidden={tab !== 'relationships'}>
          {props.focusedRelationship && <RelationshipProfile key={props.focusedRelationship.id}
            item={props.focusedRelationship} project={props.project} tree={props.tree} view={view} contextQuery={props.contextQuery}
            readonly={readonly} busy={props.busy} write={props.write} close={props.clearFocusedRelationship} />}
          {!props.focusedRelationship && (view
            ? <RelationshipInspector view={view} all={props.relationships} blocks={props.blocks}
              tree={props.tree} diagramPath={diagramPath} readonly={readonly}
              busy={props.busy} write={props.write} />
            : <div className="empty-note"><p className="muted small">Откройте карту.</p></div>)}
        </div>

        <div className="inspector-section" hidden={tab !== 'flows'}>
          {view
            ? <FlowInspector view={view} components={props.tree.components} readonly={readonly}
              busy={props.busy} write={props.write} setActiveStep={props.setActiveStep} />
            : <div className="empty-note"><p className="muted small">Откройте карту.</p></div>}
        </div>

        <div className="inspector-section" hidden={tab !== 'history'}>
          <HistoryPanel versions={props.versions} project={props.project} diagram={view?.diagram.id}
            version={version} openMap={props.openMap} />
        </div>
      </div>

      {view && !component && !block && <div className="inspector-foot">
        <span className="muted small">Ревизия {view.revision}</span>
        {!readonly && !props.tree.isC4 && <button type="button" className="chip-button" onClick={() => props.begin('component')}>
          <Icon name="plus" size={13} /> Компонент на карту
        </button>}
      </div>}
    </div>
  </aside>
}

function BlockDetails({ block, props, dependencies }: { block: Block; props: Props; dependencies: ReactNode }) {
  const [componentId, setComponentId] = useState<string | null>(null)
  const members = props.tree.components.filter(item => item.blockId === block.id)
  const available = props.tree.components.filter(item => !item.blockId)
  const diagramId = props.view?.diagram.id
  const placed = new Set(props.view?.placements.map(item => item.componentId))
  const addToMap = (id: string) => props.write('/diagrams/' + diagramId + '/blocks/' + block.id + '/components/' + id, 'PUT')
  return <div className="inspector-body">
    {dependencies}
    <section className="inspector-block">
      <div className="block-head">
        <h3><Icon name="layers" size={14} /> Компоненты · {members.length}</h3>
        {!props.readonly && <div className="block-detail-actions">
          <button type="button" className="icon-button is-small" disabled={props.busy} title="Переименовать блок"
            aria-label="Переименовать блок" onClick={() => props.onEditBlock(block)}><Icon name="pencil" size={15} /></button>
          <button type="button" className="icon-button is-small" disabled={props.busy} title="Удалить блок"
            aria-label="Удалить блок" onClick={() => props.onDeleteBlock(block)}><Icon name="trash" size={15} /></button>
        </div>}
      </div>
      {members.length ? <div className="child-list">
        {members.map(item => <div className="block-member" key={item.id}>
          <button type="button" className="child-row" onClick={() => props.select(item.id)}>
            <Icon name="cube" size={14} /><span className="child-name">{item.name}</span><Icon name="chevron-right" size={13} />
          </button>
          {diagramId && !props.readonly && !placed.has(item.id) && <button type="button" className="icon-button is-small"
            title="Показать на карте" aria-label={'Показать на карте: ' + item.name} disabled={props.busy}
            onClick={() => void addToMap(item.id)}><Icon name="map" size={15} /></button>}
        </div>)}
      </div> : <p className="muted small">В блоке пока нет компонентов.</p>}
    </section>
    {!props.readonly && available.length > 0 && <form className="inspector-form" onSubmit={async event => {
      event.preventDefault()
      const item = available.find(candidate => candidate.id === componentId)
      if (!item) return
      const saved = diagramId ? await addToMap(item.id) : await props.write('/components/' + item.id, 'PUT', {
        name: item.name, description: item.description, parentId: item.parentId, kind: item.kind, status: item.status, blockId: block.id,
      })
      if (saved) setComponentId(null)
    }}>
      <Select size="xs" searchable label="Компонент без блока" placeholder="Выберите компонент"
        value={componentId} onChange={setComponentId}
        leftSection={<Icon name="cube" size={14} />} data={available.map(item => ({ value: item.id, label: item.name }))} />
      <Button type="submit" size="xs" variant="light" disabled={!componentId || props.busy}
        leftSection={<Icon name="plus" size={14} />}>Добавить в блок</Button>
    </form>}
  </div>
}
