import { useLingui } from '@lingui/react/macro'

import { TOWER } from '../-content'
import dropletImg from '../-images/ecosystem-droplet.svg'
import towerImg from '../-images/ecosystem-tower.webp'
import { ActionLink } from './ActionLink'

const SOURCE_CODE_URL =
  'https://beta.hackfoldr.org/1yXwRJwFNFHNJibKENnLCAV5xB8jnUvEwY_oUq-KcETU/https%253A%252F%252Fhackmd.io%252Fs%252Fr1nfwTrgM'

/** The champagne tower of open data (rumors-site ReportPage/SectionTower). */
export function SectionTower() {
  const { t } = useLingui()
  return (
    <div className="mx-auto mt-[12.5vw] mb-spacing-48 max-w-[1024px] px-spacing-32 text-center text-type-body-s text-(--impact-ink-muted) min-[960px]:text-type-body-l">
      <img
        src={dropletImg}
        width={198}
        height={260}
        loading="lazy"
        alt=""
        className="relative -top-[34px] z-10 mx-auto w-[100px] min-[960px]:-top-[68px] min-[960px]:w-[198px]"
      />
      <img
        src={towerImg}
        width={434}
        height={424}
        loading="lazy"
        alt=""
        className="mx-auto -mt-[100px] mb-spacing-12 w-[262px] translate-x-[4px] min-[960px]:-mt-[200px] min-[960px]:w-[434px] min-[960px]:translate-x-[8px]"
      />
      {TOWER.map((text) => (
        <p key={text} lang="zh-TW" className="my-[1em]">
          {text}
        </p>
      ))}
      <div className="my-spacing-32 flex flex-wrap justify-center gap-spacing-8 text-(--impact-purple)">
        <ActionLink href="https://github.com/cofacts/opendata" target="_blank">
          {t`Open data`}
        </ActionLink>
        <ActionLink href="https://cofacts.tw/analytics" target="_blank">
          {t`Analytics`}
        </ActionLink>
        <ActionLink href={SOURCE_CODE_URL} target="_blank">
          {t`Source Code`}
        </ActionLink>
      </div>
    </div>
  )
}
