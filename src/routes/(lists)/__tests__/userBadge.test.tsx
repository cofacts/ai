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
import type { UserPageUser } from '../-user.functions'
import { getI18n } from '@/lib/i18n/i18n'
import { userPageSearchSchema } from '@/lib/search-params'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))

const { cofactsExec } = await import('@/server/cofacts.server')
const { userCommentsQuery } = await import('../-user.functions')
const { UserPage } = await import('../user.$slug')
const exec = vi.mocked(cofactsExec)

let i18n: I18n
beforeAll(async () => {
  i18n = await getI18n('zh-TW')
})
beforeEach(() => {
  exec.mockReset()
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

function setup(overrides: Partial<UserPageUser> = {}) {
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

  it('shows a non-interactive badge when the id is absent', () => {
    setup({ majorBadgeId: null })
    expect(screen.getByText('認證查核者')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '認證查核者' })).toBeNull()
    expect(exec).not.toHaveBeenCalled()
  })

  it('gives an image-only badge an accessible button name', () => {
    setup({ majorBadgeName: null })
    expect(screen.getByRole('button', { name: '查看徽章' })).toBeTruthy()
    expect(exec).not.toHaveBeenCalled()
  })

  it('does not show a badge when its name and image are absent', async () => {
    setup({
      majorBadgeId: null,
      majorBadgeName: null,
      majorBadgeImageUrl: null,
    })
    expect(screen.queryByRole('button', { name: '查看徽章' })).toBeNull()
    await waitFor(() => expect(exec).not.toHaveBeenCalled())
  })
})
