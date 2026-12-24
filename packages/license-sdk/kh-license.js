/**
 * KH-TECH License SDK (web)
 * -------------------------
 * Dependency-free browser ES module. Validates a KH-TECH license against the
 * License Manager API, caches the signed token for offline grace, and shows a
 * professional lock overlay when the license is not active.
 *
 * Usage (module):
 *   import { initLicense } from './kh-license.js';
 *   const status = await initLicense({
 *     apiUrl: 'https://<private-license-host>/api/license', // supplied by the owner
 *     licenseKey: 'KH-XXXX-XXXX-XXXX',
 *     product: 'my-app',
 *     publicKey: '<base64 SPKI Ed25519 public key>',
 *     onStatus: (s) => console.log(s),
 *   });
 *
 * Usage (global): load this file with <script type="module" src="kh-license.js">
 * and then call window.KHLicense.initLicense({ ... }) from another module or
 * a later script. (A classic non-module <script> tag cannot parse the export
 * statements, so type="module" is required either way.)
 *
 * Honest limits: this is a client-side check. It deters casual copying and
 * keeps honest customers licensed, but anyone with browser dev tools can
 * bypass it. Protect real value server-side. See README.md.
 */

export const SDK_VERSION = '1.0.0';

// Same-origin default; client products on other domains must pass the
// private License Manager host explicitly via `apiUrl`.
export const DEFAULT_API_URL = '/api/license';
export const DEFAULT_GRACE_DAYS = 7;
export const REVALIDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const EXPIRY_WARNING_DAYS = 7;

const FETCH_TIMEOUT_MS = 10000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Human-readable, English-only explanations for every lock reason. */
export const REASON_TEXT = {
  ok: 'License active.',
  revoked: 'This license has been revoked. Access to this application is disabled.',
  expired: 'This license has expired. Renew it to continue using this application.',
  'domain-mismatch':
    'This license is not valid for this domain. It may be registered to a different website.',
  'activation-limit':
    'This license has reached its activation limit. Deactivate it on another device, or contact KH-TECH to raise the limit.',
  'invalid-key': 'The license key is not valid. Check the key and try again.',
  'missing-key': 'No license key has been entered for this application yet.',
  'invalid-token':
    'The license token could not be verified. It may be corrupted or issued for a different product.',
  'grace-expired':
    'The license could not be revalidated and the offline grace period has ended. Connect to the internet and retry.',
  offline:
    'The license server could not be reached and there is no verified license on this device yet. Connect to the internet and retry.',
  unverified:
    'The license could not be verified yet. Check your connection and retry.',
};

const DEFINITIVE_ERRORS = new Set([
  'revoked',
  'expired',
  'domain-mismatch',
  'activation-limit',
  'invalid-key',
]);

/* ------------------------------------------------------------------ */
/* Pure helpers (exported for testability; no browser globals used)   */
/* ------------------------------------------------------------------ */

/**
 * Normalize the configured API base URL. Accepts the base
 * ("https://host/api/license"), or a full endpoint
 * ("https://host/api/license/validate" / ".../activate"), with or without a
 * trailing slash, and always returns the base without a trailing slash.
 */
export function normalizeApiUrl(apiUrl) {
  let url = String(apiUrl || DEFAULT_API_URL).trim();
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/(validate|activate)$/i, '');
  return url.replace(/\/+$/, '');
}

