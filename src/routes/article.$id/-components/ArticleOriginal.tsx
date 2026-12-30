import { useState } from 'react'

import { VideoPreviewGrid } from './VideoPreviewGrid'
import type { VideoPreviewGridProps } from './VideoPreviewGrid'
import type { Hyperlink } from '@/components/HyperlinkPreview'
import type { ArticleTypeEnum } from '@/server/gql/graphql'

import { Flag } from '@/components/Flag'
import { HyperlinkPreview } from '@/components/HyperlinkPreview'
import { Button } from '@/components/ui/button'
import { splitLinks } from '@/lib/linkify'
import { formatDate, formatDateTime } from '@/lib/timeAgo'

export type ArticleOriginalProps = {
  text: string | null | undefined
  articleType: ArticleTypeEnum
  /**
   * PREVIEW: the downsized image, or a video's sprite sheet of 12 frames (null when it has none
   * yet). See `videoVariants` for when rumors-api has video variants switched off.
   */
  attachmentUrl?: string | null
  /** THUMBNAIL: one frame of a video, the player's poster. */
  thumbnailUrl?: string | null
  /** The original file. rumors-api gives it to logged-in website users only. */
  originalAttachmentUrl?: string | null
  /** The size of the image or video; a video's frames are laid out by it. */
  attachmentMetadata?: VideoPreviewGridProps['videoSize']
  /** rumors-api's previews of the URLs in a text message. */
  hyperlinks?: ReadonlyArray<Hyperlink> | null
  replyRequestCount?: number | null
  createdAt?: string | null
  /** Opens the login dialog; shown where a logged-out visitor can't see the file. */
  onLogin: () => void
}

/**
 * 原始訊息: the message as it was reported (rumors-site's article card). A text
 * message shows its text with links, and a preview card of each link (Penpot
 * Content/LinkCard); an image shows the preview, linked to the
 * original for logged-in users; a video or audio plays the original, which only
 * logged-in users get. A video's 12 frames show to everyone. The transcript of a
 * media message is the Transcript's job (#184 PR 9), as on rumors-site.
 */
export function ArticleOriginal({
  text,
  articleType,
  attachmentUrl,
  thumbnailUrl,
  originalAttachmentUrl,
  attachmentMetadata,
  hyperlinks,
  replyRequestCount,
  createdAt,
  onLogin,
}: ArticleOriginalProps) {
  return (
    <div className="flex flex-col gap-spacing-16">
      {/* Penpot: the Flag on top; 首次回報 to its right on desktop, under it on mobile. */}
      <div className="flex flex-col gap-spacing-8 lg:flex-row lg:items-center lg:justify-between">
        {/* Out to the edge of the page's card, over its padding. */}
        <div className="-ml-spacing-20 md:-ml-spacing-32">
          <Flag>有 {replyRequestCount ?? 0} 人想知道以下訊息的真實性</Flag>
        </div>
        {createdAt && (
          <p className="text-type-ui-m text-text-tertiary">
            首次回報於{' '}
            {/* Relative within 48 hours, a date after (as on cofacts.tw); either way it depends on now, so server and browser can differ. */}
            <time
              dateTime={createdAt}
              title={formatDateTime(createdAt)}
              suppressHydrationWarning
            >
              {formatDate(createdAt)}
            </time>
          </p>
        )}
      </div>

      <ArticleBody
        text={text}
        articleType={articleType}
        attachmentUrl={attachmentUrl}
        thumbnailUrl={thumbnailUrl}
        originalAttachmentUrl={originalAttachmentUrl}
        attachmentMetadata={attachmentMetadata}
        hyperlinks={hyperlinks}
        onLogin={onLogin}
      />
    </div>
  )
}

