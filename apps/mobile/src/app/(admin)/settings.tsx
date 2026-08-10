import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { AppScreen, Card, ErrorBanner, Field, LoadingRow, PrimaryButton, ScreenHeader } from '@/components/mobile-ui';
import { Colors, Spacing } from '@/constants/theme';
import { ApiError, changePassword, fetchRestaurant, fetchSettings, fetchTableKeys, updateRestaurant, updateSettings, updateTableKeys } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';

export default function SettingsScreen() {
  const { session, logout } = useAuth();
  const queryClient = useQueryClient();
  const configKey = ['mobile-restaurant', session?.user.restaurantSlug];
  const settingsKey = ['mobile-settings', session?.user.restaurantSlug];
  const keysKey = ['mobile-table-keys', session?.user.restaurantSlug];
  const configQuery = useQuery({ queryKey: configKey, enabled: Boolean(session), queryFn: () => fetchRestaurant(session!.token, session!.user.restaurantSlug) });
  const settingsQuery = useQuery({ queryKey: settingsKey, enabled: Boolean(session), queryFn: () => fetchSettings(session!.token, session!.user.restaurantSlug) });
  const keysQuery = useQuery({ queryKey: keysKey, enabled: Boolean(session), queryFn: () => fetchTableKeys(session!.token, session!.user.restaurantSlug) });
  const [tablesOverride, setTablesOverride] = useState<string | null>(null);
  const [durationOverride, setDurationOverride] = useState<string | null>(null);
  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const [phoneOverride, setPhoneOverride] = useState<string | null>(null);
  const [logoOverride, setLogoOverride] = useState<string | null>(null);
  const [landingOverride, setLandingOverride] = useState<string | null>(null);
  const [metaOverride, setMetaOverride] = useState<string | null>(null);
  const [keysOverride, setKeysOverride] = useState<Record<string, string> | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const mutation = useMutation({
    mutationFn: (total_tables: number) => updateSettings(session!.token, session!.user.restaurantSlug, total_tables),
    onMutate: async (total_tables) => {
      await queryClient.cancelQueries({ queryKey: settingsKey });
      const previous = queryClient.getQueryData<{ settings: { total_tables: number } }>(settingsKey);
      queryClient.setQueryData(settingsKey, { settings: { ...(previous?.settings ?? { id: 'mobile', total_tables }), total_tables } });
      return { previous };
    },
    onError: (_error, _value, context) => { if (context?.previous) queryClient.setQueryData(settingsKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: settingsKey, refetchType: 'none' }); },
  });
  const restaurantMutation = useMutation({
    mutationFn: (data: { name?: string; logo?: string; phone?: string; landingHeading?: string; metaDescription?: string; orderingEnabled?: boolean; secureOrdering?: boolean; tableTokenDurationMinutes?: number }) => updateRestaurant(session!.token, session!.user.restaurantSlug, data),
    onMutate: async (data) => {
      await queryClient.cancelQueries({ queryKey: configKey });
      const previous = queryClient.getQueryData<{ restaurant: { orderingEnabled: boolean; secureOrdering: boolean; tableTokenDurationMinutes?: number } }>(configKey);
      queryClient.setQueryData(configKey, (current: typeof previous) => current ? { ...current, restaurant: { ...current.restaurant, ...data } } : current);
      return { previous };
    },
    onError: (_error, _value, context) => { if (context?.previous) queryClient.setQueryData(configKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: configKey, refetchType: 'none' }); },
  });
  const keysMutation = useMutation({
    mutationFn: (keys: Record<string, string>) => updateTableKeys(session!.token, session!.user.restaurantSlug, keys),
    onSuccess: ({ keys }) => { setKeysOverride(keys); queryClient.setQueryData(keysKey, { keys }); },
  });
  const passwordMutation = useMutation({
    mutationFn: () => changePassword(session!.token, session!.user.restaurantSlug, currentPassword, newPassword, confirmPassword),
    onSuccess: () => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); },
  });
  if (!session) return <Redirect href="/login" />;
  if (session.user.role !== 'admin') return <Redirect href="/dashboard" />;
  const settings = settingsQuery.data?.settings;
  const tables = tablesOverride ?? (settings ? String(settings.total_tables) : '');
  const duration = durationOverride ?? String(configQuery.data?.restaurant.tableTokenDurationMinutes ?? 60);
  const restaurantName = nameOverride ?? configQuery.data?.restaurant.name ?? session.user.restaurantSlug;
  const phone = phoneOverride ?? configQuery.data?.restaurant.phone ?? configQuery.data?.restaurant.contact?.phone ?? '';
  const logo = logoOverride ?? configQuery.data?.restaurant.logo ?? '';
  const landingHeading = landingOverride ?? configQuery.data?.restaurant.landing?.heading ?? '';
  const metaDescription = metaOverride ?? configQuery.data?.restaurant.metaDescription ?? '';
  const tableKeys = keysOverride ?? keysQuery.data?.keys ?? {};
  const saveTables = () => { const value = Number(tables); if (Number.isInteger(value) && value > 0 && value <= 200) mutation.mutate(value); };

  return (
    <AppScreen refreshing={(configQuery.isFetching || settingsQuery.isFetching || keysQuery.isFetching) && Boolean(configQuery.data || settingsQuery.data || keysQuery.data)}>
      <ScreenHeader eyebrow="Yönetim" title="Ayarlar" subtitle="Restoran hesabı ve temel operasyon ayarları." />
      {configQuery.isPending || settingsQuery.isPending || keysQuery.isPending ? <LoadingRow /> : null}
      {configQuery.error || settingsQuery.error || keysQuery.error ? <ErrorBanner message="Ayarlar alınamadı." /> : null}
      {mutation.error || keysMutation.error ? <ErrorBanner message={mutation.error instanceof ApiError ? mutation.error.message : 'Ayar kaydedilemedi.'} /> : null}
      {restaurantMutation.error ? <ErrorBanner message={restaurantMutation.error instanceof ApiError ? restaurantMutation.error.message : 'Restoran ayarı kaydedilemedi.'} /> : null}
      {passwordMutation.error ? <ErrorBanner message={passwordMutation.error instanceof ApiError ? passwordMutation.error.message : 'Şifre değiştirilemedi.'} /> : null}
      <Card style={styles.identity}><Text style={styles.restaurantName}>{restaurantName}</Text><Text style={styles.muted}>Slug: {session.user.restaurantSlug}</Text><Text style={styles.muted}>Giriş: {session.user.name} · {session.user.role}</Text></Card>
      <Card style={styles.section}><Text style={styles.sectionTitle}>Restoran profili</Text><Field label="Restoran adı" value={restaurantName} onChangeText={setNameOverride} placeholder="Restoran adı" /><Field label="Telefon" value={phone} onChangeText={setPhoneOverride} keyboardType="numeric" placeholder="05xx xxx xx xx" /><Field label="Logo URL" value={logo} onChangeText={setLogoOverride} placeholder="https://..." /><Field label="Ana sayfa başlığı" value={landingHeading} onChangeText={setLandingOverride} placeholder="Lezzetli bir mola" /><Field label="Meta açıklaması" value={metaDescription} onChangeText={setMetaOverride} multiline placeholder="Arama motoru açıklaması" /><PrimaryButton label="Profili kaydet" onPress={() => restaurantMutation.mutate({ name: restaurantName, logo, phone, landingHeading, metaDescription })} disabled={restaurantMutation.isPending} /></Card>
      <Card style={styles.section}><Text style={styles.sectionTitle}>Masa ayarı</Text><Field label="Toplam masa" value={tables} onChangeText={setTablesOverride} keyboardType="numeric" placeholder="20" /><PrimaryButton label="Masa sayısını kaydet" onPress={saveTables} disabled={mutation.isPending} /></Card>
      <Card style={styles.section}><Text style={styles.sectionTitle}>Sipariş güvenliği</Text><ToggleRow label="Masada sipariş" value={Boolean(configQuery.data?.restaurant.orderingEnabled)} onChange={(value) => restaurantMutation.mutate({ orderingEnabled: value })} /><ToggleRow label="Secure ordering" value={Boolean(configQuery.data?.restaurant.secureOrdering)} onChange={(value) => restaurantMutation.mutate({ secureOrdering: value })} /><Text style={styles.muted}>Secure ordering açıkken yalnızca doğru masa QR/NFC doğrulamasından geçen kullanıcı sipariş verebilir.</Text><Field label="QR/NFC güvenli süre (dakika)" value={duration} onChangeText={setDurationOverride} keyboardType="numeric" placeholder="60" /><PrimaryButton label="Güvenlik süresini kaydet" secondary onPress={() => { const value = Number(duration); if (Number.isInteger(value) && value >= 5 && value <= 1440) restaurantMutation.mutate({ tableTokenDurationMinutes: value }); }} /></Card>
      <Card style={styles.section}><Text style={styles.sectionTitle}>Admin şifresi</Text><Text style={styles.muted}>Mevcut şifrenizi doğrulayarak yeni bir admin şifresi belirleyin.</Text><Field label="Mevcut şifre" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry /><Field label="Yeni şifre" value={newPassword} onChangeText={setNewPassword} secureTextEntry /><Field label="Yeni şifre tekrarı" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry /><PrimaryButton label="Şifreyi güncelle" onPress={() => passwordMutation.mutate()} disabled={passwordMutation.isPending} /></Card>
      <Card style={styles.section}><Text style={styles.sectionTitle}>Masa QR/NFC anahtarları</Text><Text style={styles.muted}>Her satırı masanın gizli anahtarı olarak düzenleyebilirsiniz.</Text>{(configQuery.data?.restaurant.tables ?? Object.keys(tableKeys).sort()).map((table) => <Field key={table} label={`Masa ${table}`} value={tableKeys[table] ?? ''} onChangeText={(value) => setKeysOverride({ ...tableKeys, [table]: value })} placeholder="Anahtar" />)}<PrimaryButton label="Masa anahtarlarını kaydet" secondary onPress={() => keysMutation.mutate(tableKeys)} disabled={keysMutation.isPending} /></Card>
      <Card style={styles.section}><Text style={styles.sectionTitle}>Yönetim araçları</Text><PrimaryButton label="Ürünleri ve istasyonları yönet" secondary onPress={() => router.push('/products' as never)} /><PrimaryButton label="Personel hesaplarını yönet" secondary onPress={() => router.push('/staff')} /></Card>
      <PrimaryButton label="Oturumu kapat" secondary onPress={() => { void logout(); }} />
    </AppScreen>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) { return <View style={styles.settingRow}><Text style={styles.muted}>{label}</Text><Switch value={value} onValueChange={onChange} trackColor={{ false: Colors.border, true: `${Colors.primary}88` }} thumbColor={value ? Colors.primary : Colors.surfaceMuted} /></View>; }

const styles = StyleSheet.create({
  identity: { backgroundColor: Colors.surface, borderLeftColor: Colors.primary, borderLeftWidth: 4, gap: 6 },
  restaurantName: { color: Colors.primary, fontSize: 23, fontWeight: '900' },
  muted: { color: Colors.textMuted, fontSize: 13, lineHeight: 19 },
  section: { gap: Spacing.md },
  sectionTitle: { color: Colors.text, fontSize: 17, fontWeight: '800' },
  settingRow: { alignItems: 'center', borderTopColor: Colors.border, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 11 },
  settingValue: { color: Colors.primary, fontSize: 13, fontWeight: '900' },
});
