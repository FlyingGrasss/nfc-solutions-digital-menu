import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { AppScreen, Card, EmptyState, ErrorBanner, LoadingRow, MetricCard, PrimaryButton, ScreenHeader, StatusBadge } from '@/components/mobile-ui';
import { closeDay, currency, fetchDayClosure, fetchExpenses, fetchLogs, fetchOrders, reopenDay } from '@/lib/api';
import type { DayClosure, Expense, OperationLog, Order } from '@/lib/types';
import { Colors, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

type Range = 'today' | 'week' | 'month' | 'all';
const labels: Record<Range, string> = { today: 'Bugün', week: 'Bu hafta', month: 'Bu ay', all: 'Tümü' };
function bounds(range: Range) { if (range === 'all') return {}; const now = new Date(); const start = new Date(now); if (range === 'today') start.setHours(0, 0, 0, 0); if (range === 'week') { start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); start.setHours(0, 0, 0, 0); } if (range === 'month') { start.setDate(1); start.setHours(0, 0, 0, 0); } return { startIso: start.toISOString(), endIso: now.toISOString() }; }
function today() { return new Date().toISOString().slice(0, 10); }

export default function ReportsScreen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [range, setRange] = useState<Range>('month');
  const [tab, setTab] = useState<'summary' | 'orders' | 'payments' | 'products' | 'staff' | 'history'>('summary');
  const [closeModal, setCloseModal] = useState(false);
  const key = ['mobile-report', session?.user.restaurantSlug, range];
  const orderQuery = useQuery({ queryKey: [...key, 'orders'], enabled: Boolean(session), queryFn: () => fetchOrders(session!.token, session!.user.restaurantSlug, { active: false, ...bounds(range) }) });
  const expenseQuery = useQuery({ queryKey: [...key, 'expenses'], enabled: Boolean(session), queryFn: () => fetchExpenses(session!.token, session!.user.restaurantSlug, bounds(range)) });
  const logsQuery = useQuery({ queryKey: [...key, 'logs'], enabled: Boolean(session), queryFn: () => fetchLogs(session!.token, session!.user.restaurantSlug) });
  const closureKey = ['mobile-day-closure', session?.user.restaurantSlug, today()];
  const closureQuery = useQuery({ queryKey: closureKey, enabled: Boolean(session), queryFn: () => fetchDayClosure(session!.token, session!.user.restaurantSlug, today()) });
  const closeMutation = useMutation({ mutationFn: () => closeDay(session!.token, session!.user.restaurantSlug, today()), onSuccess: ({ closure }) => { queryClient.setQueryData(closureKey, { closure }); setCloseModal(false); }, });
  const reopenMutation = useMutation({ mutationFn: () => reopenDay(session!.token, session!.user.restaurantSlug, today()), onSuccess: () => queryClient.setQueryData(closureKey, { closure: null }) });
  if (!session) return null;
  const orders = orderQuery.data?.orders ?? [];
  const expenses = expenseQuery.data?.expenses ?? [];
  const logs = logsQuery.data?.logs ?? [];
  const sales = orders.filter((order) => order.status !== 'cancelled').reduce((sum, order) => sum + Number(order.total), 0);
  const expenseTotal = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  const payments = orders.flatMap((order) => order.payments.map((payment) => ({ order, payment })));
  const productMap = new Map<string, { qty: number; total: number }>();
  for (const order of orders) for (const item of order.items) { const row = productMap.get(item.name) ?? { qty: 0, total: 0 }; row.qty += item.qty; row.total += item.qty * Number(item.price); productMap.set(item.name, row); }
  const staffMap = new Map<string, number>();
  for (const log of logs) if (log.staff_name) staffMap.set(log.staff_name, (staffMap.get(log.staff_name) ?? 0) + 1);
  const closure = closureQuery.data?.closure as DayClosure | null | undefined;
  const shareReport = () => { const lines = [['Dönem', labels[range]], ['Satış', currency(sales)], ['Harcamalar', currency(expenseTotal)], ['Sipariş', String(orders.length)], ...Array.from(productMap, ([name, row]) => [name, String(row.qty), currency(row.total)])]; void Share.share({ title: 'NFCTurkey raporu', message: lines.map((line) => line.join(' · ')).join('\n') }); };
  const tabs: Array<[typeof tab, string]> = [['summary', 'Özet'], ['orders', 'Adisyonlar'], ['payments', 'Ödemeler'], ['products', 'Ürünler'], ['staff', 'Personel'], ['history', 'Geçmiş']];
  return <AppScreen refreshing={(orderQuery.isFetching || expenseQuery.isFetching || logsQuery.isFetching) && Boolean(orderQuery.data)}>
    <ScreenHeader eyebrow="Raporlar" title="Adisyon" subtitle="Satış, ödeme, harcama ve personel hareketlerini tek ekranda görün." right={<Pressable onPress={shareReport} style={styles.share}><Text style={styles.shareText}>Paylaş</Text></Pressable>} />
    <View style={styles.chips}>{(Object.keys(labels) as Range[]).map((value) => <Pressable key={value} onPress={() => setRange(value)} style={[styles.chip, range === value && styles.activeChip]}><Text style={[styles.chipText, range === value && styles.activeText]}>{labels[value]}</Text></Pressable>)}</View>
    <View style={styles.tabs}>{tabs.map(([value, label]) => <Pressable key={value} onPress={() => setTab(value)}><Text style={[styles.tabText, tab === value && styles.tabActive]}>{label}</Text></Pressable>)}</View>
    {orderQuery.isPending || expenseQuery.isPending || logsQuery.isPending ? <LoadingRow /> : null}
    {orderQuery.error || expenseQuery.error || logsQuery.error ? <ErrorBanner message="Rapor verileri alınamadı." /> : null}
    {tab === 'summary' ? <><View style={styles.metrics}><MetricCard label="Toplam satış" value={currency(sales)} tone="success" /><MetricCard label="Harcamalar" value={currency(expenseTotal)} tone="warning" /><MetricCard label="Sipariş" value={String(orders.length)} /><MetricCard label="Ödeme" value={currency(payments.reduce((sum, row) => sum + Number(row.payment.amount), 0))} /></View><Card><Text style={styles.sectionTitle}>Kasa durumu</Text><Text style={styles.meta}>{closure ? `Bugün ${closure.closed_at} tarihinde kapatıldı.` : 'Bugünün kasası açık.'}</Text><View style={styles.actionRow}>{closure ? <PrimaryButton label="Kasayı yeniden aç" secondary onPress={() => reopenMutation.mutate()} /> : <PrimaryButton label="Günü kapat" onPress={() => setCloseModal(true)} />}</View></Card><Card><Text style={styles.sectionTitle}>En çok satanlar</Text>{Array.from(productMap).sort((a, b) => b[1].qty - a[1].qty).slice(0, 6).map(([name, row]) => <View style={styles.listRow} key={name}><Text style={styles.itemName}>{name}</Text><Text style={styles.meta}>{row.qty} adet · {currency(row.total)}</Text></View>)}{productMap.size === 0 ? <EmptyState label="Satış verisi yok." /> : null}</Card></> : null}
    {tab === 'orders' ? <ReportOrders orders={orders} /> : null}
    {tab === 'payments' ? <ReportPayments rows={payments} /> : null}
    {tab === 'products' ? <Card>{Array.from(productMap).sort((a, b) => b[1].total - a[1].total).map(([name, row]) => <View style={styles.listRow} key={name}><Text style={styles.itemName}>{name}</Text><Text style={styles.meta}>{row.qty} adet</Text><Text style={styles.amount}>{currency(row.total)}</Text></View>)}</Card> : null}
    {tab === 'staff' ? <Card>{Array.from(staffMap).sort((a, b) => b[1] - a[1]).map(([name, count]) => <View style={styles.listRow} key={name}><Text style={styles.itemName}>{name}</Text><Text style={styles.meta}>{count} işlem</Text></View>)}{staffMap.size === 0 ? <EmptyState label="Personel hareketi yok." /> : null}</Card> : null}
    {tab === 'history' ? <Card>{logs.map((log) => <View style={styles.listRow} key={log.id}><View style={styles.copy}><Text style={styles.itemName}>{log.action_type}</Text><Text style={styles.meta}>{new Date(log.created_at).toLocaleString('tr-TR')}{log.table_no ? ` · Masa ${log.table_no}` : ''}</Text></View><Text style={styles.meta}>{log.staff_name ?? 'Sistem'}</Text></View>)}{logs.length === 0 ? <EmptyState label="İşlem geçmişi yok." /> : null}</Card> : null}
    <Modal visible={closeModal} transparent animationType="fade" onRequestClose={() => setCloseModal(false)}><View style={styles.backdrop}><View style={styles.modal}><Text style={styles.title}>Günü kapat?</Text><Text style={styles.meta}>Yeni sipariş kabulü kapanır. Bu işlem gün sonunda geri alınabilir.</Text><View style={styles.actionRow}><PrimaryButton label="Vazgeç" secondary onPress={() => setCloseModal(false)} /><PrimaryButton label="Kasayı kapat" onPress={() => closeMutation.mutate()} /></View></View></View></Modal>
  </AppScreen>;
}

