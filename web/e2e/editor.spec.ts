import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

type Item = { id: string; name: string }

async function write<T = Item>(request: APIRequestContext, path: string, data: object, method = 'POST'): Promise<T> {
  const response = await request.fetch('/api/projects' + path, { method, data })
  expect(response.ok(), await response.text()).toBeTruthy()
  return response.json()
}

async function fixture(request: APIRequestContext) {
  const project = await write(request, '', { name: 'Платежи' })
  const path = '/' + project.id
  const map = await write(request, path + '/diagrams', { name: 'Обзор', revision: 0 })
  const url = '/projects' + path + '/diagrams/' + map.id
  const service = await write(request, path + '/components', { name: 'Оплата', diagramId: map.id, revision: 1 })
  return { path, map, service, url }
}

const model = (page: Page) => page.getByRole('navigation', { name: 'Карты и компоненты' })

test('opens a consumer from project dependencies in a draft and a publication', async ({ page, request }) => {
  const project = await write(request, '/import', {
    name: 'Зависимости оплаты',
    diagrams: [{ key: 'overview', name: 'Обзор' }, { key: 'calls', name: 'Вызовы' }],
    components: [
      { key: 'payments', name: 'Оплата', diagrams: ['overview', 'calls'] },
      { key: 'checkout', name: 'Магазин', diagrams: ['calls'] },
    ],
    relationships: [{ source: 'checkout', target: 'payments', name: 'Оплатить заказ', protocol: 'Http', diagrams: ['calls'] }],
  })
  const path = '/' + project.id
  const { revision, diagrams } = await (await request.get('/api/projects' + path)).json() as { revision: number; diagrams: Item[] }
  const overview = diagrams.find(map => map.name === 'Обзор')!
  const calls = diagrams.find(map => map.name === 'Вызовы')!
  const version = await write(request, path + '/versions', { name: 'Релиз оплаты', revision })
  const route = '/projects' + path + '/diagrams/'
  const inspector = page.getByRole('complementary', { name: 'Инспектор' }).locator('.inspector-section:visible')

  for (const query of ['', '?version=' + version.id]) {
    await page.goto(route + overview.id + query)
    await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
    await inspector.getByRole('button', { name: 'Зависимости проекта' }).click()
    await expect(inspector.getByText('Оплатить заказ')).toBeVisible()
    await expect(inspector.getByText('Магазин → Оплата')).toBeVisible()
    await inspector.getByRole('button', { name: 'Вызовы', exact: true }).click()
    await expect(page).toHaveURL(route + calls.id + query)
    await expect(inspector.getByRole('heading', { name: 'Магазин' })).toBeAttached()
  }
})

test('applies project tags on both maps without writing when the slice changes', async ({ page, request }) => {
  const project = await write(request, '/import', {
    name: 'Срез риска',
    diagrams: [{ key: 'overview', name: 'Обзор' }, { key: 'calls', name: 'Вызовы' }],
    components: [{ key: 'payments', name: 'Оплата', diagrams: ['overview', 'calls'] }],
    tagGroups: [{ key: 'risk', name: 'Риск', values: [{ key: 'high', name: 'Высокий', color: '#bb3344' }] }],
  })
  const path = '/' + project.id
  const treePath = '/api/projects' + path
  const before = await (await request.get(treePath)).json()
  const firstMap = before.diagrams.find((map: Item) => map.name === 'Обзор')
  const group = before.tagGroups[0]
  await page.goto('/projects' + path + '/diagrams/' + firstMap.id)
  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  const inspector = page.getByRole('complementary', { name: 'Инспектор' })
  await inspector.getByRole('button', { name: 'Назначить теги' }).click()
  await inspector.getByRole('textbox', { name: 'Риск', exact: true }).click()
  const saved = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/tags/' + group.id))
  await page.getByRole('option', { name: 'Высокий' }).click()
  expect((await saved).ok()).toBeTruthy()
  await expect(inspector.getByText('Риск · Высокий')).toBeVisible()
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  const slice = canvas.getByRole('combobox', { name: 'Подсветка карты' })
  const card = canvas.getByRole('group', { name: 'Оплата' })
  await expect(slice).toHaveValue('')
  await slice.selectOption(group.id)
  await expect(card.getByRole('img', { name: 'Высокий' })).toBeVisible()
  await model(page).getByRole('link', { name: 'Вызовы' }).click()
  await expect(slice).toHaveValue('')
  await slice.selectOption(group.id)
  await expect(card.getByRole('img', { name: 'Высокий' })).toBeVisible()
  await page.reload()
  await expect(slice).toHaveValue(group.id)
  expect((await (await request.get(treePath)).json()).revision).toBe(before.revision + 1)
})

