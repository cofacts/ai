// A Vitest stand-in for `@tanstack/react-start`'s `createServerFn`, so a route's
// server functions can be tested without the Start runtime (after LandonSchropp's
// builder mock in https://github.com/TanStack/router/discussions/2701).
//
// The builder chains like the real one; `.handler(fn)` returns a plain async
// function with the server function's call signature, `({ data }) => result`,
// that runs the captured input validator and then the handler. So a test
// imports the exported server function and calls it exactly as client code
// does, with nothing in between: no RPC, no serialization, no middleware.
//
// Usage, before importing the route:
//
//   vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))

type Validator = (input: unknown) => unknown
type Handler = (ctx: { data: unknown }) => unknown

export function createServerFn() {
  let validator: Validator | undefined
  const builder = {
    middleware: () => builder,
    validator: (fn: Validator) => {
      validator = fn
      return builder
    },
    handler: (handler: Handler) => async (opts?: { data?: unknown }) => {
      const input = opts?.data
      const data = validator ? validator(input) : input
      // Awaited so a validator's throw and the handler's both reject.
      return await handler({ data })
    },
  }
  return builder
}

/**
 * `createMiddleware` for modules a tested route imports along the way (e.g.
 * the run routes' middleware). The returned object is inert: these tests
 * call server functions directly, so no request middleware runs.
 */
export function createMiddleware() {
  const builder = {
    middleware: () => builder,
    server: () => builder,
    client: () => builder,
  }
  return builder
}
