import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen, Card, EmptyState, ErrorBanner, Field, LoadingRow, PrimaryButton, ScreenHeader } from '@/components/mobile-ui';
import { ApiError, deleteProduct, fetchProducts, saveProduct, updateProductAvailability, uploadMenuImage } from '@/lib/api';
import type { Product, Station } from '@/lib/types';
import { Colors, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

type Draft = { id?: string; name: string; category: string; description: string; price: string; image: string; station: Station };
const emptyDraft: Draft = { name: '', category: 'Genel', description: '', price: '0', image: '', station: null };

export default function ProductsScreen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [search, setSearch] = useState('');
  const key = ['mobile-products', session?.user.restaurantSlug];
  const query = useQuery({ queryKey: key, enabled: Boolean(session), queryFn: () => fetchProducts(session!.token, session!.user.restaurantSlug) });
  const saveMutation = useMutation({
    mutationFn: (value: Product) => saveProduct(session!.token, session!.user.restaurantSlug, value),
    onSuccess: () => { setDraft(null); void queryClient.invalidateQueries({ queryKey: key }); },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProduct(session!.token, session!.user.restaurantSlug, id),
    onSuccess: () => { setDeleteTarget(null); void queryClient.invalidateQueries({ queryKey: key }); },
  });
  const availabilityMutation = useMutation({
    mutationFn: ({ product, disabled }: { product: Product; disabled: boolean }) => updateProductAvailability(session!.token, session!.user.restaurantSlug, { product_key: productKey(product.name), disabled, disabled_mode: disabled ? 'today' : null }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: key }); },
  });
  if (!session) return <Redirect href="/login" />;
  if (session.user.role !== 'admin') return <Redirect href="/dashboard" />;
  const products = (query.data?.products ?? []).filter((product) => product.name.toLocaleLowerCase('tr-TR').includes(search.toLocaleLowerCase('tr-TR')));
  const open = (product?: Product) => setDraft(product ? { id: product.id, name: product.name, category: product.category, description: product.description, price: String(product.price), image: product.image, station: product.station } : { ...emptyDraft });
  const save = () => {
    if (!draft?.name.trim() || !draft.category.trim() || !draft.image.trim()) return;
    const value: Product = { id: draft.id ?? `product:${draft.name.trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, '-')}`, name: draft.name.trim(), category: draft.category.trim(), description: draft.description.trim(), price: Number(draft.price.replace(',', '.')) || 0, image: draft.image.trim(), station: draft.station, nutrition: { calories: 0, protein: 0, fat: 0, carbohydrates: 0, fiber: 0 }, options: undefined, stockState: null, availability: null };
    if (value.price >= 0) saveMutation.mutate(value);
  };
  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    try {
      const uploaded = await uploadMenuImage(session.token, session.user.restaurantSlug, { uri: asset.uri, name: `menu-${Date.now()}.jpg`, type: asset.mimeType ?? 'image/jpeg' });
      setDraft((current) => current ? { ...current, image: uploaded.url } : current);
    } catch {
      // The mutation error is shown on the next save; keep the existing image intact.
    }
  };
  return <AppScreen refreshing={query.isFetching && Boolean(query.data)}><ScreenHeader eyebrow="Menü" title="Ürünler" subtitle="Ürün bilgilerini, istasyonları ve günlük bulunurluğu yönetin." right={<PrimaryButton label="+ Ürün" onPress={() => open()} />} />
    <Field label="Ürün ara" value={search} onChangeText={setSearch} placeholder="Sushi, içecek..." />
    {query.isPending ? <LoadingRow /> : null}
    {query.error || saveMutation.error || deleteMutation.error || availabilityMutation.error ? <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Ürün işlemi kaydedilemedi.'} /> : null}
    {products.map((product) => <Card key={product.id} style={styles.product}><View style={styles.productCopy}><Text style={styles.name}>{product.name}</Text><Text style={styles.meta}>{product.category} · {product.station === 'bar' ? 'Bar' : product.station === 'kitchen' ? 'Mutfak' : 'Genel'} · {product.price.toLocaleString('tr-TR')} TL</Text><Text style={styles.meta}>{product.availability?.disabled ? 'Bugün kapalı' : 'Menüde açık'}</Text></View><View style={styles.actions}><Pressable onPress={() => open(product)}><Text style={styles.action}>Düzenle</Text></Pressable><Pressable onPress={() => availabilityMutation.mutate({ product, disabled: !product.availability?.disabled })}><Text style={styles.action}>{product.availability?.disabled ? 'Aç' : 'Kapat'}</Text></Pressable><Pressable onPress={() => setDeleteTarget(product)}><Text style={[styles.action, { color: Colors.danger }]}>Sil</Text></Pressable></View></Card>)}
    {!query.isPending && products.length === 0 ? <EmptyState label="Ürün bulunamadı." /> : null}
    <Modal visible={Boolean(draft)} transparent animationType="slide" onRequestClose={() => setDraft(null)}><View style={styles.backdrop}><View style={styles.modal}><Text style={styles.title}>{draft?.id ? 'Ürünü düzenle' : 'Ürün ekle'}</Text><Field label="Ürün adı" value={draft?.name ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, name: value } : current)} placeholder="California roll" /><Field label="Kategori" value={draft?.category ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, category: value } : current)} placeholder="Sushi" /><Field label="Açıklama" value={draft?.description ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, description: value } : current)} multiline placeholder="İçerik bilgisi" /><Field label="Fiyat" value={draft?.price ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, price: value } : current)} keyboardType="decimal-pad" /><View style={styles.chips}>{([['kitchen', 'Mutfak'], ['bar', 'Bar'], [null, 'Genel']] as [Station, string][]).map(([value, label]) => <Pressable key={label} onPress={() => setDraft((current) => current ? { ...current, station: value } : current)} style={[styles.chip, draft?.station === value && styles.activeChip]}><Text style={[styles.chipText, draft?.station === value && styles.activeText]}>{label}</Text></Pressable>)}</View><Field label="Görsel URL" value={draft?.image ?? ''} onChangeText={(value) => setDraft((current) => current ? { ...current, image: value } : current)} placeholder="https://..." /><PrimaryButton label="Galeriden görsel seç" secondary onPress={() => { void pickImage(); }} /><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setDraft(null)} /><PrimaryButton label="Kaydet" onPress={save} disabled={saveMutation.isPending} /></View></View></View></Modal>
    <Modal visible={Boolean(deleteTarget)} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}><View style={styles.backdrop}><View style={styles.modal}><Text style={styles.title}>Ürün silinsin mi?</Text><Text style={styles.meta}>{deleteTarget?.name} ürünü kalıcı olarak silinir.</Text><View style={styles.modalActions}><PrimaryButton label="Vazgeç" secondary onPress={() => setDeleteTarget(null)} /><PrimaryButton label="Sil" onPress={() => { if (deleteTarget) deleteMutation.mutate(deleteTarget.id); }} /></View></View></View></Modal>
  </AppScreen>;
}

