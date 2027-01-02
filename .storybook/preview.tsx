import { Suspense, use, useEffect, useState } from 'react'
import { DocsContainer } from '@storybook/addon-docs/blocks'
import { GLOBALS_UPDATED } from 'storybook/internal/core-events'
import { themes } from 'storybook/theming'
import { I18nProvider } from '@lingui/react'
import { getI18n } from '../src/lib/i18n/i18n'
import { Toaster } from '../src/components/ui/toast'
import type { ComponentProps } from 'react'
import type { I18n } from '@lingui/core'
import type { Decorator, Preview } from '@storybook/tanstack-react'

import type { Locale } from '../src/lib/i18n/locale'

import '../src/styles/global.css'

// Mirrors how the app will switch themes: tokens flip on <html data-theme>. "system" removes
// the attribute so prefers-color-scheme decides.
const withTheme: Decorator = (Story, context) => {
  const theme = context.globals.theme as Theme
  if (theme === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
  return Story()
}

type Theme = 'system' | 'light' | 'dark'
type ToolbarGlobals = { theme: Theme; locale: Locale }

const initialGlobals: ToolbarGlobals = { theme: 'light', locale: 'zh-TW' }

// Stories render in the locale picked on the toolbar (zh-TW by default, as on cofacts.tw), with
// the same catalogs and I18nProvider as the app's root route.
const withI18n: Decorator = (Story, { loaded }) => (
  <I18nProvider i18n={loaded.i18n as I18n}>{Story()}</I18nProvider>
)

// The app's one <Toaster />, as in the root route, so any story can call `toast.add()`. A Docs page
// renders all of a component's stories, and each Toaster would show the same toast, so there
// ThemedDocsContainer renders one for the page.
const withToaster: Decorator = (Story, { viewMode }) => (
  <>
    {viewMode !== 'docs' && <Toaster />}
    {Story()}
  </>
)

type DocsContext = ComponentProps<typeof DocsContainer>['context']

const prefersDark = () =>
  window.matchMedia('(prefers-color-scheme: dark)').matches

// The docs page chrome (background, text, tables) has its own Storybook theme, separate from our
// tokens. Follow the toolbar's globals so the Docs page and the stories in it flip together.
function useToolbarGlobals(context: DocsContext) {
  const [toolbar, setToolbar] = useState<ToolbarGlobals>(() => {
    try {
      const story = context.getStoryContext(context.storyById())
      return story.globals as ToolbarGlobals
    } catch {
      return initialGlobals
    }
  })
  useEffect(() => {
    const onUpdate = ({ globals }: { globals: ToolbarGlobals }) =>
      setToolbar(globals)
    context.channel.on(GLOBALS_UPDATED, onUpdate)
    return () => context.channel.off(GLOBALS_UPDATED, onUpdate)
  }, [context])
  return toolbar
}

function DocsToaster({ locale }: { locale: Locale }) {
  return (
    <I18nProvider i18n={use(getI18n(locale))}>
      <Toaster />
    </I18nProvider>
  )
}

const ThemedDocsContainer = ({
  children,
  context,
}: ComponentProps<typeof DocsContainer>) => {
  const { theme, locale } = useToolbarGlobals(context)
  const dark = theme === 'dark' || (theme === 'system' && prefersDark())
  return (
    <DocsContainer context={context} theme={dark ? themes.dark : themes.light}>
      <Suspense>
        <DocsToaster locale={locale} />
      </Suspense>
      {children}
    </DocsContainer>
  )
}

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Color scheme',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'system', title: 'System' },
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
    locale: {
      description: 'UI language (the host picks it in the app)',
      toolbar: {
        title: 'Language',
        icon: 'globe',
        items: [
          { value: 'zh-TW', title: '繁體中文' },
          { value: 'en', title: 'English' },
          { value: 'ja', title: '日本語' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals,
  loaders: [
    async ({ globals }) => ({ i18n: await getI18n(globals.locale as Locale) }),
  ],
  // Autodocs: every component gets a Docs page that renders all its stories together.
  tags: ['autodocs'],
  decorators: [withToaster, withTheme, withI18n],
  parameters: {
    docs: { container: ThemedDocsContainer },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
}

export default preview
