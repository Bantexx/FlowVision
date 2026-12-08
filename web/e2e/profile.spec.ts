import { expect, test } from '@playwright/test'
import type { Component, Diagram, Placement, Relationship } from '../src/shared/api/types'

for (const [services, componentsPerService, leavesPerComponent, total] of [[30, 3, 3, 390], [50, 5, 8, 2300]]) {
  test('measures the canvas and retained heap for ' + total + ' components', async ({ page, context }, info) => {
    const tree: Component[] = []
    const root: Diagram = { id: 'overview', name: 'Обзор нагрузки', scopeId: null }
    const maps = [root]
    const placements: Record<string, Placement[]> = { [root.id]: [] }
    const relationships: Relationship[] = []
    function node(id: string, name: string, diagram: string, index: number, parentId: string | null) {
      tree.push({ id, name, description: '', parentId, kind: 'Service', status: 'Active', blockId: null })
      placements[diagram].push({ componentId: id, x: 40 + 220 * (index % 8), y: 40 + 105 * Math.floor(index / 8) })
    }
    function detail(scopeId: string, name: string) {
      const id = scopeId + '-map'
      maps.push({ id, name, scopeId })
      placements[id] = []
      return id
    }
    for (let i = 0; i < services; i++) {
      const service = 'service-' + i
      node(service, 'Сервис ' + i, root.id, i, null)
      const serviceMap = detail(service, 'Сервис ' + i)
      relationships.push({ id: 'edge-' + i, name: 'Запрос', sourceId: service, targetId: 'service-' + (i + 1) % services, protocol: 'Other' })
      for (let j = 0; j < componentsPerService; j++) {
        const component = service + '-component-' + j
        node(component, 'Компонент ' + j, serviceMap, j, service)
        const componentMap = detail(component, 'Компонент ' + j)
        for (let k = 0; k < leavesPerComponent; k++) node(component + '-leaf-' + k, 'Модуль ' + k, componentMap, k, component)
      }
    }
    expect(tree).toHaveLength(total)
    const base = '/projects/profile-' + total
    const api = '/api' + base
    const overview = base + '/diagrams/' + root.id
    const firstDetail = base + '/diagrams/service-0-map'
    const secondDetail = base + '/diagrams/service-0-component-0-map'
    await page.route(/\/api\/projects(?:\/|$)/, async route => {
      const url = new URL(route.request().url())
      if (route.request().method() === 'PUT' && url.pathname.includes('/placements/')) {
        const card = placements[root.id].find(item => url.pathname.endsWith('/' + item.componentId))
        if (card) {
          const coords = route.request().postDataJSON()
          card.x = coords.x
          card.y = coords.y
          return route.fulfill({ json: card })
        }
      }
      const diagram = maps.find(map => url.pathname === api + '/diagrams/' + map.id)
      if (diagram) {
        const cards = placements[diagram.id]
        const visible = new Set(cards.map(card => card.componentId))
        return route.fulfill({ json: { diagram, revision: 1, placements: cards,
          components: tree.filter(item => visible.has(item.id)), relationships: diagram === root ? relationships : [],
          availableRelationships: [], flows: [], rootDiagramId: root.id } })
      }
      if (url.pathname === api) return route.fulfill({ json: { id: 'profile-' + total,
        name: 'Профиль ' + total, revision: 1, components: tree, diagrams: maps, blocks: [] } })
      if (url.pathname === api + '/relationships') return route.fulfill({ json: relationships })
      if (url.pathname === api + '/versions' || url.pathname === '/api/projects') return route.fulfill({ json: [] })
      return route.fallback()
    })

    const cdp = await context.newCDPSession(page)
    const heap = async () => {
      await cdp.send('HeapProfiler.collectGarbage')
      return (await cdp.send('Runtime.getHeapUsage')).usedSize
    }
    const starting = Date.now()
    await page.goto(overview)
    const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
    const cards = canvas.locator('.react-flow__node')
    await expect(cards).toHaveCount(services)
    const openingMs = Date.now() - starting
    const beforeHeap = await heap()

    const at = await canvas.getByText('Сервис 0', { exact: true }).boundingBox()
    expect(at).toBeTruthy()
    const browserTiming = await page.evaluateHandle(() => {
      const samples: number[] = []
      let last: number | undefined
      let handle = requestAnimationFrame(function tick(now) {
        if (last !== undefined) samples.push(now - last)
        last = now
        handle = requestAnimationFrame(tick)
      })
      return { stop() { cancelAnimationFrame(handle); return samples } }
    })
    await page.mouse.move(at!.x + at!.width / 2, at!.y + at!.height / 2)
    await page.mouse.wheel(0, -200)
    await page.getByRole('button', { name: 'Показать всю карту' }).click()
    const card = await canvas.getByText('Сервис 0', { exact: true }).boundingBox()
    expect(card).toBeTruthy()
    await page.mouse.move(card!.x + card!.width / 2, card!.y + card!.height / 2)
    await page.mouse.down()
    await page.mouse.move(card!.x + card!.width / 2 + 25, card!.y + card!.height / 2 + 20, { steps: 16 })
    await page.mouse.up()
    const frames = await browserTiming.evaluate(sample => sample.stop())
    await browserTiming.dispose()

    const depths: number[] = []
    for (let iteration = 0; iteration < 6; iteration++) {
      const began = Date.now()
      await page.getByRole('navigation', { name: 'Карты и компоненты' }).getByRole('button', { name: 'Сервис 0', exact: true }).click()
      await page.getByRole('button', { name: 'Открыть состав' }).click()
      await expect(page).toHaveURL(new RegExp(firstDetail + '$'))
      await expect(cards).toHaveCount(componentsPerService)
      await canvas.getByText('Компонент 0', { exact: true }).click()
      await page.getByRole('button', { name: 'Открыть состав' }).click()
      await expect(page).toHaveURL(new RegExp(secondDetail + '$'))
      await expect(cards).toHaveCount(leavesPerComponent)
      depths.push(Date.now() - began)
      await page.getByRole('navigation', { name: 'Уровни карты' }).getByRole('button', { name: root.name }).click()
      await expect(cards).toHaveCount(services)
    }
    const sortedFrames = [...frames].sort((a, b) => a - b)
    const result = {
      components: total, overviewCards: services, openingMs, detailNavigationMs: depths,
      heapBeforeBytes: beforeHeap, heapAfterBytes: await heap(),
      frames: frames.length, frameP95Ms: Math.round(sortedFrames[Math.floor(sortedFrames.length * 0.95)] ?? 0),
      maximumFrameMs: Math.round(Math.max(0, ...frames)),
    }
    console.log(JSON.stringify(result))
    await info.attach('canvas-profile', { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
  })
}


