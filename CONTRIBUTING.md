# Contributing

## Setup

Use the Node.js version in `.nvmrc`.

```sh
npm ci
npm ci --prefix contracts-test
npm run dev
```

## Before opening a pull request

```sh
npm run typecheck
npm test
npm run check:contract
npm run test:contract
npm --prefix contracts-test test
npm run build
```

There is no linter. Match the style of the file you are editing.

## Protected files

The files in `docs/integrity-manifest.sha256` match what is deployed or what is needed to reproduce it. CI fails if one
of them changes. Check them with:

```sh
sha256sum --check docs/integrity-manifest.sha256
```

Do not reformat the Solidity files: even a comment changes the metadata hash.

## Pull requests

- Keep each pull request to one change and say how you tested it.
- Add or update a test when behaviour changes.
- Never commit `.env` files or private keys. No test needs either.
- Report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).
