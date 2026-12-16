# Third-party notices

The MIT licence in [LICENSE](LICENSE) covers the first-party code. The material below is included in this repository
under its own terms. npm packages are not included; their licences ship with each package.

## Fonts

All fonts are under the SIL Open Font License 1.1 (<https://openfontlicense.org>). The copyright lines come from the
name table of each font file.

| Files | Copyright |
| --- | --- |
| `public/fonts/og/Geist-*.ttf` | Copyright 2024 The Geist Project Authors (<https://github.com/vercel/geist-font>) |
| `public/fonts/og/GeistMono-Medium.ttf` | Copyright 2024 The Geist Project Authors (<https://github.com/vercel/geist-font>) |
| `public/fonts/sora-var.woff2`, `public/fonts/og/Sora-SemiBold.ttf` | Copyright 2019 The Sora Project Authors (<https://github.com/sora-xor/sora-font>) |
| `public/fonts/jetbrains-mono-var.woff2` | Copyright 2020 The JetBrains Mono Project Authors (<https://github.com/JetBrains/JetBrainsMono>) |
| `public/fonts/cormorant-garamond-*.woff2` | Copyright 2015 The Cormorant Project Authors (<https://github.com/CatharsisFonts/Cormorant>) |

## Code

- **OpenZeppelin Contracts 5.0.2**, MIT. Parts are embedded in `src/contract/ElyLock.flat.sol` and
  `deployments/ElyLock.standard-input.json`. <https://github.com/OpenZeppelin/openzeppelin-contracts>
- **HarfBuzz**, compiled to WebAssembly. `src/og/harfbuzz.wasm` is extracted unmodified from the `satori` 0.63.2 npm
  package (MPL-2.0) by `scripts/extract-hb-wasm.mjs`. <https://github.com/vercel/satori>,
  <https://github.com/harfbuzz/harfbuzz>

## Marks

- `public/brand/network/elysium-mark.svg` is Kinetiq's Elysium mark, used to identify the network.
- The X logo in `src/components/icons/XLogo.tsx` belongs to X Corp. and is used for share links.

These marks belong to their owners and are not covered by the MIT licence.
