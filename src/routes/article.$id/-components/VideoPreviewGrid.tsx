import { useEffect, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** rumors-api's sprite sheet: 12 frames from the whole video, 4 columns by 3 rows. */
const COLUMNS = 4
const ROWS = 3

/** The most columns the grid has. */
const MAX_COLUMNS = 6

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
  /** The video's size from rumors-api. Without one, the grid has 4 columns at every width. */
  videoSize?: { width: number | null; height: number | null } | null
  /** The sheet can't be shown as an image; the caller shows something else. */
  onError: () => void
  /** Logged out: pressing the grid says that playing the video needs a login. */
  loginHint?: boolean
}

/**
 * The 12 frames of a video as a grid (the designer's decision of 2026-12-02, kb design doc
 * video-audio-thumbnail-preview §5.5): 4 columns, or 2 on a phone for a landscape video, whose
 * frames would be too small there. From `sm` up, a portrait video has 6: its frames are narrow, so
 * they fit in 2 rows.
 *
 * CSS does the layout, so the server's HTML is the final one. Hidden copies of the sheet give the
 * grid its sizes: one in each cell for the frame's height, and a row of them for the widest the
 * grid gets, where a frame has the size it has in the sheet.
 */
export function VideoPreviewGrid({
  previewUrl,
  videoSize,
  onError,
  loginHint = false,
}: VideoPreviewGridProps) {
  const { t } = useLingui()
  const label = t`Overview of the video in 12 frames`

  const width = videoSize?.width ?? 0
  const height = videoSize?.height ?? 0
  const gridClass = cn(
    'grid grid-cols-4 gap-spacing-8 md:gap-spacing-12',
    height > 0 && width > height && 'max-sm:grid-cols-2',
    width > 0 && height > width && 'sm:grid-cols-6',
  )
  // No part in the width of the box around it, which it then fills.
  const framesClass = cn(gridClass, 'w-0 min-w-full')

  const frames = Array.from({ length: COLUMNS * ROWS }, (_, index) => (
    <span
      key={index}
      className="block overflow-hidden rounded-radius-5 bg-no-repeat"
      style={{
        backgroundImage: `url(${JSON.stringify(previewUrl)})`,
        backgroundSize: `${COLUMNS * 100}% ${ROWS * 100}%`,
        backgroundPosition: framePosition(index),
      }}
    >
      {/* COLUMNS / ROWS as wide as the cell, so its height is one frame's. */}
      <img
        src={previewUrl}
        alt=""
        className="invisible block h-auto w-4/3 max-w-none"
        onError={onError}
        // The server renders the image, so it can fail before React attaches onError.
        ref={(img) => {
          if (img?.complete && img.naturalWidth === 0) onError()
        }}
      />
    </span>
  ))

  return (
    <div className="w-fit max-w-full">
      {/*
       * `4x` makes each copy a quarter of the sheet wide (COLUMNS), so as wide as one frame. Copies
       * past the last column wrap to a row that doesn't show either.
       */}
      <div aria-hidden className={cn(gridClass, 'h-0 overflow-hidden')}>
        {Array.from({ length: MAX_COLUMNS }, (_, index) => (
          <img
            key={index}
            srcSet={`${previewUrl} ${COLUMNS}x`}
            alt=""
            className="block max-w-none"
          />
        ))}
      </div>
      {loginHint ? (
        <GridWithLoginHint label={label} className={framesClass}>
          {frames}
        </GridWithLoginHint>
      ) : (
        <div role="img" aria-label={label} className={framesClass}>
          {frames}
        </div>
      )}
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
  children,
}: {
  label: string
  className: string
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
    <>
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
    </>
  )
}