/** Decode a base64url segment to bytes. Returns null on invalid input. */
export function base64UrlToBytes(segment) {
  if (typeof segment !== 'string' || segment.length === 0) return null;
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(segment)) return null;
  let b64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  try {
    const binary =
      typeof atob === 'function'
        ? atob(b64)
        : Buffer.from(b64, 'base64').toString('binary');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Decode a standard base64 string (e.g. an SPKI public key) to bytes. */
export function base64ToBytes(value) {
  if (typeof value !== 'string') return null;
  const compact = value.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return null;
  try {
    const binary =
      typeof atob === 'function'
        ? atob(compact)
        : Buffer.from(compact, 'base64').toString('binary');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Parse a signed license token of the form
 *   base64url(payloadJson) + "." + base64url(ed25519Signature)
 * Returns { payload, payloadSegment, signatureSegment, payloadBytes,
 * signatureBytes } or null when the token is malformed.
 */
export function parseToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const payloadBytes = base64UrlToBytes(parts[0]);
  const signatureBytes = base64UrlToBytes(parts[1]);
  if (!payloadBytes || !signatureBytes) return null;
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;
  return {
    payload,
    payloadSegment: parts[0],
    signatureSegment: parts[1],
    payloadBytes,
    signatureBytes,
  };
}

/**
 * Convert an epoch-seconds / epoch-milliseconds number or an ISO date string
 * to epoch milliseconds. Returns null for missing or unparseable values.
 */
export function toEpochMs(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Values below ~year 33658 in seconds are treated as epoch seconds.
    return value < 1e12 ? Math.round(value * 1000) : Math.round(value);
  }
  if (typeof value === 'string') {
    const asNumber = Number(value);
    if (value.trim() !== '' && Number.isFinite(asNumber)) return toEpochMs(asNumber);
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

/**
 * Decide whether a parsed token payload grants access at `nowMs` without a
 * fresh server response (the offline-grace decision).
 *
 * Rules:
 * - Past expires_at (when present) is always inactive: grace covers being
 *   offline, it does not extend the license itself. A missing expires_at is
 *   treated as a perpetual license.
 * - Otherwise access lasts until the later of the token's grace_until and
 *   lastOkAt + graceDays. When neither is known, iat + graceDays is used.
 *
 * Returns { active, reason, plan, expiresAtMs, graceUntilMs, daysLeft }.
 */
export function evaluateToken(payload, nowMs, options = {}) {
  const graceDays =
    typeof options.graceDays === 'number' && options.graceDays >= 0
      ? options.graceDays
      : DEFAULT_GRACE_DAYS;
  const lastOkAtMs = toEpochMs(options.lastOkAtMs ?? options.lastOkAt);
  const now = typeof nowMs === 'number' ? nowMs : Date.now();

  if (!payload || typeof payload !== 'object') {
    return {
      active: false,
      reason: 'invalid-token',
      plan: null,
      expiresAtMs: null,
      graceUntilMs: null,
      daysLeft: null,
    };
  }

  const expiresAtMs = toEpochMs(payload.expires_at ?? payload.expiresAt);
  const plan = typeof payload.plan === 'string' ? payload.plan : null;
  const daysLeft =
    expiresAtMs === null ? null : Math.ceil((expiresAtMs - now) / DAY_MS);

  if (expiresAtMs !== null && now >= expiresAtMs) {
    return {
      active: false,
      reason: 'expired',
      plan,
      expiresAtMs,
      graceUntilMs: toEpochMs(payload.grace_until ?? payload.graceUntil),
      daysLeft,
    };
  }

  const candidates = [];
  const tokenGraceMs = toEpochMs(payload.grace_until ?? payload.graceUntil);
  if (tokenGraceMs !== null) candidates.push(tokenGraceMs);
  if (lastOkAtMs !== null) candidates.push(lastOkAtMs + graceDays * DAY_MS);
  if (candidates.length === 0) {
    const iatMs = toEpochMs(payload.iat);
    if (iatMs !== null) candidates.push(iatMs + graceDays * DAY_MS);
  }
  const graceUntilMs = candidates.length ? Math.max(...candidates) : null;

  if (graceUntilMs !== null && now >= graceUntilMs) {
    return {
      active: false,
      reason: 'grace-expired',
      plan,
      expiresAtMs,
      graceUntilMs,
      daysLeft,
    };
  }

  return { active: true, reason: 'ok', plan, expiresAtMs, graceUntilMs, daysLeft };
}

/**
 * True when no usable public key was configured (empty or an obvious
 * placeholder). In that case signature verification is skipped and only the
 * payload expiry/grace rules are honored. Documented in README.md: embed the
 * real key for production.
 */
export function isPlaceholderPublicKey(publicKey) {
  if (typeof publicKey !== 'string') return true;
  const value = publicKey.trim();
  if (value.length < 40) return true;
  return /replace|placeholder|your[_-]?|xxxx|example|todo/i.test(value);
}

/**
 * Verify a token's Ed25519 signature with WebCrypto.
 * `publicKey` is the base64-encoded SPKI (DER) public key.
 * The signature is checked over the raw payload JSON bytes; if that fails,
 * the ASCII base64url payload segment is tried as well, so either server
 * signing convention verifies.
 * Returns true/false, or null when verification cannot be performed
 * (placeholder key, or WebCrypto Ed25519 unavailable in this browser).
 */
export async function verifyTokenSignature(token, publicKey) {
  if (isPlaceholderPublicKey(publicKey)) return null;
  const parsed = parseToken(token);
  if (!parsed) return false;
  const subtle =
    typeof crypto !== 'undefined' && crypto.subtle ? crypto.subtle : null;
  if (!subtle) return null;
  const keyBytes = base64ToBytes(publicKey);
  if (!keyBytes) return false;
  let key;
  try {
    key = await subtle.importKey('spki', keyBytes, { name: 'Ed25519' }, false, [
      'verify',
    ]);
  } catch {
    // Browser without Ed25519 in WebCrypto: cannot verify here.
    return null;
  }
  const candidates = [
    parsed.payloadBytes,
    new TextEncoder().encode(parsed.payloadSegment),
  ];
  for (const data of candidates) {
    try {
      const ok = await subtle.verify(
        { name: 'Ed25519' },
        key,
        parsed.signatureBytes,
        data,
      );
      if (ok) return true;
    } catch {
      return null;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Browser-only internals                                             */
/* ------------------------------------------------------------------ */

const memoryFallback = new Map();

function storageGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memoryFallback.has(key) ? memoryFallback.get(key) : null;
  }
}

function storageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    memoryFallback.set(key, value);
  }
}

function storageRemove(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    memoryFallback.delete(key);
  }
}

function randomId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function getDeviceId() {
  const key = 'kh-license:deviceId';
  let id = storageGet(key);
  if (!id) {
    id = randomId();
    storageSet(key, id);
  }
  return id;
}

function formatDate(ms) {
  if (ms === null || ms === undefined) return '';
  try {
    return new Date(ms).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

/* Lucide-style inline SVG icons (stroke style, no emoji anywhere). */
function svgIcon(paths, size) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of paths) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    svg.appendChild(el);
  }
  return svg;
}

