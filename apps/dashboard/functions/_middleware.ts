import { handleMiddleware, type PagesContext } from './_lib/gate'

/** Protects every route (HTML, JS, CSS, sw.js) except the public paths in gate.ts. */
export const onRequest = (context: PagesContext): Promise<Response> =>
  handleMiddleware(context.request, context.env, () => context.next(), {
    waitUntil: (p) => context.waitUntil(p),
  })
