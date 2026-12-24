import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'
import type { ComponentProps, ReactNode } from 'react'
import type { Locale } from '@/lib/i18n/locale'

import { BrandIcon } from '@/components/icons/BrandIcon'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Logo } from '@/components/Logo'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { LOCALES, localizedUrl } from '@/lib/i18n/locale'
import { useLocale } from '@/lib/i18n/useLocale'
import { cn } from '@/lib/utils'

// Addresses from rumors-site constants/urls.js.
const URLS = {
  hackfoldr: 'https://cofacts.tw/hack',
  sourceCode:
    'https://beta.hackfoldr.org/1yXwRJwFNFHNJibKENnLCAV5xB8jnUvEwY_oUq-KcETU/https%253A%252F%252Fhackmd.io%252Fs%252Fr1nfwTrgM',
  medium: 'https://medium.com/cofacts',
  email: 'mailto:cofacts@googlegroups.com',
  facebookGroup:
    'https://www.facebook.com/groups/cofacts/permalink/1959641497601003/',
  line: 'https://line.me/R/ti/p/%40cofacts',
  donate: 'https://ocf.neticrm.tw/civicrm/contribute/transact?id=48',
  g0vGrants: 'https://grants.g0v.tw/power/',
} as const

/** /impact on cofacts.tw's site in the same language, until it is ported to this app. */
const IMPACT_URLS: Record<Locale, string> = {
  'zh-TW': 'https://cofacts.tw/impact',
  en: 'https://en.cofacts.tw/impact',
  ja: 'https://ja.cofacts.tw/impact',
}

/** `<Link>` for this app's own paths, `<a>` for everything else (as SiteNav does). */
function FooterAnchor({
  href,
  ...props
}: Omit<ComponentProps<'a'>, 'href'> & { href: string }) {
  if (href.startsWith('/')) return <Link to={href} {...props} />
  return <a href={href} {...props} />
}

/** Each language in its own name, so readers find theirs whatever the page's language is. */
const LANGUAGE_NAMES: Record<Locale, string> = {
  'zh-TW': '繁體中文',
  en: 'English',
  ja: '日本語',
}

const linkClassName =
  'text-text-on-dark no-underline hover:underline aria-[current=page]:underline'

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <FooterAnchor
        href={href}
        className={cn('inline-block text-type-body-m', linkClassName)}
      >
        {children}
      </FooterAnchor>
    </li>
  )
}

function ContactLink({
  href,
  icon,
  children,
}: {
  href: string
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <li className="flex items-center gap-spacing-20">
      {icon}
      <FooterAnchor
        href={href}
        className={cn(
          'flex h-spacing-24 items-center text-type-ui-m',
          linkClassName,
        )}
      >
        {children}
      </FooterAnchor>
    </li>
  )
}

function FooterColumn({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="flex min-w-[132px] flex-col gap-spacing-20">
      <h2 className="text-type-body-m text-text-on-dark-muted">{title}</h2>
      <ul className="flex flex-col gap-spacing-16">{children}</ul>
    </section>
  )
}

