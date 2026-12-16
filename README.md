# ELYLOCK

Token locking, burning and vesting on the Elysium network, with a public certificate page for every lock.

## Overview

When a project says its team or liquidity tokens are locked, holders need a way to check it. ELYLOCK holds ERC-20 tokens
in a contract until a date the depositor chooses, and gives each lock a page at `/proof/<id>` that reads its data from
the chain. A second contract releases tokens to a beneficiary over time.

It is for token teams that want to make a supply commitment, for holders who want to verify one, and for tools that want
the same data as JSON.

## Protocol capabilities

| Action | Contract | Behaviour |
| --- | --- | --- |
| Lock | `ElyLock.lock` | Holds tokens until `unlockTime`. Records the amount received, so fee-on-transfer tokens are accounted for correctly. |
| Extend | `ElyLock.extendLock` | The lock owner can move the date later, never earlier. |
| Unlock | `ElyLock.unlock` | Returns the full recorded amount to the lock owner, on or after the date. |
| Burn | `ElyLock.burn` | The lock owner can send the locked tokens to `0x…dEaD` at any time, including before the date. |
| Vest | `VestingContract.createVesting` | Deposits tokens for a beneficiary in up to 1000 equal periods. The last period includes any rounding remainder. |
| Cliff | `VestingContract.createVesting` | Nothing can be claimed before the cliff ends. Periods that passed during the cliff are then released together. |
| Claim | `VestingContract.claim` | The beneficiary withdraws everything vested and not yet claimed. |
| Revoke | `VestingContract.revoke` | Only if the schedule was created as revocable. The creator gets back the unvested part; the vested part stays claimable. |

In the web app, a burn is three transactions: approve, lock, then burn.

## Architecture

```mermaid
flowchart LR
  user[Browser: React app] -->|signs transactions| wallet[EVM wallet]
  wallet --> rpc[Elysium RPC]
  user -->|reads| rpc
  user -->|prices, logos| ext[DexScreener, CoinGecko]
  user -->|proof pages, logos, JSON API| fn[Cloudflare Pages Functions]
  fn -->|reads| rpc
  fn -->|logos| ext2[DexScreener, IPFS gateways]
  rpc --> lock[ElyLock]
  rpc --> vest[VestingContract]
```

The contracts hold all protocol state. There is no database, and the serverless functions only read: they hold no keys
and cannot send transactions. See [docs/architecture.md](docs/architecture.md).

## Deployment

| | |
| --- | --- |
| Network | Elysium, chain ID 99901, native token HYPE |
| RPC | `https://rpc.elysium.kinetiq.xyz` |
| Explorer | <https://elysium.kinetiq.xyz> |
| ElyLock | [`0x97c850a9f8a02BC248f9d986F6840Ca0df51Dfc7`](https://elysium.kinetiq.xyz/address/0x97c850a9f8a02BC248f9d986F6840Ca0df51Dfc7) |
| VestingContract | [`0xd05aAC0Add4217CF7B784F6B950e6E9Af0FA1DD8`](https://elysium.kinetiq.xyz/address/0xd05aAC0Add4217CF7B784F6B950e6E9Af0FA1DD8) |

The explorer lists ElyLock as fully verified and VestingContract as partially verified. The runtime bytecode of both
matches a local build once the compiler metadata is removed. [docs/deployments.md](docs/deployments.md) has the evidence
and the commands to repeat each check.

## Local development

Requires Node.js 24 (`.nvmrc`). Some test scripts run TypeScript directly with Node.

```sh
npm ci                            # app, ElyLock and its tests
npm ci --prefix contracts-test    # VestingContract and its tests
npm run dev                       # development server
```

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Type-check `src/` |
| `npm test` | Unit tests: fee input, API formatting, HTML escaping, certificate rendering |
| `npm run check:contract` | Compile ElyLock and compare it with the stored bytecode |
| `npm run test:contract` | ElyLock tests on a local Hardhat network |
| `npm --prefix contracts-test test` | VestingContract tests on a local Hardhat network |
| `npm run build` | Production build in `dist/` |

The build reads public lock data from the RPC and refreshes the social cards in `public/og/locks/`, for at most three
minutes. Cards it does not reach keep their last version, and a lock without a card uses the default one. If the RPC is
unreachable, the build continues. No environment variable is required; `.env.example` lists the optional ones.

`npm run dev` serves the app without the serverless functions, so `/api/*` and token logos that depend on it are not
available there.

## Contract properties

These apply to both contracts:

- The owner can change the fee and the fee recipient, and nothing else in the contract. It can also transfer or renounce
  ownership.
- The fee is capped in code at 1 HYPE (`MAX_FEE`). The app reads the current fee from the contract before each
  transaction.
- There is no proxy and no upgrade path.
- No function lets the owner withdraw, pause or redirect deposited tokens.
- Ownership uses OpenZeppelin's single-step `Ownable`: a transfer to a wrong address cannot be undone.
- Locks cannot be transferred, and a vesting beneficiary cannot be changed.
- Rebasing tokens whose balance can shrink are not supported.

## Known limitations

- No third-party audit.
- A lock does not limit the token itself. Its issuer may still be able to mint, pause transfers or blacklist addresses,
  and that can block an unlock or a claim.
- A lock owner can burn locked tokens at any time, so a lock does not guarantee that the tokens return to circulation.
- New locks and schedules depend on the fee recipient accepting HYPE. If it rejects the transfer, creation reverts.
  Existing deposits are not affected.
- The app depends on public RPC endpoints and, for prices and logos, on third-party services.
- The JSON API and the certificates cover ElyLock only, not vesting schedules.
- `functions/` and `scripts/` are not covered by `npm run typecheck`.

## Documentation

- [Architecture](docs/architecture.md)
- [Contract reference](docs/contracts.md)
- [Deployments](docs/deployments.md)
- [Security model](docs/security-model.md)
- [Evaluation guide](docs/hackathon.md)
- [OpenAPI specification](docs/openapi.json)
- [Contributing](CONTRIBUTING.md) and [security policy](SECURITY.md)

## Licence

[MIT](LICENSE). Fonts and other included material are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
