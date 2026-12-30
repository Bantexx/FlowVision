import { useState } from 'react'
import { request } from '../../shared/api/client'
import { Alert, Button, PasswordInput, TextInput } from '@mantine/core'
import { BrandMark, BrandWord } from '../../shared/ui/Brand'
import { Icon } from '../../shared/ui/icons'

export function SignIn({ local = false }: { local?: boolean }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const provider = import.meta.env.VITE_FLOWVISION_SIGN_IN_URL?.trim()
  return <div className="sign-in">
    <div className="sign-in-content">
      <a className="brand-lockup" href="/"><BrandMark /><BrandWord /></a>
      <main>
        <h1>Вход в FlowVision</h1>
        {local ? <form className="login-form" onSubmit={async event => {
          event.preventDefault()
          setBusy(true)
          setError('')
          try {
            await request('/login', 'POST', Object.fromEntries(new FormData(event.currentTarget)))
            if (location.pathname.startsWith('/login')) location.replace('/')
            else location.reload()
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Не удалось войти.')
            setBusy(false)
          }
        }}>
          <TextInput label="Логин" name="login" autoComplete="username" required />
          <PasswordInput label="Пароль" name="password" autoComplete="current-password" required />
          {error && <Alert color="red" role="alert">{error}</Alert>}
          <Button loading={busy} type="submit">Войти</Button>
        </form> : provider ? <>
          <p>Используйте корпоративную учётную запись, чтобы открыть проекты.</p>
          <Button component="a" href={provider} fullWidth rightSection={<Icon name="arrow-up-right" />}>
            Войти через SSO
          </Button>
        </> : <p>В этом окружении доступ к проектам открыт.</p>}
        {!local && <a className="sign-in-return" href="/">Перейти к проектам <Icon name="arrow-up-right" size={14} /></a>}
      </main>
    </div>
    <div className="sign-in-art" aria-hidden="true"><img src="/brand/architecture-layers.svg" alt="" /></div>
  </div>
}
