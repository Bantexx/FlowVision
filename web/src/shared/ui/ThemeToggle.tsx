import { useComputedColorScheme, useMantineColorScheme } from '@mantine/core'
import { saveThemePreference } from '../../app/themePreference'
import { Icon } from './icons'

export function ThemeToggle() {
  const { setColorScheme } = useMantineColorScheme()
  const computed = useComputedColorScheme('light', { getInitialValueInEffect: false })
  const next = computed === 'dark' ? 'light' : 'dark'
  const label = next === 'dark' ? 'Тёмная тема' : 'Светлая тема'
  return <button type="button" className="icon-button theme-toggle" aria-label={label} title={label}
    onClick={() => { saveThemePreference(next); setColorScheme(next) }}>
    <Icon name={next === 'dark' ? 'moon' : 'sun'} size={17} />
  </button>
}
