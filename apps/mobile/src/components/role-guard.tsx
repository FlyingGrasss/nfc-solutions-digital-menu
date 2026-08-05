import { Redirect } from 'expo-router';
import { ActivityIndicator, Text, View } from 'react-native';
import type { ReactNode } from 'react';
import { Colors } from '@/constants/theme';
import type { StaffRole } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';

export function homeForRole(role: StaffRole) {
  if (role === 'mutfak' || role === 'bar') return '/kitchen' as const;
  if (role === 'admin') return '/dashboard' as const;
  return '/orders' as const;
}

export function RoleGuard({ roles, children }: { roles: readonly StaffRole[]; children: ReactNode }) {
  const { loading, session } = useAuth();
  if (loading) return <View style={{ alignItems: 'center', backgroundColor: Colors.background, flex: 1, justifyContent: 'center' }}><ActivityIndicator color={Colors.primary} /></View>;
  if (!session) return <Redirect href="/login" />;
  if (!roles.includes(session.user.role)) return <Redirect href={homeForRole(session.user.role)} />;
  return children;
}

export function AuthenticatedScreen({ children }: { children: ReactNode }) {
  const { loading, session } = useAuth();
  if (loading) return <View style={{ alignItems: 'center', backgroundColor: Colors.background, flex: 1, justifyContent: 'center' }}><ActivityIndicator color={Colors.primary} /><Text style={{ color: Colors.textMuted, marginTop: 8 }}>Oturum kontrol ediliyor...</Text></View>;
  if (!session) return <Redirect href="/login" />;
  return children;
}
