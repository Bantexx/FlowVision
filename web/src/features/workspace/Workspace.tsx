import { DeleteContext, levelFor, MainMenu, useSession } from '../../shared/access'
import { rememberMap } from '../projects/projectPreferences'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Viewport } from '@xyflow/react'
import { Alert, Button, Checkbox, Menu, Modal, NativeSelect, Text, TextInput } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { href, projectContext, type Route } from '../../app/routing'
import { api, ApiError } from '../../shared/api/client'
import type { Block, BlockFrame, ChangeProposal, Component, Diagram, DiagramView, Point, Relationship, TagAssignment, Tree, Version } from '../../shared/api/types'
import { BrandMark } from '../../shared/ui/Brand'
import { ConfirmDialog, type ConfirmRequest } from '../../shared/ui/ConfirmDialog'
import { ThemeToggle } from '../../shared/ui/ThemeToggle'
import { c4TypeLabel, c4ViewLabel, componentPath } from '../../shared/ui/c4Meta'
import { componentStatuses } from '../../shared/ui/componentMeta'
import { Icon } from '../../shared/ui/icons'
import { MapCanvas, type CanvasControls } from './canvas/MapCanvas'
import type { ProtocolFilter } from './canvas/graph'
import { noSliceValue } from './canvas/slice'
import { DiagramBreadcrumb } from './components/DiagramBreadcrumb'
import { InspectorPanel } from './components/InspectorPanel'
import type { Creating } from './components/CreationCard'
import { ModelSidebar } from './components/ModelSidebar'
import { SliceSwatch } from './components/SliceSwatch'
import { TagCatalog } from './components/TagCatalog'
import { TechnologyCatalog } from './components/TechnologyCatalog'
import { ProposalDialog } from './components/ProposalDialog'
import type { Write } from './types'

type Loaded = {
  key: string; tree: Tree; view: DiagramView | null; versions: Version[]; relationships: Relationship[]; proposal?: ChangeProposal
}
type Props = { route: Route; navigate: (route: Route) => void }
const noBlocks: Block[] = []

const readExpanded = (key: string): Set<string> => {
  try {
    const raw = localStorage.getItem(key)
    const value = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])
  } catch { return new Set() }
}

const writeExpanded = (key: string, value: Set<string>) => {
  try { localStorage.setItem(key, JSON.stringify([...value])) } catch { /* storage can be unavailable */ }
}

