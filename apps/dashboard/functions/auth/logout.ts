import { handleLogout, type PagesContext } from '../_lib/gate'

export const onRequest = (context: PagesContext): Promise<Response> =>
  handleLogout(context.request, context.env, { waitUntil: (p) => context.waitUntil(p) })