test('opens component and relationship usages from a technology in a publication', async ({ page, request }) => {
  const project = await write(request, '/import', {
    name: 'Каталог оплаты',
    diagrams: [{ key: 'map', name: 'Обзор' }],
    technologies: [{ key: 'kafka', name: 'Kafka', category: 'Очереди' }],
    components: [{ key: 'payments', name: 'Оплата', technologies: ['kafka'] }, { key: 'caller', name: 'Магазин' }],
    relationships: [{ source: 'caller', target: 'payments', name: 'Оплатить заказ', protocol: 'Http', technologies: ['kafka'] }],
  })
  const path = '/' + project.id
  const { revision, diagrams } = await (await request.get('/api/projects' + path)).json()
  const version = await write(request, path + '/versions', { name: 'Релиз каталога', revision })
  await page.goto('/projects' + path + '/diagrams/' + diagrams[0].id + '?version=' + version.id)
  const inspector = page.getByRole('complementary', { name: 'Инспектор' })

  await page.getByRole('button', { name: 'Технологии проекта' }).click()
  await page.getByRole('dialog').getByLabel('Технология', { exact: true }).click()
  await page.getByRole('option', { name: 'Kafka', exact: true }).click()
  await page.getByRole('button', { name: 'Компонент · Оплата' }).click()
  await expect(inspector.getByRole('heading', { name: 'Оплата' })).toBeAttached()

  await page.getByRole('button', { name: 'Технологии проекта' }).click()
  await page.getByRole('dialog').getByLabel('Технология', { exact: true }).click()
  await page.getByRole('option', { name: 'Kafka', exact: true }).click()
  await page.getByRole('button', { name: 'Связь · Оплатить заказ' }).click()
  await expect(inspector.getByRole('region', { name: 'Карточка связи' }).getByText('Оплатить заказ')).toBeVisible()
})

