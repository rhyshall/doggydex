import { Platform, TurboModuleRegistry } from 'react-native';

export async function configureAdDataProcessing(policy) {
  if (Platform.OS !== 'android') return false;
  const bridge = TurboModuleRegistry.get('DoggyDexAdPrivacy');
  if (!bridge?.setRestrictedDataProcessing) return policy.audience === 'adult';
  // Google reads the default SharedPreferences gad_rdp integer during loading.
  return await bridge.setRestrictedDataProcessing(policy.audience === 'teen') === true;
}
