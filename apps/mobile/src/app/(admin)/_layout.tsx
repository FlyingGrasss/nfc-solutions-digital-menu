import { Tabs } from 'expo-router';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { AuthenticatedScreen } from '@/components/role-guard';

export default function AdminTabsLayout() {
  const { session } = useAuth();
  const role = session?.user.role;
  const isOperations = role === 'admin' || role === 'garson' || role === 'kasiyer';
  const isStation = role === 'admin' || role === 'mutfak' || role === 'bar';
  const hasStock = role === 'admin' || role === 'mutfak' || role === 'garson' || role === 'kasiyer';
  const canExpense = role === 'admin' || role === 'kasiyer';
  return <AuthenticatedScreen><Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: Colors.primary, tabBarInactiveTintColor: Colors.textMuted, tabBarStyle: { backgroundColor: Colors.surface, borderTopColor: Colors.border, borderTopWidth: 1, height: 66, paddingBottom: 8, paddingTop: 6 }, tabBarLabelStyle: { fontSize: 10, fontWeight: '800' }, tabBarItemStyle: { paddingHorizontal: 2 } }}>
    <Tabs.Screen name="dashboard" options={{ title: 'Özet', tabBarLabel: 'Özet' }} />
    <Tabs.Screen name="orders" options={{ title: 'Siparişler', tabBarLabel: 'Siparişler', href: isOperations ? '/orders' : null }} />
    <Tabs.Screen name="kitchen" options={{ title: role === 'bar' ? 'Bar' : 'Mutfak', tabBarLabel: role === 'bar' ? 'Bar' : 'Mutfak', href: isStation ? '/kitchen' : null }} />
    <Tabs.Screen name="stock" options={{ title: 'Stok', tabBarLabel: 'Stok', href: hasStock ? '/stock' : null }} />
    <Tabs.Screen name="expenses" options={{ title: 'Harcamalar', tabBarLabel: 'Harcamalar', href: canExpense ? '/expenses' : null }} />
    <Tabs.Screen name="settings" options={{ title: 'Ayarlar', tabBarLabel: 'Ayarlar', href: role === 'admin' ? '/settings' : null }} />
    <Tabs.Screen name="reports" options={{ title: 'Adisyon', href: isOperations ? null : null }} />
    <Tabs.Screen name="staff" options={{ title: 'Personel', href: null }} />
    <Tabs.Screen name="products" options={{ title: 'Ürünler', href: null }} />
  </Tabs></AuthenticatedScreen>;
}
