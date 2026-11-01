const fs = require('node:fs/promises');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

// Android expands adaptive layers to 108dp around a 72dp masked viewport.
// The approved artwork is already full bleed: inset it back into that viewport
// instead of letting the default layer scaling zoom into the puppy's face.
const ADAPTIVE_ICON_XML = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/iconBackground"/>
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_foreground"
            android:insetLeft="16.6667%" android:insetTop="16.6667%"
            android:insetRight="16.6667%" android:insetBottom="16.6667%"/>
    </foreground>
</adaptive-icon>
`;

async function writeLauncherFraming(projectRoot) {
  const directory = path.join(projectRoot, 'android/app/src/main/res/mipmap-anydpi-v26');
  await fs.mkdir(directory, { recursive: true });
  await Promise.all(['ic_launcher.xml', 'ic_launcher_round.xml'].map(name =>
    fs.writeFile(path.join(directory, name), ADAPTIVE_ICON_XML, 'utf8')));
}

module.exports = function withLauncherIconFraming(config) {
  // User dangerous mods run after Expo's default Android icon generation.
  return withDangerousMod(config, ['android', async mod => {
    await writeLauncherFraming(mod.modRequest.projectRoot);
    return mod;
  }]);
};
module.exports.writeLauncherFraming = writeLauncherFraming;
