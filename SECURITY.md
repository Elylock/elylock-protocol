# Security policy

## Reporting a vulnerability

Please do not open a public issue. Use GitHub private vulnerability reporting: open the **Security** tab of this
repository and choose **Report a vulnerability**.

Include the affected file or contract function, the steps or a local test that reproduces the problem, and the impact.
Reproduce contract issues on a local Hardhat network, not on Elysium mainnet.

## Scope

- `src/contract/ElyLock.sol` and `src/contract/VestingContract.sol`, and their deployments listed in
  [docs/deployments.md](docs/deployments.md)
- The web application in `src/` and the Cloudflare Pages Functions in `functions/`

The deployed contracts have no proxy and cannot be patched. A contract fix means a new deployment.

Neither contract has had a third-party audit. Known risks are described in
[docs/security-model.md](docs/security-model.md).
