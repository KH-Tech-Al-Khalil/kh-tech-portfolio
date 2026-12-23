/**
 * Unicode-safe base64 encode/decode in pure TypeScript.
 *
 * React Native (Hermes) has no Node `Buffer`, and `atob`/`btoa` support has
 * historically varied, so we implement base64 over UTF-8 bytes ourselves.
 * This is used for the GitHub contents API, where content.json contains
 * non-ASCII text (em dashes, Arabic names, etc.).
 */

const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

const LOOKUP: Record<string, number> = {}
for (let i = 0; i < ALPHABET.length; i++) {
  LOOKUP[ALPHABET[i]] = i
}

/** Encode a JS string as UTF-8 bytes (handles surrogate pairs). */
function utf8Bytes(input: string): number[] {
  const bytes: number[] = []
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i)
    // Combine surrogate pairs into a single code point.
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00)
        i++
      }
    }
    if (code < 0x80) {
      bytes.push(code)
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      )
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      )
    }
  }
  return bytes
}

/** Decode UTF-8 bytes back into a JS string. Invalid sequences become U+FFFD. */
function utf8String(bytes: number[]): string {
  let out = ''
  let i = 0
  while (i < bytes.length) {
    const b0 = bytes[i]
    let code: number
    let extra: number
    if (b0 < 0x80) {
      code = b0
      extra = 0
    } else if ((b0 & 0xe0) === 0xc0) {
      code = b0 & 0x1f
      extra = 1
    } else if ((b0 & 0xf0) === 0xe0) {
      code = b0 & 0x0f
      extra = 2
    } else if ((b0 & 0xf8) === 0xf0) {
      code = b0 & 0x07
      extra = 3
    } else {
      out += '�'
      i++
      continue
    }
    if (i + extra >= bytes.length) {
      out += '�'
      break
    }
    let valid = true
    for (let j = 1; j <= extra; j++) {
      const b = bytes[i + j]
      if ((b & 0xc0) !== 0x80) {
        valid = false
        break
      }
      code = (code << 6) | (b & 0x3f)
    }
    if (!valid) {
      out += '�'
      i++
      continue
    }
    i += extra + 1
    if (code > 0xffff) {
      const c = code - 0x10000
      out += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 0x3ff))
    } else {
      out += String.fromCharCode(code)
    }
  }
  return out
}

/** Base64-encode a Unicode string (UTF-8). */
export function base64Encode(input: string): string {
  const bytes = utf8Bytes(input)
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]
    const hasB1 = i + 1 < bytes.length
    const hasB2 = i + 2 < bytes.length
    const b1 = hasB1 ? bytes[i + 1] : 0
    const b2 = hasB2 ? bytes[i + 2] : 0
    out += ALPHABET[b0 >> 2]
    out += ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)]
    out += hasB1 ? ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)] : '='
    out += hasB2 ? ALPHABET[b2 & 0x3f] : '='
  }
  return out
}

/** Decode base64 (whitespace/newlines tolerated, as GitHub returns them). */
export function base64Decode(input: string): string {
  const clean = input.replace(/[^A-Za-z0-9+/=]/g, '')
  const bytes: number[] = []
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = LOOKUP[clean[i]] ?? 0
    const c1 = LOOKUP[clean[i + 1]] ?? 0
    const hasC2 = clean[i + 2] !== undefined && clean[i + 2] !== '='
    const hasC3 = clean[i + 3] !== undefined && clean[i + 3] !== '='
    const c2 = hasC2 ? (LOOKUP[clean[i + 2]] ?? 0) : 0
    const c3 = hasC3 ? (LOOKUP[clean[i + 3]] ?? 0) : 0
    bytes.push((c0 << 2) | (c1 >> 4))
    if (hasC2) bytes.push(((c1 & 0x0f) << 4) | (c2 >> 2))
    if (hasC3) bytes.push(((c2 & 0x03) << 6) | c3)
  }
  return utf8String(bytes)
}