const lockIcon = (size) =>
  svgIcon(
    [
      ['rect', { width: '18', height: '11', x: '3', y: '11', rx: '2', ry: '2' }],
      ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }],
    ],
    size,
  );

const alertIcon = (size) =>
  svgIcon(
    [
      [
        'path',
        {
          d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3',
        },
      ],
      ['path', { d: 'M12 9v4' }],
      ['path', { d: 'M12 17h.01' }],
    ],
    size,
  );

const closeIcon = (size) =>
  svgIcon(
    [
      ['path', { d: 'M18 6 6 18' }],
      ['path', { d: 'm6 6 12 12' }],
    ],
    size,
  );

const refreshIcon = (size) =>
  svgIcon(
    [
      ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }],
      ['path', { d: 'M21 3v5h-5' }],
      ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }],
      ['path', { d: 'M8 16H3v5' }],
    ],
    size,
  );

const keyIcon = (size) =>
  svgIcon(
    [
      [
        'path',
        {
          d: 'm21 2-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4',
        },
      ],
    ],
    size,
  );

const STYLE_ID = 'kh-license-styles';
const CSS = `
.kh-license-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(4,7,14,.72);backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px) saturate(1.2);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#e8eef7;box-sizing:border-box}
.kh-license-overlay *{box-sizing:border-box}
.kh-license-card{width:100%;max-width:420px;background:linear-gradient(160deg,rgba(23,32,52,.92),rgba(10,15,27,.94));border:1px solid rgba(96,165,250,.28);border-radius:20px;padding:32px 28px 24px;box-shadow:0 24px 64px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06);text-align:center}
.kh-license-brand{display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:22px}
.kh-license-mark{width:40px;height:40px;border-radius:11px;background:linear-gradient(145deg,#2563eb,#0ea5e9);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:20px;letter-spacing:-.5px;box-shadow:0 8px 20px rgba(37,99,235,.45)}
.kh-license-brand-name{font-size:19px;font-weight:800;letter-spacing:.14em;color:#fff}
.kh-license-brand-sub{font-size:11px;letter-spacing:.22em;color:#8fb3e8;text-transform:uppercase;text-align:left}
.kh-license-lock{width:64px;height:64px;margin:0 auto 16px;border-radius:50%;background:rgba(59,130,246,.12);border:1px solid rgba(96,165,250,.35);color:#60a5fa;display:flex;align-items:center;justify-content:center}
.kh-license-title{margin:0 0 8px;font-size:20px;font-weight:700;color:#fff}
.kh-license-reason{margin:0 0 6px;font-size:14px;line-height:1.55;color:#b9c7dd}
.kh-license-meta{margin:0 0 18px;font-size:12px;color:#7d90ad}
.kh-license-form{display:flex;flex-direction:column;gap:10px;margin-top:18px}
.kh-license-input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(148,178,219,.3);background:rgba(6,10,19,.65);color:#fff;font-size:14px;letter-spacing:.04em;outline:none}
.kh-license-input:focus{border-color:#3b82f6;box-shadow:0 0 0 3px rgba(59,130,246,.25)}
.kh-license-input::placeholder{color:#5f738f;letter-spacing:normal}
.kh-license-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 16px;border-radius:12px;border:1px solid transparent;font-size:14px;font-weight:600;cursor:pointer;transition:filter .15s ease,background .15s ease}
.kh-license-btn:disabled{opacity:.55;cursor:wait}
.kh-license-btn-primary{background:linear-gradient(145deg,#2563eb,#0284c7);color:#fff}
.kh-license-btn-primary:hover:not(:disabled){filter:brightness(1.12)}
.kh-license-btn-ghost{background:rgba(148,178,219,.08);border-color:rgba(148,178,219,.28);color:#cfe0f5}
.kh-license-btn-ghost:hover:not(:disabled){background:rgba(148,178,219,.16)}
.kh-license-contact{margin:18px 0 0;font-size:12.5px;line-height:1.55;color:#7d90ad}
.kh-license-contact a{color:#60a5fa;text-decoration:none}
.kh-license-contact a:hover{text-decoration:underline}
.kh-license-banner{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147482999;display:flex;align-items:center;gap:10px;max-width:min(92vw,560px);padding:11px 14px;border-radius:14px;background:rgba(16,22,38,.92);border:1px solid rgba(245,158,11,.45);color:#fde9c8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:13.5px;line-height:1.45;box-shadow:0 14px 36px rgba(0,0,0,.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-sizing:border-box}
.kh-license-banner svg{flex:none;color:#f59e0b}
.kh-license-banner-close{flex:none;display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:8px;border:none;background:transparent;color:#f5cf8f;cursor:pointer}
.kh-license-banner-close:hover{background:rgba(245,158,11,.15)}
`;

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

