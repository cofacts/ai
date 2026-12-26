// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/lib/pageOrigin', () => ({ getPageOrigin: vi.fn() }))

const { remountDeps: articleRemountDeps } = (
  await import('@/routes/article.$id/index')
).Route.options
const { remountDeps: replyRemountDeps } = (
  await import('@/routes/reply.$id/index')
).Route.options

afterEach(cleanup)

// The pages' own remountDeps around a stand-in page: whatever a page holds in state is dropped.
it.each([
  ['/article/$id', articleRemountDeps],
  ['/reply/$id', replyRemountDeps],
])(
  '%s drops what was typed when another id opens',
  async (path, remountDeps) => {
    const rootRoute = createRootRoute()
    const pageRoute = createRoute({
      getParentRoute: () => rootRoute,
      path,
      remountDeps: remountDeps as never,
      component: () => {
        const { id } = pageRoute.useParams()
        return <input aria-label={id} />
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({
        initialEntries: [path.replace('$id', 'a')],
      }),
    })
    await act(() => router.load())
    render(<RouterProvider router={router} />)
    fireEvent.change(await screen.findByLabelText('a'), {
      target: { value: 'for a' },
    })

    await act(() => router.navigate({ to: path.replace('$id', 'b') as never }))
    expect((await screen.findByLabelText<HTMLInputElement>('b')).value).toBe('')
  },
)
