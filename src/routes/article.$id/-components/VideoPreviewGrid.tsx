import { useEffect, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import type { CSSProperties, ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** rumors-api's sprite sheet: 12 frames from the whole video, 4 columns by 3 rows. */
const COLUMNS = 4
const ROWS = 3

/** A frame is shown at most this high, so a portrait sheet doesn't fill the page. */
const MAX_FRAME_HEIGHT = 180

/** `gap-spacing-12` in px, for the grid's widest size. */
const GAP = 12

const HINT_DURATION = 2000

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
 * frames would be too small there. The sheet is cut with CSS; only its shape has to be read from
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

  const gridProps = {
    className: cn(
      'grid w-full grid-cols-4 gap-spacing-8 md:gap-spacing-12',
      frameRatio > 1 && 'max-md:grid-cols-2',
    ),
    style: {
      maxWidth: COLUMNS * MAX_FRAME_HEIGHT * frameRatio + (COLUMNS - 1) * GAP,
    },
  }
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
    <GridWithLoginHint label={label} {...gridProps}>
      {frames}
    </GridWithLoginHint>
  ) : (
    <div role="img" aria-label={label} {...gridProps}>
      {frames}
    </div>
  )
}

/**
 * One button for the whole grid, so the hint is a single Tab stop. The hint shows beside the
 * pointer, or in the middle when the button is pressed with the keyboard, and has no button of
 * its own (the site nav has 登入).
 */
function GridWithLoginHint({
  label,
  className,
  style,
  children,
}: {
  label: string
  className: string
  style: CSSProperties
  children: ReactNode
}) {
  const { t } = useLingui()
  const [hint, setHint] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (!hint) return
    const timer = setTimeout(() => setHint(null), HINT_DURATION)
    return () => clearTimeout(timer)
  }, [hint])

  return (
    <div className="relative w-full" style={{ maxWidth: style.maxWidth }}>
      <button
        type="button"
        aria-label={label}
        className={cn(className, 'rounded-radius-5')}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          // `detail` is 0 for a click made with the keyboard, which has no position.
          setHint(
            e.detail === 0
              ? { x: box.width / 2, y: box.height / 2 }
              : { x: e.clientX - box.left, y: e.clientY - box.top },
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
              'pointer-events-none absolute z-10 w-max max-w-full -translate-x-1/2 rounded-radius-2 bg-surface-inverse px-spacing-12 py-spacing-8 text-type-body-s text-text-inverse',
              // Above the finger, which would cover it; under it near the top edge.
              hint.y < 60
                ? 'translate-y-spacing-20'
                : '-translate-y-[calc(100%+var(--spacing-spacing-12))]',
            )}
            style={{
              // Keeps the hint inside the grid near its left and right edges.
              left: `clamp(min(140px, 50%), ${hint.x}px, max(100% - 140px, 50%))`,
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