test('opens a consumer from a legacy import without exposing project teams', async ({ page, request }) => {
  const project = await write(request, '/import', {
    name: 'Владельцы оплаты',
    diagrams: [{ key: 'map', name: 'Обзор' }],
    teams: [{ key: 'store', name: 'Розница', contact: 'retail@example.test' }],
    components: [
      { key: 'payments', name: 'Оплата' },
      { key: 'caller', name: 'Магазин', owner: 'store' },
      { key: 'catalog', name: 'Каталог', owner: 'store' },
    ],
    relationships: [{ source: 'caller', target: 'payments', name: 'Запрос оплаты' }],
    tagGroups: [{ key: 'risk', name: 'Риск' }],
  })
  const path = '/' + project.id
  const { diagrams } = await (await request.get('/api/projects' + path)).json()
  await page.goto('/projects' + path + '/diagrams/' + diagrams[0].id)
  const inspector = page.getByRole('complementary', { name: 'Инспектор' })
  await expect(page.getByRole('button', { name: 'Теги проекта' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Команды проекта' })).toHaveCount(0)
  await expect(page.getByRole('option', { name: 'Команды', exact: true })).toHaveCount(0)
  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  await expect(inspector.getByLabel('Команда-владелец')).toHaveCount(0)
  await inspector.getByRole('button', { name: 'Зависимости проекта' }).click()
  await inspector.getByRole('button', { name: 'Магазин', exact: true }).click()
  await expect(inspector.getByRole('heading', { name: 'Магазин' })).toBeAttached()
})

test('records and resolves a documentation note from the component card', async ({ page, request }) => {
  const { url, path } = await fixture(request)
  await page.goto(url)
  const inspector = page.getByRole('complementary', { name: 'Инспектор' })
  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  await inspector.getByText('Актуальность', { exact: true }).click()
  await inspector.getByLabel('Репозиторий GitHub').fill('acme/payments')
  await inspector.getByRole('textbox', { name: /^Ветка/ }).fill('main')
  await inspector.getByLabel('Путь в репозитории').fill('src/Pay.cs')
  await inspector.getByRole('button', { name: 'Сохранить привязку' }).click()
  await expect(inspector.getByRole('link', { name: /src\/Pay.cs/ })).toBeVisible()
  await inspector.getByLabel('Новое замечание').fill('Описание очереди устарело')
  await inspector.getByRole('button', { name: 'Добавить замечание' }).click()
  await expect(inspector.getByText('Описание очереди устарело')).toBeVisible()
  await inspector.getByText('Зафиксировать решение').click()
  await inspector.getByRole('textbox', { name: /^Решение/ }).fill('Описание обновлено')
  await inspector.getByRole('button', { name: 'Закрыть замечание' }).click()
  await expect(inspector.getByText('Решение · Описание обновлено')).toBeVisible()
  expect((await (await request.get('/api/projects' + path)).json()).revision).toBe(3)
})

test('edits a proposal in isolation and applies it from the preview', async ({ page, request }) => {
  const { url, path } = await fixture(request)
  await page.goto(url)
  const openProposals = page.getByRole('button', { name: 'Предложения изменений', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Предложения изменений' })
  await openProposals.click()
  await dialog.getByRole('textbox', { name: /^Название предложения/ }).fill('Новый интерфейс оплаты')
  await dialog.getByRole('button', { name: 'Создать предложение' }).click()
  await expect(page).toHaveURL(/\?proposal=[a-f0-9-]+$/)
  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  await page.getByLabel('Имя компонента').fill('Шлюз платежей')
  await page.getByRole('button', { name: 'Сохранить компонент' }).click()
  await expect(model(page).getByRole('button', { name: 'Шлюз платежей', exact: true })).toBeVisible()
  const draft = await (await request.get('/api/projects' + path)).json()
  expect(draft.components[0].name).toBe('Оплата')

  await openProposals.click()
  await dialog.getByRole('button', { name: 'Сравнить' }).click()
  await expect(dialog.getByText('Изменено · Компоненты · Шлюз платежей · Название')).toBeVisible()
  await dialog.getByRole('button', { name: 'Применить предложение' }).click()
  await expect(page).toHaveURL(url)
  await expect(model(page).getByRole('button', { name: 'Шлюз платежей', exact: true })).toBeVisible()
})

test('creates a project and a map with a stable direct link', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Новый проект' }).click()
  await page.getByLabel('Название проекта').fill('Архитектура заказов')
  await page.getByRole('button', { name: 'Создать проект' }).click()
  await page.getByRole('button', { name: 'Дерево', exact: true }).click()
  await model(page).getByRole('button', { name: 'Карты', exact: true }).click()
  await page.getByRole('button', { name: 'Новая карта', exact: true }).click()
  await page.getByRole('textbox', { name: /^Название/ }).fill('Обзор заказов')
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Обзор заказов', level: 1 })).toBeVisible()
  await expect(page).toHaveURL(/\/projects\/[^/]+\/diagrams\/[^/]+$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Обзор заказов', level: 1 })).toBeVisible()
  await expect(page.getByText('На карте пока нет карточек')).toBeVisible()
})

test('persists a dragged placement on one map and keeps a shared component name', async ({ page, request }) => {
  const { path, map, service, url } = await fixture(request)
  const second = await write(request, path + '/diagrams', { name: 'Оформление', revision: 2 })
  await write(request, path + '/diagrams/' + second.id + '/placements/' + service.id, { x: 18, y: 27, revision: 3 }, 'PUT')
  await page.goto(url)
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  const card = canvas.getByText('Оплата', { exact: true })
  await expect(card).toBeVisible()
  await page.getByRole('button', { name: 'Приблизить' }).click()
  await page.getByRole('button', { name: 'Показать всю карту' }).click()
  const box = await card.boundingBox()
  expect(box).toBeTruthy()
  const placementSaved = page.waitForResponse(response =>
    response.request().method() === 'PUT' && response.url().endsWith('/placements/' + service.id))
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width / 2 + 88, box!.y + box!.height / 2 + 50, { steps: 8 })
  await page.mouse.up()
  const saved = await (await placementSaved).json()
  expect(saved.x).not.toBe(48)
  const firstView = await (await request.get('/api/projects' + path + '/diagrams/' + map.id)).json()
  expect(firstView.placements[0].x).toBe(saved.x)
  await page.reload()
  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  await expect(page.getByLabel('Координата X')).toHaveValue(String(saved.x))
  await page.getByLabel('Имя компонента').fill('Шлюз оплаты')
  await page.getByRole('button', { name: 'Сохранить компонент' }).click()
  await expect(card).toHaveCount(0)
  await model(page).getByRole('link', { name: 'Оформление' }).click()
  await expect(canvas.getByText('Шлюз оплаты')).toBeVisible()
  await model(page).getByRole('button', { name: 'Шлюз оплаты', exact: true }).click()
  await expect(page.getByLabel('Координата X')).toHaveValue('18')
})

test('a separate browser session keeps the unsaved name after a conflict', async ({ page, browser, request }) => {
  const { url } = await fixture(request)
  const second = await browser.newContext()
  try {
    const other = await second.newPage()
    await Promise.all([page.goto(url), other.goto(url)])
    for (const client of [page, other]) await model(client).getByRole('button', { name: 'Оплата', exact: true }).click()
    await other.getByLabel('Имя компонента').fill('Правка второго сеанса')
    await page.getByLabel('Имя компонента').fill('Правка первого сеанса')
    await page.getByRole('button', { name: 'Сохранить компонент' }).click()
    await expect(model(page).getByRole('button', { name: 'Правка первого сеанса' })).toBeVisible()
    await other.getByRole('button', { name: 'Сохранить компонент' }).click()
    await expect(other.getByRole('alert')).toContainText('Конфликт сохранения')
    await other.getByRole('button', { name: 'Обновить данные' }).click()
    await expect(model(other).getByRole('button', { name: 'Правка первого сеанса' })).toBeVisible()
    await expect(other.getByLabel('Имя компонента')).toHaveValue('Правка второго сеанса')
  } finally { await second.close() }
})

test('a published detail map keeps its components and ordered steps', async ({ page, request }) => {
  const { path, map, service } = await fixture(request)
  const a = await write(request, path + '/components', { name: 'Приём', parentId: service.id, revision: 2 })
  const b = await write(request, path + '/components', { name: 'Проверка', parentId: service.id, revision: 3 })
  const tree = await (await request.get('/api/projects' + path)).json()
  const detail: Item = tree.diagrams.find((item: { scopeId: string }) => item.scopeId === service.id)
  const connection = path + '/diagrams/' + detail.id + '/relationships'
  const requestStep = await write(request, connection, { name: 'Запрос', sourceId: a.id, targetId: b.id, revision: 4 })
  const responseStep = await write(request, connection, { name: 'Ответ', sourceId: b.id, targetId: a.id, revision: 5 })
  const fields = { name: 'Платёж', diagramId: detail.id, ownerId: service.id }
  const flow = await write(request, path + '/flows', { ...fields, steps: [requestStep.id, responseStep.id], revision: 6 })
  const version = await write(request, path + '/versions', { name: 'Исходная версия', revision: 7 })
  await write(request, path + '/components/' + a.id, { name: 'Приём v2', parentId: service.id, revision: 7 }, 'PUT')
  await write(request, path + '/flows/' + flow.id, { ...fields, steps: [responseStep.id], revision: 8 }, 'PUT')

  await page.goto('/projects' + path + '/diagrams/' + map.id + '?version=' + version.id)
  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  await page.getByRole('button', { name: 'Открыть состав' }).click()
  await expect(page).toHaveURL(new RegExp(detail.id + '\\?version=' + version.id))
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  await expect(canvas.getByText('Приём', { exact: true })).toBeVisible()
  await expect(canvas.getByText('Проверка', { exact: true })).toBeVisible()
  await page.getByRole('navigation', { name: 'Рабочая область' }).getByRole('button', { name: 'Потоки' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('textbox', { name: 'Поток', exact: true }).click()
  await page.getByRole('option', { name: 'Платёж' }).click()
  const steps = page.locator('.inspector-section:visible').getByRole('listitem')
  await expect(steps).toHaveText(['Запрос', 'Ответ'])
  await steps.first().getByRole('button').click()
  await expect(steps.first().getByRole('button')).toHaveAttribute('aria-pressed', 'true')
  await expect(canvas.locator('.node-highlight')).toHaveCount(2)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Обзор' })).toBeVisible()
})


test('keeps typed component data while the network is unavailable', async ({ page, request }) => {
  const { path, service, url } = await fixture(request)
  const endpoint = '**/api/projects' + path + '/components/' + service.id
  await page.goto(url)
  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  await page.getByLabel('Имя компонента').fill('Введено без сети')
  await page.route(endpoint, route => route.abort('internetdisconnected'))
  await page.getByRole('button', { name: 'Сохранить компонент' }).click()
  await expect(page.getByRole('alert')).toContainText('Не удалось связаться с сервером')
  await expect(page.getByLabel('Имя компонента')).toHaveValue('Введено без сети')
  await page.unroute(endpoint)
  await page.getByRole('button', { name: 'Сохранить компонент' }).click()
  await expect(model(page).getByRole('button', { name: 'Введено без сети' })).toBeVisible()
})


test('creates a directed relationship and uses it as a flow step', async ({ page, request }) => {
  const { url } = await fixture(request)
  await page.goto(url)
  await page.locator('.edit-dock').getByRole('button', { name: 'Добавить', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Новый компонент' }).click()
  await page.getByRole('textbox', { name: 'Название', exact: true }).fill('База платежей')
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Холст диаграммы' }).getByText('База платежей', { exact: true })).toBeVisible()
  const details = page.getByRole('button', { name: 'Показать детали' })
  if (await details.isVisible()) await details.click()
  await page.getByRole('group', { name: 'Разделы инспектора' }).getByRole('button', { name: /^Связи/ }).click()
  const allLinks = page.getByRole('button', { name: 'Все связи карты' })
  if (await allLinks.isVisible()) await allLinks.click()
  await page.getByRole('textbox', { name: 'Откуда', exact: true }).click()
  await page.getByRole('option', { name: 'Оплата', exact: true }).click()
  await page.getByRole('textbox', { name: 'Куда', exact: true }).click()
  await page.getByRole('option', { name: 'База платежей', exact: true }).click()
  await page.getByRole('textbox', { name: 'Название связи' }).fill('Записать платёж')
  await page.getByRole('button', { name: 'Создать связь' }).click()
  await expect(page.getByText('Оплата → База платежей').first()).toBeVisible()
  await page.getByRole('navigation', { name: 'Рабочая область' }).getByRole('button', { name: 'Потоки' }).click()
  await page.getByRole('button', { name: 'Новый поток' }).click()
  await page.getByRole('textbox', { name: 'Название потока' }).fill('Сохранение платежа')
  await page.getByRole('textbox', { name: 'Связь для шага' }).click()
  await page.getByRole('option', { name: 'Записать платёж' }).click()
  await page.getByRole('button', { name: 'Добавить шаг' }).click()
  await page.getByRole('button', { name: 'Сохранить поток' }).click()
  await expect(page.getByRole('textbox', { name: 'Поток', exact: true })).toHaveValue('Сохранение платежа')
  await page.getByRole('button', { name: 'Записать платёж', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Записать платёж', exact: true })).toHaveAttribute('aria-pressed', 'true')
})


test('reveals component contents in place and remembers the expansion', async ({ page, request }) => {
  const { path, service, url } = await fixture(request)
  await write(request, path + '/components', { name: 'Проверка', parentId: service.id, revision: 2 })
  await page.goto(url)
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  const toggle = canvas.getByRole('button', { name: 'Развернуть состав: Оплата' })
  await expect(toggle).toBeVisible()
  const card = canvas.locator('.react-flow__node-component')
  const overviewWidth = (await card.boundingBox())!.width
  await toggle.click()
  await expect(canvas.getByText('Проверка', { exact: true })).toBeVisible()
  await expect.poll(async () => (await card.boundingBox())!.width).toBeGreaterThan(overviewWidth * 1.35)
  await expect(canvas.getByRole('button', { name: 'Свернуть состав: Оплата' })).toHaveAttribute('aria-expanded', 'true')
  await page.reload()
  await expect(canvas.getByText('Проверка', { exact: true })).toBeVisible()
  await canvas.getByRole('button', { name: 'Свернуть состав: Оплата' }).click()
  await expect(canvas.getByText('Проверка', { exact: true })).toHaveCount(0)
})

test('links children inside an expanded component and renames the line label', async ({ page, request }) => {
  const { path, service, url } = await fixture(request)
  await write(request, path + '/components', { name: 'Приём', parentId: service.id, revision: 2 })
  await write(request, path + '/components', { name: 'Проверка', parentId: service.id, revision: 3 })
  await page.goto(url)
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  await canvas.getByRole('button', { name: 'Развернуть состав: Оплата' }).click()
  const details = page.getByRole('button', { name: 'Показать детали' })
  if (await details.isVisible()) await details.click()
  await page.getByRole('group', { name: 'Разделы инспектора' }).getByRole('button', { name: /^Связи/ }).click()
  const allLinks = page.getByRole('button', { name: 'Все связи карты' })
  if (await allLinks.isVisible()) await allLinks.click()

  await page.getByRole('textbox', { name: 'Откуда', exact: true }).click()
  await page.getByRole('option', { name: 'Приём', exact: true }).click()
  await page.getByRole('textbox', { name: 'Куда', exact: true }).click()
  await page.getByRole('option', { name: 'Проверка', exact: true }).click()
  await page.getByRole('textbox', { name: 'Название связи' }).fill('Проверка 3DS')
  await page.getByRole('button', { name: 'Создать связь' }).click()
  await expect(canvas.getByText('Проверка 3DS', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Изменить надпись: Проверка 3DS' }).click()
  await page.getByLabel('Надпись на линии').fill('3DS-проверка')
  await page.getByRole('button', { name: 'Сохранить надпись' }).click()
  await expect(canvas.getByText('3DS-проверка', { exact: true })).toBeVisible()
})

test('changes the component type and status and keeps them after reload', async ({ page, request }) => {
  const { url } = await fixture(request)
  await page.goto(url)
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  await page.getByRole('textbox', { name: 'Тип', exact: true }).click()
  await page.getByRole('option', { name: 'Хранилище', exact: true }).click()
  await page.getByRole('textbox', { name: 'Статус', exact: true }).click()
  await page.getByRole('option', { name: 'Устаревший', exact: true }).click()
  await page.getByRole('button', { name: 'Сохранить компонент' }).click()
  await expect(canvas.getByText('Хранилище', { exact: true })).toBeVisible()
  await expect(canvas.getByText('Устаревший', { exact: true })).toBeVisible()
  await page.reload()
  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Тип', exact: true })).toHaveValue('Хранилище')
  await expect(canvas.getByText('Устаревший', { exact: true })).toBeVisible()
})

test('creates a logical block, places a component in it and removes the block', async ({ page, request }) => {
  const { url } = await fixture(request)
  await page.goto(url)
  await page.getByRole('button', { name: 'Блок', exact: true }).click()
  await page.getByRole('textbox', { name: 'Название блока' }).fill('Платежи')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.locator('.block-row').filter({ hasText: 'Платежи' })).toBeVisible()

  await model(page).getByRole('button', { name: 'Оплата', exact: true }).click()
  await page.getByRole('textbox', { name: 'Логический блок', exact: true }).click()
  await page.getByRole('option', { name: 'Платежи', exact: true }).click()
  await page.getByRole('button', { name: 'Сохранить компонент' }).click()
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  await expect(canvas.locator('.block-zone-label').filter({ hasText: 'Платежи' })).toBeVisible()

  const row = page.locator('.block-row').filter({ hasText: 'Платежи' })
  await row.hover()
  await row.getByRole('button', { name: 'Удалить блок: Платежи' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить блок' }).click()
  await expect(page.locator('.block-row').filter({ hasText: 'Платежи' })).toHaveCount(0)
})

test('creates a directed block relationship from the canvas and reloads it', async ({ page, request }) => {
  const { path, url } = await fixture(request)
  await write(request, path + '/blocks', { name: 'Платежи', revision: 2 })
  await write(request, path + '/blocks', { name: 'Отчётность', revision: 3 })
  await page.goto(url)

  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  const source = canvas.getByRole('button', { name: 'Блок: Платежи' })
  const target = canvas.getByRole('button', { name: 'Блок: Отчётность' })
  await expect(source).toBeVisible()
  await canvas.getByRole('button', { name: 'Соединить' }).click()
  await source.click()
  await target.click()

  const form = canvas.getByRole('form', { name: 'Новая связь на карте' })
  await expect(form).toContainText('Платежи → Отчётность')
  await form.getByLabel('Название связи').fill('События платежей')
  await form.getByRole('button', { name: 'Создать связь' }).click()
  const label = canvas.getByText('События платежей', { exact: true })
  await expect(label).toBeVisible()
  await page.reload()
  await expect(label).toBeVisible()
})

test('connects block ports by dragging across the canvas', async ({ page, request }) => {
  const { path, url } = await fixture(request)
  const source = await write(request, path + '/blocks', { name: 'Продажи', revision: 2 })
  const target = await write(request, path + '/blocks', { name: 'Склад', revision: 3 })
  await page.goto(url)

  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  const output = canvas.locator(`[data-id="block:${source.id}"] .react-flow__handle.source`)
  const input = canvas.locator(`[data-id="block:${target.id}"] .react-flow__handle.target`)
  await output.dragTo(input)
  await expect(canvas.getByRole('form', { name: 'Новая связь на карте' })).toContainText('Продажи → Склад')
})

test('persists block size and label position without changing the route', async ({ page, request }) => {
  const { path, map, service, url } = await fixture(request)
  const block = await write(request, path + '/blocks', { name: 'Платежи', revision: 2 })
  const diagramPath = path + '/diagrams/' + map.id
  const link = await write(request, diagramPath + '/relationships',
    { name: 'Запрос', sourceId: service.id, targetId: block.id, revision: 3 })
  await page.goto(url)

  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  const resize = canvas.getByRole('button', { name: 'Изменить размер блока: Платежи' })
  const label = canvas.getByRole('button', { name: 'Переместить подпись: Запрос' })
  const line = canvas.locator(`[data-testid="rf__edge-${link.id}"] .flow-edge`)
  let originalRoute: string | null = null

  for (const [handle, endpoint] of [[resize, '/blocks/' + block.id + '/size'], [label, '/relationships/' + link.id + '/style']] as const) {
    await handle.hover()
    if (handle === label) originalRoute = await line.getAttribute('d')
    const bounds = (await handle.boundingBox())!
    const x = bounds.x + bounds.width / 2
    const y = bounds.y + bounds.height / 2
    const save = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith(endpoint))
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 64, y + 56, { steps: 7 })
    await page.mouse.up()
    expect((await save).ok()).toBeTruthy()
  }

  const blockNode = canvas.locator(`[data-id="block:${block.id}"]`)
  const savedView = await (await request.get('/api/projects' + diagramPath)).json()
  expect(savedView.blockSizes).toEqual([expect.objectContaining({ blockId: block.id })])
  expect(savedView.relationshipStyles).toEqual([expect.objectContaining({ relationshipId: link.id })])
  expect(savedView.blockSizes[0].width).toBeGreaterThan(252)
  expect(savedView.blockSizes[0].height).toBeGreaterThan(72)
  expect(savedView.relationshipStyles[0].labelOffset).not.toBe(0)
  await page.reload()
  await expect(blockNode).toHaveCSS('width', savedView.blockSizes[0].width + 'px')
  await expect(line).toHaveAttribute('d', originalRoute!)

  const version = await write(request, path + '/versions', { name: 'Размеры и связи', revision: savedView.revision })
  await page.goto(url + '?version=' + version.id)
  await expect(blockNode).toHaveCSS('width', savedView.blockSizes[0].width + 'px')
  await expect(line).toHaveAttribute('d', originalRoute!)
  await expect(resize).toHaveCount(0)
  await expect(label).toHaveCount(0)
})

test('moves a component within its block without moving the block', async ({ page, request }) => {
  const { path, map, service, url } = await fixture(request)
  const block = await write(request, path + '/blocks', { name: 'Платежи', revision: 2 })
  await write(request, path + '/components/' + service.id, { name: 'Оплата', blockId: block.id, revision: 3 }, 'PUT')
  const diagramPath = path + '/diagrams/' + map.id
  await write(request, diagramPath + '/blocks/' + block.id + '/size', { width: 520, height: 300, revision: 4 }, 'PUT')
  await page.goto(url)

  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  const blockNode = canvas.locator(`[data-id="block:${block.id}"]`)
  const card = canvas.getByRole('group', { name: 'Оплата' })
  await card.hover()
  const start = (await card.boundingBox())!
  const blockTransform = await blockNode.evaluate(node => getComputedStyle(node).transform)
  const saved = page.waitForResponse(response => response.request().method() === 'PUT' &&
    response.url().endsWith(diagramPath + '/placements/' + service.id))
  const x = start.x + start.width / 2
  const y = start.y + start.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 300, y + 220, { steps: 8 })
  await expect(blockNode).toHaveCSS('transform', blockTransform)
  await page.mouse.up()
  expect((await saved).ok()).toBeTruthy()
  const view = await (await request.get('/api/projects' + diagramPath)).json()
  expect(view.blockPlacements).toContainEqual(expect.objectContaining({ blockId: block.id, x: 30, y: 14 }))
  expect(view.placements[0].x).toBeCloseTo(280)
  expect(view.placements[0].y).toBeCloseTo(200)

  const cardTransform = await card.evaluate(node => getComputedStyle(node).transform)
  await page.reload()
  await expect(blockNode).toHaveCSS('transform', blockTransform)
  await expect(card).toHaveCSS('transform', cardTransform)
})

test('persists the positions of a moved empty block and a grouped component', async ({ page, request }) => {
  const { path, map, service, url } = await fixture(request)
  const empty = await write(request, path + '/blocks', { name: 'Отчётность', revision: 2 })
  const populated = await write(request, path + '/blocks', { name: 'Платежи', revision: 3 })
  await write(request, path + '/components/' + service.id, { name: 'Оплата', blockId: populated.id, revision: 4 }, 'PUT')
  await page.goto(url)
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  const diagramPath = '/api/projects' + path + '/diagrams/' + map.id
  const starting = await (await request.get(diagramPath)).json()

  async function moveBlock(id: string, area: 'header' | 'body') {
    const block = canvas.locator(`[data-id="block:${id}"]`)
    const target = area === 'header' ? block.getByRole('button', { name: /^Блок:/ }) : block
    await expect(target).toBeVisible()
    const bounds = (await target.boundingBox())!
    const start = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height * (area === 'header' ? 0.5 : 0.8) }
    const saved = page.waitForResponse(response => response.request().method() === 'PUT' &&
      response.url().endsWith(diagramPath + '/blocks/' + id + '/position'), { timeout: 5000 })
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x + 85, start.y + 34, { steps: 8 })
    await page.mouse.up()
    const response = await saved
    expect(response.ok()).toBeTruthy()
    return { position: await response.json(), delta: response.request().postDataJSON() }
  }

  const emptyMove = await moveBlock(empty.id, 'body')
  await expect(canvas.getByRole('button', { name: 'Соединить' })).toBeEnabled()
  const populatedMove = await moveBlock(populated.id, 'header')
  await page.reload()
  const saved = await (await request.get(diagramPath)).json()
  expect(saved.blockPlacements).toContainEqual(expect.objectContaining(emptyMove.position))
  expect(saved.placements[0].x).toBeCloseTo(starting.placements[0].x + populatedMove.delta.deltaX)
  expect(saved.placements[0].y).toBeCloseTo(starting.placements[0].y + populatedMove.delta.deltaY)
})

test('opens component details and its composition from the card menu and tree', async ({ page, request }) => {
  const { path, service, url } = await fixture(request)
  await write(request, path + '/components', { name: 'Проверка', parentId: service.id, revision: 2 })
  await page.goto(url)
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  const card = canvas.getByText('Оплата', { exact: true })
  await card.click({ button: 'right' })
  const menu = page.getByRole('menu', { name: 'Действия компонента: Оплата' })
  await menu.getByRole('menuitem', { name: 'Раскрыть и приблизить состав' }).click()
  await expect(canvas.getByText('Проверка', { exact: true })).toBeVisible()
  await card.click({ button: 'right' })
  await menu.getByRole('menuitem', { name: 'Открыть детали' }).click()
  await expect(page.getByRole('complementary', { name: 'Инспектор' }).getByLabel('Имя компонента')).toHaveValue('Оплата')

  const tree = model(page)
  const parent = tree.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Оплата', exact: true }) })
  await tree.getByRole('button', { name: 'Вложенные компоненты: Оплата' }).click()
  await expect(parent.getByRole('button', { name: 'Проверка', exact: true })).toBeVisible()
  await parent.getByRole('link', { name: 'Открыть карту состава: Оплата' }).click()
  await expect(tree.getByRole('link', { name: 'Открыть карту состава: Оплата' })).toHaveAttribute('aria-current', 'page')
})

test('navigates between diagram levels from the breadcrumb', async ({ page, request }) => {
  const { path, map, service } = await fixture(request)
  await write(request, path + '/components', { name: 'Приём', parentId: service.id, revision: 2 })
  const tree = await (await request.get('/api/projects' + path)).json()
  const detail = tree.diagrams.find((item: { scopeId: string }) => item.scopeId === service.id)
  await page.goto('/projects' + path + '/diagrams/' + detail.id)
  const levels = page.getByRole('navigation', { name: 'Уровни карты' })
  await expect(levels.getByRole('button', { name: 'Обзор', exact: true })).toBeVisible()
  await expect(levels.getByRole('button', { name: 'Оплата', exact: true })).toHaveAttribute('aria-current', 'page')
  await levels.getByRole('button', { name: 'Оплата', exact: true }).click()
  const card = page.getByRole('region', { name: 'Холст диаграммы' }).getByRole('group', { name: 'Оплата', exact: true })
  await expect(page).toHaveURL(new RegExp(map.id + '$'))
  await expect(card).toHaveClass(/selected/)
  await expect(card).toBeInViewport()
  await page.goto('/projects' + path + '/diagrams/' + detail.id)
  await levels.getByRole('button', { name: 'Обзор', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(map.id + '$'))
  await expect(page.getByRole('heading', { name: 'Обзор' })).toBeVisible()
})

test('adding a project component to a block places it on the current map', async ({ page, request }) => {
  const { path, url } = await fixture(request)
  const block = await write(request, path + '/blocks', { name: 'Платежи', revision: 2 })
  await write(request, path + '/components', { name: 'Очередь платежей', revision: 3 })
  await write(request, path + '/components', { name: 'Хранилище платежей', blockId: block.id, revision: 4 })
  await page.goto(url)
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  await canvas.getByRole('button', { name: 'Блок: Платежи' }).click()
  const inspector = page.getByRole('complementary', { name: 'Инспектор' })
  await inspector.getByLabel('Компонент без блока').click()
  await page.getByRole('option', { name: 'Очередь платежей' }).click()
  await inspector.getByRole('button', { name: 'Добавить в блок' }).click()
  await expect(canvas.getByRole('group', { name: 'Очередь платежей' })).toBeVisible()
  await inspector.getByRole('button', { name: 'Показать на карте: Хранилище платежей' }).click()
  await expect(canvas.getByRole('group', { name: 'Хранилище платежей' })).toBeVisible()
  await page.reload()
  await expect(canvas.getByRole('group', { name: 'Очередь платежей' })).toBeVisible()
  await expect(canvas.getByRole('group', { name: 'Хранилище платежей' })).toBeVisible()
})

test('switches between light and dark themes and keeps the choice', async ({ page, request }) => {
  const { url } = await fixture(request)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(url)
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-mantine-color-scheme', 'light')
  await page.getByRole('button', { name: 'Тёмная тема' }).click()
  await expect(html).toHaveAttribute('data-mantine-color-scheme', 'dark')
  await page.reload()
  await expect(html).toHaveAttribute('data-mantine-color-scheme', 'dark')
  await page.getByRole('button', { name: 'Светлая тема' }).click()
  await expect(html).toHaveAttribute('data-mantine-color-scheme', 'light')
})

test('deletes the whole map after confirmation and keeps the model', async ({ page, request }) => {
  const { path, map, service, url } = await fixture(request)
  const storage = await write(request, path + '/components', { name: 'База', diagramId: map.id, revision: 2 })
  await write(request, path + '/diagrams/' + map.id + '/relationships',
    { name: 'Запрос', sourceId: service.id, targetId: storage.id, revision: 3 })
  await page.goto(url)
  await page.getByRole('button', { name: 'Меню', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Удалить карту' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Компоненты и связи останутся в модели проекта')
  await dialog.getByRole('button', { name: 'Удалить карту' }).click()
  await expect(page).toHaveURL(new RegExp('/projects/[^/]+$'))
  await page.getByRole('button', { name: 'Дерево', exact: true }).click()
  await expect(model(page).getByRole('link', { name: 'Обзор', exact: true })).toHaveCount(0)
  await expect(model(page).getByRole('button', { name: 'База', exact: true })).toBeVisible()
})

test('keeps the canvas and its controls usable on a narrow screen', async ({ page, request }) => {
  const { url } = await fixture(request)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  const canvas = page.getByRole('region', { name: 'Холст диаграммы' })
  await expect(canvas.getByText('Оплата', { exact: true })).toBeVisible()
  const zoom = page.getByRole('button', { name: 'Приблизить' })
  await zoom.scrollIntoViewIfNeeded()
  await expect(zoom).toBeInViewport()
  await expect.poll(() => canvas.locator('.react-flow').evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThan(300)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