/** Opens the current page on the host of the chosen language. */
function LanguageSelect() {
  const { t } = useLingui()
  const locale = useLocale()
  return (
    <Select
      value={locale}
      onValueChange={(next) => {
        if (next && next !== locale) {
          window.location.assign(localizedUrl(window.location.href, next))
        }
      }}
    >
      <SelectTrigger
        aria-label={t`Language`}
        className="border-border-on-dark-strong bg-surface-dark text-text-on-dark *:text-icon-on-dark"
      >
        {t`Language`}
      </SelectTrigger>
      <SelectContent>
        {LOCALES.map((value) => (
          <SelectItem key={value} value={value} lang={value}>
            {LANGUAGE_NAMES[value]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * The site footer (Penpot Layout/Footer and Footer-Mobile), rendered by `__root.tsx` under every
 * page that doesn't set `staticData.hideGlobalFooter`. The links are rumors-site's
 * AppFooter's. The logo and language come last in the DOM, as on mobile; from `xl` they move to
 * the left of the columns. It is always dark: `surface-dark` with `-on-dark` foregrounds (R4), and
 * `data-surface="dark"` so the global focus ring uses its on-dark inner color.
 */
export function SiteFooter() {
  const { t } = useLingui()
  const locale = useLocale()
  const iconClass = 'shrink-0 text-icon-on-dark'
  return (
    <footer
      data-surface="dark"
      className="mt-auto border-t border-border-on-dark bg-surface-dark text-text-on-dark"
    >
      <div className="flex flex-col gap-spacing-48 p-spacing-32 xl:flex-row xl:justify-between xl:px-spacing-120 xl:py-spacing-48">
        <div className="flex flex-wrap gap-x-spacing-16 gap-y-spacing-48 md:gap-x-spacing-48">
          <FooterColumn title={t`Fact Check`}>
            <FooterLink href="/articles">
              {t({ message: 'Messages', context: 'App layout' })}
            </FooterLink>
            <FooterLink href="/replies">
              {t({ message: 'Replies', context: 'App layout' })}
            </FooterLink>
            <FooterLink href="/hoax-for-you">
              {t({ message: 'For You', context: 'App layout' })}
            </FooterLink>
            <FooterLink href="/tutorial">
              {t({ message: 'Tutorial', context: 'App layout' })}
            </FooterLink>
          </FooterColumn>
          <FooterColumn title={t`About`}>
            <FooterLink href="/about">{t`About Cofacts`}</FooterLink>
            <FooterLink href="/terms">{t`User Agreement`}</FooterLink>
            <FooterLink href={URLS.hackfoldr}>{t`Introduction`}</FooterLink>
            <FooterLink href={URLS.sourceCode}>{t`Source Code`}</FooterLink>
            <FooterLink href={URLS.medium}>Medium</FooterLink>
            <FooterLink
              href={IMPACT_URLS[locale]}
            >{t`Impact Report`}</FooterLink>
          </FooterColumn>
          <FooterColumn title={t`Contact`}>
            <ContactLink
              href={URLS.email}
              icon={
                <MaterialIcon name="mail" size={24} className={iconClass} />
              }
            >
              {t`Contact Us`}
            </ContactLink>
            <ContactLink
              href={URLS.facebookGroup}
              icon={
                <BrandIcon name="facebook" size={24} className={iconClass} />
              }
            >
              {t`Facebook forum`}
            </ContactLink>
            <ContactLink
              href={URLS.line}
              icon={<BrandIcon name="line" size={24} className={iconClass} />}
            >
              Line: @cofacts
            </ContactLink>
            <FooterLink href={URLS.donate}>{t`Donate to Cofacts`}</FooterLink>
          </FooterColumn>
        </div>
        <div className="flex flex-col items-start gap-spacing-24 xl:order-first xl:justify-between">
          <div className="flex flex-col gap-spacing-16">
            <Logo variant="wordmark" onDark className="h-[24px] xl:h-[32px]" />
            <p className="hidden w-[281px] text-type-caption xl:block">
              {t`Cofacts is a collaborative system connecting instant messages and fact-check reports or different opinions together. It's a grass-root effort fighting mis/disinformation in Taiwan.`}
            </p>
          </div>
          <LanguageSelect />
        </div>
      </div>
      <div className="flex min-h-[56px] flex-col items-center justify-center gap-spacing-8 px-spacing-32 py-spacing-12 text-type-body-m text-text-on-dark-muted sm:flex-row">
        <a href={URLS.g0vGrants} target="_blank" rel="noopener noreferrer">
          <img
            src="https://grants.g0v.tw/images/power/poweredby-long-i.svg"
            alt="Powered by g0v"
            width={275}
            height={28}
            loading="lazy"
            className="h-auto w-[275px] max-w-full align-bottom"
          />
        </a>
        <span aria-hidden="true" className="hidden sm:inline">
          ・
        </span>
        {/* The association's registered name, untranslated as on rumors-site. */}
        <span>台灣實科協會</span>
      </div>
    </footer>
  )
}
