import { useLingui } from '@lingui/react/macro'

import { existingReplyHref, newReplyHref, summarizeText } from '../-lib'
import { ArticleBody } from './ArticleOriginal'
import { EditorTabs } from './EditorTabs'
import { OriginalMessage } from './OriginalMessage'
import type { ReactNode } from 'react'
import type { ArticleToReply } from '../-replyEditor.functions'
import type { EditorTab } from './EditorTabs'

import { Button } from '@/components/ui/button'

const EXCERPT_LENGTH = 100

/**
 * The page around both reply editors: the message being replied to in its bar, the two tabs, and
 * the login prompt in place of the editor when logged out.
 */
export function ReplyEditorLayout({
  title,
  tab,
  article,
  loggedIn,
  onLogin,
  originalOpen,
  onOriginalOpenChange,
  children,
}: {
  /** The page's h1, for screen readers: the selected tab already shows it. */
  title: string
  tab: EditorTab
  article: ArticleToReply
  loggedIn: boolean
  onLogin: () => void
  originalOpen: boolean
  onOriginalOpenChange: (open: boolean) => void
  /** The editor, shown only when logged in. */
  children: ReactNode
}) {
  const { t } = useLingui()
  return (
    <main className="flex flex-1 flex-col bg-surface-raised">
      <h1 className="sr-only">{title}</h1>
      <OriginalMessage
        excerpt={summarizeText(article.text, EXCERPT_LENGTH)}
        open={originalOpen}
        onOpenChange={onOriginalOpenChange}
      >
        <ArticleBody
          text={article.text}
          articleType={article.articleType}
          attachmentUrl={article.attachmentUrl}
          thumbnailUrl={article.thumbnailUrl}
          // The query stays cached for a while after logout.
          originalAttachmentUrl={
            loggedIn ? article.originalAttachmentUrl : null
          }
          attachmentMetadata={article.attachmentMetadata}
          hyperlinks={article.hyperlinks?.flatMap((link) =>
            link?.url ? [{ ...link, url: link.url }] : [],
          )}
          onLogin={onLogin}
        />
        {/* A media message's transcript, which rumors-site's editor shows under the media. */}
        {article.articleType !== 'TEXT' && article.text && (
          <p className="text-type-body-m wrap-anywhere whitespace-pre-wrap text-text-primary">
            {article.text}
          </p>
        )}
      </OriginalMessage>

      <div className="mx-auto w-full max-w-[1136px] px-spacing-16 pt-spacing-20 pb-spacing-32 md:px-spacing-48 md:pt-spacing-32 md:pb-spacing-64">
        <EditorTabs
          selected={tab}
          hrefs={{
            new: newReplyHref(article.id),
            existing: existingReplyHref(article.id),
          }}
        >
          {loggedIn ? (
            children
          ) : (
            <div className="flex flex-col items-center gap-spacing-16 rounded-radius-10 bg-surface-base px-spacing-20 py-spacing-48">
              <p className="text-type-body-m text-text-primary">
                {t`Please login first.`}
              </p>
              <Button size="lg" onClick={onLogin}>
                {t`Login`}
              </Button>
            </div>
          )}
        </EditorTabs>
      </div>
    </main>
  )
}
