// @vitest-environment jsdom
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
import type { I18n } from '@lingui/core'
import type * as ReactRouter from '@tanstack/react-router'
import type { UserPageUser } from '../-user.functions'
import { getI18n } from '@/lib/i18n/i18n'
import { userPageSearchSchema } from '@/lib/search-params'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
const mocks = vi.hoisted(() => ({
  user: { value: null as null | { id: string } },
  invalidate: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({
  ME_QUERY_KEY: ['me'],
  useAuth: () => ({ user: mocks.user.value }),
}))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

const { cofactsExec } = await import('@/server/cofacts.server')
const { userCommentsQuery, userContributionsQuery } =
  await import('../-user.functions')
const { UserPage } = await import('../user.$slug')
const exec = vi.mocked(cofactsExec)

let i18n: I18n
beforeAll(async () => {
  i18n = await getI18n('zh-TW')
})
beforeEach(() => {
  exec.mockReset()
  mocks.user.value = null
  mocks.invalidate.mockReset()
})

describe('profile editing permissions', () => {
  it('shows edit actions only on the signed-in user’s own page', () => {
    mocks.user.value = { id: 'u1' }
    setup()
    expect(screen.getByRole('button', { name: '編輯' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '編輯個人頭像' })).toBeTruthy()
  })

  it('does not show edit actions on another user’s page', () => {
    mocks.user.value = { id: 'u2' }
    setup()
    expect(screen.queryByRole('button', { name: '編輯' })).toBeNull()
    expect(screen.queryByRole('button', { name: '編輯個人頭像' })).toBeNull()
  })

  it('closes an unchanged profile without sending a mutation', async () => {
    mocks.user.value = { id: 'u1' }
    setup()
    fireEvent.click(screen.getByRole('button', { name: '編輯' }))
    const dialog = await screen.findByRole('dialog', { name: '編輯個人資料' })
    fireEvent.click(within(dialog).getByRole('button', { name: '送出' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '編輯個人資料' })).toBeNull(),
    )
    expect(exec).not.toHaveBeenCalled()
  })

  it('refreshes route metadata after saving a changed name', async () => {
    mocks.user.value = { id: 'u1' }
    exec.mockResolvedValue({ UpdateUser: { ...user, name: 'Alicia' } })
    setup()
    fireEvent.click(screen.getByRole('button', { name: '編輯' }))
    const dialog = await screen.findByRole('dialog', { name: '編輯個人資料' })
    fireEvent.change(within(dialog).getByLabelText('顯示名稱'), {
      target: { value: 'Alicia' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: '送出' }))
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledOnce())
  })
})
afterEach(cleanup)

const user: UserPageUser = {
  id: 'u1',
  slug: 'alice',
  name: 'Alice',
  bio: null,
  isChatbotUser: false,
  avatarUrl: null,
  avatarType: null,
  avatarData: null,
  level: 1,
  majorBadgeId: 'b1',
  majorBadgeName: '認證查核者',
  majorBadgeImageUrl: 'https://example.com/badge.png',
}

function setup(
  overrides: Partial<UserPageUser> = {},
  { contributionsLoaded = true } = {},
) {
  const search = userPageSearchSchema.parse({ tab: 'comments' })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(userCommentsQuery(user.id, search).queryKey, {
    pages: [
      {
        items: [],
        totalCount: 0,
        nextCursor: undefined,
        now: '2026-01-01T00:00:00Z',
      },
    ],
    pageParams: [undefined],
  })
  if (contributionsLoaded)
    client.setQueryData(userContributionsQuery(user.id).queryKey, {
      contributions: [],
      now: '2026-01-01T00:00:00Z',
    })
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <UserPage
          user={{ ...user, ...overrides }}
          search={search}
          onSearchChange={() => {}}
          tabLink={(tab, props) => <a key={tab} {...props} href={`#${tab}`} />}
        />
      </QueryClientProvider>
    </I18nProvider>,
  )
}

describe('user major badge', () => {
  it('loads details only after opening and displays the returned content', async () => {
    let resolve!: (value: unknown) => void
    exec.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    setup()
    expect(exec).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '認證查核者' }))
    expect(await screen.findByText('載入中…')).toBeTruthy()
    expect(exec).toHaveBeenCalledWith(expect.anything(), { id: 'b1' })
    resolve({
      GetBadge: {
        id: 'b1',
        name: '完整徽章',
        description: '徽章說明',
        icon: null,
      },
    })
    const dialog = await screen.findByRole('dialog', { name: '完整徽章' })
    expect(within(dialog).getByText('徽章說明')).toBeTruthy()
  })

  it('shows an error if details cannot be loaded', async () => {
    exec.mockRejectedValue(new Error('offline'))
    setup()
    fireEvent.click(screen.getByRole('button', { name: '認證查核者' }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      '無法載入徽章說明',
    )
  })

  it('shows an error if the badge no longer exists', async () => {
    exec.mockResolvedValue({ GetBadge: null })
    setup()
    fireEvent.click(screen.getByRole('button', { name: '認證查核者' }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      '無法載入徽章說明',
    )
  })

  it('shows no badge when the user has none', () => {
    setup({
      majorBadgeId: null,
      majorBadgeName: null,
      majorBadgeImageUrl: null,
    })
    expect(screen.queryByRole('button', { name: '認證查核者' })).toBeNull()
    expect(exec).not.toHaveBeenCalled()
  })
})

describe('contribution calendar', () => {
  it('holds its place while loading, says when it failed, and loads on retry', async () => {
    exec.mockRejectedValueOnce(new Error('offline'))
    setup({}, { contributionsLoaded: false })
    const calendar = screen.getByRole('region', { name: '貢獻日曆' })
    expect(within(calendar).getByRole('status').textContent).toBe('載入中…')
    expect((await within(calendar).findByRole('alert')).textContent).toBe(
      '無法載入貢獻日曆。',
    )

    exec.mockResolvedValueOnce({
      GetUser: { contributions: [{ date: '2026-01-01', count: 2 }] },
    })
    fireEvent.click(within(calendar).getByRole('button', { name: '重試' }))
    expect(await within(calendar).findByRole('grid')).toBeTruthy()
    expect(within(calendar).queryByRole('alert')).toBeNull()
  })
})
