import { handleAdminLicenses, type LicenseEnv } from '../../../../_lib/license'

interface Ctx { request: Request; env: LicenseEnv; waitUntil: (p: Promise<unknown>) => void }

/** Owner-only: revoke / reactivate / renew a license. See _lib/license.ts. */
export const onRequest = (context: Ctx): Promise<Response> =>
  handleAdminLicenses(context.request, context.env, { waitUntil: (p) => context.waitUntil(p) })
