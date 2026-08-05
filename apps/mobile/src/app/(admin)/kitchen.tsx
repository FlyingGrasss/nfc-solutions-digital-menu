import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { AppScreen, Card, EmptyState, ErrorBanner, LoadingRow, PrimaryButton, ScreenHeader, StatusBadge, StatusPicker } from '@/components/mobile-ui';
import { Colors } from '@/constants/theme';
import { ApiError, cancelPendingOrder, fetchOrders, shortDate, updateOrderStatus } from '@/lib/api';
import type { Order, OrderStatus } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';

export default function KitchenScreen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const station = session?.user.role === 'bar' ? 'bar' : 'kitchen';
  const queryKey = ['mobile-kitchen-orders', session?.user.restaurantSlug, station];
  const query = useQuery({ queryKey, enabled: Boolean(session), refetchInterval: 15000, queryFn: () => fetchOrders(session!.token, session!.user.restaurantSlug, { station }) });
  const mutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) => updateOrderStatus(session!.token, id, status),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ orders: Order[] }>(queryKey);
      queryClient.setQueryData<{ orders: Order[] }>(queryKey, (current) => current ? { orders: current.orders.map((order) => order.id === id ? { ...order, status } : order) } : current);
      return { previous };
    },
    onError: (_error, _variables, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });
  const pendingMutation = useMutation({
    mutationFn: ({ id, cancel }: { id: string; cancel: boolean }) => cancel ? cancelPendingOrder(session!.token, id) : updateOrderStatus(session!.token, id, 'approved'),
    onSettled: () => { void queryClient.invalidateQueries({ queryKey }); },
  });
  if (!session) return <Redirect href="/login" />;
  if (!['admin', 'mutfak', 'bar'].includes(session.user.role)) return <Redirect href="/orders" />;
  const orders = (query.data?.orders ?? []).filter((order) => session.user.role === 'bar' || order.status === 'approved' || order.status === 'ready');
  const statuses: OrderStatus[] = session.user.role === 'bar' ? ['new', 'approved', 'ready'] : ['approved', 'ready'];
  return (
    <AppScreen refreshing={query.isFetching && Boolean(query.data)}>
      <ScreenHeader eyebrow="Üretim" title={session.user.role === 'bar' ? 'Bar fişleri' : 'Mutfak fişleri'} subtitle="Fişleri istasyonunuza göre onaylayın ve hazır durumuna alın." />
      {query.isPending ? <LoadingRow /> : null}
      {query.error ? <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Mutfak fişleri alınamadı.'} /> : null}
      {mutation.error ? <ErrorBanner message="Durum güncellenemedi. Ekran sunucudaki duruma döndürüldü." /> : null}
      {orders.map((order) => (
        <Card key={order.id} style={order.status === 'new' ? styles.newCard : undefined}>
          <View style={styles.header}><View><Text style={styles.table}>Masa {order.table_no}</Text><Text style={styles.meta}>{shortDate(order.created_at)} · {order.items.reduce((sum, item) => sum + item.qty, 0)} ürün</Text></View><StatusBadge status={order.status} /></View>
          <View style={styles.items}>{order.items.map((item) => <Text key={item.id} style={styles.item}>{item.qty} × {item.name}</Text>)}</View>
          {order.note ? <Text style={styles.note}>Not: {order.note}</Text> : null}
          {order.pending_additional_items?.length ? <View style={styles.pending}><Text style={styles.pendingTitle}>Ek sipariş onayı bekliyor</Text>{order.pending_additional_items.map((item) => <Text key={item.id} style={styles.item}>{item.qty} × {item.name}</Text>)}<View style={styles.actionRow}><PrimaryButton label="Onayla" onPress={() => pendingMutation.mutate({ id: order.id, cancel: false })} /><PrimaryButton label="İptal" secondary onPress={() => pendingMutation.mutate({ id: order.id, cancel: true })} /></View></View> : null}
          <StatusPicker statuses={statuses} value={order.status} onChange={(status) => mutation.mutate({ id: order.id, status })} />
        </Card>
      ))}
      {!query.isPending && orders.length === 0 ? <EmptyState label="Mutfakta bekleyen onaylı fiş yok." /> : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  newCard: { borderColor: `${Colors.success}88`, borderWidth: 2 },
  header: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
  table: { color: Colors.text, fontSize: 18, fontWeight: '800' },
  meta: { color: Colors.textMuted, fontSize: 12, marginTop: 3 },
  items: { borderTopColor: Colors.border, borderTopWidth: 1, gap: 7, marginTop: 12, paddingTop: 10 },
  item: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  note: { backgroundColor: '#fff7df', borderRadius: 8, color: Colors.warning, fontSize: 12, fontWeight: '700', marginTop: 10, padding: 8 },
  pending: { backgroundColor: '#2e9e5214', borderColor: '#2e9e5255', borderRadius: 8, borderWidth: 1, gap: 6, padding: 10 },
  pendingTitle: { color: Colors.success, fontSize: 12, fontWeight: '900' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
