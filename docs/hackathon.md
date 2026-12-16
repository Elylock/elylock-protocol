# Evaluation guide

A short path through the project for technical reviewers.

## Problem

Claims such as "team tokens are locked" are easy to make and hard to check. Holders need to see the amount, the owner and
the unlock date from a source the project does not control, and teams need terms that they cannot quietly change.

## Solution

- **ElyLock** holds ERC-20 tokens until a date that can only move later, or sends them to a burn address.
- **VestingContract** releases tokens in equal periods, with an optional cliff and optional revocation.
- **Certificates** show each lock at `/proof/<id>`, read from the contract, with a PNG export and a QR code.
- **A JSON API** exposes the same lock data without a key.

## Elysium integration

Implemented:

- Both contracts are deployed on Elysium mainnet, and fees are paid in HYPE, its native token.
- The app defines chain 99901 with its official RPC and explorer and offers to add it to the wallet.
- Reads are batched through the Multicall3 contract deployed on Elysium.
- Prices and logos use DexScreener's `elysium` data.

Not used: the project calls no Elysium precompile and no HyperCore or HyperEVM interface. The contracts are standard
Solidity built for the `paris` EVM version.

Elysium is relevant because tokens issued there need a lock on the same chain. A lock elsewhere could not hold them
without a bridge.

## Contract architecture

Two independent contracts without a proxy, a shared registry or calls between them. Each uses `Ownable`,
`ReentrancyGuard` and `SafeERC20` from OpenZeppelin 5.0.2. The owner controls only the fee, capped at 1 HYPE, and its
recipient. Details are in [contracts.md](contracts.md).

## Working functionality

| Feature | Where |
| --- | --- |
| Lock and burn | `/app/create` |
| Unlock and extend | `/app/my-locks`, `/proof/<id>` |
| Vesting: create, claim, revoke | `/app/vesting` |
| Explorer and token pages | `/app/explore`, `/app/tokens`, `/token/<address>` |
| Certificate | `/proof/<id>` |
| JSON API | `/api/v1/*`, described at `/developers` |

## Deployment evidence

Addresses, transactions, explorer status and bytecode comparisons are in [deployments.md](deployments.md), with commands
that repeat each check.

## Reproduction

With Node.js 24:

```sh
npm ci
npm ci --prefix contracts-test
npm run check:contract
npm run test:contract
npm --prefix contracts-test test
npm test
npm run build
npm run preview
```

The contract tests use a local Hardhat network. No key, wallet or funds are needed.

What the contract tests cover:

| Area | Covered |
| --- | --- |
| Lock creation and invalid parameters | Yes |
| Early unlock, double unlock, wrong caller | Yes |
| Extension, including earlier and equal dates | Yes |
| Burn before and after the date | Yes |
| Fee cap, refund, rejected fee transfer | Yes for ElyLock. The rejected transfer is not tested for VestingContract. |
| Reentrancy through a hostile token | Yes for ElyLock. Not tested for VestingContract. |
| Vesting periods, cliff, rounding | Yes |
| Revocation and the return of unvested tokens | Yes |
| Repeated claims | Yes |
| Fuzzing, invariant tests, formal verification | No |

## Demonstration

Without a wallet:

1. Open `/app/explore` and choose a lock.
2. On its certificate, compare the owner, token, amount and unlock time with `getLock(id)` on the explorer.
3. Download the certificate as a PNG.

With a wallet and some HYPE on Elysium (these are real transactions):

1. At `/app/create`, paste a token address, choose an amount and a date, then approve and lock.
2. On the certificate, extend the date. The contract rejects an earlier one.
3. At `/app/vesting`, create a revocable schedule and see it listed for both the creator and the beneficiary.

## Technical limitations

- No third-party audit.
- Rebasing tokens that can shrink are not supported, and neither are NFT liquidity positions or native HYPE.
- One address without contract code owns both contracts.
- Certificates and the API do not cover vesting schedules.
- `npm run dev` and `npm run preview` do not run the Pages Functions, so the API and logo routes need a Cloudflare Pages
  environment.

## Future work

None of this is implemented:

- Certificates and API endpoints for vesting schedules
- Ownership through a multisig
- Reentrancy and rejected-fee tests for VestingContract, and invariant tests for both contracts
- Unlock conditions that read Elysium precompiles, such as a price
