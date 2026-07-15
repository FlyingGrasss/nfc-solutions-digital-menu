import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { AppScreen, Card, ErrorBanner, Field, LoadingRow, PrimaryButton, ScreenHeader } from '@/components/mobile-ui';
import { Colors, Spacing } from '@/constants/theme';
import { ApiError, fetchRestaurant, fetchSettings, updateRestaurant, updateSettings } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';

export default function SettingsScreen() {
  const { session, logout } = useAuth();
  const queryClient = useQueryClient();
  const configKey = ['mobile-restaurant', session?.user.restaurantSlug];
  const settingsKey = ['mobile-settings', session?.user.restaurantSlug];
  const configQuery = useQuery({ queryKey: configKey, enabled: Boolean(session), queryFn: () => fetchRestaurant(session!.token, session!.user.restaurantSlug) });
  const settingsQuery = useQuery({ queryKey: settingsKey, enabled: Boolean(session), queryFn: () => fetchSettings(session!.token, session!.user.restaurantSlug) });
  const [tables, setTables] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [duration, setDuration] = useState('60');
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
    mutationFn: (data: { orderingEnabled?: boolean; secureOrdering?: boolean; tableTokenDurationMinutes?: number }) => updateRestaurant(session!.token, session!.user.restaurantSlug, data),
    onMutate: async (data) => {
      await queryClient.cancelQueries({ queryKey: configKey });
      const previous = queryClient.getQueryData<{ restaurant: { orderingEnabled: boolean; secureOrdering: boolean; tableTokenDurationMinutes?: number } }>(configKey);
      queryClient.setQueryData(configKey, (current: typeof previous) => current ? { ...current, restaurant: { ...current.restaurant, ...data } } : current);
      return { previous };
    },
    onError: (_error, _value, context) => { if (context?.previous) queryClient.setQueryData(configKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: configKey, refetchType: 'none' }); },
  });
  const settings = settingsQuery.data?.settings;
  useEffect(() => {
    if (settings && !initialized) {
      setTables(String(settings.total_tables));
      setInitialized(true);
    }
    if (configQuery.data?.restaurant && !initialized) setDuration(String(configQuery.data.restaurant.tableTokenDurationMinutes ?? 60));
  }, [configQuery.data, initialized, settings]);
  if (!session) return null;
  const saveTables = () => { const value = Number(tables); if (Number.isInteger(value) && value > 0 && value <= 200) mutation.mutate(value); };

  return (
    <AppScreen refreshing={(configQuery.isFetching || settingsQuery.isFetching) && Boolean(configQuery.data || settingsQuery.data)}>
      <ScreenHeader eyebrow="Yönetim" title="Ayarlar" subtitle="Restoran hesabı ve temel operasyon ayarları." />
      {configQuery.isPending || settingsQuery.isPending ? <LoadingRow /> : null}
      {configQuery.error || settingsQuery.error ? <ErrorBanner message="Ayarlar alınamadı." /> : null}
      {mutation.error ? <ErrorBanner message={mutation.error instanceof ApiError ? mutation.error.message : 'Ayar kaydedilemedi.'} /> : null}
      <Card style={styles.identity}><Text style={styles.restaurantName}>{configQuery.data?.restaurant.name ?? session.user.restaurantSlug}</Text><Text style={styles.muted}>Slug: {session.user.restaurantSlug}</Text><Text style={styles.muted}>Giriş: {session.user.name} · {session.user.role}</Text></Card>
      <Card style={styles.section}><Text style={styles.sectionTitle}>Masa ayarı</Text><Field label="Toplam masa" value={tables} onChangeText={setTables} keyboardType="numeric" placeholder="20" /><PrimaryButton label="Masa sayısını kaydet" onPress={saveTables} disabled={mutation.isPending} /></Card>
      <Card style={styles.section}><Text style={styles.sectionTitle}>Sipariş güvenliği</Text><ToggleRow label="Masada sipariş" value={Boolean(configQuery.data?.restaurant.orderingEnabled)} onChange={(value) => { if (session.user.role === 'admin') restaurantMutation.mutate({ orderingEnabled: value }); }} /><ToggleRow label="Secure ordering" value={Boolean(configQuery.data?.restaurant.secureOrdering)} onChange={(value) => { if (session.user.role === 'admin') restaurantMutation.mutate({ secureOrdering: value }); }} /><Text style={styles.muted}>Secure ordering açıkken yalnızca doğru masa QR/NFC doğrulamasından geçen kullanıcı sipariş verebilir.</Text><Field label="QR/NFC güvenli süre (dakika)" value={duration} onChangeText={setDuration} keyboardType="numeric" placeholder="60" /><PrimaryButton label="Güvenlik süresini kaydet" secondary onPress={() => { const value = Number(duration); if (session.user.role === 'admin' && Number.isInteger(value) && value >= 5 && value <= 1440) restaurantMutation.mutate({ tableTokenDurationMinutes: value }); }} /></Card>
      <PrimaryButton label="Oturumu kapat" secondary onPress={() => { void logout(); }} />
    </AppScreen>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) { return <View style={styles.settingRow}><Text style={styles.muted}>{label}</Text><Text style={styles.settingValue}>{value}</Text></View>; }
function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) { return <View style={styles.settingRow}><Text style={styles.muted}>{label}</Text><Switch value={value} onValueChange={onChange} trackColor={{ false: Colors.border, true: `${Colors.primary}88` }} thumbColor={value ? Colors.primary : Colors.surfaceMuted} /></View>; }

const styles = StyleSheet.create({
  identity: { backgroundColor: Colors.primaryDark, gap: 6 },
  restaurantName: { color: '#fff', fontSize: 23, fontWeight: '900' },
  muted: { color: Colors.textMuted, fontSize: 13, lineHeight: 19 },
  section: { gap: Spacing.md },
  sectionTitle: { color: Colors.text, fontSize: 17, fontWeight: '800' },
  settingRow: { alignItems: 'center', borderTopColor: Colors.border, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 11 },
  settingValue: { color: Colors.primary, fontSize: 13, fontWeight: '900' },
});
