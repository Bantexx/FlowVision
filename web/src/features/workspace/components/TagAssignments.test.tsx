// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Tree } from '../../../shared/api/types'
import { TagAssignments } from './TagAssignments'

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('ResizeObserver', class { observe() {}; unobserve() {}; disconnect() {} })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const tree: Tree = {
  id: 'project', name: 'Проект', revision: 1, components: [], diagrams: [], blocks: [],
  tagGroups: [{ id: 'criticality', name: 'Критичность' }],
  tagValues: [{ id: 'high', groupId: 'criticality', name: 'Высокая', color: '#bb3344' }],
  componentTags: [{ objectId: 'payments', groupId: 'criticality', valueId: 'high' }],
}

it('shows a component tag before the editor opens', () => {
  render(<MantineProvider env="test">
    <TagAssignments tree={tree} kind="components" id="payments" readonly={false} busy={false} write={vi.fn()} />
  </MantineProvider>)

  expect(screen.getByText('Критичность · Высокая')).toBeVisible()
  expect(screen.queryByRole('textbox', { name: 'Критичность' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Изменить теги' }))
  expect(screen.getByRole('textbox', { name: 'Критичность' })).toHaveValue('Высокая')
})

it('offers to assign tags to an untagged relationship', () => {
  render(<MantineProvider env="test">
    <TagAssignments tree={tree} kind="relationships" id="call" readonly={false} busy={false} write={vi.fn()} />
  </MantineProvider>)

  expect(screen.getByRole('button', { name: 'Назначить теги' })).toBeVisible()
  expect(screen.queryByText('Критичность · Высокая')).toBeNull()
})