/* ------------------------------------------------------------------ */
/* Main entry point                                                   */
/* ------------------------------------------------------------------ */

let currentInstance = null;

/**
 * Initialize license checking for this page.
 *
 * @param {object} config
 * @param {string} [config.apiUrl] License API base URL (a full /validate or
 *   /activate URL is also accepted). Default: the KH-TECH dashboard API.
 * @param {string} [config.licenseKey] The customer's license key. A key
 *   entered later in the lock overlay overrides this and is remembered.
 * @param {string} config.product Product identifier registered in the
 *   License Manager (for example "clinic-app").
 * @param {string} [config.publicKey] Base64 SPKI Ed25519 public key used to
 *   verify token signatures. When missing or a placeholder, signature
 *   verification is skipped and only expiry/grace are honored.
 * @param {number} [config.graceDays=7] Offline grace period in days.
 * @param {string} [config.contact] Support contact shown on the lock screen:
 *   an email address or a URL. Optional.
 * @param {(status: object) => void} [config.onStatus] Called on every
 *   status change.
 * @returns {Promise<object>} Resolves with the first settled status:
 *   { active, reason, plan, expiresAt, graceUntil, offline, product,
 *     deviceId, revalidate, destroy }.
 *   `reason` is "ok" when active, otherwise one of the REASON_TEXT keys.
 *   `expiresAt` / `graceUntil` are ISO strings or null.
 */
