import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ReactNode } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import type { OrderStatus } from '@/lib/types';

export function AppScreen({ children, refreshing = false }: { children: ReactNode; refreshing?: boolean }) {
  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      {refreshing ? <ActivityIndicator style={styles.refreshIndicator} size="small" color={Colors.primary} /> : null}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function ScreenHeader({ eyebrow, title, subtitle, right }: { eyebrow?: string; title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerCopy}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function MetricCard({ label, value, tone = 'primary' }: { label: string; value: string; tone?: 'primary' | 'success' | 'warning' }) {
  const color = tone === 'success' ? Colors.success : tone === 'warning' ? Colors.warning : Colors.primary;
  return (
    <Card style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
    </Card>
  );
}

const statusLabels: Record<OrderStatus, string> = {
  new: 'Yeni Sipariş',
  approved: 'Hazırlanıyor',
  ready: 'Mutfakta Hazır',
  served: 'Servis Edildi',
  paid: 'Ödeme Alındı',
  completed: 'Tamamlandı',
  cancelled: 'İptal',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  const color = status === 'new' ? Colors.success : status === 'ready' ? '#078dd1' : status === 'cancelled' ? Colors.danger : status === 'served' || status === 'paid' ? Colors.primary : Colors.warning;
  return <Text style={[styles.statusBadge, { color, borderColor: `${color}55`, backgroundColor: `${color}12` }]}>{statusLabels[status]}</Text>;
}

export function StatusPicker({ value, onChange, statuses = ['new', 'approved', 'ready', 'served', 'paid', 'cancelled'] }: { value: OrderStatus; onChange: (status: OrderStatus) => void; statuses?: OrderStatus[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statusPicker}>
      {statuses.map((status) => (
        <Pressable key={status} onPress={() => onChange(status)} style={[styles.statusOption, value === status && styles.statusOptionActive]}>
          <Text style={[styles.statusOptionText, value === status && styles.statusOptionTextActive]}>{statusLabels[status]}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function PrimaryButton({ label, onPress, disabled = false, secondary = false }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.button, secondary ? styles.buttonSecondary : styles.buttonPrimary, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, secondary && styles.buttonSecondaryText]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, value, onChangeText, placeholder, keyboardType = 'default', multiline = false }: { label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; keyboardType?: 'default' | 'numeric' | 'decimal-pad'; multiline?: boolean }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={Colors.textMuted} keyboardType={keyboardType} multiline={multiline} style={[styles.input, multiline && styles.inputMultiline]} />
    </View>
  );
}

export function LoadingRow({ label = 'Yükleniyor...' }: { label?: string }) {
  return <View style={styles.loadingRow}><ActivityIndicator size="small" color={Colors.primary} /><Text style={styles.subtitle}>{label}</Text></View>;
}

export function ErrorBanner({ message }: { message: string }) {
  return <Text style={styles.errorBanner}>{message}</Text>;
}

export function EmptyState({ label }: { label: string }) {
  return <Card><Text style={styles.empty}>{label}</Text></Card>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, paddingBottom: 42, gap: Spacing.md },
  refreshIndicator: { position: 'absolute', right: Spacing.md, top: 8, zIndex: 2 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.md, marginBottom: Spacing.xs },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { color: Colors.primary, fontFamily: Fonts?.sans, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  title: { color: Colors.text, fontFamily: Fonts?.serif, fontSize: 28, fontWeight: '700' },
  subtitle: { color: Colors.textMuted, fontFamily: Fonts?.sans, fontSize: 13, lineHeight: 19 },
  card: { backgroundColor: Colors.surface, borderColor: Colors.border, borderRadius: 14, borderWidth: 1, padding: Spacing.md, shadowColor: Colors.shadow, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 2 },
  metricCard: { flex: 1, minWidth: 140, gap: 5 },
  metricLabel: { color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  metricValue: { fontSize: 24, fontWeight: '800' },
  statusBadge: { alignSelf: 'flex-start', borderRadius: 999, borderWidth: 1, fontSize: 11, fontWeight: '800', overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 5 },
  statusPicker: { gap: 8, paddingTop: 2 },
  statusOption: { backgroundColor: Colors.surfaceMuted, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 8 },
  statusOptionActive: { backgroundColor: Colors.primary },
  statusOptionText: { color: Colors.text, fontSize: 11, fontWeight: '700' },
  statusOptionTextActive: { color: '#fff' },
  button: { alignItems: 'center', borderRadius: 10, minHeight: 45, justifyContent: 'center', paddingHorizontal: Spacing.md },
  buttonPrimary: { backgroundColor: Colors.primary },
  buttonSecondary: { backgroundColor: Colors.surfaceMuted, borderColor: Colors.border, borderWidth: 1 },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  buttonSecondaryText: { color: Colors.text },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.45 },
  field: { gap: 6 },
  fieldLabel: { color: Colors.textMuted, fontSize: 12, fontWeight: '800' },
  input: { backgroundColor: Colors.surface, borderColor: Colors.border, borderRadius: 10, borderWidth: 1, color: Colors.text, fontSize: 15, minHeight: 44, paddingHorizontal: 12, paddingVertical: 10 },
  inputMultiline: { minHeight: 80, textAlignVertical: 'top' },
  loadingRow: { alignItems: 'center', flexDirection: 'row', gap: 9, paddingVertical: 10 },
  errorBanner: { backgroundColor: '#b3263d12', borderColor: '#b3263d55', borderRadius: 10, borderWidth: 1, color: Colors.danger, fontSize: 13, fontWeight: '700', padding: 11 },
  empty: { color: Colors.textMuted, fontSize: 14, paddingVertical: 10, textAlign: 'center' },
});
