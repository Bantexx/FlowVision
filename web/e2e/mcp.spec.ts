import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const adapter = fileURLToPath(new URL('../../tools/flowvision-mcp.mjs', import.meta.url))

type Result = { structuredContent?: any; content?: { text: string }[]; isError?: boolean }

type Client = {
  call: (method: string, params?: unknown) => Promise<any>
  tool: (name: string, args: object) => Promise<Result>
  close: () => void
}

function start(url: string, project: string): Client {
  const child = spawn(process.execPath, [adapter], {
    env: {
      ...process.env,
      FLOWVISION_URL: url,
      FLOWVISION_MCP_PROJECTS: project,
      FLOWVISION_MCP_STAGE_PROJECTS: project,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const pending = new Map<number, (message: any) => void>()
  let nextId = 1
  createInterface({ input: child.stdout }).on('line', line => {
    const message = JSON.parse(line)
    const resolve = pending.get(message.id)
    if (resolve) {
      pending.delete(message.id)
      resolve(message)
    }
  })
  const call = (method: string, params?: unknown) => new Promise<any>((resolve, reject) => {
    const id = nextId++
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('MCP timeout: ' + method)) }, 20000)
    pending.set(id, message => {
      clearTimeout(timer)
      if (message.error) reject(new Error(message.error.message))
      else resolve(message.result)
    })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })
  return {
    call,
    tool: (name, args) => call('tools/call', { name, arguments: args }),
    close: () => child.kill(),
  }
}

test('local MCP adapter reads the model and stages an idempotent package', async ({ request }) => {
  const created = await request.post('/api/projects', { data: { name: 'Агент', isC4: true } })
  expect(created.ok(), await created.text()).toBeTruthy()
  const { id } = await created.json()
  const started = await request.post(`/api/projects/${id}/proposals`, { data: { name: 'Оплата', revision: 0 } })
  expect(started.ok(), await started.text()).toBeTruthy()
  const proposal = await started.json()

  const client = start(process.env.FLOWVISION_URL ?? 'http://127.0.0.1:8080', id)
  try {
    const hello = await client.call('initialize', { protocolVersion: '2025-06-18' })
    expect(hello.serverInfo.name).toBe('flowvision')
    const tools = await client.call('tools/list')
    expect(tools.tools.map((tool: { name: string }) => tool.name).sort())
      .toEqual(['preview_batch', 'preview_proposal', 'read_model', 'stage_batch'])

    const model = (await client.tool('read_model', { projectId: id })).structuredContent
    expect(model.tree.isC4).toBe(true)
    expect(model.tree.revision).toBe(0)

    const batch = {
      schemaVersion: 1,
      operationId: crypto.randomUUID(),
      revision: 0,
      commands: [{ kind: 'CreateElement', key: 'shop', name: 'Магазин', type: 'System' }],
    }
    const invalid = await client.tool('preview_batch', {
      projectId: id, proposalId: proposal.id,
      batch: { ...batch, commands: [{ kind: 'CreateElement', key: 'oops', name: 'Ошибка', type: 'Application' }] },
    })
    expect(invalid.isError).toBe(true)
    expect(invalid.structuredContent.errors[0].path).toBe('commands[0]')
    expect(invalid.structuredContent.errors[0].code).toBe('invalid')

    const preview = await client.tool('preview_batch', { projectId: id, proposalId: proposal.id, batch })
    expect(preview.structuredContent.objects.shop).toBeTruthy()
    expect((await request.get(`/api/projects/${id}`)).ok()).toBeTruthy()
    expect((await (await request.get(`/api/projects/${id}`)).json()).components).toEqual([])

    const staged = await client.tool('stage_batch', { projectId: id, proposalId: proposal.id, batch })
    const repeated = await client.tool('stage_batch', { projectId: id, proposalId: proposal.id, batch })
    expect(repeated.structuredContent.revision).toBe(staged.structuredContent.revision)
    expect(repeated.structuredContent.objects.shop).toBe(staged.structuredContent.objects.shop)

    const work = await (await request.get(`/api/projects/${id}?proposal=${proposal.id}`)).json()
    expect(work.components.map((item: { name: string }) => item.name)).toEqual(['Магазин'])
    const diff = (await client.tool('preview_proposal', { projectId: id, proposalId: proposal.id })).structuredContent
    expect(diff.changes.length).toBeGreaterThan(0)
    expect(diff.conflicts).toEqual([])
  } finally {
    client.close()
  }
})
