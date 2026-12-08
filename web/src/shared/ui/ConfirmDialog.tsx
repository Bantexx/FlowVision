import { Button, Group, Modal, Text } from '@mantine/core'

export type ConfirmRequest = {
  title: string
  message: string
  confirmLabel?: string
  action: () => void | Promise<void>
}

export function ConfirmDialog({ request, onClose, busy }: {
  request: ConfirmRequest | null
  onClose: () => void
  busy: boolean
}) {
  return <Modal opened={Boolean(request)} onClose={onClose} centered title={request?.title} size="sm">
    <Text size="sm" c="dimmed">{request?.message}</Text>
    <Group justify="flex-end" mt="md">
      <Button variant="default" onClick={onClose}>Отмена</Button>
      <Button color="red" loading={busy} onClick={() => { void request?.action(); onClose() }}>
        {request?.confirmLabel ?? 'Удалить'}
      </Button>
    </Group>
  </Modal>
}
