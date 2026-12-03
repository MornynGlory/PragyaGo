import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import MapView, { PROVIDER_GOOGLE, Region } from 'react-native-maps'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { Feather } from '@expo/vector-icons'
import * as Location from 'expo-location'
import { useLocalSearchParams, useRouter } from 'expo-router'

import { useTheme } from '@/lib/theme'
import { supabase } from '@/lib/supabase'
import { goBackOr } from '@/lib/nav'
import { deliverAdjustResult, AdjustKind } from '@/lib/adjustPin'

type Zone = {
  boundary_lat_min: number
  boundary_lat_max: number
  boundary_lng_min: number
  boundary_lng_max: number
}

const START_DELTA = 0.004 // ~ street-level, close to zoom 18

function insideAnyZone(lat: number, lng: number, zones: Zone[]): boolean {
  if (!zones.length) return true // don't gate if we couldn't load zones
  return zones.some((z) =>
    lat >= z.boundary_lat_min &&
    lat <= z.boundary_lat_max &&
    lng >= z.boundary_lng_min &&
    lng <= z.boundary_lng_max,
  )
}

function formatReverseResult(res: Location.LocationGeocodedAddress[] | null | undefined): string | null {
  if (!res || res.length === 0) return null
  const r = res[0]
  const parts = [r.name, r.street, r.district, r.city, r.subregion].filter(
    (p, i, arr) => !!p && arr.indexOf(p) === i,
  )
  const joined = parts.slice(0, 3).join(', ')
  return joined || r.formattedAddress || null
}

