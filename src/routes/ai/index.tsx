import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { sendChatMessage } from '@/lib/chatCache'
import { createSession } from '@/lib/chatSessions.functions'
import { ChatInput } from '@/components/ChatInput'
import { WelcomeHero } from '@/components/WelcomeHero'
import { isAuthExpiredError } from '@/lib/authExpired'

export const Route = createFileRoute('/ai/')({
  component: LandingPage,
})

function LandingPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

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
        onSend={(text, files) =>
          // false gives the text and files back; the banner shows the error.
          sendMutation.mutateAsync({ text, files }).then(
            () => true,
            () => false,
          )
        }
        disabled={sendMutation.isPending}
        placeholder="貼上想查核的訊息，或輸入 Cofacts 文章連結 (https://cofacts.tw/article/...)..."
      />
      {inlineError && (
        <div className="mt-spacing-8 text-type-body-s text-status-incorrect text-center">
          {inlineError}
        </div>
      )}
    </WelcomeHero>
  )
}
