import { handleLogin, type PagesContext } from '../_lib/gate'

export const onRequest = (context: PagesContext): Promise<Response> =>
  handleLogin(context.request, context.env, { waitUntil: (p) => context.waitUntil(p) })
