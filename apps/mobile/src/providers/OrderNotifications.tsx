import * as Notifications from 'expo-notifications';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { fetchOrders } from '@/lib/api';
import { useAuth } from './AuthProvider';

export function OrderNotifications() {
  const { session } = useAuth();
  const previous = useRef<Map<string, string> | null>(null);
  const ready = useRef(false);
  const query = useQuery({
    queryKey: ['mobile-orders', session?.user.restaurantSlug],
    enabled: Boolean(session),
    queryFn: () => fetchOrders(session!.token, session!.user.restaurantSlug),
    refetchInterval: 15000,
    staleTime: 0,
  });

  useEffect(() => {
    previous.current = null;
    ready.current = false;
    if (!session || Platform.OS === 'web') return;
    let cancelled = false;
    void (async () => {
      const permission = await Notifications.getPermissionsAsync();
      const result = permission.status === 'granted' ? permission : await Notifications.requestPermissionsAsync();
      if (cancelled || result.status !== 'granted') return;
      Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
      await Notifications.setNotificationChannelAsync('orders', { name: 'Siparişler', importance: Notifications.AndroidImportance.HIGH });
      ready.current = true;
    })();
    return () => { cancelled = true; };
  }, [session?.token]);

  useEffect(() => {
    if (!ready.current || !query.data?.orders) return;
    const current = new Map(query.data.orders.map((order) => [order.id, `${order.status}:${order.updated_at}`]));
    if (!previous.current) { previous.current = current; return; }
    for (const order of query.data.orders) {
      const old = previous.current.get(order.id);
      const changed = old && old !== current.get(order.id);
      const isNew = !old && order.status === 'new';
      if (changed || isNew) {
        void Notifications.scheduleNotificationAsync({ content: { title: isNew ? 'Yeni Sipariş' : 'Sipariş güncellendi', body: `Masa ${order.table_no} · ${order.items.reduce((sum, item) => sum + item.qty, 0)} ürün`, data: { orderId: order.id } }, trigger: null });
      }
    }
    previous.current = current;
  }, [query.data]);
  return null;
}
