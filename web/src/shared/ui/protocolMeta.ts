import type { RelationshipProtocol } from '../api/types'

export const relationshipProtocols: { value: RelationshipProtocol; label: string }[] = [
  { value: 'Other', label: 'Другое (данные, очередь)' },
  { value: 'Http', label: 'HTTP' },
  { value: 'Grpc', label: 'gRPC' },
]

/** The short badge shown on an edge; data and queue links have none. */
export const protocolLabel = (protocol: RelationshipProtocol) =>
  protocol === 'Grpc' ? 'gRPC' : protocol === 'Http' ? 'HTTP' : ''
