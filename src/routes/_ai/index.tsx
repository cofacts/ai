import { useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { sendChatMessage } from '@/lib/chatCache'
import { createSession } from '@/lib/chatSessions.functions'
import { ChatInput } from '@/components/ChatInput'
import { NAV_LINKS } from '@/components/SiteNav'
import { WelcomeHero } from '@/components/WelcomeHero'
import { FieldError } from '@/components/ui/field'
import { isAuthExpiredError } from '@/lib/authExpired'
import { useChatDraft } from '@/lib/chatDraft'
import { hasCofactsArticleUrl } from '@/lib/cofactsArticleUrl'

const LINK_ERROR_ID = 'ai-landing-link-error'

export const Route = createFileRoute('/_ai/')({
  component: LandingPage,
})

function LandingPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { t } = useLingui()
  // The text in ChatInput, which has no session yet.
  const [draft] = useChatDraft('')
  // Only the first message needs a link, so this check is here and not in ChatInput:
  // follow-ups in a session are about the message it already has. The error shows once
  // a message was refused, and goes away as soon as the box has a link.
  const [refused, setRefused] = useState(false)
  const showLinkError =
    refused && !hasCofactsArticleUrl(draft, window.location.origin)

  const sendMutation = useMutation({
    mutationFn: async ({
      text,
      files,
    }: {
      text: string
      files: Array<File>
    }) => {
      const sessionId = crypto.randomUUID()
      const titleSource = text || files[0]?.name || '附件'
      const title =
        titleSource.length > 40 ? titleSource.slice(0, 40) + '...' : titleSource
      await createSession({ data: { sessionId, name: title } })
      return { sessionId, text, files }
    },
    onSuccess: ({ sessionId, text, files }) => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] })
      sendChatMessage(queryClient, sessionId, text, files)
      navigate({ to: '/session/$sessionId', params: { sessionId } })
    },
  })

  // AUTH_EXPIRED errors surface as a LoginModal via the global MutationCache
  // onError; the inline banner only renders non-auth failures.
  const inlineError =
    sendMutation.error && !isAuthExpiredError(sendMutation.error)
      ? sendMutation.error instanceof Error
        ? sendMutation.error.message
        : '建立工作階段失敗'
      : null

  return (
    <WelcomeHero>
      <ChatInput
        onSend={(text, files) => {
          if (!hasCofactsArticleUrl(text, window.location.origin)) {
            setRefused(true)
            return false
          }
          setRefused(false)
          sendMutation.mutate({ text, files })
        }}
        disabled={sendMutation.isPending}
        placeholder={t`Paste a Cofacts message link, such as https://cofacts.tw/article/…`}
        errorId={showLinkError ? LINK_ERROR_ID : undefined}
      />
      {showLinkError && (
        <FieldError
          id={LINK_ERROR_ID}
          className="px-spacing-12 md:px-spacing-16"
        >
          <Trans>
            Please include the message's Cofacts link
            (https://cofacts.tw/article/…). If you don't have one,{' '}
            <Link to="/report" className="underline">
              report the message
            </Link>{' '}
            first, and we will check whether it is already on Cofacts. If you
            got it on LINE and it has no link, report it to the{' '}
            <a
              href={NAV_LINKS.line.href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Cofacts LINE bot
            </a>{' '}
            instead.
          </Trans>
        </FieldError>
      )}
      {inlineError && (
        <div className="mt-spacing-8 text-type-body-s text-status-incorrect text-center">
          {inlineError}
        </div>
      )}
    </WelcomeHero>
  )
}
