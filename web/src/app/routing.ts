export type Route = { project?: string; diagram?: string; version: string | null; proposal?: string }

export const readRoute = (): Route => {
  const route = location.pathname.match(/^\/projects\/([^/]+)(?:\/diagrams\/([^/]+))?\/?$/)
  const query = new URLSearchParams(location.search)
  return { project: route?.[1], diagram: route?.[2], version: query.get('version'), proposal: query.get('proposal') ?? undefined }
}

export const projectContext = (version: string | null, proposal?: string) =>
  proposal ? '?proposal=' + encodeURIComponent(proposal) : version ? '?version=' + encodeURIComponent(version) : ''

export const href = ({ project, diagram, version, proposal }: Route) => project
  ? '/projects/' + project + (diagram ? '/diagrams/' + diagram : '') + projectContext(version, proposal)
  : '/'
