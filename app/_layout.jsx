import { StartupShell, StartupError } from '@/components/startup-shell';

export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  return <StartupShell><AccountRoot /></StartupShell>;
}

export function ErrorBoundary({ retry }) { return <StartupError retry={retry} />; }

function AccountRoot() {
  // Catch module initialization failures inside the startup boundary.
  const { AccountAccessGate } = require('../components/account-access-gate');
  return <AccountAccessGate>{() => {
    const EligibleRootLayout = require('../components/eligible-root-layout').default;
    return <EligibleRootLayout />;
  }}</AccountAccessGate>;
}
