import { useTheme } from '@/lib/theme';
import { CATEGORY_ICON, Landmark, categoryLabel, fetchMyLandmarks } from '@/lib/places';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { goBackOr } from '@/lib/nav';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const STATUS_COLOR = (status: string, theme: any) => {
  if (status === 'approved') return theme.green;
  if (status === 'rejected') return theme.red;
  return theme.amber;
};

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

export default function MyPlacesScreen() {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const router = useRouter();
  const [items, setItems] = useState<Landmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const data = await fetchMyLandmarks();
    setItems(data);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const renderItem = ({ item }: { item: Landmark }) => {
    const statusColor = STATUS_COLOR(item.status, theme);
    const statusText = STATUS_LABEL[item.status] ?? item.status;
    return (
      <View style={styles.card}>
        <Text style={styles.icon}>{CATEGORY_ICON[item.category] ?? '📍'}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
          <Text style={styles.sub}>{categoryLabel(item.category)}</Text>
          {item.status === 'rejected' && item.rejection_reason ? (
            <Text style={styles.reject} numberOfLines={3}>Reason: {item.rejection_reason}</Text>
          ) : null}
        </View>
        <View style={[styles.badge, { backgroundColor: statusColor + '22' }]}>
          <Text style={[styles.badgeText, { color: statusColor }]}>{statusText}</Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBackOr(router, '/')} style={styles.headerBtn}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My places</Text>
        <TouchableOpacity onPress={() => router.push('/places/add')} style={styles.headerBtn}>
          <Feather name="plus" size={22} color={theme.text} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.green} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(l) => l.id}
          renderItem={renderItem}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.green} />}
          contentContainerStyle={items.length === 0 ? styles.emptyWrap : { paddingVertical: 8 }}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Feather name="map-pin" size={40} color={theme.textMuted} />
              <Text style={styles.emptyTitle}>No places submitted yet</Text>
              <Text style={styles.emptySubtitle}>
                Add markets, schools, junctions and other spots so our team can review them.
              </Text>
              <TouchableOpacity style={styles.addBtn} onPress={() => router.push('/places/add')}>
                <Text style={styles.addBtnText}>Add a place</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: c.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 8,
      paddingVertical: 12,
      borderBottomWidth: 0.5,
      borderBottomColor: c.border,
      backgroundColor: c.background,
    },
    headerBtn: { minWidth: 48, height: 40, justifyContent: 'center', alignItems: 'center' },
    headerTitle: { fontSize: 18, fontWeight: '700', color: c.text },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 14,
      backgroundColor: c.card,
      borderBottomWidth: 0.5,
      borderBottomColor: c.border,
      gap: 10,
    },
    icon: { fontSize: 22 },
    name: { fontSize: 15, fontWeight: '700', color: c.text },
    sub: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
    reject: { fontSize: 12, color: c.red, marginTop: 4 },
    badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
    badgeText: { fontSize: 11, fontWeight: '700' },
    emptyWrap: { flexGrow: 1, justifyContent: 'center' },
    emptyState: { alignItems: 'center', paddingHorizontal: 32, gap: 10 },
    emptyTitle: { fontSize: 16, fontWeight: '700', color: c.text, marginTop: 8 },
    emptySubtitle: { fontSize: 13, color: c.textSecondary, textAlign: 'center' },
    addBtn: { backgroundColor: c.green, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, marginTop: 10 },
    addBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  });
}
