import { createInterface } from 'node:readline'

const protocolVersion = '2025-11-25'
const base = new URL(process.env.FLOWVISION_URL ?? 'http://127.0.0.1:8080')
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const ids = name => new Set((process.env[name] ?? '').split(',').map(id => id.trim().toLowerCase()).filter(id => uuid.test(id)))
const readable = ids('FLOWVISION_MCP_PROJECTS')
const writable = ids('FLOWVISION_MCP_STAGE_PROJECTS')
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)
if (base.username || base.password || (base.protocol !== 'https:' && !(local && base.protocol === 'http:'))) {
  throw new Error('FLOWVISION_URL должна использовать HTTPS или локальный HTTP.')
}

const id = { type: 'string', format: 'uuid' }
const ref = { type: 'string', minLength: 1, maxLength: 64, description: 'GUID или ключ предыдущей команды пакета.' }
const values = (...options) => ({ type: 'string', enum: options })
const object = (properties, required) => ({ type: 'object', properties, required, additionalProperties: false })
const batch = object({
  schemaVersion: { type: 'integer', const: 1, default: 1 },
  operationId: id,
  revision: { type: 'integer', minimum: 0 },
  commands: { type: 'array', maxItems: 250, items: object({
    kind: values('CreateElement', 'CreateView', 'PlaceElement', 'Connect', 'ShowRelationship'),
    key: ref, name: { type: 'string', maxLength: 120 }, description: { type: 'string' },
    type: values('Person', 'System', 'Application', 'DataStore', 'Component'),
    viewKind: values('Landscape', 'SystemContext', 'Containers', 'Components', 'ComponentDetail'),
    primary: { type: 'boolean', default: true },
    parent: ref, focus: ref, view: ref, element: ref, source: ref, target: ref, relationship: ref,
    protocol: values('Other', 'Http', 'Grpc'), x: { type: 'number' }, y: { type: 'number' },
  }, ['kind']) },
  layouts: { type: 'array', maxItems: 32, items: object({
    view: ref, direction: values('LeftToRight', 'TopToBottom'),
    readingOrder: { type: 'array', items: ref }, pinned: { type: 'array', items: ref },
    keepExisting: { type: 'boolean', default: true },
  }, ['view']) },
}, ['operationId', 'revision', 'commands'])
const batchInput = object({ projectId: id, proposalId: id, batch }, ['projectId', 'proposalId', 'batch'])
const tool = (name, description, inputSchema, readOnlyHint = true) => ({ name, description, inputSchema,
  annotations: { readOnlyHint, destructiveHint: false, idempotentHint: true } })
const tools = [
  tool('read_model', 'Читает модель, связи и разрешённые действия текущего C4-вида.',
    object({ projectId: id, diagramId: id, proposalId: id }, ['projectId'])),
  tool('preview_batch', 'Проверяет команды и возвращает предварительную карту, раскладку и диагностику.', batchInput),
  tool('preview_proposal', 'Показывает изменения предложения и конфликты слияния.',
    object({ projectId: id, proposalId: id }, ['projectId', 'proposalId'])),
  tool('stage_batch', 'Сохраняет пакет команд в рабочей копии предложения. Повторите тот же ключ при сбое сети.', batchInput, false),
].filter(entry => entry.name !== 'stage_batch' || [...writable].some(id => readable.has(id)))

async function request(path, body) {
  const headers = { accept: 'application/json' }
  const token = process.env.FLOWVISION_MCP_TOKEN
  if (token) headers.authorization = 'Bearer ' + token
  if (body) headers['content-type'] = 'application/json'
  const response = await fetch(new URL('/api/projects' + path, base), {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
    redirect: 'error', signal: AbortSignal.timeout(30000),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.detail ?? 'HTTP ' + response.status)
  return result
}

async function call(name, args) {
  if (!tools.some(tool => tool.name === name)) throw new Error('Инструмент недоступен.')
  const { projectId, diagramId, proposalId, batch } = args ?? {}
  if (typeof projectId !== 'string' || !readable.has(projectId.toLowerCase()) ||
      (name === 'stage_batch' && !writable.has(projectId.toLowerCase()))) throw new Error('Доступ к проекту закрыт.')
  if ([diagramId, proposalId].some(id => id !== undefined && (typeof id !== 'string' || !uuid.test(id))))
    throw new Error('Укажите корректный GUID.')
  const project = '/' + projectId
  if (name === 'read_model') {
    const query = new URLSearchParams()
    if (proposalId) query.set('proposal', proposalId)
    if (diagramId) query.set('diagramId', diagramId)
    return request(project + '/model-context?' + query)
  }
  if (!proposalId) throw new Error('Укажите предложение.')
  const proposal = project + '/proposals/' + proposalId
  if (name === 'preview_proposal') return request(proposal + '/preview')
  if (!batch || typeof batch !== 'object' || Array.isArray(batch)) throw new Error('Укажите пакет.')
  return request(proposal + '/batches' + (name === 'preview_batch' ? '/preview' : ''), batch)
}

const reply = message => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
const errors = (id, code, message) => reply({ id, error: { code, message } })
let initialized = false
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let message
  try { message = JSON.parse(line) }
  catch { errors(null, -32700, 'Parse error'); continue }
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    errors(message?.id ?? null, -32600, 'Invalid request')
    continue
  }
  if (message.id === undefined) continue
  const { id, method, params } = message
  if (method === 'initialize') {
    initialized = true
    const version = params?.protocolVersion === '2025-06-18' ? '2025-06-18' : protocolVersion
    reply({ id, result: { protocolVersion: version, serverInfo: { name: 'flowvision', version: '1.0.0' },
      capabilities: { tools: {} } } })
  } else if (method === 'ping') reply({ id, result: {} })
  else if (!initialized) errors(id, -32002, 'Server not initialized')
  else if (method === 'tools/list') reply({ id, result: { tools } })
  else if (method === 'tools/call') {
    try {
      const result = await call(params?.name, params?.arguments)
      reply({ id, result: { content: [{ type: 'text', text: JSON.stringify(result) }],
        structuredContent: result, isError: Boolean(result.errors?.length) } })
    } catch (error) {
      reply({ id, result: { isError: true, content: [{ type: 'text', text: error.message }] } })
    }
  } else errors(id, -32601, 'Method not found')
}