function ReportOrders({ orders }: { orders: Order[] }) { return <Card>{orders.map((order) => <View style={styles.listRow} key={order.id}><View style={styles.copy}><Text style={styles.itemName}>Masa {order.table_no}</Text><Text style={styles.meta}>{new Date(order.created_at).toLocaleString('tr-TR')} · {order.items.reduce((sum, item) => sum + item.qty, 0)} ürün</Text></View><StatusBadge status={order.status} /><Text style={styles.amount}>{currency(order.total)}</Text></View>)}{orders.length === 0 ? <EmptyState label="Bu dönemde adisyon yok." /> : null}</Card>; }
function ReportPayments({ rows }: { rows: Array<{ order: Order; payment: Order['payments'][number] }> }) { return <Card>{rows.map((row, index) => <View style={styles.listRow} key={`${row.order.id}-${index}`}><View style={styles.copy}><Text style={styles.itemName}>Masa {row.order.table_no} · {row.payment.type === 'cash' ? 'Nakit' : 'Kart'}</Text><Text style={styles.meta}>{row.payment.staff_name ?? 'Personel belirtilmemiş'}</Text></View><Text style={styles.amount}>{currency(row.payment.amount)}</Text></View>)}{rows.length === 0 ? <EmptyState label="Ödeme yok." /> : null}</Card>; }

