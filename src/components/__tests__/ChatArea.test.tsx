// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { ChatArea } from '../ChatArea'
import type { ChatMessage } from '@/lib/adk'

vi.mock('@tanstack/react-router', () => ({ useBlocker: () => undefined }))

afterEach(cleanup)

/** jsdom has no layout: a 100px window onto content 200px tall per message. */
function setup() {
  const messages = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: `m${i}`,
      author: 'user',
      parts: [{ text: `訊息 ${i}` }],
    })) as unknown as Array<ChatMessage>
  const area = (count: number, sessionId: string, retryCount: number) => (
    <ChatArea
      messages={messages(count)}
      isStreaming={false}
      onSendMessage={() => {}}
      sessionId={sessionId}
      retryCount={retryCount}
    />
  )
  const { container, rerender } = render(area(1, 's1', 0))
  const scroller = container.querySelector<HTMLElement>('.overflow-y-auto')!
  let height = 200
  Object.defineProperty(scroller, 'scrollHeight', { get: () => height })
  Object.defineProperty(scroller, 'clientHeight', { get: () => 100 })
  return {
    scroller,
    show: (count: number, sessionId = 's1', retryCount = 0) => {
      height = count * 200
      rerender(area(count, sessionId, retryCount))
    },
    scrollTo: (top: number) => {
      scroller.scrollTop = top
      fireEvent.scroll(scroller)
    },
  }
}

test('new output is followed until the reader scrolls up, and again at the bottom', () => {
  const { scroller, show, scrollTo } = setup()
  show(5)
  expect(scroller.scrollTop).toBe(1000)

  scrollTo(900)
  scrollTo(300)
  show(6)
  expect(scroller.scrollTop).toBe(300)

  scrollTo(1100)
  show(7)
  expect(scroller.scrollTop).toBe(1400)
})

test('scrolling up a few pixels is enough to stop the following', () => {
  const { scroller, show, scrollTo } = setup()
  show(5)
  scrollTo(900)
  scrollTo(890)
  show(6)
  expect(scroller.scrollTop).toBe(890)
})

test('asking the last question again goes to the end', () => {
  const { scroller, show, scrollTo } = setup()
  show(5)
  scrollTo(900)
  scrollTo(300)
  show(6, 's1', 1)
  expect(scroller.scrollTop).toBe(1200)
})

test('output that arrives before the scroll event does not stop the following', () => {
  const { scroller, show, scrollTo } = setup()
  show(5)
  // The event of our own scroll, late: the content has grown since.
  scrollTo(500)
  show(6)
  expect(scroller.scrollTop).toBe(1200)
})

test('sending a message or opening another session goes to the end', () => {
  const { scroller, show, scrollTo } = setup()
  show(5)
  scrollTo(900)
  scrollTo(300)
  const box = screen.getByRole('textbox')
  fireEvent.change(box, { target: { value: '再問一題' } })
  fireEvent.keyDown(box, { key: 'Enter' })
  show(6)
  expect(scroller.scrollTop).toBe(1200)

  scrollTo(1100)
  scrollTo(300)
  show(4, 's2')
  expect(scroller.scrollTop).toBe(800)
})
