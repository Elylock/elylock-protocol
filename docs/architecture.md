# Architecture

## Components

| Component | Location | Responsibility |
| --- | --- | --- |
| Contracts | `src/contract/*.sol` | Hold tokens and enforce every rule. The only source of protocol state. |
| Web app | `src/` | React single-page app built with Vite. Reads the chain and asks the wallet to sign. |
| Wallet layer | `src/config/wagmi.ts`, `src/wallet/` | wagmi connectors and the ConnectKit modal. |
| Pages Functions | `functions/` | Cloudflare Pages Functions: link previews, token logos, JSON API. Read-only. |
| Build scripts | `scripts/` | ABI check, social cards, contract checks, tests. |
| Vesting harness | `contracts-test/` | Separate Hardhat project for VestingContract. |

`src/config/constants.ts` holds the chain ID, RPC list, contract addresses and deploy blocks. The app and the functions
both import it.

## System boundaries

Contract rules hold whatever the frontend does. Anyone can call the contracts from the explorer or their own tools, and
no signature or approval from an ELYLOCK server is involved.

The app keeps no accounts and has no database. The browser stores only display data such as block timestamps.

## Transaction lifecycle

Creating a lock (`src/hooks/useLock.ts`):

1. The app reads the token's name, symbol, decimals, the user's balance and the current allowance.
2. If the allowance is too low, the wallet signs an ERC-20 `approve` for the ElyLock address.
3. The app reads `lockFee()` and sends `lock(...)` with exactly that value.
4. It waits for the receipt, reads the lock ID from the `LockCreated` event and opens `/proof/<id>`.

A burn adds a third transaction: the lock is created with a date one day ahead and then `burn(id)` is called. If the user
stops after the second transaction, the tokens stay in a normal lock.

Vesting follows the same pattern with `vestingFee()` and the `VestingCreated` event (`src/hooks/vesting/`).

Each write moves through `idle`, `wallet`, `pending`, then `done` or `error`.

## Wallet interaction

Injected wallets and Coinbase Wallet are always available. WalletConnect is added when
`VITE_WALLETCONNECT_PROJECT_ID` is set. The ConnectKit UI is a separate chunk, loaded when the browser is idle or on the
first connect click.

Elysium is defined explicitly in `src/config/chain.ts`. The `elysiumTestnet` preset in viem is a different chain with the
same name. If a wallet does not know chain 99901, the app offers it the official RPC and explorer.

## Reads

- The browser and the functions use the RPC endpoints in `ELYSIUM_RPC_URLS` in order, falling back to the next on failure.
- Contract reads are batched through Multicall3 at `0xcA11bde05977b3631167028862bE2a173976CA11`.
- Creation times come from event logs, starting at the deploy block.
- Lock and vesting status is computed from the stored fields with the same rules as the contracts
  (`src/lib/status.ts`, `src/lib/vestingModel.ts`). The vesting tests compare that model with the contract.

## Pages Functions

| Route | Purpose |
| --- | --- |
| `/proof/:lockId` | Adds the lock's title and social tags to the HTML. On-chain text is sanitised and escaped. |
| `/api/token-logo/:address` | Finds a token logo: manual override, DexScreener, then on-chain metadata through allow-listed gateways. |
| `/api/og/:lockId.png`, `/og/:name` | Redirect to the card rendered at build time, or the default card. |
| `/api/v1/*` | JSON API over ElyLock. GET only, open CORS, no key. Specification in [openapi.json](openapi.json). |

The API builds one snapshot of all locks and caches it for 30 seconds. If every RPC fails, it serves the last snapshot
for up to an hour with `stale: true`. The limit of 120 requests per minute per IP is kept in worker memory, so it is a
courtesy limit and not a global quota.

Cards live in `public/og/locks/`. Each build starts again from lock 0 and stops after three minutes
(`scripts/og-prerender.mjs`), so with many locks the newest ones may show the default card. Rendering on request is off
unless `OG_RUNTIME_RENDER=true`.

## External services

| Service | Used for | If unavailable |
| --- | --- | --- |
| Elysium RPC endpoints | All chain data and transactions | Pages show an error state. Nothing on-chain is affected. |
| DexScreener | Prices, market caps, logos | Figures are hidden or shown as a dash. |
| CoinGecko | HYPE price in USD | The USD estimate is hidden. |
| IPFS and Arweave gateways | Token logos | A monogram is drawn. |
| Coinbase Wallet SDK | Coinbase Wallet connector. It also contacts `cca-lite.coinbase.com` for its own usage metrics. | Other wallets still work. |

## Error propagation

A contract revert reaches the user through `readableError` in `src/hooks/useLock.ts`. It maps rejected signatures and the
known OpenZeppelin errors to plain messages and otherwise shows the revert reason. A receipt whose status is not
`success` is treated as an error.

Failed reads show an error or a placeholder. If `decimals()` cannot be read, amounts are shown as raw units instead of
being guessed. API errors use `{ "error": { "code", "message" } }`.
