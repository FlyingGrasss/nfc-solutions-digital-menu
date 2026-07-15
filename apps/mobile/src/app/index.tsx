import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

export default function EntryScreen() {
  const { loading, session } = useAuth();
  if (loading) return <View style={styles.loading}><ActivityIndicator color={Colors.primary} /><Text style={styles.text}>NFCTurkey Admin</Text></View>;
  return <Redirect href={session ? '/dashboard' : '/login'} />;
}

const styles = StyleSheet.create({
  loading: { alignItems: 'center', backgroundColor: Colors.background, flex: 1, gap: 12, justifyContent: 'center' },
  text: { color: Colors.primary, fontSize: 18, fontWeight: '800' },
});