export function initLicense(config = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('KH-TECH License SDK requires a browser.'));
  }
  if (currentInstance) currentInstance.destroy();

  const product = String(config.product || 'kh-tech-app');
  const apiBase = normalizeApiUrl(config.apiUrl);
  const graceDays =
    typeof config.graceDays === 'number' && config.graceDays >= 0
      ? config.graceDays
      : DEFAULT_GRACE_DAYS;
  const deviceId = getDeviceId();
  const domain = window.location.hostname || 'localhost';

  const keys = {
    token: `kh-license:${product}:token`,
    lastOkAt: `kh-license:${product}:lastOkAt`,
    licenseKey: `kh-license:${product}:licenseKey`,
    bannerDismissed: `kh-license:${product}:bannerDismissedOn`,
  };

  let status = {
    active: false,
    reason: 'unverified',
    plan: null,
    expiresAt: null,
    graceUntil: null,
    offline: false,
    product,
    deviceId,
  };
  let overlayEl = null;
  let bannerEl = null;
  let timer = null;
  let destroyed = false;
  let lastCheckAt = 0;
  let previousBodyOverflow = null;
  let inFlight = null;

  function currentKey() {
    return storageGet(keys.licenseKey) || config.licenseKey || '';
  }

  function emit() {
    const snapshot = { ...status, revalidate, destroy };
    if (typeof config.onStatus === 'function') {
      try {
        config.onStatus(snapshot);
      } catch {
        /* A broken host callback must never break licensing. */
      }
    }
    try {
      window.dispatchEvent(
        new CustomEvent('kh-license-status', { detail: snapshot }),
      );
    } catch {
      /* Non-fatal. */
    }
    return snapshot;
  }

  function setStatus(next) {
    status = { ...status, ...next, product, deviceId };
    return emit();
  }

  /* ------------------------- lock overlay ------------------------- */

  function buildOverlay(reason) {
    ensureStyles();
    const overlay = document.createElement('div');
    overlay.className = 'kh-license-overlay';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'License required');

    const card = document.createElement('div');
    card.className = 'kh-license-card';

    const brand = document.createElement('div');
    brand.className = 'kh-license-brand';
    const mark = document.createElement('div');
    mark.className = 'kh-license-mark';
    mark.textContent = 'K';
    const brandText = document.createElement('div');
    const brandName = document.createElement('div');
    brandName.className = 'kh-license-brand-name';
    brandName.textContent = 'KH-TECH';
    const brandSub = document.createElement('div');
    brandSub.className = 'kh-license-brand-sub';
    brandSub.textContent = 'License Manager';
    brandText.append(brandName, brandSub);
    brand.append(mark, brandText);

    const lockBadge = document.createElement('div');
    lockBadge.className = 'kh-license-lock';
    lockBadge.appendChild(lockIcon(30));

    const title = document.createElement('h2');
    title.className = 'kh-license-title';
    title.textContent =
      reason === 'expired'
        ? 'License expired'
        : reason === 'missing-key'
          ? 'License key required'
          : 'License not active';

    const reasonEl = document.createElement('p');
    reasonEl.className = 'kh-license-reason';
    reasonEl.textContent = REASON_TEXT[reason] || REASON_TEXT.unverified;

    const meta = document.createElement('p');
    meta.className = 'kh-license-meta';
    const metaParts = [`Product: ${product}`, `Domain: ${domain}`];
    if (status.plan) metaParts.push(`Plan: ${status.plan}`);
    if (status.expiresAt) {
      metaParts.push(`Expired: ${formatDate(Date.parse(status.expiresAt))}`);
    }
    meta.textContent = metaParts.join('  |  ');

    const form = document.createElement('div');
    form.className = 'kh-license-form';

    const input = document.createElement('input');
    input.className = 'kh-license-input';
    input.type = 'text';
    input.placeholder = 'Enter a license key';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', 'License key');

    const activateBtn = document.createElement('button');
    activateBtn.className = 'kh-license-btn kh-license-btn-primary';
    activateBtn.type = 'button';
    activateBtn.append(keyIcon(16), document.createTextNode('Activate license'));

    const retryBtn = document.createElement('button');
    retryBtn.className = 'kh-license-btn kh-license-btn-ghost';
    retryBtn.type = 'button';
    retryBtn.append(refreshIcon(16), document.createTextNode('Retry validation'));

    const setBusy = (busy) => {
      activateBtn.disabled = busy;
      retryBtn.disabled = busy;
      input.disabled = busy;
    };

    const submitKey = async () => {
      const entered = input.value.trim();
      if (!entered) {
        input.focus();
        return;
      }
      setBusy(true);
      // Remember the swapped key and drop only this SDK's cached token.
      // Application data is never touched.
      storageSet(keys.licenseKey, entered);
      storageRemove(keys.token);
      storageRemove(keys.lastOkAt);
      await runValidation({ activate: true });
      setBusy(false);
    };

    activateBtn.addEventListener('click', submitKey);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') submitKey();
    });
    retryBtn.addEventListener('click', async () => {
      setBusy(true);
      await runValidation({ activate: !storageGet(keys.token) });
      setBusy(false);
    });

    form.append(input, activateBtn, retryBtn);

    const contact = document.createElement('p');
    contact.className = 'kh-license-contact';
    const contactValue =
      typeof config.contact === 'string' ? config.contact.trim() : '';
    if (contactValue.includes('@')) {
      contact.append(
        document.createTextNode('Need help or a new license? Contact KH-TECH at '),
      );
      const link = document.createElement('a');
      link.href = `mailto:${contactValue}`;
      link.textContent = contactValue;
      contact.append(link, document.createTextNode('.'));
    } else if (/^https?:\/\//i.test(contactValue)) {
      contact.append(
        document.createTextNode('Need help or a new license? '),
      );
      const link = document.createElement('a');
      link.href = contactValue;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Contact KH-TECH support';
      contact.append(link, document.createTextNode('.'));
    } else {
      contact.textContent =
        'Need help or a new license? Please contact KH-TECH support and mention the product name above.';
    }

    card.append(brand, lockBadge, title, reasonEl, meta, form, contact);
    overlay.appendChild(card);
    return overlay;
  }

  function showOverlay(reason) {
    if (destroyed) return;
    hideBanner();
    if (overlayEl) overlayEl.remove();
    overlayEl = buildOverlay(reason);
    document.body.appendChild(overlayEl);
    if (previousBodyOverflow === null) {
      previousBodyOverflow = document.body.style.overflow;
    }
    document.body.style.overflow = 'hidden';
    const input = overlayEl.querySelector('.kh-license-input');
    if (input && reason === 'missing-key') input.focus();
  }

  function hideOverlay() {
    if (overlayEl) {
      overlayEl.remove();
      overlayEl = null;
    }
    if (previousBodyOverflow !== null) {
      document.body.style.overflow = previousBodyOverflow;
      previousBodyOverflow = null;
    }
  }

  /* ------------------------ warning banner ------------------------ */

  function maybeShowBanner() {
    if (destroyed) return;
    hideBanner();
    if (!status.active || !status.expiresAt) return;
    const expiresMs = Date.parse(status.expiresAt);
    const daysLeft = Math.ceil((expiresMs - Date.now()) / DAY_MS);
    if (daysLeft > EXPIRY_WARNING_DAYS || daysLeft < 0) return;

    const today = new Date().toISOString().slice(0, 10);
    if (storageGet(keys.bannerDismissed) === today) return;

    ensureStyles();
    bannerEl = document.createElement('div');
    bannerEl.className = 'kh-license-banner';
    bannerEl.setAttribute('role', 'status');

    const text = document.createElement('span');
    const planLabel = status.plan === 'trial' ? 'trial' : 'license';
    text.textContent =
      daysLeft <= 1
        ? `Your KH-TECH ${planLabel} expires today (${formatDate(expiresMs)}). Renew now to avoid interruption.`
        : `Your KH-TECH ${planLabel} expires in ${daysLeft} days (${formatDate(expiresMs)}). Renew soon to avoid interruption.`;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'kh-license-banner-close';
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Dismiss for today');
    closeBtn.appendChild(closeIcon(15));
    closeBtn.addEventListener('click', () => {
      storageSet(keys.bannerDismissed, today);
      hideBanner();
    });

    bannerEl.append(alertIcon(18), text, closeBtn);
    document.body.appendChild(bannerEl);
  }

  function hideBanner() {
    if (bannerEl) {
      bannerEl.remove();
      bannerEl = null;
    }
  }

  /* ------------------------- validation --------------------------- */

  function applyActive({ plan, expiresAtMs, graceUntilMs, offline }) {
    hideOverlay();
    const snapshot = setStatus({
      active: true,
      reason: 'ok',
      plan: plan || null,
      expiresAt: expiresAtMs ? new Date(expiresAtMs).toISOString() : null,
      graceUntil: graceUntilMs ? new Date(graceUntilMs).toISOString() : null,
      offline: Boolean(offline),
    });
    maybeShowBanner();
    return snapshot;
  }

  function applyLocked(reason, extra = {}) {
    const snapshot = setStatus({
      active: false,
      reason,
      plan: extra.plan ?? status.plan ?? null,
      expiresAt: extra.expiresAtMs
        ? new Date(extra.expiresAtMs).toISOString()
        : status.expiresAt,
      graceUntil: extra.graceUntilMs
        ? new Date(extra.graceUntilMs).toISOString()
        : status.graceUntil,
      offline: Boolean(extra.offline),
    });
    showOverlay(reason);
    return snapshot;
  }

  function cachedEvaluation() {
    const token = storageGet(keys.token);
    if (!token) return null;
    const parsed = parseToken(token);
    if (!parsed) return null;
    const lastOkAtMs = toEpochMs(Number(storageGet(keys.lastOkAt)) || null);
    return {
      token,
      parsed,
      evaluation: evaluateToken(parsed.payload, Date.now(), {
        graceDays,
        lastOkAtMs,
      }),
    };
  }

  /** Offline / transient-failure path: honor the cached token's grace. */
  function applyOfflineFallback() {
    const cached = cachedEvaluation();
    if (cached && cached.evaluation.active) {
      return applyActive({
        plan: cached.evaluation.plan,
        expiresAtMs: cached.evaluation.expiresAtMs,
        graceUntilMs: cached.evaluation.graceUntilMs,
        offline: true,
      });
    }
    if (cached) {
      return applyLocked(cached.evaluation.reason, {
        plan: cached.evaluation.plan,
        expiresAtMs: cached.evaluation.expiresAtMs,
        graceUntilMs: cached.evaluation.graceUntilMs,
        offline: true,
      });
    }
    return applyLocked(currentKey() ? 'offline' : 'missing-key', {
      offline: true,
    });
  }

  async function runValidation({ activate } = {}) {
    if (destroyed) return { ...status, revalidate, destroy };
    if (inFlight) return inFlight;

    inFlight = (async () => {
      lastCheckAt = Date.now();
      const licenseKey = currentKey();
      if (!licenseKey) {
        return applyLocked('missing-key');
      }

      const useActivate =
        activate !== undefined ? activate : !storageGet(keys.token);
      const endpoint = `${apiBase}/${useActivate ? 'activate' : 'validate'}`;

      let response;
      let data = null;
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller
        ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
        : null;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ licenseKey, deviceId, domain, product }),
          signal: controller ? controller.signal : undefined,
        });
        data = await response.json().catch(() => null);
      } catch {
        // Network failure, timeout, or abort: offline grace decides.
        return applyOfflineFallback();
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }

      if (response.ok && data && data.ok === true && typeof data.token === 'string') {
        const parsed = parseToken(data.token);
        if (!parsed) {
          return applyLocked('invalid-token');
        }
        const signatureOk = await verifyTokenSignature(data.token, config.publicKey);
        if (signatureOk === false) {
          // A token that fails verification is never cached or trusted.
          storageRemove(keys.token);
          storageRemove(keys.lastOkAt);
          return applyLocked('invalid-token', { plan: parsed.payload.plan || null });
        }
        // signatureOk === null means "cannot verify here" (placeholder key
        // or no WebCrypto Ed25519): expiry/grace from the payload still apply.
        const evaluation = evaluateToken(parsed.payload, Date.now(), {
          graceDays,
          lastOkAtMs: Date.now(),
        });
        if (!evaluation.active && evaluation.reason === 'expired') {
          storageRemove(keys.token);
          storageRemove(keys.lastOkAt);
          return applyLocked('expired', {
            plan: evaluation.plan,
            expiresAtMs: evaluation.expiresAtMs,
          });
        }
        storageSet(keys.token, data.token);
        storageSet(keys.lastOkAt, String(Date.now()));
        return applyActive({
          plan: data.plan || evaluation.plan,
          expiresAtMs:
            toEpochMs(data.expiresAt) ?? evaluation.expiresAtMs,
          graceUntilMs:
            toEpochMs(data.graceUntil) ?? evaluation.graceUntilMs,
          offline: false,
        });
      }

      const serverError =
        data && typeof data.error === 'string' ? data.error : null;
      const definitive =
        (serverError && DEFINITIVE_ERRORS.has(serverError)) ||
        [400, 401, 403].includes(response.status);
      if (definitive) {
        // Revoked/expired/etc. takes effect immediately, even inside grace.
        // Only this SDK's cached token is removed; app data is untouched.
        storageRemove(keys.token);
        storageRemove(keys.lastOkAt);
        return applyLocked(
          serverError && REASON_TEXT[serverError] ? serverError : 'invalid-key',
          {
            plan: data && data.plan ? data.plan : null,
            expiresAtMs: data ? toEpochMs(data.expiresAt) : null,
          },
        );
      }

      // 5xx or an unexpected response shape: treat as transient, use grace.
      return applyOfflineFallback();
    })();

    try {
      return await inFlight;
    } finally {
      inFlight = null;
    }
  }

  function revalidate() {
    return runValidation({ activate: !storageGet(keys.token) });
  }

  function onVisibilityChange() {
    if (
      document.visibilityState === 'visible' &&
      Date.now() - lastCheckAt >= REVALIDATE_INTERVAL_MS
    ) {
      revalidate();
    }
  }

  function destroy() {
    destroyed = true;
    if (timer) clearInterval(timer);
    timer = null;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    hideOverlay();
    hideBanner();
    if (currentInstance === instance) currentInstance = null;
  }

  const instance = {
    getStatus: () => ({ ...status, revalidate, destroy }),
    revalidate,
    destroy,
  };
  currentInstance = instance;

  /* --------------------------- startup ---------------------------- */

  // Optimistic start from cache: a still-valid cached token unlocks
  // immediately (no lock flash) while the server check runs. A cached token
  // that is already expired or past grace locks right away, and a successful
  // revalidation (for example after renewal) unlocks it again.
  const cached = cachedEvaluation();
  if (cached && cached.evaluation.active) {
    applyActive({
      plan: cached.evaluation.plan,
      expiresAtMs: cached.evaluation.expiresAtMs,
      graceUntilMs: cached.evaluation.graceUntilMs,
      offline: true,
    });
  } else if (cached) {
    applyLocked(cached.evaluation.reason, {
      plan: cached.evaluation.plan,
      expiresAtMs: cached.evaluation.expiresAtMs,
      graceUntilMs: cached.evaluation.graceUntilMs,
      offline: true,
    });
  } else if (!currentKey()) {
    applyLocked('missing-key');
  }

  timer = setInterval(() => {
    revalidate();
  }, REVALIDATE_INTERVAL_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return runValidation();
}

/** Global fallback for non-module integration code. */
export const KHLicense = {
  version: SDK_VERSION,
  initLicense,
  getStatus: () =>
    currentInstance
      ? currentInstance.getStatus()
      : {
          active: false,
          reason: 'unverified',
          plan: null,
          expiresAt: null,
          graceUntil: null,
          offline: false,
        },
  revalidate: () =>
    currentInstance ? currentInstance.revalidate() : Promise.resolve(KHLicense.getStatus()),
  destroy: () => {
    if (currentInstance) currentInstance.destroy();
  },
  parseToken,
  evaluateToken,
  verifyTokenSignature,
  normalizeApiUrl,
  REASON_TEXT,
};

if (typeof window !== 'undefined') {
  window.KHLicense = KHLicense;
}

export default KHLicense;
