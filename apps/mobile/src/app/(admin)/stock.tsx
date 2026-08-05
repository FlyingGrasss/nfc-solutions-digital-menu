import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { AppScreen, Card, EmptyState, ErrorBanner, Field, LoadingRow, PrimaryButton, ScreenHeader } from '@/components/mobile-ui';
import { Colors, Spacing } from '@/constants/theme';
import { ApiError, createStockCategory, fetchStock, fetchStockCategories, saveStockItem, deleteStockItem } from '@/lib/api';
import type { StockItem } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';

type Draft = { id?: string; name: string; category: string; unit: string; quantity: string; order_quantity: string; minimum_quantity: string };
const blankDraft: Draft = { name: '', category: 'Genel', unit: 'adet', quantity: '0', order_quantity: '0', minimum_quantity: '0' };

export default function StockScreen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState('Tümü');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [categoryModal, setCategoryModal] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StockItem | null>(null);
  const queryKey = ['mobile-stock', session?.user.restaurantSlug];
  const query = useQuery({ queryKey, enabled: Boolean(session), refetchInterval: 30000, queryFn: () => fetchStock(session!.token, session!.user.restaurantSlug) });
  const categoriesKey = ['mobile-stock-categories', session?.user.restaurantSlug];
  const categoriesQuery = useQuery({ queryKey: categoriesKey, enabled: Boolean(session), queryFn: () => fetchStockCategories(session!.token, session!.user.restaurantSlug) });
  const saveMutation = useMutation({
    mutationFn: (item: Partial<StockItem> & Pick<StockItem, 'name'>) => saveStockItem(session!.token, session!.user.restaurantSlug, item),
    onMutate: async (item) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ stockItems: StockItem[] }>(queryKey);
      queryClient.setQueryData<{ stockItems: StockItem[] }>(queryKey, (current) => {
        if (!current) return current;
        const optimistic = item as StockItem;
        const exists = current.stockItems.some((row) => row.id === optimistic.id);
        return { stockItems: exists ? current.stockItems.map((row) => row.id === optimistic.id ? { ...row, ...optimistic } : row) : [optimistic, ...current.stockItems] };
      });
      return { previous, optimisticId: item.id };
    },
    onSuccess: (result, _item, context) => {
      if (!context?.optimisticId || !result.stockItem) return;
      queryClient.setQueryData<{ stockItems: StockItem[] }>(queryKey, (current) => current ? {
        stockItems: current.stockItems.map((row) => row.id === context.optimisticId ? result.stockItem : row),
      } : current);
    },
    onError: (_error, _item, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });
  const categoryMutation = useMutation({
    mutationFn: (name: string) => createStockCategory(session!.token, session!.user.restaurantSlug, name),
    onSuccess: ({ category: created }) => {
      queryClient.setQueryData<{ categories: { id: string; name: string; created_at: string }[] }>(categoriesKey, (current) => ({ categories: [...(current?.categories ?? []), created] }));
      setCategoryName('');
      setCategoryModal(false);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteStockItem(session!.token, session!.user.restaurantSlug, id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ stockItems: StockItem[] }>(queryKey);
      queryClient.setQueryData<{ stockItems: StockItem[] }>(queryKey, (current) => current ? { stockItems: current.stockItems.filter((item) => item.id !== id) } : current);
      return { previous };
    },
    onError: (_error, _id, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });
  if (!session) return <Redirect href="/login" />;
  if (!['admin', 'mutfak', 'garson', 'kasiyer'].includes(session.user.role)) return <Redirect href={session.user.role === 'bar' ? '/kitchen' : '/dashboard'} />;
  const items = query.data?.stockItems ?? [];
  const categories = ['Tümü', ...(categoriesQuery.data?.categories.map((row) => row.name) ?? Array.from(new Set(items.map((item) => item.category || 'Genel'))))];
  const visible = (category === 'Tümü' ? items : items.filter((item) => (item.category || 'Genel') === category)).filter((item) => item.name.toLocaleLowerCase('tr-TR').includes(search.toLocaleLowerCase('tr-TR')));
  const startEdit = (item?: StockItem) => setDraft(item ? { id: item.id, name: item.name, category: item.category, unit: item.unit, quantity: String(item.quantity), order_quantity: String(item.order_quantity), minimum_quantity: String(item.minimum_quantity) } : { ...blankDraft });
  const save = () => {
    if (!draft?.name.trim()) return;
    const item: StockItem = { id: draft.id ?? `optimistic:stock:${Date.now()}`, name: draft.name.trim(), category: draft.category.trim() || 'Genel', unit: draft.unit.trim() || 'adet', quantity: Number(draft.quantity) || 0, order_quantity: Number(draft.order_quantity) || 0, minimum_quantity: Number(draft.minimum_quantity) || 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    saveMutation.mutate(item);
    setDraft(null);
  };

  return (
    <AppScreen refreshing={query.isFetching && Boolean(query.data)}>
      <ScreenHeader eyebrow="Depo" title="Stok" subtitle="Ana malzemeleri kategori, mevcut miktar ve sipariş miktarıyla yönetin." right={<View style={styles.headerActions}><Pressable onPress={() => { void Share.share({ message: items.map((item) => `${item.name};${item.quantity};${item.unit};${item.minimum_quantity}`).join('\n') }); }} style={styles.secondaryAdd}><Text style={styles.secondaryAddText}>Dışa aktar</Text></Pressable><Pressable onPress={() => setCategoryModal(true)} style={styles.secondaryAdd}><Text style={styles.secondaryAddText}>Kategori</Text></Pressable><Pressable onPress={() => startEdit()} style={styles.addButton}><Text style={styles.addText}>+ Ekle</Text></Pressable></View>} />
      {query.isPending ? <LoadingRow /> : null}
      {query.error || categoriesQuery.error ? <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Stok alınamadı.'} /> : null}
      {saveMutation.error || deleteMutation.error ? <ErrorBanner message="Stok değişikliği kaydedilemedi." /> : null}
      <Field label="Stok ara" value={search} onChangeText={setSearch} placeholder="Domates, sos..." />
      <View style={styles.categoryRow}>{categories.map((value) => <Pressable key={value} onPress={() => setCategory(value)} style={[styles.categoryChip, category === value && styles.categoryChipActive]}><Text style={[styles.categoryText, category === value && styles.categoryTextActive]}>{value}</Text></Pressable>)}</View>
      {visible.map((item) => <StockRow key={item.id} item={item} onEdit={() => startEdit(item)} onDelete={() => setDeleteTarget(item)} />)}
      {!query.isPending && visible.length === 0 ? <EmptyState label="Bu kategoride stok malzemesi yok." /> : null}
      <Modal visible={Boolean(draft)} transparent animationType="slide" onRequestClose={() => setDraft(null)}>
        <View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>{draft?.id ? 'Stok malzemesini düzenle' : 'Stok malzemesi ekle'}</Text>
          <Field label="Malzeme" value={draft?.name ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, name: value } : current)} placeholder="Domates" />
          <View style={styles.twoColumns}><View style={styles.column}><Field label="Kategori" value={draft?.category ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, category: value } : current)} placeholder="Sebze" /></View><View style={styles.column}><Field label="Birim" value={draft?.unit ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, unit: value } : current)} placeholder="kg" /></View></View>
          <View style={styles.twoColumns}><View style={styles.column}><Field label="Mevcut" value={draft?.quantity ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, quantity: value } : current)} keyboardType="decimal-pad" /></View><View style={styles.column}><Field label="Sipariş edilecek" value={draft?.order_quantity ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, order_quantity: value } : current)} keyboardType="decimal-pad" /></View></View>
          <Field label="Kritik seviye" value={draft?.minimum_quantity ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, minimum_quantity: value } : current)} keyboardType="decimal-pad" />
          <View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setDraft(null)} /><PrimaryButton label="Kaydet" onPress={save} disabled={saveMutation.isPending} /></View>
        </View></View>
      </Modal>
      <Modal visible={categoryModal} transparent animationType="slide" onRequestClose={() => setCategoryModal(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Stok kategorisi oluştur</Text><Field label="Kategori adı" value={categoryName} onChangeText={setCategoryName} placeholder="Sebze, Sos, Balık" /><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setCategoryModal(false)} /><PrimaryButton label="Oluştur" onPress={() => { if (categoryName.trim()) categoryMutation.mutate(categoryName.trim()); }} /></View></View></View>
      </Modal>
      <Modal visible={Boolean(deleteTarget)} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Stok malzemesi silinsin mi?</Text><Text style={styles.itemMeta}>{deleteTarget?.name} kaydı kalıcı olarak silinir.</Text><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setDeleteTarget(null)} /><PrimaryButton label="Sil" onPress={() => { if (deleteTarget) deleteMutation.mutate(deleteTarget.id); setDeleteTarget(null); }} /></View></View></View></Modal>
    </AppScreen>
  );
}

