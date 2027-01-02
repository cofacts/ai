import { useEffect, useRef } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'
import type { ReactNode } from 'react'

import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs'

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Set by a tab of the reply editor: the page it opens focuses its own tab. */
    fromEditorTab?: boolean
  }
}

export type EditorTab = 'new' | 'existing'

/**
 * Penpot Content/EditorTab and EditorTab-Mobile: 撰寫新回應 / 使用既有回應 over the two editor
 * pages, /article/:id/reply/new and /article/:id/reply/existing. Each tab is a link to its page
 * and `children` is the panel of the selected one. Arrow keys move between the tabs and Enter
 * opens one, so passing over a tab doesn't leave the page. A tab replaces the history entry, so
 * Back leaves the editor, and the focus stays on the tabs although the page is a new one.
 */
export function EditorTabs({
  selected,
  hrefs,
  children,
}: {
  selected: EditorTab
  hrefs: Record<EditorTab, string>
  children: ReactNode
}) {
  const { t } = useLingui()
  const fromTab = useLocation({ select: ({ state }) => state.fromEditorTab })
  const selectedRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (fromTab) selectedRef.current?.focus({ preventScroll: true })
  }, [fromTab])
  const tabs: ReadonlyArray<{ value: EditorTab; label: string }> = [
    { value: 'new', label: t`Compose a new reply` },
    { value: 'existing', label: t`Use existing replies` },
  ]
  return (
    <Tabs value={selected} className="md:gap-spacing-20">
      <TabsList
        activateOnFocus={false}
        aria-label={t`How to reply`}
        className="gap-spacing-8 border-border-control"
      >
        {tabs.map(({ value, label }) => (
          <TabsTab
            key={value}
            ref={value === selected ? selectedRef : undefined}
            value={value}
            nativeButton={false}
            render={
              <Link to={hrefs[value]} replace state={{ fromEditorTab: true }} />
            }
            className="mb-0 min-h-[44px] min-w-0 whitespace-normal text-center rounded-t-radius-5 border border-b-0 border-border-control px-spacing-12 py-spacing-12 text-type-ui-l text-text-primary data-active:border-transparent data-active:bg-surface-secondary data-active:text-type-ui-l data-active:text-text-on-secondary md:flex-none md:px-spacing-20"
          >
            {label}
          </TabsTab>
        ))}
      </TabsList>
      <TabsPanel value={selected}>{children}</TabsPanel>
    </Tabs>
  )
}
