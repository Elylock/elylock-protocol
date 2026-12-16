# Contract reference

Both contracts use Solidity 0.8.20 and OpenZeppelin 5.0.2 (`Ownable`, `ReentrancyGuard`, `SafeERC20`). Times are Unix
seconds and amounts are in the token's smallest unit.

## ElyLock

Source: [`src/contract/ElyLock.sol`](../src/contract/ElyLock.sol)

Constructor: `constructor(address _feeRecipient)`. The deployer becomes the owner. Reverts with `Invalid fee recipient`
for the zero address.

### Constants

| Name | Value |
| --- | --- |
| `DEAD` | `0x000000000000000000000000000000000000dEaD` |
| `MAX_FEE` | 1 HYPE |
| `MAX_LOCK_DURATION` | 36500 days |
| `MAX_LABEL_LENGTH` | 256 bytes |

### `lock(address token, uint256 amount, uint256 unlockTime, string label) payable returns (uint256 lockId)`

Anyone can call it. Pulls the tokens, records the balance increase as the lock amount, sends `lockFee` to the fee
recipient and refunds any HYPE above it. IDs start at 0. Emits `LockCreated`. Non-reentrant.

Reverts: `Insufficient HYPE fee`, `Invalid token address`, `Amount must be > 0`, `Unlock time must be in future`,
`Unlock time too far`, `Label too long`, `No tokens received`, `Fee transfer failed`, `Refund failed`.

### `unlock(uint256 lockId)`

Lock owner only, once `block.timestamp >= unlockTime`. Marks the lock withdrawn and returns the recorded amount. Emits
`Withdrawn`. Non-reentrant.

Reverts: `Not the lock owner`, `Lock already settled`, `Tokens still locked`.

### `burn(uint256 lockId)`

Lock owner only, at any time. Marks the lock burned and sends the recorded amount to `DEAD`. Emits `Burned`.
Non-reentrant.

Reverts: `Not the lock owner`, `Lock already settled`.

### `extendLock(uint256 lockId, uint256 newUnlockTime)`

Lock owner only. Replaces the unlock time with a later one. It makes no external call. Emits `LockExtended`.

Reverts: `Not the lock owner`, `Lock already settled`, `New unlock time must be later`, `Unlock time must be in future`,
`Unlock time too far`.

### Owner functions

| Function | Effect | Reverts | Event |
| --- | --- | --- | --- |
| `setFeeRecipient(address)` | Changes where fees go | `Invalid address` | `FeeRecipientUpdated` |
| `setLockFee(uint256)` | Changes the fee for new locks | `Fee above MAX_FEE` | `LockFeeUpdated` |

### Views

| Function | Returns |
| --- | --- |
| `getLock(uint256)` | `(owner, token, amount, unlockTime, burned, withdrawn, label)`. All zero for an unknown ID. |
| `getUserLocks(address)`, `getTokenLocks(address)` | Lock IDs by creator or by token |
| `getLockStatus(uint256)` | `LOCKED`, `CLAIMABLE`, `UNLOCKED`, `BURNED` or `NOT_FOUND` |
| `lockCount()`, `lockFee()`, `feeRecipient()` | Current values |
| `locks(uint256)`, `userLocks(address,uint256)`, `tokenLocks(address,uint256)` | Storage getters |

### Invariants

- Tokens leave only through `unlock` (to the lock owner) or `burn` (to `DEAD`).
- A lock settles once. `burned` and `withdrawn` are never both true.
- `unlockTime` never decreases.
- The owner and the amount of a lock never change.

## VestingContract

Source: [`src/contract/VestingContract.sol`](../src/contract/VestingContract.sol)

Constructor: `constructor(address _feeRecipient)`, with the same rules as ElyLock.

Constants: `MAX_FEE` is 1 HYPE, `MAX_DURATION` is 36500 days, `MAX_PERIODS` is 1000.

### `createVesting(address token, address beneficiary, uint256 amount, uint256 startTime, uint256 cliffDuration, uint256 periodDuration, uint256 numPeriods, bool revocable) payable returns (uint256 vestingId)`

Anyone can call it. Handles tokens, fee and refund in the same way as `lock`. Emits `VestingCreated`. Non-reentrant.

Reverts: `Insufficient HYPE fee`, `Invalid token address`, `Invalid beneficiary`, `Amount must be > 0`,
`Start time in the past`, `Start time too far`, `Period must be > 0`, `Period too long`, `Invalid number of periods`,
`Schedule too long`, `Cliff exceeds schedule`, `No tokens received`, `Fee transfer failed`, `Refund failed`.

### `claim(uint256 vestingId)`

Beneficiary only. Sends everything vested and not yet claimed. Still works after a revoke. Emits `Claimed`.
Non-reentrant.

Reverts: `Vesting not found`, `Not the beneficiary`, `Nothing to claim`.

### `revoke(uint256 vestingId)`

Creator only, for revocable schedules. Returns the unvested tokens to the creator and freezes `totalAmount` at the vested
amount. Emits `Revoked`. Non-reentrant.

Reverts: `Vesting not found`, `Not the creator`, `Not revocable`, `Already revoked`, `Nothing to revoke`.

### Vesting calculation

```
before startTime + cliffDuration    0
otherwise                           periods = (now - startTime) / periodDuration
  periods >= numPeriods             totalAmount
  periods <  numPeriods             totalAmount * periods / numPeriods, rounded down
```

Periods count from `startTime`, not from the end of the cliff. Rounding down means one portion can differ from another by
one unit; the last period brings the total to `totalAmount`.

### Owner functions

`setFeeRecipient(address)` and `setVestingFee(uint256)`, with the same limits as ElyLock. The events are
`FeeRecipientUpdated` and `VestingFeeUpdated`.

### Views

| Function | Returns |
| --- | --- |
| `getVesting(uint256)` | The full record. All zero for an unknown ID. |
| `vestedAmount(uint256)` | Total vested, including claimed tokens. 0 for an unknown ID. |
| `claimable(uint256)` | Amount that can be claimed now. 0 for an unknown ID. |
| `getUserVestings(address)` | IDs where the address is creator or beneficiary |
| `getTokenVestings(address)` | IDs by token |
| `vestingCount()`, `vestingFee()`, `feeRecipient()` | Current values |
| `vestings(uint256)`, `userVestings(address,uint256)`, `tokenVestings(address,uint256)` | Storage getters |

### Invariants

- Tokens leave only through `claim` (to the beneficiary) or `revoke` (to the creator).
- `claimedAmount` never exceeds the vested amount.
- A revoke never reduces what had already vested.

## Inherited behaviour

`owner()`, `transferOwnership(address)` and `renounceOwnership()` come from `Ownable`. Transfers take effect in one step.
A caller without permission gets `OwnableUnauthorizedAccount`. Re-entering a guarded function reverts with
`ReentrancyGuardReentrantCall`, and a failed token transfer with `SafeERC20FailedOperation`.

Neither contract has a `receive` or `fallback` function, so plain HYPE transfers to them revert.