function StockRow({ item, onEdit, onDelete }: { item: StockItem; onEdit: () => void; onDelete: () => void }) {
  const out = item.quantity <= 0;
  const low = item.quantity <= item.minimum_quantity;
  return <Card style={styles.stockCard}><View style={styles.stockTop}><View style={styles.stockName}><Text style={styles.itemName}>{item.name}</Text><Text style={styles.itemMeta}>{item.category || 'Genel'} · {item.unit}</Text></View><Text style={[styles.stockState, { color: out ? Colors.danger : low ? Colors.warning : Colors.success }]}>{out ? 'Tükendi' : low ? 'Kritik' : 'Yeterli'}</Text></View><View style={styles.stockValues}><View><Text style={styles.valueLabel}>Mevcut</Text><Text style={styles.value}>{item.quantity} {item.unit}</Text></View><View><Text style={styles.valueLabel}>Sipariş edilecek</Text><Text style={styles.value}>{item.order_quantity} {item.unit}</Text></View><View><Text style={styles.valueLabel}>Kritik seviye</Text><Text style={styles.value}>{item.minimum_quantity} {item.unit}</Text></View></View><View style={styles.rowActions}><Pressable onPress={onEdit}><Text style={styles.action}>Düzenle</Text></Pressable><Pressable onPress={onDelete}><Text style={[styles.action, { color: Colors.danger }]}>Sil</Text></Pressable></View></Card>;
}

