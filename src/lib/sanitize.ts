// Helpers for attacker-controlled on-chain strings (lock label, token name/symbol).
// Dependency-free: used by the React app AND by functions/proof (server-rendered meta tags).

/** C0/C1 control chars + Unicode bidi overrides/isolates (used for text-direction spoofing). */
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩]/g

export const MAX_LABEL_DISPLAY = 80
export const MAX_SYMBOL_DISPLAY = 16
export const MAX_NAME_DISPLAY = 40

/** Remove control/bidi chars, collapse whitespace, truncate (by code point) with an ellipsis. */
export function cleanText(input: unknown, max: number): string {
  const s = String(input ?? '')
    .replace(UNSAFE_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim()
  const chars = Array.from(s)
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : s
}

export const cleanLabel = (s: unknown) => cleanText(s, MAX_LABEL_DISPLAY)
export const cleanSymbol = (s: unknown) => cleanText(s, MAX_SYMBOL_DISPLAY) || 'TOKEN'
export const cleanName = (s: unknown) => cleanText(s, MAX_NAME_DISPLAY)

/** Escape for HTML text AND attribute values: & < > " ' and backtick. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"'`]/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : c === "'" ? '&#39;' : '&#96;',
  )
}
