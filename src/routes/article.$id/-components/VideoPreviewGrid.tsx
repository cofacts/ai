import { useEffect, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import type { ReactNode, SyntheticEvent } from 'react'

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
 * CSS does the layout, so the server's HTML is a grid already. Hidden copies of the sheet give it
 * its sizes: one in each cell for the frame's height, and a row of them for the grid's widest size.
 * CSS can't tell a landscape sheet from a portrait one, so only that is read from the loaded image.
 *
 * Give it `key={previewUrl}`: a new sheet can have another shape.
 */
export function VideoPreviewGrid({
  previewUrl,
  onError,
  loginHint = false,
}: VideoPreviewGridProps) {
  const { t } = useLingui()
  const [orientation, setOrientation] = useState<
    'landscape' | 'portrait' | 'square' | null
  >(null)
  const label = t`Overview of the video in 12 frames`

  const readSheet = (img: HTMLImageElement) => {
    const width = img.naturalWidth / COLUMNS
    const height = img.naturalHeight / ROWS
    if (width === 0) onError()
    else if (width === height) setOrientation('square')
    else setOrientation(width > height ? 'landscape' : 'portrait')
  }

  const gridClass = cn(
    'grid grid-cols-4 gap-spacing-8 md:gap-spacing-12',
    orientation === 'landscape' && 'max-sm:grid-cols-2',
    orientation === 'portrait' && 'sm:grid-cols-6',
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
        {...(index === 0 && {
          // The server renders the image, so it can finish before React attaches the handlers.
          ref: (img: HTMLImageElement | null) => {
            if (img?.complete) readSheet(img)
          },
          onLoad: (e: SyntheticEvent<HTMLImageElement>) =>
            readSheet(e.currentTarget),
          onError,
        })}
      />
    </span>
  ))

  return (
    <div className="w-fit max-w-full">
      {/*
       * Keeps a frame at most 180px high, so a portrait sheet doesn't fill the page: a sheet 135px
       * high is as wide as one of its frames is at 180px (135 = 180 × ROWS / COLUMNS). Copies past
       * the last column wrap to a row that doesn't show either.
       */}
      <div aria-hidden className={cn(gridClass, 'h-0 overflow-hidden')}>
        {Array.from({ length: MAX_COLUMNS }, (_, index) => (
          <img
            key={index}
            src={previewUrl}
            alt=""
            className="block h-[135px] w-auto max-w-none"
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
