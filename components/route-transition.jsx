import { Platform, View } from 'react-native';

// Keep page content visible when the navigator switches focus. An entrance
// fade starts the destination at opacity zero after the old page is hidden,
// producing a background-only flash on every push and back navigation.
export function RouteTransition({ children }) {
  if (Platform.OS !== 'web') return children;
  return <View dataSet={{ routeTransition: true }} style={{ flex: 1 }}>{children}</View>;
}

export function renderRouteTransition({ children }) {
  return <RouteTransition>{children}</RouteTransition>;
}
