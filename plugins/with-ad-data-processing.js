const fs = require('node:fs/promises');
const path = require('node:path');
const { withDangerousMod, withMainApplication } = require('expo/config-plugins');
function source(packageName) {
  return `package ${packageName};
import android.preference.PreferenceManager;
import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.ViewManager;
import java.util.*;

public final class DoggyDexAdPrivacyPackage implements ReactPackage {
  @Override public List<NativeModule> createNativeModules(ReactApplicationContext context) {
    return Collections.<NativeModule>singletonList(new PrivacyModule(context));
  }
  @Override public List<ViewManager> createViewManagers(ReactApplicationContext context) { return Collections.emptyList(); }
  public static final class PrivacyModule extends ReactContextBaseJavaModule {
    PrivacyModule(ReactApplicationContext context) { super(context); }
    @Override public String getName() { return "DoggyDexAdPrivacy"; }
    @ReactMethod public void setRestrictedDataProcessing(boolean restricted, Promise promise) {
      try {
        android.content.SharedPreferences.Editor editor = PreferenceManager.getDefaultSharedPreferences(getReactApplicationContext()).edit();
        if (restricted) editor.putInt("gad_rdp", 1);
        else editor.remove("gad_rdp"); // Release our override; leave UMP/GPP consent in control.
        boolean saved = editor.commit();
        if (!saved) { promise.reject("privacy/storage", "Could not save advertising restriction"); return; }
        promise.resolve(true);
      } catch (Exception error) { promise.reject("privacy/configuration", "Could not configure advertising privacy"); }
    }
  }
}
`;
}
function register(contents) {
  if (contents.includes('add(DoggyDexAdPrivacyPackage())')) return contents;
  const marker = 'PackageList(this).packages.apply {';
  if (!contents.includes(marker)) throw Error('Cannot register DoggyDexAdPrivacy: Kotlin application template changed.');
  return contents.replace(marker, `${marker}\n              add(DoggyDexAdPrivacyPackage())`);
}
module.exports = config => {
  const packageName = config.android?.package;
  if (!/^[A-Za-z][A-Za-z0-9_.]+$/.test(packageName || '')) throw Error('Android package required.');
  config = withMainApplication(config, mod => {
    if (mod.modResults.language !== 'kt') throw Error('DoggyDex privacy bridge expects a Kotlin application.');
    mod.modResults.contents = register(mod.modResults.contents);
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const directory = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java', ...packageName.split('.'));
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, 'DoggyDexAdPrivacyPackage.java'), source(packageName));
    return mod;
  }]);
};
module.exports.source = source;
module.exports.register = register;
