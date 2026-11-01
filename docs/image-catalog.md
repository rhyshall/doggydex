# Coat image maintenance

## Six-slot contract

| Slot | Filename | Availability |
| --- | --- | --- |
| 1 | `img_filename` | `image_exists` |
| 2 | `img_two_filename` | `image_two_exists` |
| 3 | `img_three_filename` | `image_three_exists` |
| 4 | `img_four_filename` | `image_four_exists` |
| 5 | `img_five_filename` | `image_five_exists` |
| 6 | `img_six_filename` | `image_six_exists` |

Names normally use `<breed>_<coat>.jpg`, with `_two` through `_six` before the
extension. Historical aliases exist: use the actual document filename. Case and
spelling must match the bundled file. A placeholder filename is not an image.

The quiz requires an enabled, resolvable primary image. Available alternate slots
join its random photo pool; missing alternates are skipped. The primary remains
the default display photo. All slots share the same collectible identity.

## Update workflow

1. Add or replace the final photo in `img/`.
2. Run `npm run assets:images`, then `npm run assets:images:check`.
3. Preview `node scripts/sync-local-coat-image-flags.cjs`. This reads live Firestore
   using the local Admin key path in the script; confirm the target and changes.
4. Run `node scripts/sync-local-coat-image-flags.cjs --apply` to enable available
   slots. It writes a backup under `reports/`, checks concurrent edits and verifies
   writes. It supports six slots and the existing Anatolian Shepherd alias.
5. Run `node scripts/verify-implemented-coat-images.js` to check live enabled
   references for missing files, invalid filenames and case mismatches.
6. Run `node scripts/test-quiz-sixth-image.cjs`, test the affected coat in a preview
   build, and ship a build containing the new bundled files.

If a filename is not already in its coat document, explicitly assign the correct
slot first. The sync helper does not infer arbitrary filenames or disable flags
for deleted files. Investigate unreferenced photos: some are duplicates or UI art.
Do not enable all switches indiscriminately or replay historical migrations:
older `add-coat-image-*` scripts may overwrite existing values.

The sync helper retains a historical 21-coat assertion for four added breeds.
Review it if those catalogs change. Verification failure after a write does not
roll back the write. Keep administrative backups private.

`validate-image-mappings.cjs` also checks dimensions, duplicates, defaults and
static references, but requires a fresh `temp/image-catalog-snapshot.json` with
`breeds` and `coats` arrays. A stale snapshot is not a live audit.
`sync-local-catalog-from-firestore.js` currently copies only the first two image
slots; it is not a six-slot metadata refresh tool.

## Storage and release compatibility

`npm run sync:images:dry-run` previews the separate Storage upload tool;
`npm run sync:images` writes objects. It accepts `FIREBASE_SERVICE_ACCOUNT_KEY` or
`FIREBASE_SERVICE_ACCOUNT_JSON` and a configured bucket. `--delete-remote` deletes
remote objects missing locally and is not part of routine image mapping.
Keep catalog rules locked and use authorized Admin tooling for maintenance.

A Storage upload alone does not update the bundled quiz pool. Older app builds
lack newly added photos; missing primary photos exclude coats from their quiz.
Coordinate new primary images with app availability. Missing alternates are skipped.

The workspace audit on 2026-10-31 found 593 coats and 671 enabled references with
exact local matches. These are a snapshot, not constants; rerun before release.
