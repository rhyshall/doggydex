import { DoggyDexScreen } from './doggydex';

// Public chooser bypasses the collection route's profile/onboarding redirects.
// AccountAccessGate owns admission to all authenticated screens.
export default function WelcomeScreen() {
  return <DoggyDexScreen publicWelcome />;
}
