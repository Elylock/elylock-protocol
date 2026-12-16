# Deployments

Network: Elysium, chain ID 99901 (`0x1863d`), native token HYPE. The chain ID was read from
`https://rpc.elysium.kinetiq.xyz`. On-chain values and explorer labels on this page were checked on 2026-12-16.

## Addresses

| | ElyLock | VestingContract |
| --- | --- | --- |
| Address | [`0x97c850a9f8a02BC248f9d986F6840Ca0df51Dfc7`](https://elysium.kinetiq.xyz/address/0x97c850a9f8a02BC248f9d986F6840Ca0df51Dfc7?tab=contract) | [`0xd05aAC0Add4217CF7B784F6B950e6E9Af0FA1DD8`](https://elysium.kinetiq.xyz/address/0xd05aAC0Add4217CF7B784F6B950e6E9Af0FA1DD8?tab=contract) |
| Transaction | [`0xe73b6321…a7f4ee`](https://elysium.kinetiq.xyz/tx/0xe73b6321ff959cccf80f8b2f1f0eb5bf73331ef8dd7078a5f4bdcd64fea7f4ee) | [`0x6af28734…88e6f9c`](https://elysium.kinetiq.xyz/tx/0x6af28734cfefe86d480aa04e540fa61481600a4fcd2c1ad3c1020fd0088e6f9c) |
| Block | 3630102 | 16020140 |
| Date (UTC) | 2026-11-10 | 2026-12-03 |
| Runtime size | 7444 bytes | 7349 bytes |

The owner and fee recipient of both contracts is `0x52a274E21cc3B9b77507Bd2644b1315459F73318`. This address has no
contract code, so it is not a multisig or timelock contract.

The full ElyLock record, including the ownership transfer, is in
[`deployments/elysium-mainnet.json`](../deployments/elysium-mainnet.json).

## Compiler configuration

| Setting | Value |
| --- | --- |
| Compiler | 0.8.20+commit.a1b79de6 |
| Optimizer | enabled, 200 runs |
| EVM version | paris |
| OpenZeppelin | 5.0.2 |

## Checked on-chain

| Check | ElyLock | VestingContract |
| --- | --- | --- |
| Runtime bytecode equals the local build, metadata excluded | Yes | Yes |
| Creation bytecode equals the local build | Yes, including metadata | Yes, metadata excluded |
| EIP-1967 implementation slot | Empty | Empty |
| Explorer label | Fully verified | Partially verified |
| Source published on the explorer | Same as `ElyLock.remix.sol` apart from line endings | Same as `VestingContract.sol` |

Solidity appends a metadata hash to the bytecode. It depends on file paths and line endings and is not executable code,
so a build with a different layout has the same instructions and a different hash. The deployed ElyLock was compiled from
a source with CRLF line endings. `deployments/ElyLock.standard-input.json` is that exact compiler input.

## Repeating the checks

These commands only read the chain. Run `npm ci` and `npm ci --prefix contracts-test` first.

```sh
node scripts/check-deploy.mjs 0x97c850a9f8a02BC248f9d986F6840Ca0df51Dfc7
node scripts/remix-standard-json.mjs --out node_modules/.cache/ElyLock.standard-input.json
npm --prefix contracts-test run compile && node scripts/check-vesting-deploy.mjs
```

The first compares the ElyLock runtime code and owner. The second rebuilds the exact ElyLock creation bytecode. The third
checks VestingContract.

## Checked locally

`npm run check:contract` compiles ElyLock with Hardhat and compares it with the stored bytecode and the flattened source.
It also confirms that the bytecode contains no opcode newer than the `paris` EVM version.

[`integrity-manifest.sha256`](integrity-manifest.sha256) lists the hashes of the contract sources, ABIs, bytecode,
compiler configuration, wallet layer and redirect rules:

```sh
sha256sum --check docs/integrity-manifest.sha256
```