const styles = StyleSheet.create({
  addButton: { backgroundColor: Colors.primary, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
  addText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  headerActions: { alignItems: 'flex-end', flexDirection: 'row', gap: 6 },
  secondaryAdd: { backgroundColor: Colors.surface, borderColor: Colors.border, borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 9 },
  secondaryAddText: { color: Colors.text, fontSize: 12, fontWeight: '800' },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  categoryChip: { backgroundColor: Colors.surface, borderColor: Colors.border, borderRadius: 8, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 8 },
  categoryChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  categoryText: { color: Colors.text, fontSize: 12, fontWeight: '700' },
  categoryTextActive: { color: '#fff' },
  stockCard: { gap: 12 },
  stockTop: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
  stockName: { flex: 1, gap: 3 },
  itemName: { color: Colors.text, fontSize: 16, fontWeight: '800' },
  itemMeta: { color: Colors.textMuted, fontSize: 12 },
  stockState: { fontSize: 12, fontWeight: '900' },
  stockValues: { borderTopColor: Colors.border, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingTop: 10 },
  valueLabel: { color: Colors.textMuted, fontSize: 10, fontWeight: '700' },
  value: { color: Colors.text, fontSize: 14, fontWeight: '800', marginTop: 3 },
  rowActions: { borderTopColor: Colors.border, borderTopWidth: 1, flexDirection: 'row', gap: 18, paddingTop: 9 },
  action: { color: Colors.primary, fontSize: 12, fontWeight: '800' },
  modalBackdrop: { backgroundColor: '#00000066', flex: 1, justifyContent: 'flex-end' },
  modal: { backgroundColor: Colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, gap: 12, padding: Spacing.md, paddingBottom: 28 },
  modalTitle: { color: Colors.text, fontSize: 20, fontWeight: '800' },
  twoColumns: { flexDirection: 'row', gap: 10 },
  column: { flex: 1 },
  modalActions: { flexDirection: 'row', gap: 10 },
});
