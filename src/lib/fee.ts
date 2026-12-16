// Lock-fee helpers for the owner admin page. HYPE amounts are converted with viem's parseEther
// (never by appending zeros by hand).
import { formatEther, parseEther } from 'viem'

/** UI cap for the admin fee editor, deliberately below the contract's own hard cap (MAX_FEE = 1 HYPE). */
export const ADMIN_FEE_MAX_HYPE = '0.5'
/** Slider lower bound / step. */
export const ADMIN_FEE_MIN_HYPE = '0.001'
export const ADMIN_FEE_STEP_HYPE = '0.001'
export const ADMIN_FEE_PRESETS_HYPE = ['0.001', '0.05', '0.1', '0.25', '0.5'] as const

export const ADMIN_FEE_MAX_WEI = parseEther(ADMIN_FEE_MAX_HYPE)
export const ADMIN_FEE_STEP_WEI = parseEther(ADMIN_FEE_STEP_HYPE)

/** Convert a HYPE amount typed by a human ("0.5", ".25", "1e-3" not allowed) to wei. */
export function hypeToWei(input: string): bigint {
  const t = input.trim()
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) throw new Error('Enter a number like 0.05')
  const [, frac = ''] = t.split('.')
  if (frac.length > 18) throw new Error('Too many decimals (max 18)')
  return parseEther(t)
}

/** Validates an admin fee input: > 0 and <= ADMIN_FEE_MAX_HYPE. */
export function parseFeeInput(input: string): { wei: bigint; error?: undefined } | { wei?: undefined; error: string } {
  let wei: bigint
  try {
    wei = hypeToWei(input)
  } catch (e) {
    return { error: (e as Error).message }
  }
  if (wei <= 0n) return { error: 'Fee must be greater than 0' }
  if (wei > ADMIN_FEE_MAX_WEI) return { error: `Maximum is ${ADMIN_FEE_MAX_HYPE} HYPE` }
  return { wei }
}

/** "0.001" style display of a wei fee, trimmed of trailing zeros. */
export const formatHype = (wei: bigint) => formatEther(wei)
