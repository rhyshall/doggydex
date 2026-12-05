import { Component } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';

// One owner, before auth restoration or optional gameplay modules load.
if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(error => console.warn('Splash hold failed', error));
  SplashScreen.setOptions({ duration: 0, fade: false });
}

export function dismissStartupSplash() {
  if (Platform.OS !== 'web') {
    void SplashScreen.hideAsync().catch(error => console.warn('Splash dismissal failed', error));
  }
}

export function StartupError({ retry, message = 'DoggyDex could not start. Please check your connection and try again.' }) {
  return <View style={styles.error} onLayout={dismissStartupSplash}>
    <Text accessibilityRole="header" style={styles.title}>Unable to open DoggyDex</Text>
    <Text style={styles.message}>{message}</Text>
    <Text style={styles.message}>Retrying will not reset your account, progress or settings.</Text>
    <Pressable accessibilityRole="button" onPress={retry} style={styles.button}>
      <Text style={styles.buttonText}>Retry</Text>
    </Pressable>
  </View>;
}

export class StartupBoundary extends Component {
  state = { error: null, attempt: 0 };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('DoggyDex startup failed', error, info.componentStack); }
  render() {
    if (this.state.error) return <StartupError retry={() => this.setState(state => ({ error: null, attempt: state.attempt + 1 }))} />;
    return <View key={this.state.attempt} style={styles.screen}>{this.props.children}</View>;
  }
}

export function StartupShell({ children }) {
  return <View style={styles.screen} onLayout={dismissStartupSplash}>
    <StartupBoundary>{children}</StartupBoundary>
  </View>;
}

const styles = StyleSheet.create({
  // Match the native splash while child screens and their images become ready.
  screen: { flex: 1, backgroundColor: '#160800' },
  error: { flex: 1, justifyContent: 'center', padding: 28, gap: 20, backgroundColor: '#FFF6E8' },
  title: { fontSize: 24, color: '#2F251F', fontWeight: '700' },
  message: { fontSize: 16, lineHeight: 24, color: '#604D3E' },
  button: { padding: 16, borderRadius: 12, backgroundColor: '#B64B00' },
  buttonText: { textAlign: 'center', color: '#FFF', fontSize: 16 },
});
