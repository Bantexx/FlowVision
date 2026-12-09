// @vitest-environment jsdom
import { useState } from 'react'
import { MantineProvider } from '@mantine/core'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi } from 'vitest'
import type { Route } from '../../app/routing'
import Workspace from './Workspace'

vi.mock('./canvas/MapCanvas', () => ({ MapCanvas: () => null }))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('opens the consumer on a chosen map within the published version', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('ResizeObserver', class { observe() {}; unobserve() {}; disconnect() {} })
  const maps = [
    { id: 'overview', name: 'Обзор', scopeId: null },
    { id: 'checkout', name: 'Оформление', scopeId: null },
    { id: 'calls', name: 'Вызовы', scopeId: null },
  ]
  const components = [{ id: 'payments', name: 'Оплата' }, { id: 'shop', name: 'Магазин' }]
    .map(item => ({ ...item, description: '', parentId: null, kind: 'Service', status: 'Active', blockId: null }))
  const relationship = {
    id: 'pay', name: 'Оплатить заказ', sourceId: 'shop', targetId: 'payments',
    sourceIsBlock: false, targetIsBlock: false, protocol: 'Http',
  }
  const fetchProject = vi.fn(async (url: string) => {
    const { pathname } = new URL(url, 'http://localhost')
    if (pathname.endsWith('/versions')) return Response.json([{ id: 'published', name: 'Релиз' }])
    if (!url.includes('version=published')) return new Response(null, { status: 404 })
    if (pathname.includes('/dependencies/')) return Response.json({
      incoming: [{ relationship, sourceName: 'Магазин', targetName: 'Оплата', diagrams: maps.slice(1) }], outgoing: [],
    })
    if (pathname.endsWith('/relationships')) return Response.json([])
    if (pathname.includes('/diagrams/')) return Response.json({
      diagram: maps.find(map => pathname.endsWith('/' + map.id)), revision: 1,
      placements: [], components, relationships: [], flows: [], rootDiagramId: null,
    })
    return Response.json({ id: 'project', name: 'Проект', revision: 1, diagrams: maps, components, blocks: [] })
  })
  vi.stubGlobal('fetch', fetchProject)

  function Editor() {
    const [route, navigate] = useState<Route>({ project: 'project', diagram: 'overview', version: 'published' })
    return <MantineProvider env="test"><Workspace route={route} navigate={navigate} /></MantineProvider>
  }

  render(<Editor />)
  fireEvent.click(screen.getByRole('button', { name: /Дерево/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Оплата' }))
  const inspector = within(screen.getByRole('complementary', { name: 'Инспектор' }))
  fireEvent.click(inspector.getByRole('button', { name: 'Зависимости проекта' }))
  expect(await inspector.findByText('Оплатить заказ')).toBeVisible()
  expect(inspector.getByText('Магазин → Оплата')).toBeVisible()
  expect(inspector.getByRole('button', { name: 'Вызовы' })).toBeVisible()
  fireEvent.click(inspector.getByRole('button', { name: 'Оформление' }))
  expect(await screen.findByRole('heading', { name: 'Оформление' })).toBeVisible()
  expect(inspector.getByRole('heading', { name: 'Магазин' })).toBeInTheDocument()
  expect(fetchProject).toHaveBeenCalledWith('/api/projects/project/diagrams/checkout?version=published', expect.anything())
})
