import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen, Card, EmptyState, ErrorBanner, Field, LoadingRow, PrimaryButton, ScreenHeader } from '@/components/mobile-ui';
import { ApiError, createExpense, createExpenseCategory, createExpensesBatch, currency, deleteExpense, fetchExpenseCategories, fetchExpenses, parseExpense, shortDate, updateExpense, type ParsedExpenseDraft } from '@/lib/api';
import type { Expense, ExpensePaymentType } from '@/lib/types';
import { Colors, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

type Range = 'today' | 'week' | 'month' | 'all';
type Draft = { id?: string; date: string; category: string; description: string; amount: string; payment_type: ExpensePaymentType };
const paymentTypes: { value: ExpensePaymentType; label: string }[] = [{ value: 'cash', label: 'Nakit' }, { value: 'card', label: 'Kart' }, { value: 'transfer', label: 'Havale' }, { value: 'other', label: 'Diğer' }];
const rangeLabels: Record<Range, string> = { today: 'Bugün', week: 'Bu hafta', month: 'Bu ay', all: 'Tümü' };

function isoDate() { return new Date().toISOString().slice(0, 10); }
function rangeBounds(range: Range) {
  if (range === 'all') return {};
  const now = new Date();
  const start = new Date(now);
  if (range === 'today') start.setHours(0, 0, 0, 0);
  if (range === 'week') { const day = (start.getDay() + 6) % 7; start.setDate(start.getDate() - day); start.setHours(0, 0, 0, 0); }
  if (range === 'month') { start.setDate(1); start.setHours(0, 0, 0, 0); }
  return { startIso: start.toISOString(), endIso: now.toISOString() };
}

export default function ExpensesScreen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [range, setRange] = useState<Range>('month');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [categoryName, setCategoryName] = useState('');
  const [categoryModal, setCategoryModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleted, setDeleted] = useState<Expense | null>(null);
  const [scanModal, setScanModal] = useState(false);
  const [scanText, setScanText] = useState('');
  const [parsed, setParsed] = useState<ParsedExpenseDraft | null>(null);
  const [scanError, setScanError] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const queryKey = ['mobile-expenses', session?.user.restaurantSlug, range];
  const categoryKey = ['mobile-expense-categories', session?.user.restaurantSlug];
  const query = useQuery({ queryKey, enabled: Boolean(session), refetchInterval: 30000, queryFn: () => fetchExpenses(session!.token, session!.user.restaurantSlug, rangeBounds(range)) });
  const categoryQuery = useQuery({ queryKey: categoryKey, enabled: Boolean(session), queryFn: () => fetchExpenseCategories(session!.token, session!.user.restaurantSlug) });
  const addMutation = useMutation({
    mutationFn: (data: { date: string; category: string; description: string; amount: number; payment_type: ExpensePaymentType }) => createExpense(session!.token, session!.user.restaurantSlug, data),
    onMutate: async (data) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ expenses: Expense[] }>(queryKey);
      const optimistic: Expense = { id: `optimistic:expense:${Date.now()}`, day_date: data.date, category: data.category, description: data.description, amount: data.amount, payment_type: data.payment_type, staff_name: session?.user.name, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => ({ expenses: [optimistic, ...(current?.expenses ?? [])] }));
      return { previous, optimisticId: optimistic.id };
    },
    onSuccess: (result, _data, context) => queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => current ? { expenses: current.expenses.map((expense) => expense.id === context?.optimisticId ? result.expense : expense) } : current),
    onError: (_error, _data, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });
  const editMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { category: string; description: string; amount: number; payment_type: ExpensePaymentType } }) => updateExpense(session!.token, session!.user.restaurantSlug, id, data),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ expenses: Expense[] }>(queryKey);
      queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => current ? { expenses: current.expenses.map((expense) => expense.id === id ? { ...expense, ...data, updated_at: new Date().toISOString() } : expense) } : current);
      return { previous };
    },
    onSuccess: (result) => queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => current ? { expenses: current.expenses.map((expense) => expense.id === result.expense.id ? result.expense : expense) } : current),
    onError: (_error, _data, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteExpense(session!.token, session!.user.restaurantSlug, id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ expenses: Expense[] }>(queryKey);
      const target = previous?.expenses.find((expense) => expense.id === id) ?? null;
      queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => current ? { expenses: current.expenses.filter((expense) => expense.id !== id) } : current);
      if (target) setDeleted(target);
      return { previous };
    },
    onError: (_error, _id, context) => { if (context?.previous) queryClient.setQueryData(queryKey, context.previous); setDeleted(null); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey, refetchType: 'none' }); },
  });
  const categoryMutation = useMutation({
    mutationFn: (name: string) => createExpenseCategory(session!.token, session!.user.restaurantSlug, name),
    onSuccess: ({ category }) => { queryClient.setQueryData<{ categories: typeof category[] }>(categoryKey, (current) => ({ categories: [...(current?.categories ?? []), category] })); setCategoryModal(false); setCategoryName(''); },
  });
  if (!session) return <Redirect href="/login" />;
  if (!['admin', 'kasiyer'].includes(session.user.role)) return <Redirect href="/dashboard" />;
  const expenses = query.data?.expenses ?? [];
  const categories = categoryQuery.data?.categories ?? [];
  const total = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  const emptyDraft = (): Draft => ({ date: isoDate(), category: categories[0]?.name ?? 'Genel', description: '', amount: '', payment_type: 'cash' });
  const openNew = () => setDraft(emptyDraft());
  const openEdit = (expense: Expense) => setDraft({ id: expense.id, date: expense.day_date, category: expense.category, description: expense.description, amount: String(expense.amount), payment_type: expense.payment_type });
  const save = () => {
    if (!draft) return;
    const amount = Number(draft.amount.replace(',', '.'));
    if (!draft.description.trim() || !draft.category.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const data = { category: draft.category.trim(), description: draft.description.trim(), amount, payment_type: draft.payment_type };
    if (draft.id) editMutation.mutate({ id: draft.id, data });
    else addMutation.mutate({ date: draft.date, ...data });
    setDraft(null);
  };
  const undo = () => {
    if (!deleted) return;
    const target = deleted;
    setDeleted(null);
    const optimisticId = `optimistic:expense:restore:${Date.now()}`;
    queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => ({ expenses: [{ ...target, id: optimisticId }, ...(current?.expenses ?? [])] }));
    createExpense(session.token, session.user.restaurantSlug, { date: target.day_date, category: target.category, description: target.description, amount: target.amount, payment_type: target.payment_type }).then(({ expense }) => queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => current ? { expenses: current.expenses.map((row) => row.id === optimisticId ? expense : row) } : current)).catch(() => queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => current ? { expenses: current.expenses.filter((row) => row.id !== optimisticId) } : current));
  };
  const parseReceipt = async (camera: boolean) => {
    setScanError('');
    const picked = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85 });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    setScanBusy(true);
    try {
      const result = await parseExpense(session.token, session.user.restaurantSlug, { file: { uri: asset.uri, name: asset.fileName ?? `fis-${Date.now()}.jpg`, type: asset.mimeType ?? 'image/jpeg' } });
      setParsed(result.draft);
    } catch (error) { setScanError(error instanceof ApiError ? error.message : 'Fiş okunamadı.'); }
    finally { setScanBusy(false); }
  };
  const parsePastedText = async () => {
    if (!scanText.trim()) return;
    setScanBusy(true);
    setScanError('');
    try { const result = await parseExpense(session.token, session.user.restaurantSlug, { text: scanText }); setParsed(result.draft); }
    catch (error) { setScanError(error instanceof ApiError ? error.message : 'Fiş metni okunamadı.'); }
    finally { setScanBusy(false); }
  };
  const addParsed = () => {
    if (!parsed) return;
    const rows = parsed.items.filter((item) => item.description && item.amount > 0).map((item) => ({ date: parsed.date || isoDate(), category: item.category || 'Genel', description: `${parsed.vendor ? `${parsed.vendor} · ` : ''}${item.description}${item.note ? ` · ${item.note}` : ''}`, amount: item.amount, payment_type: 'cash' as const }));
    if (!rows.length) return;
    const optimistic = rows.map((row, index) => ({ ...row, id: `optimistic:parsed:${Date.now()}:${index}`, day_date: row.date, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), staff_name: session.user.name }));
    const previous = queryClient.getQueryData<{ expenses: Expense[] }>(queryKey);
    queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => ({ expenses: [...optimistic, ...(current?.expenses ?? [])] }));
    setParsed(null);
    setScanModal(false);
    void createExpensesBatch(session.token, session.user.restaurantSlug, rows).then(({ expenses: saved }) => queryClient.setQueryData<{ expenses: Expense[] }>(queryKey, (current) => current ? { expenses: current.expenses.filter((row) => !row.id.startsWith('optimistic:parsed:')).concat(saved) } : { expenses: saved })).catch(() => { if (previous) queryClient.setQueryData(queryKey, previous); });
  };

  return <AppScreen refreshing={(query.isFetching || categoryQuery.isFetching) && Boolean(query.data)}>
    <ScreenHeader eyebrow="Finans" title="Harcamalar" subtitle="Giderleri dönem, kategori ve personel bilgisiyle yönetin." right={<View style={styles.headerActions}><Pressable onPress={() => setScanModal(true)} style={styles.secondaryButton}><Text style={styles.secondaryText}>Fiş</Text></Pressable><Pressable onPress={() => setCategoryModal(true)} style={styles.secondaryButton}><Text style={styles.secondaryText}>Kategori</Text></Pressable><Pressable onPress={openNew} style={styles.addButton}><Text style={styles.addText}>+ Ekle</Text></Pressable></View>} />
    <View style={styles.rangeRow}>{(Object.keys(rangeLabels) as Range[]).map((value) => <Pressable key={value} onPress={() => setRange(value)} style={[styles.rangeChip, range === value && styles.rangeActive]}><Text style={[styles.rangeText, range === value && styles.rangeTextActive]}>{rangeLabels[value]}</Text></Pressable>)}</View>
    {query.isPending ? <LoadingRow /> : null}
    {query.error || categoryQuery.error ? <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Harcamalar alınamadı.'} /> : null}
    {addMutation.error || editMutation.error || deleteMutation.error || categoryMutation.error ? <ErrorBanner message="Harcama işlemi kaydedilemedi." /> : null}
    <Card style={styles.totalCard}><Text style={styles.totalLabel}>{rangeLabels[range]} toplamı</Text><Text style={styles.totalValue}>{currency(total)}</Text><Text style={styles.totalMeta}>{expenses.length} kayıt · {categories.length} kategori</Text></Card>
    {expenses.map((expense) => <Card key={expense.id} style={styles.expenseRow}><View style={styles.copy}><Text style={styles.description}>{expense.description || 'Harcama'}</Text><Text style={styles.meta}>{expense.category} · {shortDate(expense.created_at)}{expense.staff_name ? ` · ${expense.staff_name}` : ''}</Text></View><View style={styles.right}><Text style={styles.amount}>{currency(expense.amount)}</Text><View style={styles.rowActions}><Pressable onPress={() => openEdit(expense)}><Text style={styles.action}>Düzenle</Text></Pressable><Pressable onPress={() => setDeleteTarget(expense)}><Text style={[styles.action, { color: Colors.danger }]}>Sil</Text></Pressable></View></View></Card>)}
    {!query.isPending && expenses.length === 0 ? <EmptyState label="Bu dönemde harcama yok." /> : null}
    {deleted ? <View style={styles.undo}><Text style={styles.undoText}>Harcama silindi.</Text><Pressable onPress={undo}><Text style={styles.undoButton}>Geri al</Text></Pressable></View> : null}
    <Modal visible={Boolean(draft)} transparent animationType="slide" onRequestClose={() => setDraft(null)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>{draft?.id ? 'Harcamayı düzenle' : 'Harcama ekle'}</Text><Field label="Açıklama / not" value={draft?.description ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, description: value } : current)} placeholder="Personel yemeği" /><View style={styles.twoColumns}><View style={styles.column}><Field label="Kategori" value={draft?.category ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, category: value } : current)} placeholder="Gıda" /></View><View style={styles.column}><Field label="Tutar" value={draft?.amount ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, amount: value } : current)} keyboardType="decimal-pad" /></View></View><View style={styles.rangeRow}>{paymentTypes.map((type) => <Pressable key={type.value} onPress={() => setDraft((current) => current ? { ...current, payment_type: type.value } : current)} style={[styles.rangeChip, draft?.payment_type === type.value && styles.rangeActive]}><Text style={[styles.rangeText, draft?.payment_type === type.value && styles.rangeTextActive]}>{type.label}</Text></Pressable>)}</View><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setDraft(null)} /><PrimaryButton label="Kaydet" onPress={save} /></View></View></View></Modal>
    <Modal visible={categoryModal} transparent animationType="slide" onRequestClose={() => setCategoryModal(false)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Harcama kategorisi oluştur</Text><Field label="Kategori adı" value={categoryName} onChangeText={setCategoryName} placeholder="Gıda, Temizlik, Kira" /><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setCategoryModal(false)} /><PrimaryButton label="Oluştur" onPress={() => { if (categoryName.trim()) categoryMutation.mutate(categoryName.trim()); }} /></View></View></View></Modal>
    <Modal visible={Boolean(deleteTarget)} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}><View style={styles.confirmBackdrop}><View style={styles.confirm}><Text style={styles.modalTitle}>Harcamayı sil?</Text><Text style={styles.meta}>{deleteTarget?.description} kaydı silinecek.</Text><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setDeleteTarget(null)} /><PrimaryButton label="Sil" onPress={() => { if (deleteTarget) deleteMutation.mutate(deleteTarget.id); setDeleteTarget(null); }} /></View></View></View></Modal>
    <Modal visible={scanModal} transparent animationType="slide" onRequestClose={() => setScanModal(false)}><View style={styles.modalBackdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Fişten harcama oku</Text><Text style={styles.meta}>Fotoğraf çekin, galeriden seçin veya fiş metnini yapıştırın. Bir fişteki birden fazla satır ayrı harcama olarak hazırlanır.</Text><View style={styles.actionRow}><PrimaryButton label="Kamera" onPress={() => { void parseReceipt(true); }} /><PrimaryButton label="Galeriden" secondary onPress={() => { void parseReceipt(false); }} /></View><Field label="Fiş metni" value={scanText} onChangeText={setScanText} multiline placeholder="Tarih, ürün, tutar..." /><PrimaryButton label={scanBusy ? 'Okunuyor...' : 'Metni AI ile oku'} onPress={() => { void parsePastedText(); }} disabled={scanBusy} />{scanError ? <ErrorBanner message={scanError} /> : null}{parsed ? <View style={styles.parsed}><Text style={styles.sectionTitle}>{parsed.vendor || 'Fiş sonucu'} · {parsed.items.length} satır</Text>{parsed.items.map((item, index) => <View key={`${item.description}-${index}`} style={styles.parsedRow}><Text style={styles.itemText}>{item.description}</Text><Text style={styles.amount}>{currency(item.amount)}</Text></View>)}<View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setParsed(null)} /><PrimaryButton label="Harcamaları ekle" onPress={addParsed} /></View></View> : null}<PrimaryButton label="Kapat" secondary onPress={() => setScanModal(false)} /></View></View></Modal>
  </AppScreen>;
}

