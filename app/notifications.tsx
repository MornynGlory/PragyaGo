import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { goBackOr } from '@/lib/nav';
import { GO_CASH_ENABLED } from '@/constants/features';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const TYPE_ICON: Record<string, string> = {
  announcement: '📢',
  alert: '⚠️',
  maintenance: '🔧',
  promotion: '🎁',
  approval: '✅',
  commission: '💰',
  wallet: '👛',
  withdrawal: '🏦',
  support: '🎧',
  landmark: '📍',
};

// Wallet-related routes go to /support while Go Cash is on hold so no tap
// can deep-link into the hidden wallet screens.
const TYPE_ROUTE: Record<string, string> = {
  commission: GO_CASH_ENABLED ? '/driver-screens/wallet' : '/support',
  ...(GO_CASH_ENABLED ? { wallet: '/rider-screens/gocash', withdrawal: '/driver-screens/wallet' } : {}),
  support: '/support',
  landmark: '/places/mine',
};

// Approval routes to one of these depending on the driver's current
// verification_status — resolved at tap time, not baked into the map.
const resolveApprovalRoute = async (): Promise<string> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return '/auth/pending';
    const { data: driver } = await supabase
      .from('drivers')
      .select('verification_status, vehicle_verified, vehicle_verification_status, license_url, insurance_url, roadworthy_url')
      .eq('profile_id', user.id)
      .maybeSingle();
    if (driver?.verification_status === 'approved') {
      if (driver.vehicle_verified) return '/driver/home';
      const docsSubmitted =
        !!driver.license_url ||
        !!driver.insurance_url ||
        !!driver.roadworthy_url ||
        driver.vehicle_verification_status === 'pending';
      return docsSubmitted ? '/auth/vehicle-pending' : '/auth/verify-vehicle';
    }
    if (driver?.verification_status === 'rejected') return '/auth/rejected';
    return '/auth/pending';
  } catch {
    return '/auth/pending';
  }
};

export default function NotificationsScreen() {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [markingAll, setMarkingAll] = useState(false);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const logPollError = (label: string, err: unknown) => {
    const msg = (err && typeof err === 'object' && 'message' in err)
      ? String((err as any).message)
      : String(err ?? '');
    if (/fetch failed|network connection was lost|network request failed|timeout|offline/i.test(msg)) {
      console.warn(`${label} (network, will retry):`, msg);
    } else {
      console.error(label, err);
    }
  };

  const fetchNotifications = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data, error } = await supabase
        .from('user_notifications')
        .select('*, broadcasts(title, message, type, sent_at)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) { logPollError('fetchNotifications', error); return; }
      if (data) setNotifications(data);
    } catch (error) {
      logPollError('fetchNotifications', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let channel: any = null;
    let active = true;

    (async () => {
      await fetchNotifications();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !active) return;
      channel = supabase
        .channel(`user_notifications:${user.id}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${user.id}` },
          () => { fetchNotifications(); },
        )
        .subscribe();
    })();

    return () => {
      active = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchNotifications();
    setRefreshing(false);
  };

  const markAsRead = async (id: string) => {
    await supabase.from('user_notifications').update({ is_read: true }).eq('id', id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
  };

  const handleTap = async (item: any) => {
    if (!item.is_read) await markAsRead(item.id);
    const type = (item.type || item.broadcasts?.type || '').toLowerCase();
    const route = type === 'approval' ? await resolveApprovalRoute() : TYPE_ROUTE[type];
    if (route) router.push(route as any);
  };

  const markAllAsRead = async () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      await supabase
        .from('user_notifications')
        .update({ is_read: true })
        .eq('user_id', user.id)
        .eq('is_read', false);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (error) {
      logPollError('markAllAsRead', error);
    } finally {
      setMarkingAll(false);
    }
  };

  const formatDate = (iso: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBackOr(router, '/')} style={styles.headerBtn} accessibilityRole="button" accessibilityLabel="Go back">
          <Feather name="arrow-left" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={styles.headerBtn} />
      </View>
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.green} />
        </View>
      ) : (
        <ScrollView
          style={styles.list}
          contentContainerStyle={notifications.length === 0 ? styles.emptyContentContainer : styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.green} />}
        >
          {notifications.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>🔔</Text>
              <Text style={styles.emptyText}>No notifications yet</Text>
            </View>
          ) : (
            <>
              {unreadCount > 0 && (
                <TouchableOpacity
                  onPress={markAllAsRead}
                  disabled={markingAll}
                  style={styles.markAllRow}
                  accessibilityRole="button"
                  accessibilityLabel="Mark all notifications as read"
                >
                  {markingAll
                    ? <ActivityIndicator size="small" color={theme.green} />
                    : <Text style={styles.markAllText}>Mark all as read</Text>
                  }
                </TouchableOpacity>
              )}
              {notifications.map((item) => {
                const broadcast = item.broadcasts;
                const title = item.title ?? broadcast?.title ?? 'Notification';
                const message = item.message ?? broadcast?.message ?? '';
                const type = (item.type ?? broadcast?.type ?? 'announcement').toLowerCase();
                const date = broadcast?.sent_at ?? item.created_at;
                const hasRoute = type === 'approval' || !!TYPE_ROUTE[type];
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.card, !item.is_read && styles.cardUnread]}
                    onPress={() => handleTap(item)}
                    activeOpacity={0.7}
                  >
                    {!item.is_read && <View style={styles.unreadDot} />}
                    <Text style={styles.typeIcon}>{TYPE_ICON[type] ?? '📢'}</Text>
                    <View style={styles.cardContent}>
                      <Text style={styles.cardTitle}>{title}</Text>
                      {!!message && <Text style={styles.cardMessage}>{message}</Text>}
                      <Text style={styles.cardDate}>{formatDate(date)}</Text>
                    </View>
                    {hasRoute && (
                      <Feather name="chevron-right" size={18} color={theme.textMuted} style={{ alignSelf: 'center' }} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: c.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: c.border, backgroundColor: c.background },
    headerBtn: { minWidth: 48, height: 40, justifyContent: 'center', alignItems: 'center' },
    headerTitle: { fontSize: 18, fontWeight: '700', color: c.text },
    markAllRow: { alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 4, marginBottom: 4 },
    markAllText: { color: c.green, fontSize: 13, fontWeight: '600' },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    emptyContentContainer: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
    emptyContainer: { justifyContent: 'center', alignItems: 'center', gap: 12, paddingVertical: 80 },
    emptyIcon: { fontSize: 48 },
    emptyText: { fontSize: 16, color: c.textSecondary },
    list: { flex: 1 },
    listContent: { padding: 12, gap: 8 },
    card: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: c.card, borderRadius: 12, padding: 14, position: 'relative' },
    cardUnread: { backgroundColor: c.blueLight },
    unreadDot: { position: 'absolute', top: 14, right: 14, width: 8, height: 8, borderRadius: 4, backgroundColor: c.blue },
    typeIcon: { fontSize: 26, marginRight: 12, marginTop: 2 },
    cardContent: { flex: 1 },
    cardTitle: { fontSize: 15, fontWeight: '700', color: c.text, marginBottom: 4 },
    cardMessage: { fontSize: 13, color: c.textSecondary, lineHeight: 19, marginBottom: 6 },
    cardDate: { fontSize: 11, color: c.textSecondary },
  });
}
