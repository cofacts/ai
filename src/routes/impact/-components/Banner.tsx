import { useLingui } from '@lingui/react/macro'

import styles from '../-impact.module.css'
import bgImg from '../-images/banner-bg.webp'
import charactersImg from '../-images/banner-characters.webp'
import logoImg from '../-images/cofacts.webp'
import yellowLogoImg from '../-images/cofacts-yellow.webp'
import dotsGroupImg from '../-images/dots-group.webp'
import message1Img from '../-images/message-1.webp'
import message2Img from '../-images/message-2.webp'
import message3Img from '../-images/message-3.webp'
import message4Img from '../-images/message-4.webp'
import planeImg from '../-images/plane-1.webp'
import plane3Img from '../-images/plane-3.webp'
import star3Img from '../-images/star3.webp'
import star4Img from '../-images/star4.webp'
import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

type Place = { top: number; left?: number; right?: number; w: number }

/** Where a picture sits in the 2042×829 scene, in scene pixels (see .bannerScene). */
function place({ top, left, right, w }: Place): CSSProperties {
  const u = (n: number) => `calc(${n} * var(--u))`
  return {
    ['--w' as string]: w,
    top: u(top),
    left: left === undefined ? undefined : u(left),
    right: right === undefined ? undefined : u(right),
  }
}

/** A picture placed one way at 960px and wider, another way below. */
function ScenePicture({
  src,
  desktop,
  mobile = desktop,
  className,
}: {
  src: string
  desktop?: Place
  /** Defaults to `desktop`; null leaves the picture out below 960px. */
  mobile?: Place | null
  className?: string
}) {
  return (
    <>
      {desktop && (
        <img
          src={src}
          alt=""
          className={cn(styles.scene, 'max-[960px]:hidden', className)}
          style={place(desktop)}
        />
      )}
      {mobile && (
        <img
          src={src}
          alt=""
          className={cn(styles.scene, 'min-[960px]:hidden', className)}
          style={place(mobile)}
        />
      )}
    </>
  )
}

/** The report's opening scene (rumors-site ReportPage/Banner), drawn without JavaScript. */
export function Banner() {
  const { t } = useLingui()
  const title = t`Social Impact Report`
  return (
    <div className="relative flex w-full justify-center overflow-hidden bg-(--impact-purple) max-[960px]:flex-col max-[960px]:items-center">
      {/* Below 960px: the logo and the title above the scene, between two planes. */}
      <div className="pt-[87px] pr-spacing-20 min-[960px]:hidden">
        <img src={yellowLogoImg} alt="Cofacts" width={209} height={51} />
        <h1 className="mt-spacing-4 ml-[76px] text-type-heading-s tracking-[4px] text-(--impact-yellow) [:lang(en)_&]:tracking-[2px]">
          {title}
        </h1>
      </div>
      <img src={dotsGroupImg} alt="" className="w-[86%] min-[960px]:hidden" />
      <img
        src={planeImg}
        alt=""
        className={cn(
          'absolute top-[174px] left-[-13%] w-[30%] min-[960px]:hidden',
          styles.floatingLeft,
        )}
      />
      <img
        src={planeImg}
        alt=""
        className={cn(
          'absolute top-[33px] right-0 w-[23%] min-[960px]:hidden',
          styles.floatingLeft,
        )}
      />

      <div className={styles.bannerScene}>
        <img
          src={bgImg}
          alt=""
          className="absolute inset-0 h-full w-full max-w-none"
        />
        <ScenePicture
          src={message1Img}
          desktop={{ top: 112, right: 94, w: 489 }}
          mobile={{ top: 200, right: 310, w: 489 }}
        />
        <ScenePicture
          src={message2Img}
          desktop={{ top: 498, right: 744, w: 124 }}
          mobile={null}
        />
        <ScenePicture
          src={message4Img}
          mobile={{ top: 300, right: 850, w: 197 }}
        />
        <ScenePicture
          src={plane3Img}
          desktop={{ top: 492, right: 452, w: 209 }}
          mobile={null}
        />
        <ScenePicture
          src={logoImg}
          desktop={{ top: 300, right: 563, w: 410 }}
          mobile={null}
        />
        {/* The title scales with the scene, which no typography token can; its 36px bold at
            1440 wide matches text-type-heading-xl. */}
        <h1
          className="absolute my-[0.67em] text-[calc(36*var(--u))] leading-[1.45] font-bold tracking-[calc(7*var(--u))] text-(--impact-ink) max-[960px]:hidden [:lang(en)_&]:tracking-[calc(2*var(--u))]"
          style={{ top: 'calc(390 * var(--u))', left: 'calc(1221 * var(--u))' }}
        >
          {title}
        </h1>
        <ScenePicture
          src={message3Img}
          desktop={{ top: 98, right: 496, w: 351 }}
          mobile={null}
          className={styles.floatingRight}
        />
        <ScenePicture
          src={star3Img}
          desktop={{ top: 130, right: 430, w: 153 }}
          mobile={{ top: 220, right: 650, w: 153 }}
          className={styles.flashing}
        />
        <ScenePicture
          src={star4Img}
          desktop={{ top: 350, right: 900, w: 114 }}
          mobile={{ top: 530, right: 500, w: 114 }}
          className={styles.flashing}
        />
        <ScenePicture
          src={charactersImg}
          desktop={{ top: 73, left: 332, w: 907 }}
          className={styles.floatingLeft}
        />
      </div>
    </div>
  )
}
