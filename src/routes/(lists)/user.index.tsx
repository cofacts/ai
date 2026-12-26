import {
  Link,
  createFileRoute,
  notFound,
  redirect,
} from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'

import { UserPage, loadUserTab, userPageHead } from './user.$slug'
import { userQuery } from './-user.functions'
import type { UserByIdSearch, UserPageSearch } from '@/lib/search-params'
import { userByIdSearch } from '@/lib/search-params'

/**
 * /user?id= — the page of a user found by id, for users who have not picked a slug. A user who
 * has one is sent to /user/:slug with 303, the other params kept. The slug is looked up on every
 * visit, not cached in a 301: the user can change it.
 */

/** The page's own search, without the `id` that finds the user. */
const pageSearch = ({ id: _id, ...search }: UserByIdSearch): UserPageSearch =>
  search

export const Route = createFileRoute('/(lists)/user/')({
  ...userByIdSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps, location }) => {
    if (!deps.id) throw notFound()
    const user = await context.queryClient.ensureQueryData(
      userQuery({ id: deps.id }),
    )
    if (!user) throw notFound()
    if (user.slug) {
      throw redirect({
        to: '/user/$slug',
        params: { slug: user.slug },
        // Every other param of the request goes along, the page's and any other (`utm_source`).
        search: pageSearch(location.search as UserByIdSearch),
        statusCode: 303,
      })
    }
    await loadUserTab(context.queryClient, user.id, pageSearch(deps))
    return { name: user.name }
  },
  head: userPageHead,
  component: UserByIdPage,
})

function UserByIdPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const id = search.id ?? ''
  const { data: user } = useSuspenseQuery(userQuery({ id }))
  // The loader made sure there is one.
  if (!user) return null
  return (
    <UserPage
      user={user}
      search={pageSearch(search)}
      onSearchChange={(change) =>
        void navigate({
          search: (prev) => ({ ...prev, ...change(pageSearch(prev)) }),
          resetScroll: false,
        })
      }
      tabLink={(tab, props) => (
        <Link
          to="/user"
          // A tab starts without filters, as on rumors-site.
          search={{ id, tab }}
          activeOptions={{ exact: true }}
          {...props}
        />
      )}
    />
  )
}
