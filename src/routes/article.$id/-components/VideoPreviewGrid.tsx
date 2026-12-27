import { useEffect, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** rumors-api's sprite sheet: 12 frames from the whole video, 4 columns by 3 rows. */
const COLUMNS = 4
const ROWS = 3

/** From `sm` up, a frame is at most about this high, so a portrait sheet doesn't fill the page. */
const MAX_FRAME_HEIGHT = 180

/** `gap-spacing-12` in px, for the grid's widest size. */
const GAP = 12

const HINT_DURATION = 2000

/**
 * A press nearer than this to the top of the window gets its hint below it: the site nav and, on a
 * phone, 本頁索引 stay there (104px), and the hint takes about 52px.
 */
const HINT_FLIP_BELOW = 160

/** Moves the sheet, drawn at 4 × 3 times the cell, so that frame `index` fills the cell. */
function framePosition(index: number) {
  const column = index % COLUMNS
  const row = Math.floor(index / COLUMNS)
  return `${(column / (COLUMNS - 1)) * 100}% ${(row / (ROWS - 1)) * 100}%`
}

export type VideoPreviewGridProps = {
  /** The PREVIEW variant of a video: the sprite sheet. */
  previewUrl: string
  /** The sheet can't be shown as an image; the caller shows something else. */
  onError: () => void
  /** Logged out: pressing the grid says that playing the video needs a login. */
  loginHint?: boolean
}

/**
 * The 12 frames of a video as a grid (the designer's decision of 2026-12-02, kb design doc
 * video-audio-thumbnail-preview §5.5): 4 columns, or 2 on a phone for a landscape video, whose
 * frames would be too small there. From `sm` up, a portrait video has 6: its frames are narrow, so
 * they fit in 2 rows. The sheet is cut with CSS; only its shape has to be read from
 * the loaded image, so until then the whole sheet shows as it is.
 *
 * Give it `key={previewUrl}`: a new sheet can have another shape.
 */
export function VideoPreviewGrid({
  previewUrl,
  onError,
  loginHint = false,
}: VideoPreviewGridProps) {
  const { t } = useLingui()
  /** Width / height of one frame. */
  const [frameRatio, setFrameRatio] = useState<number | null>(null)
  const label = t`Overview of the video in 12 frames`

  if (frameRatio === null) {
    const measure = (img: HTMLImageElement) => {
      if (img.naturalWidth === 0) onError()
      else
        setFrameRatio(img.naturalWidth / COLUMNS / (img.naturalHeight / ROWS))
    }
    return (
      <img
        src={previewUrl}
        alt={label}
        // The server renders the image, so it can finish before React attaches onLoad and onError.
        ref={(img) => {
          if (img?.complete) measure(img)
        }}
        onLoad={(e) => measure(e.currentTarget)}
        onError={onError}
        className="max-h-[540px] max-w-full self-start rounded-radius-5"
      />
    )
  }

  const isPortrait = frameRatio < 1
  const className = cn(
    'grid w-full grid-cols-4 gap-spacing-8 md:gap-spacing-12',
    frameRatio > 1 && 'max-sm:grid-cols-2',
    isPortrait && 'sm:grid-cols-6',
  )
  // On a phone, with fewer columns, the window is narrower than this.
  const maxColumns = isPortrait ? 6 : COLUMNS
  const maxWidth =
    maxColumns * MAX_FRAME_HEIGHT * frameRatio + (maxColumns - 1) * GAP
  const frames = Array.from({ length: COLUMNS * ROWS }, (_, index) => (
    <span
      key={index}
      className="block rounded-radius-5 bg-no-repeat"
      style={{
        aspectRatio: frameRatio,
        backgroundImage: `url(${JSON.stringify(previewUrl)})`,
        backgroundSize: `${COLUMNS * 100}% ${ROWS * 100}%`,
        backgroundPosition: framePosition(index),
      }}
    />
  ))

  return loginHint ? (
    <GridWithLoginHint label={label} className={className} maxWidth={maxWidth}>
      {frames}
    </GridWithLoginHint>
  ) : (
    <div
      role="img"
      aria-label={label}
      className={className}
      style={{ maxWidth }}
    >
      {frames}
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
  maxWidth,
  children,
}: {
  label: string
  className: string
  maxWidth: number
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
    <div className="w-full" style={{ maxWidth }}>
      <button
        type="button"
        aria-label={label}
        className={cn(className, 'cursor-pointer rounded-radius-5')}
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
