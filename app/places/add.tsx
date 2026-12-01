import { useTheme } from '@/lib/theme';
import {
  CATEGORY_ICON,
  LANDMARK_CATEGORIES,
  LandmarkCategory,
  friendlySubmitError,
  submitLandmark,
} from '@/lib/places';
import { ButtonText } from '@/components/ui/typography';
import { Feather } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function AddPlaceScreen() {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const router = useRouter();
  const params = useLocalSearchParams<{ lat?: string; lng?: string }>();

  const initialLat = params.lat ? Number(params.lat) : null;
  const initialLng = params.lng ? Number(params.lng) : null;

  const mapRef = useRef<MapView | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [centerLat, setCenterLat] = useState<number | null>(initialLat);
  const [centerLng, setCenterLng] = useState<number | null>(initialLng);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<LandmarkCategory>('other');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      if (initialLat != null && initialLng != null) {
        const r = { latitude: initialLat, longitude: initialLng, latitudeDelta: 0.01, longitudeDelta: 0.01 };
        setRegion(r);
        return;
      }
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          const r = { latitude: 5.6037, longitude: -0.187, latitudeDelta: 0.02, longitudeDelta: 0.02 };
          setRegion(r);
          setCenterLat(r.latitude);
          setCenterLng(r.longitude);
          return;
        }
        const pos = await Location.getCurrentPositionAsync({});
        const r = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };
        setRegion(r);
        setCenterLat(r.latitude);
        setCenterLng(r.longitude);
      } catch {
        const r = { latitude: 5.6037, longitude: -0.187, latitudeDelta: 0.02, longitudeDelta: 0.02 };
        setRegion(r);
        setCenterLat(r.latitude);
        setCenterLng(r.longitude);
      }
    })();
  }, []);

  const trimmedName = name.trim();
  const trimmedReason = reason.trim();
  const canSubmit =
    trimmedName.length >= 3 &&
    trimmedName.length <= 40 &&
    trimmedReason.length >= 5 &&
    trimmedReason.length <= 200 &&
    centerLat != null &&
    centerLng != null &&
    !submitting;

  const handleSubmit = async () => {
    if (!canSubmit || centerLat == null || centerLng == null) return;
    setSubmitting(true);
    try {
      const result = await submitLandmark(trimmedName, category, trimmedReason, centerLat, centerLng);
      if (!result.success) {
        Alert.alert('Could not add place', friendlySubmitError(result.error));
        return;
      }
      const msgParts = [
        "Thanks! We'll review it. You can already use it for your rides.",
      ];
      if (result.possible_duplicate) {
        msgParts.push('A similar place exists nearby — our team will check.');
      }
      Alert.alert('Place submitted', msgParts.join('\n\n'), [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert('Could not add place', e?.message ?? 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.headerBtn}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Add a place</Text>
        <View style={styles.headerBtn} />
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
          <View style={styles.mapWrap}>
            {region ? (
              <>
                <MapView
                  ref={mapRef}
                  style={styles.map}
                  provider={PROVIDER_GOOGLE}
                  initialRegion={region}
                  showsMyLocationButton={false}
                  mapPadding={{ top: 0, right: 0, bottom: 24, left: 0 }}
                  onRegionChangeComplete={(r) => {
                    setCenterLat(r.latitude);
                    setCenterLng(r.longitude);
                  }}
                />
                <View pointerEvents="none" style={styles.centerPin}>
                  <Feather name="map-pin" size={36} color={theme.red} />
                </View>
              </>
            ) : (
              <View style={[styles.map, { justifyContent: 'center', alignItems: 'center' }]}>
                <ActivityIndicator size="small" color={theme.green} />
              </View>
            )}
            <Text style={styles.mapHint}>Move the map so the pin sits on the place.</Text>
          </View>

          <View style={styles.formSection}>
            <Text style={styles.noteBox}>
              Homes and private places should be saved as Saved places, not public places.
            </Text>

            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={(t) => setName(t.slice(0, 40))}
              placeholder="e.g. Makola Market"
              placeholderTextColor={theme.placeholder}
              maxLength={40}
            />
            <Text style={styles.helper}>{trimmedName.length}/40 (3–40 letters)</Text>

            <Text style={styles.label}>Category</Text>
            <View style={styles.chipRow}>
              {LANDMARK_CATEGORIES.map((c) => (
                <TouchableOpacity
                  key={c}
                  onPress={() => setCategory(c)}
                  style={[styles.chip, category === c && styles.chipActive]}
                >
                  <Text style={[styles.chipText, category === c && styles.chipTextActive]}>
                    {CATEGORY_ICON[c]} {c.charAt(0).toUpperCase() + c.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Reason</Text>
            <TextInput
              style={[styles.input, { height: 90, textAlignVertical: 'top' }]}
              value={reason}
              onChangeText={(t) => setReason(t.slice(0, 200))}
              placeholder="Tell us why this place should be on PragyaGo (what is it, who uses it)."
              placeholderTextColor={theme.placeholder}
              multiline
              maxLength={200}
            />
            <Text style={styles.helper}>{trimmedReason.length}/200 (5–200 letters)</Text>

            <TouchableOpacity
              style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
              onPress={handleSubmit}
              disabled={!canSubmit}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <ButtonText style={styles.submitBtnText}>Submit for review</ButtonText>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
    mapWrap: { width: '100%' },
    map: { width: '100%', height: 260 },
    centerPin: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 24,
      justifyContent: 'center',
      alignItems: 'center',
    },
    mapHint: {
      fontSize: 12,
      color: c.textSecondary,
      paddingHorizontal: 16,
      paddingTop: 8,
      textAlign: 'center',
    },
    formSection: { paddingHorizontal: 16, paddingTop: 12 },
    noteBox: {
      fontSize: 12,
      color: c.textSecondary,
      backgroundColor: c.background2,
      borderRadius: 10,
      padding: 10,
      marginBottom: 12,
    },
    label: { fontSize: 13, fontWeight: '700', color: c.text, marginTop: 10, marginBottom: 6 },
    input: {
      backgroundColor: c.input,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: c.text,
      fontSize: 15,
    },
    helper: { fontSize: 11, color: c.textSecondary, marginTop: 4 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 8,
      backgroundColor: c.background2,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.border,
    },
    chipActive: { backgroundColor: c.green, borderColor: c.green },
    chipText: { fontSize: 13, color: c.text },
    chipTextActive: { color: '#fff', fontWeight: '700' },
    submitBtn: {
      backgroundColor: c.green,
      paddingVertical: 14,
      borderRadius: 12,
      alignItems: 'center',
      marginTop: 18,
    },
    submitBtnDisabled: { opacity: 0.5 },
    submitBtnText: { color: '#fff', fontSize: 16 },
  });
}
