// @vitest-environment jsdom
// Editing one's own profile, through the real loaders, router and query cache.
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { I18nProvider } from '@lingui/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRouteWithContext,
  createRouter,
} from '@tanstack/react-router'
import type { I18n } from '@lingui/core'
import { getI18n } from '@/lib/i18n/i18n'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/lib/auth', () => ({
  ME_QUERY_KEY: ['me'],
  useAuth: () => ({ user: { id: 'u1' } }),
}))

const { cofactsExec } = await import('@/server/cofacts.server')
const { userQuery } = await import('../-user.functions')
const { Route: BySlug } = await import('../user.$slug')
const { Route: ById } = await import('../user.index')
const exec = vi.mocked(cofactsExec)

const alice = {
  id: 'u1',
  slug: 'old' as string | null,
  name: 'Alice',
  bio: 'hello',
  level: 1,
}

/** The user as rumors-api has them, changed by UpdateUser. */
let stored: typeof alice
let calls: Array<{ operation: string; variables: Record<string, unknown> }>
const callsOf = (operation: string) =>
  calls.filter((call) => call.operation === operation)

let i18n: I18n
beforeAll(async () => {
  i18n = await getI18n('zh-TW')
  window.scrollTo = () => {}
})
beforeEach(() => {
  stored = { ...alice }
  calls = []
  exec.mockReset()
  exec.mockImplementation(((
    document: { definitions: Array<{ name: { value: string } }> },
    variables: Record<string, unknown> = {},
  ) => {
    const operation = document.definitions[0]?.name.value ?? ''
    calls.push({ operation, variables })
    if (operation === 'UpdateUserProfile') {
      // As rumors-api does: an absent field is left alone; an empty one clears only slug and bio.
      if (variables.name) stored.name = variables.name as string
      if (variables.bio !== undefined) stored.bio = variables.bio as string
      if (variables.slug !== undefined) stored.slug = variables.slug as string
      return Promise.resolve({ UpdateUser: { ...stored } })
    }
    if (operation === 'GetUserPage') {
      const found =
        variables.id === stored.id ||
        (variables.slug && variables.slug === stored.slug)
      return Promise.resolve({ GetUser: found ? { ...stored } : null })
    }
    if (operation === 'ListUserReplies')
      return Promise.resolve({ ListArticles: { totalCount: 0, edges: [] } })
    if (operation === 'GetSelfAvatarOptions')
      return Promise.resolve({
        GetUser: {
          id: 'u1',
          availableAvatarTypes: ['OpenPeeps'],
          avatarType: 'OpenPeeps',
          avatarData: null,
        },
      })
    if (operation === 'UpdateUserAvatar')
      return Promise.resolve({ UpdateUser: { ...stored, ...variables } })
    // Topics and counts, which these tests don't look at.
    return new Promise(() => {})
  }) as unknown as typeof cofactsExec)
})
afterEach(cleanup)

async function openPage(url: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  const root = createRootRouteWithContext<{
    queryClient: QueryClient
    locale: 'zh-TW'
  }>()()
  // Mounted as routeTree.gen.ts does, without the rest of the site.
  const mount = (route: object, id: string, path: string) =>
    (route as { update: (options: object) => never }).update({
      id,
      path,
      getParentRoute: () => root,
    })
  const router = createRouter({
    routeTree: root.addChildren([
      mount(BySlug, '/(lists)/user/$slug', '/user/$slug'),
      mount(ById, '/(lists)/user/', '/user/'),
    ]),
    context: { queryClient, locale: 'zh-TW' },
    history: createMemoryHistory({ initialEntries: [url] }),
    defaultNotFoundComponent: () => <p>not found</p>,
  })
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router as never} />
      </QueryClientProvider>
    </I18nProvider>,
  )
  await screen.findByRole('heading', { level: 1, name: 'Alice' })
  const visit = (href: string) => router.navigate({ href } as never)
  const path = () => router.state.location.pathname
  return { queryClient, visit, path }
}