export default function Workspace({ route, navigate }: Props) {
  const { diagram, version, proposal } = route
  const project = route.project ?? ''
  const base = '/' + project
  const diagramPath = '/diagrams/' + diagram
  const query = projectContext(version, proposal)
  const key = diagramPath + query
  const expandedKey = 'flowvision:expanded:' + project + ':' + (diagram ?? 'none')
  const sliceKey = 'flowvision:slice:' + project + ':' + (diagram ?? 'none')
  const compact = useMediaQuery('(max-width: 1180px)', false)
  const [loaded, setLoaded] = useState<Loaded>()
  const data = loaded?.key === key ? loaded : undefined
  const [renaming, setRenaming] = useState(false)
  const { user } = useSession()
  const shared = levelFor(user, project)
  const access = levelFor(user, project, diagram)
  const readonly = !access || access === 'Read' || Boolean(version || (proposal && data?.proposal?.status !== 'Open'))
  const modelReadonly = readonly || !shared || shared === 'Read'
  const canDelete = !readonly && access === 'Delete'
  const mapState = useRef(new Map<string, { viewport?: Viewport; manualViewport?: boolean; selected?: string | null }>())
  const inspectorTrigger = useRef<HTMLElement | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [canvasFocus, setCanvasFocus] = useState<{ key: string; componentId?: string; revealInspector?: boolean }>()
  const appliedFocus = useRef<typeof canvasFocus>(undefined)
  const [activeStep, setActiveStep] = useState<string | null>(null)
  const [protocolFilter, setProtocolFilter] = useState<ProtocolFilter>('All')
  const [tab, setTab] = useState<string | null>('component')
  const [creating, setCreating] = useState<Creating>(null)
  const [editingBlock, setEditingBlock] = useState<Block | null>(null)
  const [createOption, setCreateOption] = useState('')
  const [name, setName] = useState('')
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null)
  const [error, setError] = useState<ApiError>()
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  // Обратная связь сохранения: «Сохранение…» на время запроса, «Сохранено» коротким подтверждением.
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const saveTimer = useRef<number>(undefined)
  const [expanded, setExpanded] = useState<Set<string>>(() => readExpanded(expandedKey))
  const [sliceSelection, setSliceSelection] = useState<{ key: string; groupId: string }>()
  const [tagCatalogOpen, setTagCatalogOpen] = useState(false)
  const [technologyCatalogOpen, setTechnologyCatalogOpen] = useState(false)
  const [proposalsOpen, setProposalsOpen] = useState(false)
  const [focusedRelationshipId, setFocusedRelationshipId] = useState<string>()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  useEffect(() => {
    if (compact && inspectorOpen) setSidebarOpen(false)
  }, [compact, inspectorOpen])
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const canvasInstance = useRef<CanvasControls>(null)
  const [zoom, setZoom] = useState(1)
  const inFlight = useRef(false)
  const currentKey = useRef(key)
  currentKey.current = key

  useEffect(() => { setExpanded(readExpanded(expandedKey)) }, [expandedKey])
  useEffect(() => {
    let groupId = ''
    try { groupId = localStorage.getItem(sliceKey) ?? '' } catch { /* storage can be unavailable */ }
    setSliceSelection({ key: sliceKey, groupId })
  }, [sliceKey])

  const closeInspector = useCallback(() => {
    setInspectorOpen(false)
    requestAnimationFrame(() => {
      const trigger = inspectorTrigger.current
      if (trigger?.isConnected && trigger.getClientRects().length) trigger.focus({ preventScroll: true })
      else document.querySelector<HTMLElement>('.workbar [aria-label="Показать детали"]')?.focus()
    })
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.target instanceof HTMLElement && event.target.closest('[role="dialog"], [role="menu"]')) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        if (compact && !sidebarOpen) setInspectorOpen(false)
        setSidebarOpen(!sidebarOpen)
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearch('')
        setSearchOpen(true)
      } else if (event.key === 'Escape' && !(event.target instanceof HTMLSelectElement)) {
        if (inspectorOpen) closeInspector()
        else if (sidebarOpen) setSidebarOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [compact, sidebarOpen, inspectorOpen, closeInspector])

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const [versions, relationships, proposals] = await Promise.all([
      api<Version[]>(base + '/versions', 'GET', undefined, signal),
      api<Relationship[]>(base + '/relationships' + query, 'GET', undefined, signal),
      proposal ? api<ChangeProposal[]>(base + '/proposals', 'GET', undefined, signal) : [],
    ])
    for (let attempt = 0; attempt < 4; attempt++) {
      let mapError: ApiError | undefined
      const [tree, view] = await Promise.all([
        api<Tree>(base + query, 'GET', undefined, signal),
        diagram ? api<DiagramView>(base + diagramPath + query, 'GET', undefined, signal).catch(cause => {
          if (!(cause instanceof ApiError) || cause.code !== 'not_found') throw cause
          mapError = cause
          return null
        }) : null,
      ])
      if (!view || tree.revision === view.revision) {
        if (!signal?.aborted && currentKey.current === key) {
          setLoaded({ key, tree, view, versions, relationships, proposal: proposals.find(item => item.id === proposal) })
          if (mapError) setError(mapError)
        }
        return
      }
    }
    throw new ApiError('Проект меняется в другом сеансе. Обновите данные.', 'conflict')
  }, [base, diagram, diagramPath, key, query, proposal])

  function showError(cause: unknown) {
    setError(cause instanceof ApiError ? cause : new ApiError('Не удалось связаться с сервером. Повторите запрос.', 'network'))
  }

  useEffect(() => {
    const controller = new AbortController()
    setSelected(mapState.current.get(key)?.selected ?? null)
    setActiveStep(null)
    setProtocolFilter('All')
    setCreating(null)
    setEditingBlock(null)
    setRenaming(false)
    setTagCatalogOpen(false)
    setTechnologyCatalogOpen(false)
    setProposalsOpen(false)
    setFocusedRelationshipId(undefined)
    setError(undefined)
    setLoading(true)
    void refresh(controller.signal)
      .catch(cause => { if (!controller.signal.aborted) showError(cause) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [refresh, key])

  const write: Write = async <T,>(path: string, method: string, fields: object = {}) => {
    if (!data || readonly || inFlight.current) return undefined
    inFlight.current = true
    setBusy(true)
    setError(undefined)
    window.clearTimeout(saveTimer.current)
    setSaveState('saving')
    let result: T | undefined
    let failed = false
    try {
      const params = new URLSearchParams(query)
      if (method === 'DELETE') params.set('revision', String(data.tree.revision))
      result = await api<T>(base + path + (params.size ? '?' + params : ''),
        method, method === 'DELETE' ? undefined : { ...fields, revision: data.tree.revision })
    } catch (cause) {
      failed = true
      if (currentKey.current === key) showError(cause)
    }
    if (result !== undefined && currentKey.current === key && !(method === 'DELETE' && path === diagramPath)) {
      try { await refresh() } catch { setError(new ApiError('Правка сохранена. Обновите данные карты.', 'network')) }
    }
    inFlight.current = false
    setBusy(false)
    setSaveState(failed ? 'failed' : 'saved')
    saveTimer.current = window.setTimeout(() => setSaveState('idle'), failed ? 2600 : 1800)
    return (currentKey.current === key ? result : undefined)
  }

  const select = useCallback((id: string, revealInspector = true) => {
    mapState.current.set(key, { ...mapState.current.get(key), selected: id })
    if (revealInspector) {
      inspectorTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setSidebarOpen(false)
    }
    setSelected(id)
    setFocusedRelationshipId(undefined)
    setTab('component')
    setCreating(null)
    setEditingBlock(null)
    setInspectorOpen(revealInspector)
  }, [key])

  function jump(next: Route) { if (!inFlight.current) navigate(next) }
  function openMap(id?: string, nextVersion = version) {
    if (inFlight.current) return
    setCanvasFocus(undefined)
    jump({ project, diagram: id, version: nextVersion, proposal: nextVersion ? undefined : proposal })
  }
  function focusMap(id: string, componentId?: string, revealInspector?: boolean) {
    if (inFlight.current) return
    setCanvasFocus(componentId ? { key: '/diagrams/' + id + query, componentId, revealInspector } : undefined)
    if (id !== diagram) jump({ project, diagram: id, version, proposal })
  }
  function begin(action: Exclude<Creating, null>) {
    setName('')
    setCreateOption(action === 'component' ? data?.view?.actions?.createTypes[0] ?? '' : '')
    setEditingBlock(null)
    setCreating(action)
    if (compact) setSidebarOpen(false)
    setInspectorOpen(true)
  }
  function editBlock(block: Block) {
    setName(block.name)
    setEditingBlock(block)
    setCreating('block')
    setInspectorOpen(true)
  }

  const toggleExpanded = useCallback((id: string) => {
    setExpanded(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      writeExpanded(expandedKey, next)
      return next
    })
  }, [expandedKey])

  const collapseAll = useCallback(() => {
    const next = new Set<string>()
    writeExpanded(expandedKey, next)
    setExpanded(next)
  }, [expandedKey])

  async function position(id: string, point: Point, frame?: BlockFrame) {
    return Boolean(await write(diagramPath + '/placements/' + id, 'PUT', { ...point, frame }))
  }

  function askRemoveCard(component: Component) {
    setConfirm({
      title: 'Снять компонент с карты?',
      message: 'Компонент «' + component.name + '» останется в дереве компонентов.',
      confirmLabel: 'Снять с карты',
      action: async () => { await write(diagramPath + '/placements/' + component.id, 'DELETE') },
    })
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    if (creating === 'map' || creating === 'namedMap') {
      const fields = creating === 'namedMap' ? { scopeId: view?.diagram.scopeId, viewKind: view?.diagram.viewKind, isPrimary: false } : {}
      const map = await write<Diagram>('/diagrams', 'POST', { name, ...fields })
      if (map) openMap(map.id)
    } else if (creating === 'component') {
      const actions = view?.actions
      const item = await write<Component>('/components', 'POST', {
        name, parentId: actions ? actions.parentId : scope?.id, diagramId: diagram, c4Type: actions ? createOption : undefined,
      })
      if (item) { select(item.id); setCreating(null) }
    } else if (creating === 'existing') {
      if (createOption && await position(createOption, {
        x: Math.max(48, ...(view?.placements ?? []).map(card => card.x + 290)), y: 48,
      })) select(createOption)
    } else if (creating === 'publish') {
      const snapshot = await write<Version>('/versions', 'POST', { name })
      if (snapshot) { setTab('history'); setCreating(null) }
    } else if (creating === 'block') {
      const saved = editingBlock
        ? await write<Block>('/blocks/' + editingBlock.id, 'PUT', { name })
        : await write<Block>('/blocks', 'POST', { name })
      if (saved) { setCreating(null); setEditingBlock(null) }
    }
  }

  function askDeleteMap() {
    const mapName = view?.diagram.name ?? 'Карта'
    setConfirm({
      title: 'Удалить карту?',
      message: 'Карта «' + mapName + '» будет удалена вместе с карточками, связями на ней и потоками. '
        + 'Компоненты и связи останутся в модели проекта.',
      confirmLabel: 'Удалить карту',
      action: async () => {
        if (await write(diagramPath, 'DELETE')) {
          if (shared) openMap()
          else location.assign('/')
        }
      },
    })
  }

  async function askDeleteComponent(component: Component) {
    const path = '/components/' + component.id
    try {
      const dependencies = await api<string[]>(base + path + '/deletion-impact' + query)
      if (currentKey.current !== key) return
      if (dependencies.length) {
        setError(new ApiError('Удаление объекта «' + component.name + '» заблокировано зависимостями.', 'dependencies', dependencies))
        return
      }
      setConfirm({
        title: 'Удалить объект из модели?',
        message: 'Объект «' + component.name + '» будет удалён из проекта.',
        confirmLabel: 'Удалить из модели',
        action: async () => {
          if (await write(path, 'DELETE')) {
            setSelected(null)
            mapState.current.set(key, { ...mapState.current.get(key), selected: null })
          }
        },
      })
    } catch (cause) { if (currentKey.current === key) showError(cause) }
  }

  function askDeleteBlock(block: Block) {
    setConfirm({
      title: 'Удалить логический блок?',
      message: 'Блок «' + block.name + '» будет удалён. Привязки компонентов к блоку будут сняты.',
      confirmLabel: 'Удалить блок',
      action: async () => { await write('/blocks/' + block.id, 'DELETE') },
    })
  }

  const component = data?.tree.components.find(item => item.id === selected)
  const scope = data?.tree.components.find(item => item.id === data.view?.diagram.scopeId)
  const detail = data?.tree.diagrams.find(map => map.scopeId === selected && map.viewKind !== 'SystemContext' && map.isPrimary !== false)
  const placed = data?.view?.placements.find(card => card.componentId === selected)
  const view = data?.view
  useEffect(() => {
    if (view && !version && !proposal) rememberMap({ projectId: project, diagramId: view.diagram.id, name: view.diagram.name })
  }, [view, project, version, proposal])
  const display = {
    statuses: view?.diagram.showStatuses ?? true,
    technologies: view?.diagram.showTechnologies ?? false,
  }
  // The map owns its display settings, so a colleague or a publication opens the same cards.
  function updateDisplay(options: { statuses: boolean; technologies: boolean }) {
    if (!view) return
    void write('/diagrams/' + view.diagram.id + '/display', 'PUT', {
      showStatuses: options.statuses, showTechnologies: options.technologies,
    })
  }
  const siblings = data?.tree.diagrams.filter(map => map.scopeId === view?.diagram.scopeId && map.viewKind === view?.diagram.viewKind)
  const createOptions = creating === 'component' ? view?.actions?.createTypes.map(value => ({ value, label: c4TypeLabel[value] }))
    : creating === 'existing' && data && view?.actions ? [{ value: '', label: 'Выберите объект', disabled: true },
        ...view.actions.show.flatMap(action => {
          const item = data.tree.components.find(component => component.id === action.componentId)
          return item ? [{ value: item.id, label: componentPath(item, data.tree.components) +
            (action.restriction ? ' · ' + action.restriction : ''), disabled: Boolean(action.restriction) }] : []
        })] : undefined
  const defaultMap = !diagram && data && (data.tree.isC4 || !shared)
    ? data.tree.diagrams.find(map => map.viewKind === 'Landscape') ?? data.tree.diagrams.find(map => map.viewKind === 'SystemContext') ?? data.tree.diagrams[0] : undefined
  useEffect(() => {
    if (defaultMap) navigate({ project, diagram: defaultMap.id, version, proposal })
  }, [defaultMap, navigate, project, version, proposal])

  async function openDetail(id: string) {
    const existing = data?.tree.diagrams.find(map => map.scopeId === id && map.viewKind !== 'SystemContext' && map.isPrimary !== false)
    if (existing) openMap(existing.id)
    else if (!modelReadonly) {
      const map = await write<Diagram>('/components/' + id + '/detail', 'POST')
      if (map) openMap(map.id)
    }
  }
  const tagGroups = data?.tree.tagGroups
  const technologies = data?.tree.technologies
  const technologyNames = useMemo(() => {
    if (!data || (view?.diagram.viewKind && !view.diagram.showTechnologies)) return undefined
    const names = new Map(technologies?.map(item => [item.id, item.name]))
    const labels = new Map<string, string[]>()
    for (const item of data.tree.componentTechnologies ?? []) {
      const name = names.get(item.technologyId)
      if (name) labels.set(item.objectId, [...(labels.get(item.objectId) ?? []), name])
    }
    return labels
  }, [data, technologies, view?.diagram.showTechnologies])
  const currentSlice = sliceSelection?.key === sliceKey ? sliceSelection.groupId : ''
  const statusSlice = currentSlice === 'status:'
  const sliceGroup = tagGroups?.find(group => group.id === currentSlice)
  const sliceTechnology = technologies?.find(technology => 'tech:' + technology.id === currentSlice)
  const slice = useMemo(() => {
    if (!data) return undefined
    if (statusSlice) {
      const values = componentStatuses.map(status => ({
        id: status.value, name: status.short, color: 'var(--fv-status-' + status.value.toLowerCase() + ')',
      }))
      const byStatus = new Map(values.map(value => [value.id, value]))
      return { values, components: new Map(data.tree.components.map(item => [item.id, byStatus.get(item.status)!])),
        relationships: new Map() }
    }
    if (sliceTechnology) {
      const value = { id: sliceTechnology.id, name: sliceTechnology.name, color: '#307aad' }
      return {
        values: [value],
        components: new Map(data.tree.componentTechnologies?.filter(item => item.technologyId === value.id)
          .map(item => [item.objectId, value])),
        relationships: new Map(data.tree.relationshipTechnologies?.filter(item => item.technologyId === value.id)
          .map(item => [item.objectId, value])),
      }
    }
    if (!sliceGroup) return undefined
    const values = (data.tree.tagValues ?? []).filter(value => value.groupId === sliceGroup.id)
    const byId = new Map(values.map(value => [value.id, value]))
    function assigned(tags: TagAssignment[] = []) {
      return new Map(tags.flatMap(tag => {
        const value = tag.groupId === sliceGroup?.id ? byId.get(tag.valueId) : undefined
        return value ? [[tag.objectId, value] as const] : []
      }))
    }
    return { values, components: assigned(data.tree.componentTags), relationships: assigned(data.tree.relationshipTags) }
  }, [data, sliceGroup, sliceTechnology, statusSlice])
  const protocolCounts = view
    ? {
      All: view.relationships.length,
      Http: view.relationships.filter(item => item.protocol === 'Http').length,
      Grpc: view.relationships.filter(item => item.protocol === 'Grpc').length,
    }
    : undefined
  const callMap = Boolean(view?.relationships.some(item => item.protocol !== 'Other'))
  const visibleRelationships = view?.relationships.filter(item => protocolFilter === 'All' || item.protocol === protocolFilter).length ?? 0
  const focusRequest = canvasFocus?.key === key ? canvasFocus : undefined
  useEffect(() => {
    if (!view || !focusRequest || appliedFocus.current === focusRequest) return
    appliedFocus.current = focusRequest
    const id = focusRequest.componentId
    if (!id) {
      setSelected(null)
      return
    }
    const parentId = data.tree.components.find(item => item.id === id)?.parentId
    if (parentId && !view.placements.some(item => item.componentId === id) &&
      view.placements.some(item => item.componentId === parentId)) {
      setExpanded(previous => {
        if (previous.has(parentId)) return previous
        const next = new Set(previous).add(parentId)
        writeExpanded(expandedKey, next)
        return next
      })
    }
    select(id, focusRequest.revealInspector ?? !compact)
  }, [data, view, focusRequest, expandedKey, compact, select])
  const blocks = data?.tree.blocks ?? noBlocks
  const heading = (view?.diagram.viewKind ? view.diagram.name : scope?.name ?? view?.diagram.name) ?? 'Карты проекта'
  function setSlice(groupId: string) {
    setSliceSelection({ key: sliceKey, groupId })
    try { localStorage.setItem(sliceKey, groupId) } catch { /* storage can be unavailable */ }
  }
  const sliceModes = [
    { name: 'Теги', active: Boolean(sliceGroup), options: (tagGroups ?? []).map(item => ({ id: item.id, name: item.name })) },
    { name: 'Технологии', active: Boolean(sliceTechnology), options: (technologies ?? []).map(item => ({ id: 'tech:' + item.id, name: item.name })) },
    { name: 'Статус', active: statusSlice, options: [{ id: 'status:', name: 'Все статусы' }],
      count: new Set(view?.components.map(item => item.status)).size },
  ]
  function selectRelationship(id: string, retainComponent = false) {
    if (!retainComponent) setSelected(null)
    setCreating(null)
    setFocusedRelationshipId(id)
    setTab('relationships')
    setInspectorOpen(true)
    if (compact) setSidebarOpen(false)
  }
  const zoomDuration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160
  const versionName = proposal ? data?.proposal?.name ?? 'Предложение'
    : version ? data?.versions.find(item => item.id === version)?.name ?? 'Версия' : 'Черновик'

  function showMapSection(section: 'component' | 'relationships') {
    setSelected(null)
    setFocusedRelationshipId(undefined)
    setTab(section)
    setCreating(null)
    setInspectorOpen(true)
    setSidebarOpen(false)
  }

  function openSection(section: 'flows' | 'history') {
    setSidebarOpen(false)
    setCreating(null)
    const closing = inspectorOpen && tab === section
    setInspectorOpen(!closing)
    setTab(closing ? 'component' : section)
  }

  return <DeleteContext.Provider value={canDelete}><div className="workspace">
    <header className="topbar workbar">
      <div className="workbar-location">
      <a className="brand-lockup" href="/" aria-label="FlowVision — к проектам"
        onClick={event => { event.preventDefault(); jump({ version: null }) }}>
        <BrandMark size={24} />
      </a>
      <MainMenu>
        {data && <>
          <Menu.Item leftSection={<Icon name="map" />} onClick={() => showMapSection('component')}>Обзор карты</Menu.Item>
          <Menu.Item leftSection={<Icon name="link" />} onClick={() => showMapSection('relationships')}>Связи карты</Menu.Item>
          {!modelReadonly && <Menu.Item leftSection={<Icon name="plus" />} disabled={busy} onClick={() => begin('map')}>Новая карта</Menu.Item>}
          {view?.diagram.viewKind && scope && !modelReadonly && <Menu.Item disabled={busy} onClick={() => begin('namedMap')}>Добавить вид</Menu.Item>}
          {view && !readonly && <Menu.Item leftSection={<Icon name="pencil" />} disabled={busy}
            onClick={() => setRenaming(true)}>Переименовать карту</Menu.Item>}
          {view && canDelete && <Menu.Item color="red" disabled={busy} leftSection={<Icon name="trash" />} onClick={askDeleteMap}>Удалить карту</Menu.Item>}
          <Menu.Divider />
          {!modelReadonly && <Menu.Item disabled={busy} onClick={() => setTagCatalogOpen(true)}>Теги проекта</Menu.Item>}
          {(!modelReadonly || Boolean(technologies?.length)) && <Menu.Item disabled={busy}
            onClick={() => setTechnologyCatalogOpen(true)}>Технологии проекта</Menu.Item>}
          {shared === 'Delete' && <Menu.Item disabled={busy} onClick={() => setProposalsOpen(true)}>Предложения изменений</Menu.Item>}
          {shared && !proposal && <Menu.Item component="a" href={'/api/projects' + base + '/export' + query} download>Экспорт проекта</Menu.Item>}
          {shared === 'Delete' && !readonly && !proposal && !data.tree.isC4 && <Menu.Item component="a" href={'/api/projects' + base + '/c4-migration'}
            target="_blank" rel="noreferrer">Отчёт перехода на C4</Menu.Item>}
        </>}
      </MainMenu>
      <span className="topbar-divider" aria-hidden="true" />
      <div className="workbar-title">
        {view && data
          ? <>
              <DiagramBreadcrumb tree={data.tree} view={view} projectName={data.tree.name} onFocus={focusMap} />
              {!(view.rootDiagramId === view.diagram.id && !view.diagram.scopeId) && <span className="crumb-sep" aria-hidden="true">/</span>}
              <h1 className={view.rootDiagramId === view.diagram.id && !view.diagram.scopeId ? 'root-map-title' : undefined} title={heading}>{heading}</h1>
              {view.diagram.viewKind && c4ViewLabel[view.diagram.viewKind] !== heading && <span className="eyebrow">{c4ViewLabel[view.diagram.viewKind]}</span>}
              {view.diagram.viewKind && Boolean(siblings && siblings.length > 1) && <NativeSelect className="workbar-views" size="xs"
                aria-label="Вид объекта" value={view.diagram.id} onChange={event => openMap(event.currentTarget.value)}
                data={siblings?.map(map => ({ value: map.id, label: map.name }))} />}
            </>
          : <>
              <span className="eyebrow">{data?.tree.name ?? 'Проект'}</span>
              <h1>{heading}</h1>
            </>}
      </div>

      </div>
      <nav className="workbar-modes" aria-label="Рабочая область">
        <button className="dock-button" aria-pressed={!sidebarOpen && (!inspectorOpen || !['flows', 'history'].includes(tab ?? ''))}
          onClick={() => { setSidebarOpen(false); setInspectorOpen(false); setTab('component') }}><Icon name="map" size={15} /> Карта</button>
        <button className="dock-button" aria-expanded={sidebarOpen} onClick={() => {
          if (!sidebarOpen) setInspectorOpen(false)
          setSidebarOpen(!sidebarOpen)
        }}><Icon name="panel-left" size={15} /> Дерево</button>
        <button className="dock-button" aria-pressed={inspectorOpen && tab === 'flows'} onClick={() => openSection('flows')}>
          <Icon name="flow" size={15} /> Потоки</button>
        <button className="dock-button" aria-pressed={inspectorOpen && tab === 'history'} onClick={() => openSection('history')}>
          <Icon name="history" size={15} /> История</button>
      </nav>

      <div className="topbar-actions">
        <button className="dock-button workspace-search" aria-label="Поиск по карте (Ctrl K)"
          onClick={() => { setSearch(''); setSearchOpen(true) }}><Icon name="search" size={15} /><span>Поиск</span><kbd>Ctrl K</kbd></button>
        {saveState !== 'idle' && <span className={'save-state is-' + saveState} role="status" aria-live="polite">
          <i />{saveState === 'saving' ? 'Сохранение…' : saveState === 'saved' ? 'Сохранено' : 'Не сохранено'}
        </span>}
        {data && <span className={'status-pill' + (version || proposal ? ' is-version' : '')}>
          <i />{!version && readonly ? 'Только чтение' : versionName}
        </span>}
        {version || proposal
          ? <Button size="compact-sm" variant="default" onClick={() => jump({ project, diagram: proposal ? undefined : diagram, version: null })}>
              Открыть черновик
            </Button>
          : !modelReadonly && <Button size="compact-sm" variant="filled" aria-label="Опубликовать" className="publish-button" disabled={!data || busy} leftSection={<Icon name="publish" size={15} />}
            onClick={() => begin('publish')}>Опубликовать</Button>}
        <ThemeToggle />
        <span className="topbar-divider" aria-hidden="true" />
        <button type="button" className={'icon-button' + (!inspectorOpen ? ' is-active' : '')}
          aria-label={inspectorOpen ? 'Скрыть детали' : 'Показать детали'}
          aria-pressed={inspectorOpen} onClick={() => { if (compact && !inspectorOpen) setSidebarOpen(false); setInspectorOpen(!inspectorOpen) }}>
          <Icon name="info" size={17} />
        </button>
      </div>
    </header>

    {error && <Alert className="workspace-alert" color="red" role="alert"
      title={error.code === 'conflict' ? 'Конфликт сохранения' : 'Ошибка'}>
      <Text size="sm">{error.message}</Text>
      {error.dependencies.length > 0 && <ul>{error.dependencies.map((item, index) => <li key={index}>{item}</li>)}</ul>}
      <Button mt="xs" size="compact-sm" variant="default" disabled={busy} onClick={async () => {
        setError(undefined)
        try { await refresh() } catch (cause) { showError(cause) }
      }}>Обновить данные</Button>
    </Alert>}

    <div className={'stage' + (sidebarOpen ? '' : ' is-sidebar-closed') + (inspectorOpen ? '' : ' is-inspector-closed')
      + (saveState === 'saved' ? ' is-saved' : '') + (zoom < 0.55 ? ' is-zoomed-out' : '')}>
      {data
        ? <ModelSidebar tree={data.tree} blocks={blocks} readonly={modelReadonly} busy={busy} selected={selected}
          currentDiagram={diagram} onSelect={select} onOpenMap={id => openMap(id)}
          mapHref={id => href({ ...route, diagram: id })}
          onNewMap={() => begin('map')} onNewComponent={() => begin('component')}
          onShowExisting={view?.actions ? () => begin('existing') : undefined}
          onNewBlock={() => begin('block')} onEditBlock={editBlock} onDeleteBlock={askDeleteBlock}
          onCollapse={() => setSidebarOpen(false)} />
        : <div className="panel sidebar is-loading"><span className="skeleton-line" /><span className="skeleton-line" /></div>}

      <section className="canvas-panel" aria-label="Холст диаграммы">
        {view && callMap && <div className="canvas-dock">
            <span className="protocol-filter" role="group" aria-label="Фильтр связей по протоколу">
              {([['All', 'Все'], ['Http', 'HTTP'], ['Grpc', 'gRPC']] as const).map(([value, label]) =>
                 <button key={value} type="button" className="footer-button"
                  aria-pressed={protocolFilter === value} onClick={() => setProtocolFilter(value)}>
                   <span>{label}</span><small>{protocolCounts?.[value] ?? 0}</small>
                </button>)}
            </span>
        </div>}
        {loading && <div className="canvas-skeleton" aria-busy="true" aria-label="Загрузка карты">
          {Array.from({ length: 9 }, (_, index) => <span key={index} className="skeleton-card" />)}
        </div>}
        {loading ? null
          : view ? <MapCanvas key={key} view={view} components={data.tree.components} blocks={blocks} diagrams={data.tree.diagrams}
            selected={selected} activeStep={activeStep} readonly={readonly} busy={busy} expanded={expanded} focusRequest={focusRequest}
            inspectorOpen={inspectorOpen} sidebarOpen={sidebarOpen}
            protocolFilter={protocolFilter} slice={slice} showStatuses={!view.diagram.viewKind || display.statuses}
            technologyNames={technologyNames} onReady={instance => { canvasInstance.current = instance; setZoom(instance.getZoom()) }}
            initialViewport={mapState.current.get(key)?.viewport}
            initialViewportManual={mapState.current.get(key)?.manualViewport}
            onViewport={(viewport, manualViewport) => {
              mapState.current.set(key, { ...mapState.current.get(key), viewport, manualViewport })
              setZoom(viewport.zoom)
            }}
            toggleExpanded={toggleExpanded} collapseAll={collapseAll} select={select}
            createEdge={async (sourceId, targetId, name, protocol) =>
              Boolean(await write(diagramPath + '/relationships', 'POST', { sourceId, targetId, name, protocol }))}
            position={position} openMap={openMap} openDetail={openDetail} removeCard={askRemoveCard}
            resizeBlock={async (id, size) => Boolean(await write(diagramPath + '/blocks/' + id + '/size', 'PUT', size))}
            styleEdge={async (id, style) => Boolean(await write(diagramPath + '/relationships/' + id + '/style', 'PUT', style))}
            selectedEdge={focusedRelationshipId}
            selectEdge={selectRelationship}
            moveBlock={async (id, point, delta) => Boolean(await write(diagramPath + '/blocks/' + id + '/position', 'PUT',
              { ...point, deltaX: delta.x, deltaY: delta.y }))} />
          : <div className="empty">
            <span className="empty-icon"><Icon name="map" size={28} /></span>
            <h2>Карта не открыта</h2>
            <p>Выберите карту в разделе «Дерево».</p>
            <Button variant="default" onClick={() => setSidebarOpen(true)}>Открыть дерево</Button>
            {!readonly && <Button disabled={!data || busy} variant="light" leftSection={<Icon name="plus" size={15} />}
              onClick={() => begin('map')}>Создать карту</Button>}
          </div>}
      </section>
      {view && !readonly && <div className="edit-dock" aria-label="Редактирование карты">
        {(!modelReadonly || view.actions) && <Menu position="top" shadow="md">
          <Menu.Target><button type="button" className="dock-button"><Icon name="plus" size={15} /> Добавить</button></Menu.Target>
          <Menu.Dropdown>
            {!modelReadonly && <Menu.Item disabled={busy || view.actions?.createTypes.length === 0} onClick={() => begin('component')}>Новый компонент</Menu.Item>}
            {view.actions && <Menu.Item disabled={busy} onClick={() => begin('existing')}>Из модели</Menu.Item>}
            {!modelReadonly && !data.tree.isC4 && <Menu.Item disabled={busy} onClick={() => begin('block')}>Логический блок</Menu.Item>}
          </Menu.Dropdown>
        </Menu>}
        <button type="button" className="dock-button" disabled={!selected || !placed || busy}
          onClick={() => { if (selected) canvasInstance.current?.startConnection(selected) }}>
          <Icon name="link" size={15} /> Соединить
        </button>
      </div>}
      <div className="footer-tools">
        <button className="footer-button" type="button" aria-label="Отдалить" disabled={!view}
          onClick={() => void canvasInstance.current?.zoomOut({ duration: zoomDuration })}>−</button>
        <span>{view ? Math.round(zoom * 100) + '%' : '—'}</span>
        <button className="footer-button" type="button" aria-label="Приблизить" disabled={!view}
          onClick={() => void canvasInstance.current?.zoomIn({ duration: zoomDuration })}>+</button>
        <button className="footer-button" type="button" aria-label="Вписать карту" disabled={!view}
          onClick={() => void canvasInstance.current?.fitView({ duration: zoomDuration })}>
          <Icon name="fit" size={14} /> <span>Вписать</span>
        </button>
      </div>

      <InspectorPanel project={project}
        tree={data?.tree ?? { id: project, name: '', revision: 0, components: [], diagrams: [], blocks: [] }}
        blocks={blocks} view={view ?? null} versions={data?.versions ?? []} relationships={data?.relationships ?? []}
        version={version} proposal={proposal} contextQuery={query}
        selected={selected} component={component} scope={scope} detail={detail} placement={placed}
        tab={tab} setTab={setTab} creating={creating} editingBlock={Boolean(editingBlock)} name={name} setName={setName}
        createOptions={createOptions} createOption={createOption} setCreateOption={setCreateOption}
        begin={begin} cancelCreate={() => { setCreating(null); setEditingBlock(null) }} create={create}
        busy={busy} readonly={modelReadonly} mapReadonly={readonly} onEditBlock={editBlock} onDeleteBlock={askDeleteBlock}
        onDeleteComponent={askDeleteComponent}
        mapDisplay={view?.diagram.viewKind ? <fieldset className="inspector-block map-display">
          <legend>Карточки на этой карте</legend>
          <Checkbox size="xs" label="Показывать статусы" checked={display.statuses} disabled={readonly}
            onChange={event => updateDisplay({ ...display, statuses: event.currentTarget.checked })} />
          <Checkbox size="xs" label="Показывать технологии" checked={display.technologies} disabled={readonly}
            onChange={event => updateDisplay({ ...display, technologies: event.currentTarget.checked })} />
        </fieldset> : undefined}
        write={write} position={position} openMap={openMap} openDependencyMap={(map, id) => focusMap(map, id, true)}
        focusedRelationship={data?.relationships.find(item => item.id === focusedRelationshipId)}
        selectRelationship={id => selectRelationship(id, Boolean(component))}
        clearFocusedRelationship={() => { setFocusedRelationshipId(undefined); if (component) setTab('component-links') }}
        select={select} setActiveStep={setActiveStep} onClose={closeInspector} />
    </div>
    <footer className="workspace-footer" aria-label="Состояние карты">
      <span className="map-counts">{view?.placements.length ?? 0} объектов · {visibleRelationships ?? 0} связей · {data?.tree.diagrams.length ?? 0} карт</span>
      <div className="footer-slices" role="group" aria-label="Срезы карты">
        {sliceModes.map(mode => <Menu key={mode.name} position="top-start" shadow="md">
          <Menu.Target><button type="button" className="footer-button" aria-pressed={mode.active} disabled={!view || !mode.options.length}>
            <span>{mode.name}</span> <small>{mode.count ?? mode.options.length}</small>
          </button></Menu.Target>
          <Menu.Dropdown>
            {mode.options.map(option => <Menu.Item key={option.id}
              leftSection={option.id === currentSlice ? <Icon name="check" size={12} /> : undefined}
              onClick={() => setSlice(option.id === currentSlice ? '' : option.id)}>{option.name}</Menu.Item>)}
            {slice && <Menu.Item onClick={() => setSlice('')}>Без подсветки</Menu.Item>}
            {mode.active && slice && <ul className="slice-legend" aria-label="Легенда среза">
              {[...slice.values, ...(statusSlice ? [] : [noSliceValue])].map(value => <li key={value.name}>
                <SliceSwatch value={value} />{value.name}
              </li>)}
            </ul>}
          </Menu.Dropdown>
        </Menu>)}
      </div>
      <a className="workspace-projects" href="/">Проекты</a>
    </footer>
    {renaming && view && <Modal opened title="Переименовать карту" onClose={() => setRenaming(false)} centered>
      <form className="admin-form" onSubmit={async event => {
        event.preventDefault()
        const value = new FormData(event.currentTarget).get('name')
        if (await write(diagramPath, 'PUT', { name: value })) setRenaming(false)
      }}>
        <TextInput label="Название карты" name="name" required maxLength={120} data-autofocus defaultValue={view.diagram.name} />
        {error && <Alert color="red">{error.message}</Alert>}
        <Button type="submit" loading={busy}>Сохранить</Button>
      </form>
    </Modal>}
    {searchOpen && <Modal opened onClose={() => setSearchOpen(false)} title="Поиск по карте"
      closeButtonProps={{ 'aria-label': 'Закрыть поиск' }}>
      <TextInput data-autofocus aria-label="Имя объекта" value={search} onChange={event => setSearch(event.currentTarget.value)} />
      <div className="map-search-results">
        {(view?.components ?? []).filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase())).map(item =>
          <button className="dock-button" type="button" key={item.id} onClick={() => {
            setSearchOpen(false)
            select(item.id)
            void canvasInstance.current?.fitView({ nodes: [{ id: item.id }], maxZoom: 1, duration: zoomDuration })
          }}>{item.name}</button>)}
      </div>
    </Modal>}
    {tagCatalogOpen && data && !modelReadonly && <TagCatalog tree={data.tree} busy={busy}
      close={() => setTagCatalogOpen(false)} write={write} />}
    {technologyCatalogOpen && data && <TechnologyCatalog tree={data.tree} contextQuery={query} readonly={modelReadonly} busy={busy}
      close={() => setTechnologyCatalogOpen(false)} write={write} openUsage={usage => {
        setTechnologyCatalogOpen(false)
        if (usage.kind === 'Component') select(usage.id)
        else {
          setSelected(null)
          setCreating(null)
          setFocusedRelationshipId(usage.id)
          setTab('relationships')
          setInspectorOpen(true)
        }
      }} />}
    {proposalsOpen && data && <ProposalDialog project={project} active={proposal}
      revision={!proposal && !version ? data.tree.revision : undefined} close={() => setProposalsOpen(false)}
      openProposal={id => {
        setProposalsOpen(false)
        jump({ project, diagram, version: null, proposal: id })
      }} applied={() => {
        setProposalsOpen(false)
        if (proposal || version) jump({ project, diagram, version: null })
        else void refresh().catch(showError)
      }} />}
    <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} busy={busy} />
    <span className="sr-only" role="status">{activeStep ? 'Шаг потока выбран' : ''}</span>
  </div></DeleteContext.Provider>
}
