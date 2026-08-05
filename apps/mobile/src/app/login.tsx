import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { AppScreen, ErrorBanner, Field, PrimaryButton } from '@/components/mobile-ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';

export default function LoginScreen() {
  const { login } = useAuth();
  const [restaurantSlug, setRestaurantSlug] = useState('sushi-city');
  const [name, setName] = useState('Admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!restaurantSlug.trim() || !name.trim() || !password) {
      setError('Restoran, kullanıcı adı ve şifre gerekli.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await login(restaurantSlug, name, password);
      router.replace('/dashboard');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Giriş yapılamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppScreen>
        <View style={styles.logo}><Text style={styles.logoText}>NFC</Text><Text style={styles.logoAccent}>TURKEY</Text></View>
        <View style={styles.hero}><Text style={styles.title}>Yönetim paneli</Text><Text style={styles.subtitle}>Sipariş, mutfak, stok ve harcamaları tek yerden yönetin.</Text></View>
        <View style={styles.form}>
          <Field label="Restoran slug" value={restaurantSlug} onChangeText={setRestaurantSlug} placeholder="sushi-city" />
          <Field label="Kullanıcı adı" value={name} onChangeText={setName} placeholder="Admin" />
          <Field label="Şifre" value={password} onChangeText={setPassword} placeholder="Şifreniz" secureTextEntry />
          {error ? <ErrorBanner message={error} /> : null}
          <PrimaryButton label={submitting ? 'Giriş yapılıyor...' : 'Giriş yap'} onPress={() => { void submit(); }} disabled={submitting} />
        </View>
      </AppScreen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { backgroundColor: Colors.background, flex: 1 },
  logo: { alignItems: 'flex-start', borderBottomColor: Colors.border, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'flex-start', marginTop: Spacing.md, paddingBottom: 14 },
  logoText: { color: Colors.primary, fontFamily: Fonts?.sans, fontSize: 24, fontWeight: '900', letterSpacing: 1 },
  logoAccent: { color: Colors.success, fontFamily: Fonts?.sans, fontSize: 24, fontWeight: '900', letterSpacing: 1 },
  hero: { gap: 7, paddingBottom: Spacing.lg, paddingTop: Spacing.xl },
  title: { color: Colors.primary, fontFamily: Fonts?.serif, fontSize: 32, fontWeight: '700' },
  subtitle: { color: Colors.textMuted, fontSize: 15, lineHeight: 22 },
  form: { gap: Spacing.md },
});
