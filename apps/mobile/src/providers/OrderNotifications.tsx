import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { fetchOrders, registerPushToken } from '@/lib/api';
import { useAuth } from './AuthProvider';

export function OrderNotifications() {
  const { session } = useAuth();
  const station = session?.user.role === 'mutfak' ? 'kitchen' : session?.user.role === 'bar' ? 'bar' : undefined;
  const previous = useRef<Map<string, string> | null>(null);
  const ready = useRef(false);
  const query = useQuery({
    queryKey: ['mobile-orders', session?.user.restaurantSlug, station],
    enabled: Boolean(session),
    queryFn: () => fetchOrders(session!.token, session!.user.restaurantSlug, { station }),
    refetchInterval: 15000,
    staleTime: 0,
  });

  useEffect(() => {
    previous.current = null;
    ready.current = false;
    if (!session || Platform.OS === 'web' || !Device.isDevice) return;
    let cancelled = false;
    void (async () => {
      const permission = await Notifications.getPermissionsAsync();
      const result = permission.status === 'granted' ? permission : await Notifications.requestPermissionsAsync();
      if (cancelled || result.status !== 'granted') return;
      Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
      await Notifications.setNotificationChannelAsync('orders', { name: 'Siparişler', importance: Notifications.AndroidImportance.HIGH });
      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      const pushToken = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
      if (pushToken) await registerPushToken(session.token, session.user.restaurantSlug, pushToken);
      ready.current = true;
    })();
    return () => { cancelled = true; };
  }, [session]);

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
