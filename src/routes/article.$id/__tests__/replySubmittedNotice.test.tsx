// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'

import { useReplySubmittedNotice } from '../-components/ReplySubmittedNotice'

afterEach(cleanup)

function Page() {
  const { id } = articleRoute.useParams()
  const shown = useReplySubmittedNotice(id)
  return <p>{shown ? `notice ${id}` : `no notice ${id}`}</p>
}

const rootRoute = createRootRoute()
const articleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/article/$id',
  component: Page,
})

async function renderAt(url: string, state?: { replySubmitted?: boolean }) {
  const history = createMemoryHistory({ initialEntries: ['/'] })
  history.replace(url, state)
  const router = createRouter({
    routeTree: rootRoute.addChildren([articleRoute]),
    history,
  })
  await act(() => router.load())
  render(<RouterProvider router={router} />)
  await screen.findByText(/notice/)
  return router
}

describe('useReplySubmittedNotice', () => {
  it('shows the notice once and takes it out of the history entry', async () => {
    const router = await renderAt('/article/a1#reply-r1', {
      replySubmitted: true,
    })

    expect(await screen.findByText('notice a1')).toBeTruthy()
    // The entry no longer says so: a reload or Back won't show it again…
    await act(async () => {})
    expect(router.history.location.state.replySubmitted).toBeUndefined()
    // …and the URL still points at the new reply.
    expect(router.history.location.hash).toBe('#reply-r1')
    expect(router.history.location.pathname).toBe('/article/a1')
    // The notice itself stays for this visit.
    expect(screen.getByText('notice a1')).toBeTruthy()
  })

  it('is gone after a reload of that entry', async () => {
    await renderAt('/article/a1#reply-r1', { replySubmitted: undefined })
    expect(screen.getByText('no notice a1')).toBeTruthy()
  })

  it('is not carried to another message opened from the page', async () => {
    const router = await renderAt('/article/a1#reply-r1', {
      replySubmitted: true,
    })
    await screen.findByText('notice a1')

    await act(() =>
      router.navigate({ to: '/article/$id', params: { id: 'a2' } }),
    )
    expect(await screen.findByText('no notice a2')).toBeTruthy()
  })
})