const styles = StyleSheet.create({
  share: { backgroundColor: Colors.surfaceMuted, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 9 }, shareText: { color: Colors.primary, fontSize: 12, fontWeight: '900' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, chip: { backgroundColor: Colors.surfaceMuted, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 8 }, activeChip: { backgroundColor: Colors.primary }, chipText: { color: Colors.text, fontSize: 11, fontWeight: '800' }, activeText: { color: '#fff' },
  tabs: { borderBottomColor: Colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 15, paddingBottom: 9 }, tabText: { color: Colors.textMuted, fontSize: 12, fontWeight: '800' }, tabActive: { color: Colors.primary },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }, sectionTitle: { color: Colors.text, fontSize: 16, fontWeight: '900' }, actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }, listRow: { alignItems: 'center', borderTopColor: Colors.border, borderTopWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'space-between', paddingVertical: 11 }, copy: { flex: 1, gap: 3 }, itemName: { color: Colors.text, fontSize: 13, fontWeight: '800' }, meta: { color: Colors.textMuted, fontSize: 11 }, amount: { color: Colors.primary, fontSize: 13, fontWeight: '900' }, backdrop: { alignItems: 'center', backgroundColor: '#00000066', flex: 1, justifyContent: 'center', padding: Spacing.md }, modal: { backgroundColor: Colors.background, borderRadius: 18, gap: Spacing.md, padding: Spacing.md, width: '100%' }, title: { color: Colors.text, fontSize: 20, fontWeight: '900' },
});
