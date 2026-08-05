import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen, Card, EmptyState, ErrorBanner, Field, LoadingRow, PrimaryButton, ScreenHeader } from '@/components/mobile-ui';
import { ApiError, createStaff, deleteStaff, fetchStaff } from '@/lib/api';
import type { StaffMember, StaffRole } from '@/lib/types';
import { Colors, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

const roles: { value: StaffRole; label: string }[] = [{ value: 'admin', label: 'Admin' }, { value: 'garson', label: 'Garson' }, { value: 'kasiyer', label: 'Kasiyer' }, { value: 'mutfak', label: 'Mutfak' }, { value: 'bar', label: 'Bar' }];

export default function StaffScreen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', password: '', role: 'garson' as StaffRole });
  const [deleteTarget, setDeleteTarget] = useState<StaffMember | null>(null);
  const key = ['mobile-staff', session?.user.restaurantSlug];
  const query = useQuery({ queryKey: key, enabled: Boolean(session), queryFn: () => fetchStaff(session!.token, session!.user.restaurantSlug) });
  const addMutation = useMutation({
    mutationFn: () => createStaff(session!.token, session!.user.restaurantSlug, form),
    onMutate: async () => { await queryClient.cancelQueries({ queryKey: key }); const previous = queryClient.getQueryData<{ staff: StaffMember[] }>(key); const optimistic = { id: `optimistic:staff:${Date.now()}`, name: form.name, role: form.role }; queryClient.setQueryData<{ staff: StaffMember[] }>(key, (current) => ({ staff: [...(current?.staff ?? []), optimistic] })); return { previous, optimisticId: optimistic.id }; },
    onSuccess: ({ member }, _data, context) => { queryClient.setQueryData<{ staff: StaffMember[] }>(key, (current) => current ? { staff: current.staff.map((row) => row.id === context?.optimisticId ? member : row) } : current); setForm({ name: '', password: '', role: 'garson' }); },
    onError: (_error, _data, context) => { if (context?.previous) queryClient.setQueryData(key, context.previous); },
  });
  const deleteMutation = useMutation({ mutationFn: (id: string) => deleteStaff(session!.token, session!.user.restaurantSlug, id), onMutate: async (id) => { await queryClient.cancelQueries({ queryKey: key }); const previous = queryClient.getQueryData<{ staff: StaffMember[] }>(key); queryClient.setQueryData<{ staff: StaffMember[] }>(key, (current) => current ? { staff: current.staff.filter((row) => row.id !== id) } : current); return { previous }; }, onError: (_error, _id, context) => { if (context?.previous) queryClient.setQueryData(key, context.previous); } });
  if (!session) return <Redirect href="/login" />;
  if (session.user.role !== 'admin') return <Redirect href="/dashboard" />;
  const staff = query.data?.staff ?? [];
  const canEdit = session.user.role === 'admin';
  const add = () => { if (form.name.trim() && form.password) addMutation.mutate(); };
  return <AppScreen refreshing={query.isFetching && Boolean(query.data)}><ScreenHeader eyebrow="Yönetim" title="Personel" subtitle="Kim hangi işlemi yapıyor, erişim rollerini buradan yönetin." />{query.isPending ? <LoadingRow /> : null}{query.error ? <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Personel alınamadı.'} /> : null}{addMutation.error || deleteMutation.error ? <ErrorBanner message="Personel işlemi kaydedilemedi." /> : null}<Card><Text style={styles.sectionTitle}>Personel ekle</Text>{canEdit ? <><Field label="Ad" value={form.name} onChangeText={(name) => setForm((current) => ({ ...current, name }))} placeholder="Ahmet" /><Field label="Şifre" value={form.password} onChangeText={(password) => setForm((current) => ({ ...current, password }))} placeholder="••••••" /><View style={styles.roles}>{roles.filter((role) => role.value !== 'admin' || session.user.role === 'admin').map((role) => <Pressable key={role.value} onPress={() => setForm((current) => ({ ...current, role: role.value }))} style={[styles.role, form.role === role.value && styles.roleActive]}><Text style={[styles.roleText, form.role === role.value && styles.roleTextActive]}>{role.label}</Text></Pressable>)}</View><PrimaryButton label="Personel ekle" onPress={add} /></> : <Text style={styles.meta}>Personel değişikliği yalnızca admin tarafından yapılabilir.</Text>}</Card>{staff.map((member) => <Card key={member.id} style={styles.row}><View style={styles.copy}><Text style={styles.name}>{member.name}</Text><Text style={styles.meta}>{roles.find((role) => role.value === member.role)?.label ?? member.role}</Text></View>{canEdit && member.role !== 'admin' ? <Pressable onPress={() => setDeleteTarget(member)}><Text style={styles.delete}>Sil</Text></Pressable> : null}</Card>)}{!query.isPending && staff.length === 0 ? <EmptyState label="Personel yok." /> : null}<Modal visible={Boolean(deleteTarget)} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}><View style={styles.backdrop}><View style={styles.modal}><Text style={styles.sectionTitle}>Personeli sil?</Text><Text style={styles.meta}>{deleteTarget?.name} hesabı silinecek.</Text><View style={styles.actions}><PrimaryButton label="Vazgeç" secondary onPress={() => setDeleteTarget(null)} /><PrimaryButton label="Sil" onPress={() => { if (deleteTarget) deleteMutation.mutate(deleteTarget.id); setDeleteTarget(null); }} /></View></View></View></Modal></AppScreen>;
}

const styles = StyleSheet.create({ sectionTitle: { color: Colors.text, fontSize: 17, fontWeight: '900' }, roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, role: { backgroundColor: Colors.surfaceMuted, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 8 }, roleActive: { backgroundColor: Colors.primary }, roleText: { color: Colors.text, fontSize: 11, fontWeight: '800' }, roleTextActive: { color: '#fff' }, row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, copy: { flex: 1, gap: 3 }, name: { color: Colors.text, fontSize: 16, fontWeight: '900' }, meta: { color: Colors.textMuted, fontSize: 12 }, delete: { color: Colors.danger, fontSize: 12, fontWeight: '900' }, backdrop: { alignItems: 'center', backgroundColor: '#00000066', flex: 1, justifyContent: 'center', padding: Spacing.md }, modal: { backgroundColor: Colors.background, borderRadius: 18, gap: Spacing.md, padding: Spacing.md, width: '100%' }, actions: { flexDirection: 'row', gap: 10 } });
