import { useEffect, useId, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'
import type { ComponentProps } from 'react'

import type { CofactsUser } from '@/lib/auth'
import { Logo } from '@/components/Logo'
import { UserAvatar } from '@/components/UserAvatar'
import { Button, buttonVariants } from '@/components/ui/button'
import { inputBoxClassName } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { BrandIcon } from '@/components/icons/BrandIcon'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { cn } from '@/lib/utils'

/**
 * Where the nav links point. Pages not yet migrated to this app still go to cofacts.tw; switch
 * each to its local path when its route lands (kb doc §2.2).
 */
export const NAV_LINKS = {
  articles: { label: '可疑訊息', href: '/articles' },
  replies: { label: '最新查核', href: '/replies' },
  hoaxForYou: { label: '等你來答', href: '/hoax-for-you' },
  ai: { label: '問問 AI', href: '/ai' },
  tutorial: { label: '使用教學', href: 'https://cofacts.tw/tutorial' },
  about: { label: '關於', href: 'https://cofacts.tw/about' },
  contact: { label: '聯絡我們', href: 'mailto:cofacts@googlegroups.com' },
  report: { label: '回報可疑訊息', href: '/report' },
  line: { label: '加LINE查謠言', href: 'https://line.me/R/ti/p/@cofacts' },
  search: { href: '/search' },
} as const

type NavKey = 'articles' | 'replies' | 'hoaxForYou' | 'ai' | 'tutorial'
const MAIN_ITEMS: ReadonlyArray<NavKey> = [
  'articles',
  'replies',
  'hoaxForYou',
  'ai',
  'tutorial',
]

/**
 * `<Link>` for paths served by this app (client-side navigation keeps the Query cache and
 * skips a full document reload); a plain `<a>` for cofacts.tw, mailto: and other external hrefs.
 */
function NavAnchor({
  href,
  ...props
}: Omit<ComponentProps<'a'>, 'href'> & { href: string }) {
  if (href.startsWith('/')) {
    return <Link to={href} {...props} />
  }
  return <a href={href} {...props} />
}

export type SiteNavUser = Pick<
  CofactsUser,
  'id' | 'name' | 'avatarUrl' | 'avatarType' | 'avatarData'
>

export interface SiteNavProps {
  /** The page this nav is on; that item gets `aria-current="page"` and the underline. */
  current?: NavKey | 'report'
  /** `undefined` while the session is loading. */
  user: SiteNavUser | null | undefined
  /** Number of new fact-checks, shown as a badge on 最新查核 (99+ above 99). */
  newReplyCount?: number
  onLogin: () => void
  onLogout: () => void
}

/**
 * Penpot Layout/Nav (Type = Default / login / search) and Nav-Mobile / Nav-MobileExpanded.
 * Desktop: logo, main links, then LINE · login (or the avatar menu) · 回報可疑訊息 · search.
 * Mobile (below lg, 1024px; the desktop row needs about 940px): logo, search, and a hamburger
 * that opens the dark full menu.
 */
export function SiteNav({
  current,
  user,
  newReplyCount,
  onLogin,
  onLogout,
}: SiteNavProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const menuId = useId()
  const headerRef = useRef<HTMLElement>(null)
  const hamburgerRef = useRef<HTMLButtonElement>(null)
  const searchButtonRef = useRef<HTMLButtonElement>(null)
  const firstItemRef = useRef<HTMLAnchorElement>(null)
  const { t } = useLingui()

  // Mobile menu: it overlays the page, so while it is open nothing else can take focus: the
  // page under it is inert (not focusable, not read out), as are the logo and search button in
  // the bar. Focus starts on the first item; Esc closes and returns focus (a11y guide 06).
  // Like a native modal, Tab past the last item goes to the browser UI and comes back to the
  // close button, so no Tab handler is needed.
  useEffect(() => {
    if (!menuOpen) return
    firstItemRef.current?.focus()

    // Everything beside the header and beside each element around it: __root wraps the nav in its
    // own div, so the page is not the header's sibling. Not <body>'s own children: dialogs and
    // other portals are there, and they show above the menu.
    const rest: Array<HTMLElement> = []
    let inner: Element | null = headerRef.current
    while (inner && inner.parentElement !== document.body) {
      for (const el of inner.parentElement?.children ?? []) {
        if (el !== inner && el instanceof HTMLElement) rest.push(el)
      }
      inner = inner.parentElement
    }
    const wasInert = rest.map((el) => el.inert)
    rest.forEach((el) => (el.inert = true))

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      hamburgerRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    // The menu exists only below lg; widening the window (or rotating a tablet) closes it,
    // otherwise the bar would stay dark with dark links.
    const desktop = window.matchMedia('(min-width: 64rem)')
    const onWiden = () => desktop.matches && setMenuOpen(false)
    desktop.addEventListener('change', onWiden)
    return () => {
      window.removeEventListener('keydown', onKey)
      desktop.removeEventListener('change', onWiden)
      rest.forEach((el, i) => (el.inert = wasInert[i] ?? false))
    }
  }, [menuOpen])

  const closeSearch = () => {
    setSearchOpen(false)
    // The search button is back once the form unmounts; return focus to it (a11y guide 06).
    requestAnimationFrame(() => searchButtonRef.current?.focus())
  }

  return (
    <header ref={headerRef} className="relative z-30 shrink-0">
      <div
        data-surface={menuOpen ? 'dark' : undefined}
        className={cn(
          'flex h-[60px] items-center gap-spacing-32 border-b px-spacing-20 lg:h-spacing-64 lg:px-spacing-48',
          menuOpen
            ? 'border-border-on-dark bg-surface-dark'
            : 'border-border-subtle bg-surface-base',
        )}
      >
        <NavAnchor
          href="/"
          className="flex shrink-0 items-center"
          inert={menuOpen}
          aria-label="Cofacts 真的假的 首頁"
        >
          <Logo onDark={menuOpen} />
        </NavAnchor>

        {searchOpen ? (
          <SearchForm onClose={closeSearch} />
        ) : (
          <>
            <nav aria-label="主選單" className="hidden flex-1 lg:block">
              <ul className="flex items-center gap-spacing-24">
                {MAIN_ITEMS.map((key) => (
                  <li key={key}>
                    <NavItem
                      navKey={key}
                      current={current === key}
                      count={key === 'replies' ? newReplyCount : undefined}
                    />
                  </li>
                ))}
              </ul>
            </nav>

            <div className="ml-auto flex items-center gap-spacing-8">
              <a
                href={NAV_LINKS.line.href}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: 'outline', withIcon: true }),
                  'hidden border-transparent bg-surface-raised xl:inline-flex',
                )}
              >
                <LineMark />
                {NAV_LINKS.line.label}
              </a>
              <AccountControl
                user={user}
                onLogin={onLogin}
                onLogout={onLogout}
                className="hidden lg:flex"
              />
              <NavAnchor
                href={NAV_LINKS.report.href}
                aria-current={current === 'report' ? 'page' : undefined}
                className={cn(
                  buttonVariants({ variant: 'primary', withIcon: true }),
                  'hidden lg:inline-flex',
                )}
              >
                <MaterialIcon name="flag_2" filled />
                {NAV_LINKS.report.label}
              </NavAnchor>
              <Button
                variant={menuOpen ? 'on-dark' : 'outline'}
                size="icon-touch"
                iconStart="search"
                aria-label="搜尋"
                className="border-transparent"
                inert={menuOpen}
                ref={searchButtonRef}
                onClick={() => {
                  setMenuOpen(false)
                  setSearchOpen(true)
                }}
              />
              <Button
                ref={hamburgerRef}
                variant={menuOpen ? 'on-dark' : 'outline'}
                size="icon-touch"
                iconStart={menuOpen ? 'close' : 'menu'}
                aria-label={menuOpen ? '關閉選單' : '開啟選單'}
                aria-expanded={menuOpen}
                aria-controls={menuId}
                className="lg:hidden"
                onClick={() => setMenuOpen((v) => !v)}
              />
            </div>
          </>
        )}
      </div>

      {menuOpen && (
        <nav
          id={menuId}
          aria-label="主選單"
          data-surface="dark"
          className="absolute inset-x-0 top-full flex max-h-[calc(100dvh-60px)] flex-col overflow-y-auto items-center gap-spacing-24 bg-surface-dark px-spacing-64 pt-spacing-24 pb-spacing-32 lg:hidden"
        >
          <ul className="flex flex-col items-center gap-spacing-24">
            {(
              [
                'articles',
                'replies',
                'hoaxForYou',
                'ai',
                'tutorial',
                'about',
                'contact',
              ] as const
            ).map((key, i) => (
              <li key={key}>
                <NavAnchor
                  ref={i === 0 ? firstItemRef : undefined}
                  href={NAV_LINKS[key].href}
                  aria-current={current === key ? 'page' : undefined}
                  // A local link navigates without a reload, so the menu would stay open over
                  // the new page.
                  onClick={() => setMenuOpen(false)}
                  className="text-type-ui-m text-text-on-dark hover:underline aria-[current=page]:underline"
                >
                  {NAV_LINKS[key].label}
                </NavAnchor>
              </li>
            ))}
            <li className="text-type-ui-m text-text-on-dark">LINE:@cofacts</li>
          </ul>
          <div className="flex w-full flex-col gap-spacing-8">
            <NavAnchor
              href={NAV_LINKS.report.href}
              aria-current={current === 'report' ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
              className={cn(
                buttonVariants({ size: 'lg', withIcon: true }),
                'w-full',
              )}
            >
              <MaterialIcon name="flag_2" filled />
              {NAV_LINKS.report.label}
            </NavAnchor>
            <a
              href={NAV_LINKS.line.href}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ variant: 'line', size: 'lg', withIcon: true }),
                'w-full',
              )}
            >
              <BrandIcon name="line" size={22} />
              {NAV_LINKS.line.label}
            </a>
            {user ? (
              <Link
                to="/user"
                search={{ id: user.id }}
                onClick={() => setMenuOpen(false)}
                className={cn(
                  buttonVariants({ variant: 'on-dark', size: 'lg' }),
                  'w-full',
                )}
              >
                {t`My Profile`}
              </Link>
            ) : null}
            {user === undefined ? null : user ? (
              <Button
                variant="on-dark"
                size="lg"
                className="w-full"
                onClick={onLogout}
              >
                登出
              </Button>
            ) : (
              <Button
                variant="on-dark"
                size="lg"
                className="w-full"
                onClick={onLogin}
              >
                登入
              </Button>
            )}
          </div>
        </nav>
      )}
    </header>
  )
}

