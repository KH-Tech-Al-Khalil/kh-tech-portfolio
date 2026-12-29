import { handleContact, type ContactEnv } from '../_lib/contact'

interface Ctx { request: Request; env: ContactEnv; waitUntil: (p: Promise<unknown>) => void }

/**
 * Public: portfolio contact form relay (Resend). Exact path only in the
 * gate's PUBLIC_PATHS; the handler itself enforces origin, validation,
 * honeypot and rate limits. See docs/contact-form.md.
 */
export const onRequest = (context: Ctx): Promise<Response> =>
  handleContact(context.request, context.env, { waitUntil: (p) => context.waitUntil(p) })
