# CommonJS compatibility build

Source: [upstream v0.5.1](https://github.com/SamVerschueren/decode-uri-component/tree/v0.5.1), MIT license included.
Upstream `index.js` SHA-256:
`6a86ac891edf15c5efa0841ebb31935e3669d58b98318b57d7b08a4530317cb0`.

The only code change is replacing `export default function` with
`module.exports = function`. Expo SDK 54's query-string 7 consumers expect a
CommonJS function. Overriding directly to the ESM-only upstream release would
change that interface; upgrading the whole router is outside this patch.

This includes upstream fixes for GHSA-vcc3-ghjq-m6fr and GHSA-qr28-fpjm-wq7f.
Malformed input handling intentionally follows the fixed upstream behavior.
The root npm override applies this package to every decoder consumer. Keep this
directory in Git and EAS uploads. This is vendored source, not a registry release;
an audit count alone does not validate it. `scripts/test-uri-decoder.cjs` checks
source parity, real query-string integration, Unicode and malicious inputs.

When upgrading Expo Router/query-string to a version compatible with the fixed
upstream ESM package, remove this override and compatibility copy together.