async function edit(fields: Record<string, string>) {
  fireEvent.click(screen.getByRole('button', { name: '編輯' }))
  const dialog = await screen.findByRole('dialog', { name: '編輯個人資料' })
  for (const [label, value] of Object.entries(fields))
    fireEvent.change(within(dialog).getByLabelText(label), {
      target: { value },
    })
  fireEvent.click(within(dialog).getByRole('button', { name: '送出' }))
}

describe('changing the slug', () => {
  it('sends /user?id= to the new slug afterwards, and forgets the old one', async () => {
    const { queryClient, visit, path } = await openPage('/user?id=u1')
    expect(path()).toBe('/user/old')

    await edit({ 使用者名稱: 'new' })
    await waitFor(() => expect(path()).toBe('/user/new'))
    await waitFor(() =>
      expect(
        queryClient.getQueryData(userQuery({ slug: 'old' }).queryKey),
      ).toBeUndefined(),
    )

    await visit('/user?id=u1')
    expect(path()).toBe('/user/new')

    await visit('/user/old')
    expect(await screen.findByText('not found')).toBeTruthy()
  })

  it('keeps a first slug when the page is opened by id again', async () => {
    stored.slug = null
    const { visit, path } = await openPage('/user?id=u1')
    await edit({ 使用者名稱: 'first' })
    await waitFor(() => expect(path()).toBe('/user/first'))

    await visit('/user?id=u1')
    expect(path()).toBe('/user/first')
  })

  it('goes to /user?id= when the slug is cleared, and forgets the old one', async () => {
    const { queryClient, path } = await openPage('/user/old')
    await edit({ 使用者名稱: '' })
    await waitFor(() => expect(path()).toBe('/user'))
    await waitFor(() =>
      expect(
        queryClient.getQueryData(userQuery({ slug: 'old' }).queryKey),
      ).toBeUndefined(),
    )
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Alice' }),
    ).toBeTruthy()
  })
})

describe('saving the profile', () => {
  it('loads the reply cards again, which carry the name', async () => {
    await openPage('/user/old')
    expect(callsOf('ListUserReplies')).toHaveLength(1)
    await edit({ 顯示名稱: 'Alicia' })
    await screen.findByRole('heading', { level: 1, name: 'Alicia' })
    await waitFor(() => expect(callsOf('ListUserReplies')).toHaveLength(2))
  })

  it('leaves out an unchanged bio, so one over the limit does not block a new name', async () => {
    stored.bio = 'b'.repeat(2001)
    await openPage('/user/old')
    await edit({ 顯示名稱: 'Alicia' })
    await screen.findByRole('heading', { level: 1, name: 'Alicia' })
    expect(callsOf('UpdateUserProfile')).toHaveLength(1)
    expect(callsOf('UpdateUserProfile')[0]?.variables.bio).toBeUndefined()
  })

  it('does not load the reply cards again when the name stays', async () => {
    await openPage('/user/old')
    await edit({ 自我介紹: 'changed' })
    await screen.findByText('changed')
    expect(callsOf('ListUserReplies')).toHaveLength(1)
  })

  it('sends nothing when only spaces are typed where there was no bio', async () => {
    stored.bio = ''
    await openPage('/user/old')
    await edit({ 自我介紹: '   ' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(callsOf('UpdateUserProfile')).toHaveLength(0)
  })

  it.each(['', '   '])('clears the bio (%j)', async (bio) => {
    await openPage('/user/old')
    await edit({ 自我介紹: bio })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(callsOf('UpdateUserProfile')[0]?.variables.bio).toBe('')
    await waitFor(() => expect(screen.queryByText('hello')).toBeNull())
  })
})

describe('saving the avatar', () => {
  it('loads the reply cards again, which carry the avatar', async () => {
    await openPage('/user/old')
    fireEvent.click(screen.getByRole('button', { name: '編輯個人頭像' }))
    const dialog = await screen.findByRole('dialog', { name: '編輯個人頭像' })
    const submit = await within(dialog).findByRole('button', { name: '送出' })
    await waitFor(() => expect(submit).toHaveProperty('disabled', false))
    fireEvent.click(submit)
    await waitFor(() => expect(callsOf('UpdateUserAvatar')).toHaveLength(1))
    await waitFor(() => expect(callsOf('ListUserReplies')).toHaveLength(2))
  })
})