function productKey(value: string) {
  return value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ıİ]/g, 'i').replace(/[ğĞ]/g, 'g').replace(/[üÜ]/g, 'u').replace(/[şŞ]/g, 's').replace(/[öÖ]/g, 'o').replace(/[çÇ]/g, 'c').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const styles = StyleSheet.create({ product: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, justifyContent: 'space-between' }, productCopy: { flex: 1, gap: 4 }, name: { color: Colors.text, fontSize: 16, fontWeight: '900' }, meta: { color: Colors.textMuted, fontSize: 12 }, actions: { alignItems: 'flex-end', gap: 10 }, action: { color: Colors.primary, fontSize: 12, fontWeight: '900' }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, chip: { backgroundColor: Colors.surfaceMuted, borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8 }, activeChip: { backgroundColor: Colors.primary }, chipText: { color: Colors.text, fontSize: 12, fontWeight: '800' }, activeText: { color: '#fff' }, backdrop: { alignItems: 'center', backgroundColor: '#00000066', flex: 1, justifyContent: 'flex-end' }, modal: { backgroundColor: Colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, gap: Spacing.md, padding: Spacing.md, paddingBottom: 28, width: '100%' }, title: { color: Colors.text, fontSize: 20, fontWeight: '900' }, modalActions: { flexDirection: 'row', gap: 10 },
});
