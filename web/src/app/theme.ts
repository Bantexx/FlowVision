import { createTheme } from '@mantine/core'

/** Shared design tokens with the CSS custom properties in styles/tokens.css. */
export const theme = createTheme({
  primaryColor: 'corporate',
  primaryShade: { light: 6, dark: 5 },
  defaultRadius: 'md',
  fontFamily: 'var(--fv-font)',
  headings: {
    fontFamily: 'var(--fv-font-display)',
    fontWeight: '620',
  },
  colors: {
    corporate: ['#eef3ff', '#dbe6ff', '#b9cdff', '#8fadff', '#6b91ff', '#4a78ff', '#2f6bff', '#1f5ee8', '#1849bb', '#123a93'],
  },
  radius: { md: '10px', lg: '12px' },
})
