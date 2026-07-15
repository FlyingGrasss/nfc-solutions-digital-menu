import { Tabs } from 'expo-router';
import { Colors } from '@/constants/theme';

export default function AdminTabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: Colors.primary, tabBarInactiveTintColor: Colors.textMuted, tabBarStyle: { backgroundColor: Colors.surface, borderTopColor: Colors.border, height: 72, paddingBottom: 10, paddingTop: 8 }, tabBarLabelStyle: { fontSize: 10, fontWeight: '700' } }}>
      <Tabs.Screen name="dashboard" options={{ title: 'Özet', tabBarLabel: 'Özet' }} />
      <Tabs.Screen name="orders" options={{ title: 'Siparişler', tabBarLabel: 'Siparişler' }} />
      <Tabs.Screen name="kitchen" options={{ title: 'Mutfak', tabBarLabel: 'Mutfak' }} />
      <Tabs.Screen name="stock" options={{ title: 'Stok', tabBarLabel: 'Stok' }} />
      <Tabs.Screen name="expenses" options={{ title: 'Harcamalar', tabBarLabel: 'Harcamalar' }} />
      <Tabs.Screen name="settings" options={{ title: 'Ayarlar', tabBarLabel: 'Ayarlar' }} />
      <Tabs.Screen name="reports" options={{ title: 'Adisyon', href: null }} />
      <Tabs.Screen name="staff" options={{ title: 'Personel', href: null }} />
    </Tabs>
  );
}
