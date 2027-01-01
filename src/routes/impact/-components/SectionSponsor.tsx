import { useEffect, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import { msg } from '@lingui/core/macro'

import styles from '../-impact.module.css'
import dcardImg from '../-images/dcard.webp'
import donateImg from '../-images/donate.webp'
import g0vImg from '../-images/g0v.svg'
import ocfImg from '../-images/ocf.svg'
import slidingGiraffeImg from '../-images/sliding-giraffe.webp'
import starImg from '../-images/sponsor-star.webp'
import { ActionLink } from './ActionLink'
import { SectionTitle } from './SectionTitle'
import type { Picture } from '../-content'
import type { MessageDescriptor } from '@lingui/core'
import { cn } from '@/lib/utils'

const DONATION_URL = 'https://ocf.neticrm.tw/civicrm/contribute/transact?id=48'
// rumors-site constants/urls.js FACEBOOK_SHARE_URL_PREFIX.
const FACEBOOK_SHARE_URL_PREFIX =
  'https://www.facebook.com/dialog/share?app_id=719656818195367&display=popup'

type Partner = { logo: Picture; name: MessageDescriptor; url: string }

const COOP: Array<Partner> = [
  {
    logo: { src: ocfImg, width: 1024, height: 1024 },
    name: msg`Open Culture Foundation`,
    url: 'https://ocf.tw',
  },
  {
    logo: { src: g0vImg, width: 800, height: 400 },
    name: msg`g0v`,
    url: 'http://grants.g0v.tw/power',
  },
]

const ANGEL: Array<Partner> = [
  {
    logo: { src: dcardImg, width: 156, height: 88 },
    name: msg`Dcard`,
    url: 'https://www.dcard.tw/',
  },
]

function Partners({
  title,
  partners,
}: {
  title: string
  partners: Array<Partner>
}) {
  const { t } = useLingui()
  return (
    <>
      <h3
        lang="zh-TW"
        className="my-[1.33em] flex items-center gap-[18px] text-type-body-s font-bold tracking-[0.08em] text-(--impact-ink-muted) before:flex-1 before:border-t before:border-current before:opacity-50 before:content-[''] after:flex-1 after:border-t after:border-current after:opacity-50 after:content-[''] min-[960px]:text-type-heading-m"
      >
        {title}
      </h3>
      <ul className="my-spacing-12 flex items-center justify-center gap-spacing-12 min-[960px]:gap-spacing-32">
        {partners.map(({ logo, name, url }) => (
          <li key={url}>
            <a href={url}>
              <img
                {...logo}
                loading="lazy"
                alt={t(name)}
                className="size-[84px] object-contain min-[960px]:size-[160px]"
              />
            </a>
          </li>
        ))}
      </ul>
    </>
  )
}

/** 永續經營 (rumors-site ReportPage/SectionSponsor). */
export function SectionSponsor() {
  const { t } = useLingui()
  // The page's own address, without query strings such as fbclid, once the browser knows it.
  const [shareUrl, setShareUrl] = useState(FACEBOOK_SHARE_URL_PREFIX)
  useEffect(() => {
    const url = `${location.origin}${location.pathname}`
    setShareUrl(`${FACEBOOK_SHARE_URL_PREFIX}&href=${encodeURIComponent(url)}`)
  }, [])

  return (
    <div className={cn(styles.progression, 'relative z-10 bg-(--impact-grey)')}>
      <img
        src={starImg}
        width={73}
        height={82}
        loading="lazy"
        alt=""
        className="absolute right-[29vw] bottom-[28vw] h-[6vw] w-[5vw] object-contain"
      />
      <img
        src={slidingGiraffeImg}
        width={437}
        height={466}
        loading="lazy"
        alt=""
        className="absolute right-0 bottom-[7vw] h-[32vw] w-[30vw] object-contain"
      />
      <section className="relative mx-auto max-w-[1232px] px-spacing-32">
        <SectionTitle
          lang="zh-TW"
          className="mt-spacing-32 text-(--impact-ink) min-[960px]:mt-spacing-64"
        >
          永續經營
        </SectionTitle>
        <p
          lang="zh-TW"
          className="mt-spacing-32 mb-[1em] text-center text-type-body-s text-(--impact-ink-muted) min-[960px]:mt-spacing-64 min-[960px]:text-type-heading-m min-[960px]:font-normal"
        >
          邀請您一起協助，
          <br />
          消弭不實訊息對國際社會的危害，有錢出錢有力出力
          <br />
          <br />
          參與協作，主動貢獻
          <br />
          贊助社群，讓專案長長久久
        </p>
        <div className="flex">
          <div className="mr-spacing-12 flex-1 min-[960px]:mr-[96px]">
            <Partners title="合作夥伴" partners={COOP} />
          </div>
          <div className="flex-1">
            <Partners title="天使捐助" partners={ANGEL} />
          </div>
        </div>
        <div className="relative mx-auto mb-spacing-24 w-[214px] min-[960px]:mb-[36px] min-[960px]:w-[462px]">
          <img
            src={donateImg}
            width={924}
            height={1056}
            loading="lazy"
            alt=""
            className="w-full"
          />
          <ActionLink
            href={DONATION_URL}
            target="_blank"
            className="absolute bottom-[46px] left-1/2 w-[164px] -translate-x-1/2 translate-y-1/2 justify-center text-(--impact-white) min-[960px]:bottom-[80px] min-[960px]:w-[286px]"
          >
            {t`Donate to Cofacts`}
          </ActionLink>
        </div>
        <div className="pb-[12.5vw] text-center">
          <ActionLink
            href={shareUrl}
            target="_blank"
            className="text-(--impact-purple)"
          >
            {t`Share to Facebook`}
          </ActionLink>
        </div>
      </section>
    </div>
  )
}
