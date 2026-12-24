import { handlePublicLicense, type LicenseEnv } from '../../_lib/license'

interface Ctx { request: Request; env: LicenseEnv; waitUntil: (p: Promise<unknown>) => void }

/** Public: periodic validation / heartbeat from a client product. */
export const onRequest = (context: Ctx): Promise<Response> =>
  handlePublicLicense(context.request, context.env, { waitUntil: (p) => context.waitUntil(p) })
