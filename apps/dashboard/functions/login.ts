import { loginPage, type PagesContext } from './_lib/gate'

export const onRequest = (context: PagesContext): Response => loginPage(context.request)
