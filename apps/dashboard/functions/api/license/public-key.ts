import { handleLicensePublicKey, type LicenseEnv } from '../../_lib/license'

interface Ctx { request: Request; env: LicenseEnv; waitUntil: (p: Promise<unknown>) => void }

/** Public: Ed25519 public key only, for embedding in client SDK config. */
export const onRequest = (context: Ctx): Promise<Response> =>
  handleLicensePublicKey(context.request, context.env, { waitUntil: (p) => context.waitUntil(p) })
