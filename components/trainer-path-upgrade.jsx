import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { advanceTrainerPath } from '@/lib/trainer-path-store';
import { ThemedText } from './themed-text';

export function TrainerPathUpgrade() {
  const { user, profile } = useTrainerProfile(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState(null);
  if (!user || !profile || profile.onboarding?.firstDiscoveryVersion === 3) return null;
  async function upgrade() {
    if (busy) return; setBusy(true); setError(null);
    try { await advanceTrainerPath(user.uid, { type: 'migrate' }); router.replace('/first-discovery'); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <View style={{ padding: 18, gap: 12 }}><ThemedText style={{ fontWeight: '800' }}>Choose a new Trainer Path</ThemedText>
    <ThemedText>Keep your XP, breeds, and coats. Choose a new path and First Dog. Your previous First Dog and records remain archived; new records start with eligible quizzes after unlocking Tier 4 (Level 7).</ThemedText>
    {error ? <ThemedText>{error}</ThemedText> : null}
    <Pressable accessibilityRole="button" disabled={busy} onPress={upgrade} style={{ padding: 16 }}><ThemedText>{busy ? 'Preparing…' : 'Switch to Trainer Paths'}</ThemedText></Pressable>
  </View>;
}
