import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { initializeAdConsent } from '@/lib/interstitial-ads';

// Present startup consent on ordinary menu/auth screens, never over a quiz or
// a trainer celebration. Results retain their own stricter presentation guard.
const CONSENT_ROUTES = new Set(['/', '/doggydex', '/login', '/signup', '/settings', '/about', '/privacy-policy']);
export function AdConsentProvider() {
  const pathname = usePathname();
  const currentPath = useRef(pathname);
  currentPath.current = pathname;
  useEffect(() => {
    let mounted = true;
    const safe = () => mounted && CONSENT_ROUTES.has(currentPath.current);
    const prepare = () => { void initializeAdConsent(safe); };
    prepare();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') prepare();
    });
    return () => { mounted = false; subscription.remove(); };
  }, [pathname]);
  return null;
}
