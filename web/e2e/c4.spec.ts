import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext } from '@playwright/test'

const sample = JSON.parse(readFileSync(new URL('../../samples/store-c4.json', import.meta.url), 'utf8'))

async function store(request: APIRequestContext) {
  const created = await request.post('/api/projects/import', { data: sample })
  expect(created.ok(), await created.text()).toBeTruthy()
  const { id } = await created.json()
  return '/projects/' + id
}

test('opens nested C4 views by keyboard and shows an existing component on another map', async ({ page, request }) => {
  await page.goto(await store(request))
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  await expect(page.getByRole('banner').getByText('Контекст системы · L1', { exact: true })).toBeVisible()
  for (const name of ['Магазин', 'Orders API', 'Оформление заказа']) {
    const button = canvas.getByRole('button', { name: 'Открыть состав: ' + name, exact: true })
    await button.focus()
    await button.press('Enter')
  }
  await expect(page.getByRole('banner').getByText('Детализация компонента', { exact: true })).toBeVisible()
  await expect(canvas.getByRole('group', { name: 'Резервирование' })).toBeVisible()
  await page.getByRole('button', { name: 'На уровень выше' }).click()
  await expect(page.getByRole('banner').getByText('Компоненты контейнера · L3', { exact: true })).toBeVisible()

  await canvas.getByRole('button', { name: 'Добавить вид' }).click()
  await page.getByRole('textbox', { name: 'Название', exact: true }).fill('Возврат')
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Возврат' })).toBeVisible()
  const sidebar = page.getByRole('navigation', { name: 'Карты и компоненты' })
  await sidebar.getByRole('button', { name: 'Добавить', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Показать существующий' }).click()
  await page.getByRole('combobox', { name: 'Объект модели' }).selectOption({ label: 'Магазин / Orders API / Оформление заказа' })
  await page.getByRole('button', { name: 'Показать на карте' }).click()
  await expect(canvas.getByRole('group', { name: 'Оформление заказа', exact: true })).toBeVisible()
  await page.reload()
  await expect(canvas.getByRole('group', { name: 'Оформление заказа', exact: true })).toBeVisible()
})

test('keeps per-map display settings with the project and its publication', async ({ page, request }) => {
  const url = await store(request)
  const id = url.split('/').pop()
  await page.goto(url)
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  await canvas.getByRole('button', { name: 'Открыть состав: Магазин', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Контейнеры магазина', exact: true })).toBeVisible()
  const inspector = page.getByRole('complementary', { name: 'Инспектор' })
  const statuses = inspector.getByRole('checkbox', { name: 'Показывать статусы' })
  const technologies = inspector.getByRole('checkbox', { name: 'Показывать технологии' })
  await expect(statuses).toBeChecked()
  await expect(technologies).not.toBeChecked()
  expect(await canvas.locator('.status-badge').count()).toBeGreaterThan(0)

  await statuses.click()
  await technologies.click()
  await expect(statuses).not.toBeChecked()
  await expect(technologies).toBeChecked()
  await expect(canvas.locator('.status-badge')).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Контейнеры магазина', exact: true })).toBeVisible()
  await expect(inspector.getByRole('checkbox', { name: 'Показывать статусы' })).not.toBeChecked()
  await expect(inspector.getByRole('checkbox', { name: 'Показывать технологии' })).toBeChecked()
  await expect(canvas.locator('.status-badge')).toHaveCount(0)

  const tree = await (await request.get('/api/projects/' + id)).json()
  const summary = tree.diagrams.find((item: { viewKind: string }) => item.viewKind === 'Containers')
  const map = (await (await request.get('/api/projects/' + id + '/diagrams/' + summary.id)).json()).diagram
  expect(map.showStatuses).toBe(false)
  expect(map.showTechnologies).toBe(true)
  const published = await request.post('/api/projects/' + id + '/versions', { data: { name: 'Display', revision: tree.revision } })
  expect(published.ok(), await published.text()).toBeTruthy()
  const snapshot = await (await request.get('/api/projects/' + id + '/diagrams/' + map.id + '?version=' + (await published.json()).id)).json()
  expect(snapshot.diagram.showStatuses).toBe(false)
  expect(snapshot.diagram.showTechnologies).toBe(true)
})

test.describe('узкий экран', () => {
  test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })

  test('edits relationship geometry and closes the inspector on the same map', async ({ page, request }) => {
    await page.goto(await store(request))
    const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
    await canvas.getByRole('button', { name: 'Переместить подпись: Оформляет заказ' }).click()
    const inspector = page.getByRole('complementary', { name: 'Инспектор' })
    await inspector.getByRole('button', { name: 'Под прямым углом', exact: true }).click()
    await expect(inspector.getByRole('button', { name: 'Под прямым углом', exact: true })).toHaveAttribute('aria-pressed', 'true')
    const before = page.url()
    await inspector.getByRole('button', { name: 'Закрыть инспектор' }).click()
    await expect(page).toHaveURL(before)
    await expect(canvas.getByRole('button', { name: 'Переместить подпись: Оформляет заказ' })).toBeVisible()
  })
})
