# Metro image-size compatibility adapter

Metro 0.83.3 (Expo SDK 54) uses the image-size 1.x CommonJS callable API with
both buffers and synchronous filenames. The fixed upstream 2.0.4 parser uses
named exports and moves filesystem access to a separate asynchronous API.
A bare major-version override would break Metro's asset processing.

This private adapter preserves the call signatures Metro and DoggyDex's image
maintenance scripts use. **All image parsing is delegated to the unchanged npm
`image-size@2.0.4` package**, installed under the alias `image-size-parser`.
There is no copied 1.x parser, advisory suppression or accepted vulnerability.
The root direct file dependency and `$image-size` override make Metro resolve
the same adapter on install; the alias retains the real upstream package name,
version and tarball integrity in `package-lock.json` for auditing.

The adapter also forwards named/default exports, disabled types and callback
file access. Synchronous file reads are capped at 512 KiB, matching the previous
library's header limit, and always close their file descriptor. Buffer inputs
go directly to the patched parser. Upstream v2's image-format semantics apply;
this is an API adapter, not a claim of identical behavior for every possible
multi-image container. All current breed images and the Android export pass.

Upstream: [image-size repository](https://codeberg.org/image-size/image-size),
[published 2.0.4 package](https://www.npmjs.com/package/image-size/v/2.0.4).
The upstream MIT license is distributed with that dependency. The pinned tarball
integrity is
`sha512-QRUkFFsRV/6fuESxb9Vkq+a0LkSrgKXuc2NEqfikiXxxN/G3tjWt5EVUlMaImRBZRZK/jRBEbYvpPYZL8t08Zw==`.

Validation:

```powershell
node scripts/test-image-size-compat.cjs
node scripts/validate-image-mappings.cjs
npx expo export --platform android --output-dir temp/image-size-android-export
npm audit --omit=dev
npm audit
```

The mapping validator requires a current read-only Firestore snapshot at
`temp/image-catalog-snapshot.json`. The dedicated regression test needs no
Firebase credentials: it exercises Metro's actual asset functions, both input
forms for every local breed image, callback/error behavior and malformed
ICNS/JXL/HEIF cases in timeout-protected child processes.

Keep this directory in Git and EAS uploads. Remove the adapter and override
together once Metro accepts the patched upstream API; update the maintenance
scripts' imports in that same change. Do not edit installed `node_modules` or
replace the upstream parser with a custom implementation.
