import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen, Card, EmptyState, LoadingRow, MetricCard, ScreenHeader, StatusBadge } from '@/components/mobile-ui';
import { Colors, Spacing } from '@/constants/theme';
import { currency, fetchOrders, shortDate } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';

export default function DashboardScreen() {
  const { session } = useAuth();
  const station = session?.user.role === 'mutfak' ? 'kitchen' : session?.user.role === 'bar' ? 'bar' : undefined;
  const query = useQuery({ queryKey: ['mobile-orders', session?.user.restaurantSlug, station], enabled: Boolean(session), queryFn: () => fetchOrders(session!.token, session!.user.restaurantSlug, { station }) });
  if (!session) return null;
  const orders = query.data?.orders ?? [];
  const openOrders = orders.filter((order) => !['paid', 'completed', 'cancelled'].includes(order.status));
  const waiting = orders.filter((order) => order.status === 'new').length;
  const ready = orders.filter((order) => order.status === 'ready').length;
  const activeRevenue = openOrders.reduce((sum, order) => sum + Number(order.total), 0);

  return (
    <AppScreen refreshing={query.isFetching && Boolean(query.data)}>
      <ScreenHeader eyebrow={`${session.user.name} · ${session.user.role}`} title="Gün özeti" subtitle={session.user.restaurantSlug} />
      {query.isPending ? <LoadingRow /> : null}
      {query.error ? <EmptyState label="Veriler alınamadı. Bağlantıyı kontrol edin." /> : null}
      <View style={styles.metricGrid}>
        <MetricCard label="Açık sipariş" value={String(openOrders.length)} />
        <MetricCard label="Onay bekleyen" value={String(waiting)} tone="warning" />
        <MetricCard label="Mutfakta hazır" value={String(ready)} tone="success" />
        <MetricCard label="Açık toplam" value={currency(activeRevenue)} />
      </View>
      <Card>
        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Son aktif siparişler</Text><Pressable onPress={() => router.push(station ? '/kitchen' : '/orders')}><Text style={styles.link}>Tümünü gör</Text></Pressable></View>
        {openOrders.slice(0, 5).map((order) => (
          <View key={order.id} style={styles.orderRow}>
            <View style={styles.orderCopy}><Text style={styles.orderTable}>Masa {order.table_no}</Text><Text style={styles.orderMeta}>{order.items.reduce((sum, item) => sum + item.qty, 0)} ürün · {shortDate(order.created_at)}</Text></View>
            <View style={styles.orderRight}><StatusBadge status={order.status} /><Text style={styles.orderTotal}>{currency(order.total)}</Text></View>
          </View>
        ))}
        {!query.isPending && openOrders.length === 0 ? <Text style={styles.empty}>Açık sipariş yok.</Text> : null}
      </Card>
      <View style={styles.quickGrid}>
        {station ? <Pressable style={styles.quickCard} onPress={() => router.push('/kitchen')}><Text style={styles.quickTitle}>{session.user.role === 'bar' ? 'Bar' : 'Mutfak'}</Text><Text style={styles.quickText}>Fişleri ve durumları yönet</Text></Pressable> : null}
        {['admin', 'mutfak', 'garson', 'kasiyer'].includes(session.user.role) ? <Pressable style={styles.quickCard} onPress={() => router.push('/stock')}><Text style={styles.quickTitle}>Stok</Text><Text style={styles.quickText}>Kritik malzemeleri kontrol et</Text></Pressable> : null}
        {['admin', 'kasiyer'].includes(session.user.role) ? <Pressable style={styles.quickCard} onPress={() => router.push('/expenses')}><Text style={styles.quickTitle}>Harcamalar</Text><Text style={styles.quickText}>Güncel giderleri gör</Text></Pressable> : null}
        {['admin', 'garson', 'kasiyer'].includes(session.user.role) ? <Pressable style={styles.quickCard} onPress={() => router.push('/reports')}><Text style={styles.quickTitle}>Adisyon</Text><Text style={styles.quickText}>Raporlar, ödemeler ve geçmiş</Text></Pressable> : null}
        {session.user.role === 'admin' ? <Pressable style={styles.quickCard} onPress={() => router.push('/staff')}><Text style={styles.quickTitle}>Personel</Text><Text style={styles.quickText}>Rolleri ve hesapları yönet</Text></Pressable> : null}
        {session.user.role === 'admin' ? <Pressable style={styles.quickCard} onPress={() => router.push('/settings')}><Text style={styles.quickTitle}>Ayarlar</Text><Text style={styles.quickText}>Restoranı ve ürünleri düzenle</Text></Pressable> : null}
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  sectionTitle: { color: Colors.text, fontSize: 16, fontWeight: '800' },
  link: { color: Colors.primary, fontSize: 12, fontWeight: '800' },
  orderRow: { alignItems: 'center', borderTopColor: Colors.border, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 },
  orderCopy: { flex: 1, gap: 3 },
  orderTable: { color: Colors.text, fontSize: 15, fontWeight: '800' },
  orderMeta: { color: Colors.textMuted, fontSize: 12 },
  orderRight: { alignItems: 'flex-end', gap: 5 },
  orderTotal: { color: Colors.primary, fontSize: 13, fontWeight: '800' },
  empty: { color: Colors.textMuted, paddingVertical: 14, textAlign: 'center' },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  quickCard: { backgroundColor: Colors.surface, borderColor: Colors.border, borderLeftColor: Colors.primary, borderLeftWidth: 3, borderRadius: 10, borderWidth: 1, flexBasis: '47%', flexGrow: 1, gap: 5, minHeight: 92, padding: Spacing.md },
  quickTitle: { color: Colors.primary, fontSize: 16, fontWeight: '800' },
  quickText: { color: Colors.textMuted, fontSize: 12, lineHeight: 17 },
});
