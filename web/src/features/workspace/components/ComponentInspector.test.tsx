// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { expect, it, vi } from 'vitest'
import { ComponentInspector } from './ComponentInspector'

vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
vi.stubGlobal('ResizeObserver', class { observe() {}; unobserve() {}; disconnect() {} })

it('keeps the typed name when a different saved name arrives during refresh', () => {
  const component = { id: 'service', name: 'Original', description: '', parentId: null, kind: 'Service' as const, status: 'Active' as const, blockId: null }
  const inspector = (name: string) => <MantineProvider env="test">
    <ComponentInspector component={{ ...component, name }} components={[component]} blocks={[]}
      disabled={false} readonly={false} hasDetail={false} expanded={false} onToggleExpanded={() => {}}
      onSelect={() => {}} position={async () => false} write={async () => undefined} />
  </MantineProvider>
  const view = render(inspector('Original'))
  const input = screen.getByRole('textbox', { name: 'Имя компонента' })
  fireEvent.change(input, { target: { value: 'Local edit' } })
  view.rerender(inspector('Remote edit'))
  expect(input).toHaveValue('Local edit')
})
