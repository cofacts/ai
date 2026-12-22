import styles from '../-home.module.css'
import backImg from '../-images/index-back.webp'
import spriteImg from '../-images/landing-animated.webp'
import sceneEnImg from '../-images/landing-en.webp'
import sceneZhImg from '../-images/landing-zh.webp'
import type { CSSProperties } from 'react'
import { useLocale } from '@/lib/i18n/useLocale'
import { cn } from '@/lib/utils'

/**
 * The hero (rumors-site LandingPage/SectionIndex): the scene, in English on en and in Chinese
 * elsewhere as on rumors-site, over a yellow pattern that drifts as the page scrolls.
 */
export function Hero() {
  const locale = useLocale()
  const scene = locale === 'en' ? sceneEnImg : sceneZhImg
  return (
    <section className="relative isolate overflow-hidden">
      <div
        role="img"
        aria-label="Cofacts"
        className={cn(
          styles.heroScene,
          'relative h-[80vw] w-full bg-center bg-no-repeat min-[960px]:h-[calc(80vh-64px)]',
        )}
        style={
          {
            backgroundImage: `url("${scene}")`,
            backgroundSize: 'auto 100%',
            '--sprite': `url("${spriteImg}")`,
          } as CSSProperties
        }
      />
      <div
        aria-hidden="true"
        className={cn(
          styles.drift,
          'absolute inset-0 -z-10 bg-surface-accent bg-cover bg-bottom bg-repeat-x',
        )}
        style={{ backgroundImage: `url("${backImg}")` }}
      />
    </section>
  )
}
