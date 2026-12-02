import { useTheme } from '@/lib/theme';
import {
  SavedPlace,
  deleteSavedPlace,
  fetchSavedPlaces,
  renameSavedPlace,
  saveSavedPlace,
  searchLandmarks,
  Landmark,
  CATEGORY_ICON as PLACE_CATEGORY_ICON,
} from '@/lib/places';
import { Feather } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { goBackOr } from '@/lib/nav';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const GOOGLE_API_KEY =
  (process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || 'AIzaSyCVOaCgGucjGUokQilWaK93ZZgT41h821k') ?? '';

type SearchResult =
  | { kind: 'landmark'; id: string; name: string; category: string; lat: number; lng: number }
  | { kind: 'place'; placeId: string; name: string };

export default function SavedPlacesScreen() {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const router = useRouter();
  const [places, setPlaces] = useState<SavedPlace[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<SavedPlace | null>(null);
  const [editLabel, setEditLabel] = useState('');

  // Add-saved-place flow state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [picked, setPicked] = useState<{ name: string; lat: number; lng: number } | null>(null);
  const [labelChoice, setLabelChoice] = useState<'Home' | 'Work' | 'Custom'>('Home');
  const [customLabel, setCustomLabel] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await fetchSavedPlaces();
    setPlaces(data);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== 'granted') return;
        const pos = await Location.getLastKnownPositionAsync({});
        if (pos) setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      } catch {}
    })();
  }, []);

  const handleDelete = (p: SavedPlace) => {
    Alert.alert('Delete saved place?', `Remove "${p.label}" from your saved places?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const res = await deleteSavedPlace(p.id);
          if (!res.success) Alert.alert('Could not delete', res.error ?? 'Please try again.');
          await load();
        },
      },
    ]);
  };

  const commitRename = async () => {
    if (!editing) return;
    const label = editLabel.trim();
    if (label.length === 0) return;
    const res = await renameSavedPlace(editing.id, label);
    if (!res.success) Alert.alert('Could not rename', res.error ?? 'Please try again.');
    setEditing(null);
    setEditLabel('');
    await load();
  };

  const fetchGooglePlaces = async (text: string): Promise<SearchResult[]> => {
    if (!GOOGLE_API_KEY || text.trim().length < 2) return [];
    try {
      const locationBias = userCoords
        ? `&location=${userCoords.lat},${userCoords.lng}&radius=50000`
        : '';
      const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(
        text,
      )}&key=${GOOGLE_API_KEY}&components=country:gh${locationBias}&language=en`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.status !== 'OK') return [];
      return (data.predictions ?? []).slice(0, 8).map((p: any) => ({
        kind: 'place' as const,
        placeId: p.place_id,
        name: p.description,
      }));
    } catch {
      return [];
    }
  };

  const fetchPlaceDetails = async (placeId: string): Promise<{ lat: number; lng: number } | null> => {
    if (!GOOGLE_API_KEY) return null;
    try {
      const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=geometry,name&key=${GOOGLE_API_KEY}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.status !== 'OK') return null;
      const loc = data.result?.geometry?.location;
      return loc ? { lat: loc.lat, lng: loc.lng } : null;
    } catch {
      return null;
    }
  };

  const handleQueryChange = (text: string) => {
    setQuery(text);
    setPicked(null);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (text.trim().length < 2) {
      setResults([]);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const [lms, gps] = await Promise.all([
          searchLandmarks(text, userCoords?.lat, userCoords?.lng),
          fetchGooglePlaces(text),
        ]);
        const landmarkResults: SearchResult[] = lms.map((lm: Landmark) => ({
          kind: 'landmark' as const,
          id: lm.id,
          name: lm.name,
          category: lm.category,
          lat: Number(lm.lat),
          lng: Number(lm.lng),
        }));
        setResults([...landmarkResults, ...gps]);
      } finally {
        setSearching(false);
      }
    }, 400);
  };

  const pickResult = async (r: SearchResult) => {
    if (r.kind === 'landmark') {
      setPicked({ name: r.name, lat: r.lat, lng: r.lng });
    } else {
      const coords = await fetchPlaceDetails(r.placeId);
      if (!coords) {
        Alert.alert('Could not pick place', 'Please choose a different result.');
        return;
      }
      setPicked({ name: r.name, lat: coords.lat, lng: coords.lng });
    }
    setResults([]);
  };

  const resetAddFlow = () => {
    setAddModalOpen(false);
    setQuery('');
    setResults([]);
    setPicked(null);
    setLabelChoice('Home');
    setCustomLabel('');
  };

  const commitAdd = async () => {
    if (!picked) return;
    const label = labelChoice === 'Custom' ? customLabel.trim() : labelChoice;
    if (!label) return;
    setSavingNew(true);
    try {
      const res = await saveSavedPlace({
        label,
        name: picked.name,
        lat: picked.lat,
        lng: picked.lng,
        address: picked.name,
      });
      if (!res.success) {
        if (res.error === 'saved_places_limit') {
          Alert.alert('Too many saved places', 'You can save up to 10 places.');
        } else {
          Alert.alert('Could not save', res.error ?? 'Please try again.');
        }
        return;
      }
      resetAddFlow();
      await load();
    } finally {
      setSavingNew(false);
    }
  };

  const renderItem = ({ item }: { item: SavedPlace }) => (
    <View style={styles.row}>
      <Feather name="star" size={20} color={theme.amber} style={{ marginRight: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.label} numberOfLines={1}>{item.label}</Text>
        <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
      </View>
      <TouchableOpacity
        onPress={() => { setEditing(item); setEditLabel(item.label); }}
        style={styles.iconBtn}
      >
        <Feather name="edit-2" size={18} color={theme.textSecondary} />
      </TouchableOpacity>
      <TouchableOpacity onPress={() => handleDelete(item)} style={styles.iconBtn}>
        <Feather name="trash-2" size={18} color={theme.red} />
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBackOr(router, '/')} style={styles.headerBtn}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Saved places</Text>
        <TouchableOpacity onPress={() => setAddModalOpen(true)} style={styles.headerBtn}>
          <Feather name="plus" size={22} color={theme.text} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.green} />
        </View>
      ) : (
        <FlatList
          data={places}
          keyExtractor={(p) => p.id}
          renderItem={renderItem}
          ListHeaderComponent={
            <TouchableOpacity style={styles.addRow} onPress={() => setAddModalOpen(true)}>
              <Feather name="plus-circle" size={22} color={theme.green} style={{ marginRight: 12 }} />
              <Text style={styles.addRowText}>Add a saved place</Text>
            </TouchableOpacity>
          }
          contentContainerStyle={places.length === 0 ? styles.emptyWrap : { paddingVertical: 8 }}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Feather name="star" size={40} color={theme.textMuted} />
              <Text style={styles.emptyTitle}>No saved places yet</Text>
              <Text style={styles.emptySubtitle}>
                Tap "Add a saved place" to pick one from search.
              </Text>
            </View>
          }
          ListFooterComponent={
            places.length > 0 ? (
              <Text style={styles.footerText}>You can save up to 10 places.</Text>
            ) : null
          }
        />
      )}

      {/* Rename modal */}
      <Modal visible={!!editing} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rename place</Text>
            <TextInput
              style={styles.modalInput}
              value={editLabel}
              onChangeText={(t) => setEditLabel(t.slice(0, 20))}
              placeholder="Label (max 20 chars)"
              placeholderTextColor={theme.placeholder}
              maxLength={20}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => { setEditing(null); setEditLabel(''); }}
                style={[styles.modalBtn, styles.modalBtnGhost]}
              >
                <Text style={styles.modalBtnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={commitRename} style={[styles.modalBtn, styles.modalBtnPrimary]}>
                <Text style={styles.modalBtnPrimaryText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add saved place modal */}
      <Modal visible={addModalOpen} transparent animationType="slide" onRequestClose={resetAddFlow}>
        <View style={styles.modalOverlay}>
          <View style={styles.addCard}>
            <View style={styles.addHeader}>
              <TouchableOpacity onPress={resetAddFlow} style={styles.headerBtn}>
                <Feather name="x" size={22} color={theme.text} />
              </TouchableOpacity>
              <Text style={styles.headerTitle}>Add a saved place</Text>
              <View style={styles.headerBtn} />
            </View>

            {!picked ? (
              <>
                <View style={styles.searchBar}>
                  <Feather name="search" size={18} color={theme.textSecondary} />
                  <TextInput
                    style={styles.searchInput}
                    value={query}
                    onChangeText={handleQueryChange}
                    placeholder="Search place name or address"
                    placeholderTextColor={theme.placeholder}
                    autoFocus
                  />
                  {query.length > 0 ? (
                    <TouchableOpacity onPress={() => { setQuery(''); setResults([]); }}>
                      <Text style={{ color: theme.textSecondary, fontSize: 16 }}>✕</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
                {searching ? (
                  <ActivityIndicator size="small" color={theme.green} style={{ marginTop: 12 }} />
                ) : null}
                <FlatList
                  data={results}
                  keyExtractor={(r, i) => (r.kind === 'landmark' ? r.id : r.placeId) + ':' + i}
                  keyboardShouldPersistTaps="handled"
                  style={{ marginTop: 8 }}
                  renderItem={({ item, index }) => (
                    <TouchableOpacity
                      onPress={() => pickResult(item)}
                      style={[styles.resultRow, index < results.length - 1 && styles.resultRowBorder]}
                    >
                      <Text style={{ fontSize: 18, marginRight: 10 }}>
                        {item.kind === 'landmark'
                          ? (PLACE_CATEGORY_ICON[item.category] ?? '📍')
                          : '🗺️'}
                      </Text>
                      <Text style={styles.resultText} numberOfLines={2}>{item.name}</Text>
                    </TouchableOpacity>
                  )}
                  ListEmptyComponent={
                    !searching && query.trim().length >= 2 ? (
                      <Text style={styles.resultsEmpty}>No matches. Try a different search.</Text>
                    ) : null
                  }
                />
              </>
            ) : (
              <>
                <Text style={styles.pickedLabel}>Place</Text>
                <View style={styles.pickedBox}>
                  <Text style={styles.pickedText} numberOfLines={2}>{picked.name}</Text>
                  <TouchableOpacity onPress={() => { setPicked(null); }}>
                    <Text style={{ color: theme.green, fontWeight: '700', fontSize: 13 }}>Change</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.pickedLabel}>Label</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                  {(['Home', 'Work', 'Custom'] as const).map((opt) => (
                    <TouchableOpacity
                      key={opt}
                      onPress={() => setLabelChoice(opt)}
                      style={[styles.chip, labelChoice === opt && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, labelChoice === opt && styles.chipTextActive]}>{opt}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {labelChoice === 'Custom' ? (
                  <TextInput
                    style={styles.modalInput}
                    value={customLabel}
                    onChangeText={(t) => setCustomLabel(t.slice(0, 20))}
                    placeholder="Label (max 20 chars)"
                    placeholderTextColor={theme.placeholder}
                    maxLength={20}
                    autoFocus
                  />
                ) : null}
                <View style={[styles.modalActions, { marginTop: 14 }]}>
                  <TouchableOpacity onPress={resetAddFlow} style={[styles.modalBtn, styles.modalBtnGhost]}>
                    <Text style={styles.modalBtnGhostText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={commitAdd}
                    disabled={savingNew || (labelChoice === 'Custom' && customLabel.trim().length === 0)}
                    style={[
                      styles.modalBtn,
                      styles.modalBtnPrimary,
                      {
                        opacity:
                          savingNew || (labelChoice === 'Custom' && customLabel.trim().length === 0)
                            ? 0.5
                            : 1,
                      },
                    ]}
                  >
                    {savingNew ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.modalBtnPrimaryText}>Save</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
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
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: 0.5,
      borderBottomColor: c.border,
      backgroundColor: c.card,
    },
    label: { fontSize: 15, fontWeight: '700', color: c.text },
    name: { fontSize: 13, color: c.textSecondary, marginTop: 2 },
    iconBtn: { padding: 8 },
    emptyWrap: { flexGrow: 1, justifyContent: 'center' },
    emptyState: { alignItems: 'center', paddingHorizontal: 32, gap: 8 },
    emptyTitle: { fontSize: 16, fontWeight: '700', color: c.text, marginTop: 8 },
    emptySubtitle: { fontSize: 13, color: c.textSecondary, textAlign: 'center' },
    footerText: { fontSize: 12, color: c.textMuted, textAlign: 'center', padding: 14 },
    addRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: 0.5,
      borderBottomColor: c.border,
      backgroundColor: c.card,
    },
    addRowText: { fontSize: 15, fontWeight: '700', color: c.green },
    modalOverlay: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center', padding: 24 },
    modalCard: { backgroundColor: c.card, borderRadius: 14, padding: 18 },
    modalTitle: { fontSize: 16, fontWeight: '700', color: c.text, marginBottom: 10 },
    modalInput: {
      backgroundColor: c.input,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: c.text,
      fontSize: 15,
    },
    modalActions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 14 },
    modalBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
    modalBtnGhost: { backgroundColor: c.background2 },
    modalBtnGhostText: { color: c.text, fontSize: 14, fontWeight: '600' },
    modalBtnPrimary: { backgroundColor: c.green },
    modalBtnPrimaryText: { color: '#fff', fontSize: 14, fontWeight: '700' },
    addCard: {
      backgroundColor: c.card,
      borderRadius: 14,
      padding: 14,
      maxHeight: '90%',
    },
    addHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.input,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 8,
    },
    searchInput: { flex: 1, color: c.text, fontSize: 15, paddingVertical: 2 },
    resultRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 4,
      paddingVertical: 12,
    },
    resultRowBorder: { borderBottomWidth: 0.5, borderBottomColor: c.border },
    resultText: { flex: 1, color: c.text, fontSize: 14 },
    resultsEmpty: { textAlign: 'center', color: c.textSecondary, fontSize: 13, padding: 14 },
    pickedLabel: { fontSize: 12, fontWeight: '700', color: c.textSecondary, marginTop: 6, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
    pickedBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: c.background2,
      borderRadius: 10,
      padding: 10,
      marginBottom: 6,
    },
    pickedText: { flex: 1, color: c.text, fontSize: 14, marginRight: 10 },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 20,
      backgroundColor: c.background2,
      borderWidth: 1,
      borderColor: c.border,
    },
    chipActive: { backgroundColor: c.green, borderColor: c.green },
    chipText: { fontSize: 13, color: c.text },
    chipTextActive: { color: '#fff', fontWeight: '700' },
  });
}
