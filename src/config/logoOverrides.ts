// Manual overrides for token logos (highest priority in the resolver, functions/api/token-logo/[address].ts).
// Dependency-free on purpose: imported by the Cloudflare Pages Function in /functions.
//
// Add one line per token: lowercase address -> https image URL (png, jpeg, webp or gif, 512 KB max).
// Example: '0xbd4fdbca0996e7717a218df05e1543962477d0a0': 'https://example.com/eaccrab.png',
export const LOGO_OVERRIDES: Record<string, string> = {}