const styles = StyleSheet.create({
  headerActions: { alignItems: 'flex-end', flexDirection: 'row', gap: 6 },
  addButton: { backgroundColor: Colors.primary, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
  addText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  secondaryButton: { backgroundColor: Colors.surface, borderColor: Colors.border, borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 9 },
  secondaryText: { color: Colors.text, fontSize: 12, fontWeight: '800' },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  rangeChip: { backgroundColor: Colors.surface, borderColor: Colors.border, borderRadius: 8, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 8 },
  rangeActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  rangeText: { color: Colors.text, fontSize: 11, fontWeight: '800' },
  rangeTextActive: { color: '#fff' },
  totalCard: { backgroundColor: Colors.surfaceMuted, borderLeftColor: Colors.primary, borderLeftWidth: 4, gap: 4 },
  totalLabel: { color: Colors.textMuted, fontSize: 12, fontWeight: '800' },
  totalValue: { color: Colors.primary, fontSize: 30, fontWeight: '900' },
  totalMeta: { color: Colors.textMuted, fontSize: 12 },
  expenseRow: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  copy: { flex: 1, gap: 4 },
  description: { color: Colors.text, fontSize: 15, fontWeight: '800' },
  meta: { color: Colors.textMuted, fontSize: 11 },
  right: { alignItems: 'flex-end', gap: 5 },
  amount: { color: Colors.danger, fontSize: 15, fontWeight: '900' },
  rowActions: { flexDirection: 'row', gap: 10 },
  action: { color: Colors.primary, fontSize: 11, fontWeight: '800' },
  undo: { alignItems: 'center', backgroundColor: Colors.text, borderRadius: 12, bottom: 16, flexDirection: 'row', justifyContent: 'space-between', left: Spacing.md, paddingHorizontal: 13, paddingVertical: 11, position: 'absolute', right: Spacing.md },
  undoText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  undoButton: { color: '#fff', fontSize: 12, fontWeight: '900' },
  modalBackdrop: { backgroundColor: '#00000066', flex: 1, justifyContent: 'flex-end' },
  confirmBackdrop: { alignItems: 'center', backgroundColor: '#00000066', flex: 1, justifyContent: 'center', padding: Spacing.md },
  modal: { backgroundColor: Colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, gap: Spacing.md, padding: Spacing.md, paddingBottom: 28 },
  confirm: { backgroundColor: Colors.surface, borderRadius: 12, gap: Spacing.md, padding: Spacing.md, width: '100%' },
  modalTitle: { color: Colors.text, fontSize: 20, fontWeight: '900' },
  sectionTitle: { color: Colors.text, fontSize: 15, fontWeight: '900' },
  twoColumns: { flexDirection: 'row', gap: 10 },
  column: { flex: 1 },
  modalActions: { flexDirection: 'row', gap: 10 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  parsed: { backgroundColor: Colors.surfaceMuted, borderRadius: 10, gap: 7, padding: 10 },
  parsedRow: { alignItems: 'center', borderTopColor: Colors.border, borderTopWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'space-between', paddingTop: 7 },
  itemText: { color: Colors.text, flex: 1, fontSize: 12, fontWeight: '700' },
});
