/// <reference types="vite/client" />
import { MantineProvider } from '@mantine/core'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/ibm-plex-sans'
import '@mantine/core/styles.css'
import '@xyflow/react/dist/style.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/app.css'
import './styles/workspace.css'
import './styles/canvas.css'
import './styles/design-v8.css'
import App from './app/App'
import { theme } from './app/theme'
import { readThemePreference } from './app/themePreference'

createRoot(document.getElementById('root')!).render(
  <MantineProvider theme={theme} defaultColorScheme={readThemePreference()}>
    <App />
  </MantineProvider>,
)
