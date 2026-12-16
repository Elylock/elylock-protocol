# Security model

This is a description of known risks, not an audit. Neither contract has been audited by a third party.

## Roles

| Role | Can | Cannot |
| --- | --- | --- |
| Contract owner | Set the fee up to 1 HYPE, set the fee recipient, transfer or renounce ownership | Move, pause or redirect deposits; change a lock or schedule; upgrade the code |
| Lock owner | Extend, burn at any time, unlock after the date | Unlock early, shorten or transfer a lock |
| Vesting creator | Revoke a revocable schedule and recover the unvested part | Take back vested tokens, change the beneficiary or the dates |
| Vesting beneficiary | Claim vested tokens | Claim early or transfer the schedule |
| Anyone | Create locks and schedules, read all data | |

The current owner of both contracts is one address without contract code. See [deployments.md](deployments.md).

## Custody

Deposits sit in the contract until the code paths in [contracts.md](contracts.md) release them. If the key of a lock
owner or beneficiary is lost, the tokens cannot be recovered by anyone.

All deposits of one token share one contract balance. Accounting relies on that balance never falling below the sum of
open deposits.

## Token compatibility

| Token type | Result |
| --- | --- |
| Standard ERC-20 | Supported |
| No return value on transfer | Handled through `SafeERC20` |
| Fee on transfer | The amount received is recorded. The fee applies again when the tokens leave. |
| Rebasing, balance can shrink | Not supported. Early withdrawals could use up the balance that later ones need. |
| Rebasing, balance can grow | The increase stays in the contract, because only the recorded amount is released. |
| Pausable or blacklisting | The issuer can block an unlock or a claim. |
| Mintable | A lock does not stop new supply. |
| Malicious | Can misreport balances or fail transfers. Guarded functions cannot be re-entered, and each token's accounting is separate. |

## Fee administration

- A fee change applies to new locks and schedules only, and can never exceed 1 HYPE.
- If the fee rises between reading it and mining the transaction, the call reverts and no tokens move.
- If the fee recipient rejects HYPE, new locks and schedules revert until the owner sets another one. Unlock, burn,
  extend, claim and revoke do not touch the fee recipient.
- Renouncing ownership makes the fee and the recipient permanent.
- `Ownable` is single-step, so a transfer to a wrong address is final.

## Frontend and infrastructure

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Compromised website or domain | Could ask users to sign harmful transactions | Check the contract address in the wallet, or use the explorer |
| Faulty RPC endpoint | Wrong data on screen, failed transactions | Contract rules still apply. Compare with another endpoint. |
| Hostile token names or labels | Script injection or spoofed text | Control and bidirectional characters are removed and output is escaped. `npm run test:xss` and `npm run test:cert` cover this. |
| Hostile token logos | Unsafe content | The logo function accepts raster images up to 512 KB and follows metadata only to allow-listed gateways |
| Third-party price data | Wrong or missing USD values | Display only. Never used in a transaction. |

## Residual risks

- A certificate proves what the contract holds. It does not vouch for the token or the people behind it.
- `burn` and `revoke` are irreversible.
- Anyone can create a schedule that names any address as beneficiary, so unwanted entries can appear in a user's list.
- `getUserLocks`, `getTokenLocks` and their vesting equivalents return whole arrays. A very long list may exceed an RPC
  limit; the individual getters still work.
- The token list and the landing page leaderboard move a token with the symbol ELYLOCK to the first row without checking
  its contract address (`pinElylock` in `src/lib/explorerModel.ts`; `ELYLOCK_TOKEN_CA` is not set). Anyone can deploy a
  token with that symbol, so a counterfeit can appear at or near the top. Position and symbol prove nothing: always
  verify the contract address.
- Validators can shift block timestamps slightly, which matters only close to an unlock date or a period boundary.
- The deployed contracts cannot be patched.
