import { createFileRoute, useNavigate, useParams } from '@tanstack/react-router'
import { useCallback } from 'react'
import { useChat } from '@/hooks/useChat'
import { RightDrawer } from '@/components/RightDrawer'

export const Route = createFileRoute('/ai/session/$sessionId/tool/$toolCallId')(
  {
    component: ToolDrawer,
  },
)

function ToolDrawer() {
  const { sessionId, toolCallId } = useParams({
    from: '/ai/session/$sessionId/tool/$toolCallId',
  })
  const navigate = useNavigate()
  const { toolInvocations } = useChat({ sessionId })

  const handleClose = useCallback(() => {
    navigate({
      to: '/ai/session/$sessionId',
      params: { sessionId },
      viewTransition: true,
    })
  }, [sessionId, navigate])

  const invocation = toolInvocations[toolCallId] ?? null

  return (
    <RightDrawer isOpen={true} onClose={handleClose} invocation={invocation} />
  )
}
