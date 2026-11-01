# Audio self-test

`audio-self-test.jsx` preserves the former Settings diagnostic: bundled MP3
loading, native playback status, asset URI/error reporting, playback controls,
and a 250ms status poll. The player and polling are cleaned up on unmount.
It is outside Expo Router's `app` directory and has no production imports.
Settings no longer loads the test asset or creates a diagnostic audio player.

## Run manually on a development device

Native Expo audio cannot be tested with a Node script. To test the same native
player again, temporarily add `app/audio-diagnostic.jsx` containing:

```jsx
export { default } from '../tools/diagnostics/audio-self-test';
```

Start Metro with `npx.cmd expo start --dev-client`, open the development build,
and navigate to `/audio-diagnostic` using a temporary development-only link.
Tap **Play test sound** and inspect the status and asset URI. Test with the
device's media volume audible. This diagnostic plays directly at player
volume 1, independently of the game's sound-effects preference, but does not
change saved preferences or device volume.

Remove the temporary route and link after diagnosis, before shipping a build.
Keep this directory for future investigation. A desktop/web check does not
verify Android audio output.
