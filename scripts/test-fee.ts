// Unit test for HYPE -> wei conversion used by the admin fee editor.
// Run: node scripts/test-fee.ts
import { ADMIN_FEE_MAX_HYPE, ADMIN_FEE_MAX_WEI, formatHype, hypeToWei, parseFeeInput } from '../src/lib/fee.ts'

let failed = 0
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = got === want
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `  (got ${String(got)}, want ${String(want)})`}`)
  if (!ok) failed++
}

eq("hypeToWei('0.5')", hypeToWei('0.5'), 500000000000000000n)
eq("hypeToWei('0.001')", hypeToWei('0.001'), 1000000000000000n)
eq("hypeToWei('1')", hypeToWei('1'), 1000000000000000000n)
eq("hypeToWei('.25')", hypeToWei('.25'), 250000000000000000n)
eq("hypeToWei('0.000000000000000001') (1 wei)", hypeToWei('0.000000000000000001'), 1n)
eq('UI cap constant', ADMIN_FEE_MAX_HYPE, '0.5')
eq('UI cap in wei', ADMIN_FEE_MAX_WEI, 500000000000000000n)
eq('round-trip formatHype(0.05)', formatHype(hypeToWei('0.05')), '0.05')

eq("parseFeeInput('0.5') ok", parseFeeInput('0.5').wei, 500000000000000000n)
eq("parseFeeInput('0.001') ok", parseFeeInput('0.001').wei, 1000000000000000n)
eq("parseFeeInput('0') rejected", parseFeeInput('0').error, 'Fee must be greater than 0')
eq("parseFeeInput('0.5000001') rejected (above UI cap)", parseFeeInput('0.5000001').error, 'Maximum is 0.5 HYPE')
eq("parseFeeInput('1') rejected (above UI cap)", parseFeeInput('1').error, 'Maximum is 0.5 HYPE')
eq("parseFeeInput('abc') rejected", parseFeeInput('abc').error, 'Enter a number like 0.05')
eq("parseFeeInput('1e-3') rejected", parseFeeInput('1e-3').error, 'Enter a number like 0.05')
eq("parseFeeInput('-0.1') rejected", parseFeeInput('-0.1').error, 'Enter a number like 0.05')
eq('19 decimals rejected', parseFeeInput('0.0000000000000000001').error, 'Too many decimals (max 18)')

console.log(failed ? `\n${failed} FAILED` : '\nALL FEE CONVERSION TESTS PASSED')
process.exitCode = failed ? 1 : 0
