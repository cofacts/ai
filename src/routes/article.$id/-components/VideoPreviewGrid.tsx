import { useLingui } from '@lingui/react/macro'
import styles from './VideoPreviewGrid.module.css'
import type { CSSProperties } from 'react'

import { cn } from '@/lib/utils'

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

  // One button for the whole grid, so it is a single Tab stop.
  return loginHint ? (
    <button
      type="button"
      aria-label={label}
      {...props}
      className={cn(props.className, 'cursor-pointer rounded-radius-5')}
      // Until there is a toast design. The kb design doc has a 2-second hint by the pointer.
      onClick={() => window.alert(t`Log in to play the full video`)}
    >
      {children}
    </button>
  ) : (
    <div role="img" aria-label={label} {...props}>
      {children}
    </div>
  )
}
