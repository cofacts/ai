import { useEffect, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import styles from './VideoPreviewGrid.module.css'
import type { CSSProperties, ReactNode } from 'react'

import { cn } from '@/lib/utils'

const HINT_DURATION = 2000

/**
 * A press nearer than this to the top of the window gets its hint below it: the site nav and, on a
 * phone, 本頁索引 stay there (104px), and the hint takes about 52px.
 */
const HINT_FLIP_BELOW = 160

export type VideoPreviewGridProps = {
  /** The PREVIEW variant of a video: the sprite sheet. */
  previewUrl: string
  /** The video's size from rumors-api. Without one, the sheet shows as it is. */
  videoSize?: { width: number | null; height: number | null } | null
  /** The sheet can't be shown as an image; the caller shows something else. */
  onError: () => void
  /** Logged out: pressing the grid says that playing the video needs a login. */
  loginHint?: boolean
}

/**
 * The 12 frames of a video as a grid (the designer's decision of 2026-12-02, kb design doc
 * video-audio-thumbnail-preview §5.5). A landscape video has 4 columns, or 2 on a phone, where its
 * frames would be too small. Any other has 4 on a phone, and 6 on a wide screen instead of the
 * design doc's 4 (decided in the review of #285): its frames are narrower, so they fit in 2 rows.
 */
export function VideoPreviewGrid({
  previewUrl,
  videoSize,
  onError,
  loginHint = false,
}: VideoPreviewGridProps) {
  const { t } = useLingui()
  const label = t`Overview of the video in 12 frames`

  const { width, height } = videoSize ?? {}
  const grid =
    width && height
      ? {
          className: cn(
            styles.grid,
            width > height ? styles.landscape : styles.portrait,
          ),
          style: {
            '--sheet': `url(${JSON.stringify(previewUrl)})`,
            '--ratio': `${width} / ${height}`,
          } as CSSProperties,
        }
      : null
  const props = grid ?? { className: 'block w-fit max-w-full' }
  const children = (
    <>
      {grid &&
        Array.from({ length: 12 }, (_, index) => (
          <span key={index} className={styles.frame} />
        ))}
      {/* Next to the frames it is hidden: a background image has no error event. */}
      <img
        src={previewUrl}
        alt=""
        hidden={grid !== null}
        className="rounded-radius-5"
        onError={onError}
        // The server renders the image, so it can fail before React attaches onError.
        ref={(img) => {
          if (img?.complete && img.naturalWidth === 0) onError()
        }}
      />
    </>
  )

  return loginHint ? (
    <GridWithLoginHint label={label} {...props}>
      {children}
    </GridWithLoginHint>
  ) : (
    <div role="img" aria-label={label} {...props}>
      {children}
    </div>
  )
}

/**
 * One button for the whole grid, so the hint is a single Tab stop. The hint shows beside the
 * pointer, or in the middle of what is on screen when the button is pressed with the keyboard, and
 * has no button of its own (the site nav has 登入). It is fixed to the window, so the scrolling box
 * of the reply editor doesn't clip it.
 */
function GridWithLoginHint({
  label,
  className,
  style,
  children,
}: {
  label: string
  className: string
  style?: CSSProperties
  children: ReactNode
}) {
  const { t } = useLingui()
  /** In the window, in px. */
  const [hint, setHint] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (!hint) return
    const timer = setTimeout(() => setHint(null), HINT_DURATION)
    return () => clearTimeout(timer)
  }, [hint])

  return (
    <div>
      <button
        type="button"
        aria-label={label}
        className={cn(className, 'cursor-pointer rounded-radius-5')}
        style={style}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          // `detail` is 0 for a click made with the keyboard, which has no position.
          setHint(
            e.detail === 0
              ? {
                  x: box.left + box.width / 2,
                  y:
                    (Math.max(box.top, 0) +
                      Math.min(box.bottom, window.innerHeight)) /
                    2,
                }
              : { x: e.clientX, y: e.clientY },
          )
        }}
      >
        {children}
      </button>
      {/* Always in the page, so screen readers announce the hint when it appears. */}
      <div aria-live="polite">
        {hint && (
          <p
            className={cn(
              'pointer-events-none fixed z-40 w-max max-w-full -translate-x-1/2 rounded-radius-2 bg-surface-inverse px-spacing-12 py-spacing-8 text-type-body-s text-text-inverse',
              // Above the finger, which would cover it.
              hint.y < HINT_FLIP_BELOW
                ? 'translate-y-spacing-20'
                : '-translate-y-[calc(100%+var(--spacing-spacing-12))]',
            )}
            style={{
              // Keeps the hint inside the window near its left and right edges.
              left: `clamp(140px, ${hint.x}px, 100% - 140px)`,
              top: hint.y,
            }}
          >
            {t`Log in to play the full video`}
          </p>
        )}
      </div>
    </div>
  )
}
