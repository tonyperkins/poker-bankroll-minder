// Simple UUID v4 generator that works in all environments
// Fallback for environments where crypto.randomUUID() is not available
export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }

  // Fallback implementation
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

/**
 * Generate a deterministic UUID from a namespace + key pair.
 * The same inputs always produce the same output, making operations
 * like CSV import idempotent — re-importing won't create duplicates.
 *
 * Uses a synchronous xorshift128-seeded approach derived from a simple
 * string hash, formatted as a UUID v4 structure.
 */
export function generateDeterministicUUID(namespace: string, key: string): string {
  const input = `${namespace}:${key}`

  // FNV-1a inspired multi-round hash to produce 128 bits of deterministic output
  let h0 = 0x811c9dc5 >>> 0
  let h1 = 0xc1037fa1 >>> 0
  let h2 = 0xa3e4f5b7 >>> 0
  let h3 = 0x9d2c5681 >>> 0

  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i)
    h0 = Math.imul(h0 ^ c, 0x01000193) >>> 0
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (c << 8), 0x01000193) >>> 0
    h3 = Math.imul(h3 ^ (c << 16), 0x01000193) >>> 0
  }

  // Mix rounds for better avalanche
  h0 = (h0 ^ (h0 >>> 16)) >>> 0
  h1 = (h1 ^ (h1 >>> 13)) >>> 0
  h2 = (h2 ^ (h2 >>> 16)) >>> 0
  h3 = (h3 ^ (h3 >>> 13)) >>> 0

  // Format as UUID v4: set version nibble (4) and variant bits (10xx)
  const hex = (n: number, len: number) => n.toString(16).padStart(len, '0')

  const p1 = hex(h0, 8)                              // 8 hex chars
  const p2 = hex(h1 & 0xffff, 4)                     // 4 hex chars
  const p3 = hex((h1 >>> 16 & 0x0fff) | 0x4000, 4)   // version 4
  const p4 = hex((h2 & 0x3fff) | 0x8000, 4)          // variant 10xx
  const p5 = hex(h2 >>> 16, 4) + hex(h3, 8)          // 12 hex chars

  return `${p1}-${p2}-${p3}-${p4}-${p5}`
}
