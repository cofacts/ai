import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLingui } from '@lingui/react/macro'
import { sendChatMessage } from '@/lib/chatCache'
import { createSession } from '@/lib/chatSessions.functions'
import { ChatInput } from '@/components/ChatInput'
import { WelcomeHero } from '@/components/WelcomeHero'
import { toast } from '@/components/ui/toast'
import { isAuthExpiredError } from '@/lib/authExpired'

const COFACTS_ARTICLE_URL = /\bcofacts\.(tw|ai)\/article\/[\w-]/i

export const Route = createFileRoute('/ai/')({
  component: LandingPage,
})

function LandingPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { t } = useLingui()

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
      navigate({ to: '/ai/session/$sessionId', params: { sessionId } })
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
          // The AI starts from a message on Cofacts, so the first message needs its link.
          if (!COFACTS_ARTICLE_URL.test(text)) {
            const id = toast.add({
              type: 'warning',
              title: t`Please paste the message's Cofacts link`,
              description: t`If it is not on Cofacts yet, report it first.`,
              actionProps: {
                children: t`Report it`,
                onClick: () => {
                  toast.close(id)
                  void navigate({ to: '/report' })
                },
              },
            })
            return Promise.resolve(false) // ChatInput puts the message back.
          }
          sendMutation.mutate({ text, files })
        }}
        disabled={sendMutation.isPending}
        placeholder={t`Paste a Cofacts message link, such as https://cofacts.tw/article/…`}
      />
      {inlineError && (
        <div className="mt-spacing-8 text-type-body-s text-status-incorrect text-center">
          {inlineError}
        </div>
      )}
    </WelcomeHero>
  )
}
