export type Project = { id: string; name: string }

export type C4Type = 'Person' | 'System' | 'Application' | 'DataStore' | 'Component'
export type C4ViewKind = 'Landscape' | 'SystemContext' | 'Containers' | 'Components' | 'ComponentDetail'

export type ComponentKind = 'Service' | 'Storage' | 'Queue' | 'Gateway' | 'Interface' | 'External' | 'Module'
export type ComponentStatus = 'Active' | 'Deprecated' | 'Planned' | 'Removed'
export type RelationshipProtocol = 'Other' | 'Http' | 'Grpc'

export type Component = Project & {
  description: string
  parentId: string | null
  kind: ComponentKind
  status: ComponentStatus
  blockId: string | null
  c4Type?: C4Type | null
}
export type Block = Project & { color: string }
export type Diagram = Project & { scopeId: string | null; viewKind?: C4ViewKind | null; isPrimary?: boolean;
  showStatuses?: boolean; showTechnologies?: boolean }
export type Placement = { componentId: string; x: number; y: number }
export type RelationshipDirection = 'Forward' | 'Bidirectional' | 'Undirected'
export type RelationshipShape = 'Legacy' | 'Curve' | 'Straight' | 'Orthogonal'
export type RelationshipStyle = { shape: RelationshipShape; labelFraction: number; labelOffset: number;
  routeOffset: number | null; routeOffsetEnd?: number | null }
export type Relationship = Project & { sourceId: string; targetId: string; protocol: RelationshipProtocol; direction?: RelationshipDirection }
export type Dependency = {
  relationship: Relationship & { sourceIsBlock: boolean; targetIsBlock: boolean }
  sourceName: string
  targetName: string
  diagrams: Diagram[]
  neighborId?: string
}
export type DependencyView = { incoming: Dependency[]; outgoing: Dependency[]; undirected?: Dependency[] }
export type Flow = Project & { diagramId: string; ownerId: string | null; steps: string[] }
export type Version = Project & { revision: number; publishedAt: string }
export type ChangeProposal = Project & { baseRevision: number; revision: number; mergedRevision: number | null; status: 'Open' | 'Merged' }
export type MergeChoice = 'Current' | 'Proposal'
export type MergeChange = {
  collection: string
  objectKey: string
  name: string
  field: string | null
  action: 'Added' | 'Removed' | 'Updated'
  current: unknown
  proposal: unknown
}
export type MergeConflict = Omit<MergeChange, 'action'> & {
  key: string
  base: unknown
}
export type ProposalPreview = {
  draftRevision: number
  proposalRevision: number
  changes: MergeChange[]
  conflicts: MergeConflict[]
  problem: string | null
}
export type ProposalApply = { merge: { proposalId: string; revision: number } | null; preview: ProposalPreview | null }
export type TagGroup = Project
export type TagValue = Project & { groupId: string; color: string }
export type TagAssignment = { objectId: string; groupId: string; valueId: string }
export type Technology = Project & { category: string; documentation: string | null }
export type TechnologyAssignment = { objectId: string; technologyId: string }
export type TechnologyUse = Project & { kind: 'Component' | 'Relationship' }
export type TechnologyView = { technology: Technology; uses: TechnologyUse[] }
export type Tree = Project & {
  revision: number
  isC4?: boolean
  components: Component[]
  diagrams: Diagram[]
  blocks: Block[]
  tagGroups?: TagGroup[]
  tagValues?: TagValue[]
  componentTags?: TagAssignment[]
  relationshipTags?: TagAssignment[]
  technologies?: Technology[]
  componentTechnologies?: TechnologyAssignment[]
  relationshipTechnologies?: TechnologyAssignment[]
}

export type DiagramView = {
  diagram: Diagram
  revision: number
  isC4?: boolean
  components: Component[]
  placements: Placement[]
  blockPlacements?: (Point & { blockId: string })[]
  blockSizes?: (Size & { blockId: string })[]
  relationshipBends?: (Point & { relationshipId: string })[]
  relationshipStyles?: (RelationshipStyle & { relationshipId: string })[]
  relationships: Relationship[]
  availableRelationships: Relationship[]
  flows: Flow[]
  rootDiagramId: string | null
  actions?: { createTypes: C4Type[]; parentId: string | null; show: { componentId: string; restriction: string | null }[]; connect: string[] } | null
}

export type Point = Pick<Placement, 'x' | 'y'>
export type Size = { width: number; height: number }
export type BlockFrame = Point & Size

/** Placed components and every descendant of a placed component. */
export function presentComponents(components: Component[], placements: Placement[]): Component[] {
  const children = new Map<string, Component[]>()
  for (const component of components) {
    if (!component.parentId) continue
    const branch = children.get(component.parentId)
    if (branch) branch.push(component)
    else children.set(component.parentId, [component])
  }
  const byId = new Map(components.map(component => [component.id, component]))
  const present: Component[] = []
  const visited = new Set<string>()
  const queue = placements.map(placement => placement.componentId)
  while (queue.length) {
    const id = queue.shift()!
    if (visited.has(id)) continue
    visited.add(id)
    const component = byId.get(id)
    if (component) present.push(component)
    for (const child of children.get(id) ?? []) queue.push(child.id)
  }
  return present
}