export function ArticleBody({
  text,
  articleType,
  attachmentUrl,
  thumbnailUrl,
  originalAttachmentUrl,
  attachmentMetadata,
  hyperlinks,
  onLogin,
}: Pick<
  ArticleOriginalProps,
  | 'text'
  | 'articleType'
  | 'attachmentUrl'
  | 'thumbnailUrl'
  | 'originalAttachmentUrl'
  | 'attachmentMetadata'
  | 'hyperlinks'
  | 'onLogin'
>) {
  switch (articleType) {
    case 'IMAGE': {
      if (!attachmentUrl) return <EmptyNote>圖片無法顯示。</EmptyNote>
      const image = (
        <img
          src={attachmentUrl}
          alt="訊息中的圖片"
          className="max-h-[480px] max-w-full rounded-radius-5 border border-border-subtle object-contain"
        />
      )
      return originalAttachmentUrl ? (
        <a
          href={originalAttachmentUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="開啟原始圖片（另開新視窗）"
          className="self-start"
        >
          {image}
        </a>
      ) : (
        image
      )
    }
    case 'VIDEO':
      return (
        <VideoBody
          {...videoVariants(attachmentUrl, thumbnailUrl)}
          originalAttachmentUrl={originalAttachmentUrl}
          videoSize={attachmentMetadata}
          onLogin={onLogin}
        />
      )
    case 'AUDIO':
      return originalAttachmentUrl ? (
        <audio
          src={originalAttachmentUrl}
          controls
          preload="metadata"
          aria-label="訊息中的聲音"
          className="w-full max-w-[480px]"
        />
      ) : (
        <LoginNotice onLogin={onLogin}>登入後查看聲音內容</LoginNotice>
      )
    default:
      if (!text) return <EmptyNote>這則訊息沒有文字內容。</EmptyNote>
      return (
        <>
          <p className="text-type-body-m whitespace-pre-wrap wrap-anywhere text-text-primary">
            {splitLinks(text).map((part, index) =>
              part.type === 'link' ? (
                <a
                  key={index}
                  href={part.value}
                  target="_blank"
                  // Links in a reported message are user content, not endorsements.
                  rel="ugc nofollow noopener noreferrer"
                  className="text-text-link underline"
                >
                  {part.value}
                </a>
              ) : (
                part.value
              ),
            )}
          </p>
          {/* Only a text message has hyperlinks, as on rumors-site. */}
          {hyperlinks && hyperlinks.length > 0 && (
            <ul className="flex flex-col gap-spacing-12">
              {hyperlinks.map((hyperlink, index) => (
                <li key={`${index}-${hyperlink.url}`}>
                  <HyperlinkPreview hyperlink={hyperlink} rel="ugc nofollow" />
                </li>
              ))}
            </ul>
          )}
        </>
      )
  }
}

/**
 * While rumors-api's VIDEO_VARIANTS_ENABLED is off, a video's PREVIEW and THUMBNAIL are both its
 * original file, which is no image. So two URLs with the same path (a signed URL's query can
 * differ) are no variants. Don't compare with the original's URL instead: after a logout the page
 * drops that one, while the cached PREVIEW is still the original file.
 */
function videoVariants(
  previewUrl: string | null | undefined,
  thumbnailUrl: string | null | undefined,
) {
  const path = (url: string) => url.split('?')[0]
  if (previewUrl && thumbnailUrl && path(previewUrl) === path(thumbnailUrl))
    return { previewUrl: null, thumbnailUrl: null }
  return { previewUrl: previewUrl ?? null, thumbnailUrl: thumbnailUrl ?? null }
}

/** The player for logged-in users, and under it the video's 12 frames, which everyone gets. */
function VideoBody({
  previewUrl,
  thumbnailUrl,
  originalAttachmentUrl,
  videoSize,
  onLogin,
}: {
  previewUrl: string | null
  thumbnailUrl: string | null
  originalAttachmentUrl: string | null | undefined
  videoSize: VideoPreviewGridProps['videoSize']
  onLogin: () => void
}) {
  // The URL that failed to load, so a new URL gets its own try.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const shownPreview = previewUrl !== failedUrl ? previewUrl : null

  if (!originalAttachmentUrl && !shownPreview)
    return <LoginNotice onLogin={onLogin}>登入後查看影片內容</LoginNotice>
  return (
    <div className="flex flex-col gap-spacing-16">
      {originalAttachmentUrl && (
        <video
          src={originalAttachmentUrl}
          controls
          poster={thumbnailUrl ?? undefined}
          // With a poster there is something to see, so the file loads only when played.
          preload={thumbnailUrl ? 'none' : 'metadata'}
          aria-label="訊息中的影片"
          className="max-h-[480px] max-w-full rounded-radius-5"
        />
      )}
      {shownPreview && (
        <VideoPreviewGrid
          previewUrl={shownPreview}
          videoSize={videoSize}
          onError={() => setFailedUrl(shownPreview)}
          loginHint={!originalAttachmentUrl}
        />
      )}
    </div>
  )
}

function EmptyNote({ children }: { children: string }) {
  return <p className="text-type-body-m text-text-secondary">{children}</p>
}

function LoginNotice({
  children,
  onLogin,
}: {
  children: string
  onLogin: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-spacing-12 rounded-radius-5 border border-border-subtle bg-surface-raised p-spacing-16">
      <p className="text-type-body-m text-text-primary">{children}</p>
      <Button variant="outline" size="md" onClick={onLogin}>
        登入
      </Button>
    </div>
  )
}