export default function AdjustPinScreen() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{
    kind?: string
    lat?: string
    lng?: string
    address?: string
    stopIndex?: string
    fallback?: string
  }>()

  const kind = (params.kind as AdjustKind) || 'dropoff'
  const initialLat = Number(params.lat)
  const initialLng = Number(params.lng)
  const initialAddress = typeof params.address === 'string' ? params.address : ''
  const stopIndex = params.stopIndex != null ? Number(params.stopIndex) : undefined
  const fallback = typeof params.fallback === 'string' && params.fallback.length > 0
    ? params.fallback
    : '/rider/home'

  const title =
    kind === 'pickup' ? 'Adjust pickup'
    : kind === 'stop' ? 'Adjust stop'
    : 'Adjust drop-off'
  const ctaLabel =
    kind === 'pickup' ? 'Confirm pickup'
    : kind === 'stop' ? 'Confirm stop'
    : 'Confirm drop-off'

  const [centre, setCentre] = useState<{ lat: number; lng: number }>({
    lat: Number.isFinite(initialLat) ? initialLat : 0,
    lng: Number.isFinite(initialLng) ? initialLng : 0,
  })
  const centreRef = useRef(centre)
  centreRef.current = centre

  const [address, setAddress] = useState<string>(initialAddress || 'Locating…')
  const [locating, setLocating] = useState(false)
  const [moving, setMoving] = useState(false)
  const [zones, setZones] = useState<Zone[]>([])
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pinLift = useRef(new Animated.Value(0)).current

  // Fetch zone bounding boxes once for the service-area check. Public read.
  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('zones')
        .select('boundary_lat_min, boundary_lat_max, boundary_lng_min, boundary_lng_max')
      if (data) setZones(data as Zone[])
    })()
  }, [])

  // Lift the pin while the map moves, drop it when it stops.
  useEffect(() => {
    Animated.timing(pinLift, {
      toValue: moving ? -18 : 0,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start()
  }, [moving, pinLift])

  const handleRegionChange = () => {
    if (!moving) setMoving(true)
  }

  const handleRegionChangeComplete = (region: Region) => {
    setMoving(false)
    const next = { lat: region.latitude, lng: region.longitude }
    setCentre(next)
    scheduleReverseGeocode(next.lat, next.lng)
  }

  const scheduleReverseGeocode = (lat: number, lng: number) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    setLocating(true)
    setAddress('Locating…')
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng })
        // Guard against results arriving after another drag.
        if (centreRef.current.lat !== lat || centreRef.current.lng !== lng) return
        const label = formatReverseResult(res)
        setAddress(label || initialAddress || 'Pinned location')
      } catch {
        setAddress(initialAddress || 'Pinned location')
      } finally {
        if (centreRef.current.lat === lat && centreRef.current.lng === lng) {
          setLocating(false)
        }
      }
    }, 500)
  }

  const outside = useMemo(
    () => !insideAnyZone(centre.lat, centre.lng, zones),
    [centre.lat, centre.lng, zones],
  )

  const onConfirm = () => {
    if (outside) return
    deliverAdjustResult({
      kind,
      lat: centre.lat,
      lng: centre.lng,
      address: locating ? initialAddress || address : address,
      stopIndex,
    })
    goBackOr(router, fallback)
  }

  const onCancel = () => {
    // Listener stays registered until it fires or the caller clears it on
    // unmount — a pure cancel just leaves the pending result unfulfilled.
    goBackOr(router, fallback)
  }

  const safeInitial = Number.isFinite(initialLat) && Number.isFinite(initialLng)
  const initialRegion: Region | undefined = safeInitial
    ? {
        latitude: initialLat,
        longitude: initialLng,
        latitudeDelta: START_DELTA,
        longitudeDelta: START_DELTA,
      }
    : undefined

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <MapView
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        onRegionChange={handleRegionChange}
        onRegionChangeComplete={handleRegionChangeComplete}
        showsUserLocation
        toolbarEnabled={false}
        showsMyLocationButton={false}
        showsCompass={false}
        rotateEnabled={false}
        pitchEnabled={false}
      />

      {/* Fixed centre pin (does not move with the map). */}
      <View pointerEvents="none" style={styles.pinWrapper}>
        <Animated.View style={{ transform: [{ translateY: pinLift }] }}>
          <Feather name="map-pin" size={40} color={theme.green} />
        </Animated.View>
        <View style={[styles.pinShadow, { backgroundColor: theme.text }]} />
      </View>

      <SafeAreaView edges={['top']} style={styles.topLayer} pointerEvents="box-none">
        <View style={[styles.topCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <TouchableOpacity
            onPress={onCancel}
            style={styles.backBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Cancel adjust"
          >
            <Feather name="arrow-left" size={22} color={theme.text} />
          </TouchableOpacity>
          <View style={{ flex: 1, paddingHorizontal: 10 }}>
            <Text style={[styles.topTitle, { color: theme.textSecondary }]} numberOfLines={1}>
              {title}
            </Text>
            <Text
              style={[
                styles.topAddress,
                { color: locating ? theme.textSecondary : theme.text },
              ]}
              numberOfLines={2}
            >
              {locating ? 'Locating…' : address}
            </Text>
          </View>
        </View>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={styles.bottomLayer} pointerEvents="box-none">
        {outside ? (
          <View style={[styles.outsideBanner, { backgroundColor: theme.redLight }]}>
            <Feather name="alert-triangle" size={16} color={theme.red} />
            <Text style={[styles.outsideText, { color: theme.red }]}>Outside service area</Text>
          </View>
        ) : null}
        <TouchableOpacity
          onPress={onConfirm}
          disabled={outside}
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
          style={[
            styles.confirmBtn,
            { backgroundColor: outside ? theme.border : theme.green, marginBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          <Text style={[styles.confirmText, { color: outside ? theme.textMuted : '#fff' }]}>
            {ctaLabel}
          </Text>
        </TouchableOpacity>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  topLayer: { position: 'absolute', top: 0, left: 0, right: 0 },
  topCard: {
    marginHorizontal: 16, marginTop: 8,
    borderRadius: 14, padding: 12,
    flexDirection: 'row', alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 10 },
      android: { elevation: 6 },
    }),
  },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  topAddress: { fontSize: 15, fontWeight: '600', marginTop: 2 },

  pinWrapper: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center',
  },
  pinShadow: {
    width: 10, height: 4, borderRadius: 4, opacity: 0.25,
    marginTop: 2,
  },

  bottomLayer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16 },
  outsideBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 10, marginBottom: 8, alignSelf: 'center',
  },
  outsideText: { fontSize: 13, fontWeight: '700' },
  confirmBtn: {
    paddingVertical: 16, borderRadius: 14, alignItems: 'center',
  },
  confirmText: { fontSize: 16, fontWeight: '700' },
})