/** Penpot Layout/NavItem: ui-l text; the current page and hover get a 2px yellow underline. */
function NavItem({
  navKey,
  current,
  count,
}: {
  navKey: NavKey
  current: boolean
  count?: number
}) {
  const { label, href } = NAV_LINKS[navKey]
  const shown = count && count > 0 ? (count > 99 ? '99+' : String(count)) : null
  return (
    <NavAnchor
      href={href}
      aria-current={current ? 'page' : undefined}
      className="group flex flex-col gap-spacing-2 text-type-ui-l whitespace-nowrap text-text-primary no-underline"
    >
      <span className="flex items-center gap-spacing-4">
        {label}
        {shown && (
          <span className="rounded-full bg-status-incorrect px-[6px] py-spacing-2 text-type-ui-xs text-text-on-status">
            <span aria-hidden="true">{shown}</span>
            <span className="sr-only">
              ，{count && count > 99 ? '99 則以上' : `${count} 則`}新訊息
            </span>
          </span>
        )}
      </span>
      <span className="h-spacing-2 w-full bg-transparent group-hover:bg-surface-accent group-aria-[current=page]:bg-surface-accent" />
    </NavAnchor>
  )
}

/** 登入 button, or the avatar with a menu once logged in. */
function AccountControl({
  user,
  onLogin,
  onLogout,
  className,
}: Pick<SiteNavProps, 'user' | 'onLogin' | 'onLogout'> & {
  className?: string
}) {
  const { t } = useLingui()
  if (user === undefined) {
    return (
      <span
        className={cn(
          'block size-[40px] rounded-full bg-surface-raised',
          className,
        )}
        aria-hidden="true"
      />
    )
  }
  if (!user) {
    return (
      <Button
        variant="secondary"
        iconStart="account_circle"
        className={className}
        onClick={onLogin}
      >
        登入
      </Button>
    )
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`${user.name ?? ''} 的帳號選單`}
            className={cn('flex rounded-full', className)}
          />
        }
      >
        <UserAvatar user={user} size={40} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[224px]">
        <div className="flex items-center gap-spacing-12 px-spacing-12 py-spacing-8">
          <UserAvatar user={user} size={40} />
          <span className="min-w-0 flex-1 truncate text-type-ui-m text-text-primary">
            {user.name}
          </span>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem
          closeOnClick
          render={<Link to="/user" search={{ id: user.id }} />}
        >
          {t`My Profile`}
        </DropdownMenuLinkItem>
        <DropdownMenuItem onClick={onLogout}>登出</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Penpot Nav Type = search: the input replaces the links. Submits to the search page. */
function SearchForm({ onClose }: { onClose: () => void }) {
  return (
    <form
      action={NAV_LINKS.search.href}
      role="search"
      className="flex flex-1 items-center gap-spacing-8"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <label className="relative flex-1">
        <span className="sr-only">搜尋</span>
        <MaterialIcon
          name="search"
          className="pointer-events-none absolute top-1/2 left-spacing-12 -translate-y-1/2 text-icon-muted"
        />
        <input
          name="q"
          type="search"
          autoFocus
          placeholder="搜尋可疑訊息或查核報告..."
          className={cn(
            inputBoxClassName,
            'min-h-[36px] py-spacing-8 pr-spacing-12 pl-[40px] text-type-ui-s',
          )}
        />
      </label>
      <Button
        variant="outline"
        size="icon-touch"
        iconStart="close"
        aria-label="關閉搜尋"
        onClick={onClose}
      />
    </form>
  )
}

/** The LINE logo inside a green rounded square (Penpot uses the LINE app icon image here). */
function LineMark() {
  return (
    <span
      className="flex size-spacing-20 items-center justify-center rounded-radius-5 bg-surface-line text-text-on-line"
      aria-hidden="true"
    >
      <BrandIcon name="line" size={16} />
    </span>
  )
}
