import { FareResult, getFareSuggestions } from '@/lib/fares';
import RideSearchingSheet from '@/components/rider/RideSearchingSheet';

type DiscountResult = {
  discount: { id: string } | null;
  discountAmount: number;
  finalFare: number;
  message: string | null;
};
import { getPartnerToken, sendPushNotification } from '@/lib/notifications';
import { GO_CASH_ENABLED } from '@/constants/features';
import { expectAdjustResult, clearAdjustExpect, AdjustResult } from '@/lib/adjustPin';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { useUnreadMessages } from '@/lib/useUnreadMessages';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  AppStateStatus,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
import MapView, { AnimatedRegion, Marker, MarkerAnimated, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';

const TRICYCLE_ICON = require('@/assets/images/icon.png');

// Height of one row in the pickup → stops → destination column so the
// matching dots in RouteColumn line up with each input.
const ROUTE_ROW_HEIGHT = 52;

function RouteColumn({
  rows,
  rowHeight,
  startColor,
  endColor,
  dotColor,
  lineColor,
  lastIsBlue = true,
}: {
  rows: number;
  rowHeight: number; // minimum row height — slots grow to match neighbouring content
  startColor: string;
  endColor: string;
  dotColor: string;
  lineColor: string;
  lastIsBlue?: boolean;
}) {
  const safeRows = Math.max(2, rows);
  return (
    <View style={{ width: 18, alignItems: 'center' }}>
      {Array.from({ length: safeRows }).map((_, i) => {
        const isFirst = i === 0;
        const isLast = i === safeRows - 1;
        const color = isFirst ? startColor : (isLast && lastIsBlue ? endColor : dotColor);
        return (
          <View key={i} style={{ minHeight: rowHeight, flexGrow: 1, justifyContent: 'center', alignItems: 'center' }}>
            {!isFirst ? (
              <View style={{ position: 'absolute', top: 0, bottom: '50%', width: 2, backgroundColor: lineColor }} />
            ) : null}
            {!isLast ? (
              <View style={{ position: 'absolute', top: '50%', bottom: 0, width: 2, backgroundColor: lineColor }} />
            ) : null}
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
          </View>
        );
      })}
    </View>
  );
}

function NearbyDriverMarker({ driver, children }: { driver: any; children: React.ReactNode }) {
  const [tracks, setTracks] = useState(true);
  const lat = parseFloat(driver.current_lat);
  const lng = parseFloat(driver.current_lng);
  useEffect(() => {
    setTracks(true);
    const t = setTimeout(() => setTracks(false), 800);
    return () => clearTimeout(t);
  }, [lat, lng]);
  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lng }}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={tracks}
    >
      {children}
    </Marker>
  );
}
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BadgeText, ButtonText, MoneyText, PlateText, RouteInput, RouteText } from '@/components/ui/typography';
import {
  CATEGORY_ICON as PLACE_CATEGORY_ICON,
  Landmark,
  RecentPlace,
  SavedPlace,
  fetchLandmarksInView,
  fetchNearbyLandmarks,
  fetchRecentPlaces,
  fetchSavedPlaces,
  hideRecentPlace,
  saveSavedPlace,
  searchLandmarks,
} from '@/lib/places';

const GOOGLE_API_KEY = (process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || 'AIzaSyCVOaCgGucjGUokQilWaK93ZZgT41h821k') ?? '';

const REQUEST_COOLDOWN = 10000; // 10 seconds between ride requests

const reverseGeocode = async (lat: number, lng: number): Promise<string> => {
  try {
    const response = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${GOOGLE_API_KEY}`
    );
    const data = await response.json();
    if (data.results && data.results.length > 0) {
      return data.results[0].formatted_address;
    }
    return 'Current Location';
  } catch (e) {
    return 'Current Location';
  }
};

function decodePolyline(encoded: string): { latitude: number; longitude: number }[] {
  const points: { latitude: number; longitude: number }[] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    let shift = 0, result = 0, byte: number;
    do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : result >> 1;
    shift = result = 0;
    do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : result >> 1;
    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
}

const customMapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#f0ede6' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#4a4a4a' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#f5d88a' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#e8c56a' }] },
  { featureType: 'water', elementType: 'geometry.fill', stylers: [{ color: '#a8d5e8' }] },
  { featureType: 'poi.park', elementType: 'geometry.fill', stylers: [{ color: '#c8e6b0' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry', stylers: [{ color: '#e8e4dc' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative', elementType: 'labels', stylers: [{ visibility: 'on' }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'on' }] },
  { featureType: 'road', elementType: 'labels', stylers: [{ visibility: 'on' }] },
];

const CANCEL_REASONS = [
  'Driver is taking too long',
  'I ordered by mistake',
  'Change of plans',
  'Driver asked me to cancel',
  'Found another ride',
  'Other reason',
];

const PRAGYA_COLOR_MAP: { [key: string]: string } = {
  red: '#FF3B30', blue: '#2563eb', yellow: '#FFD60A',
  green: '#1D9E75', white: '#F2F2F7', black: '#1C1C1E',
  orange: '#FF9500', silver: '#8E8E93',
};

const haversineDistanceKm = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

// Zone centers used for pickup zone detection (radius-based until zone_settings has boundaries)
const ZONE_CENTERS: Record<string, { lat: number; lng: number; radiusKm: number; name: string }> = {
  '30853fd6-cafa-4a12-9a82-db209ad6c450': { lat: 7.3349, lng: -2.3123, radiusKm: 15, name: 'Sunyani' },
  'e47b9116-1e40-46c1-8a8d-b9e7aee7c271': { lat: 7.4574, lng: -2.5884, radiusKm: 15, name: 'Berekum' },
  '7d9e8499-e07f-4e76-a07f-7e0c1f4639c2': { lat: 7.5912, lng: -1.9784, radiusKm: 15, name: 'Techiman' },
  'b5345518-41de-4ab9-8339-0fcaaeb460b6': { lat: 8.0607, lng: -1.7300, radiusKm: 15, name: 'Kintampo' },
};

const calculateETA = (driverLat: number, driverLng: number, riderLat: number, riderLng: number) => {
  const distanceKm = haversineDistanceKm(driverLat, driverLng, riderLat, riderLng);
  const etaMinutes = Math.round((distanceKm / 20) * 60);
  return etaMinutes < 1 ? '< 1 min' : `~${etaMinutes} min`;
};

export default function RiderHomeScreen() {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [userLat, setUserLat] = useState<number | null>(null);
  const [userLng, setUserLng] = useState<number | null>(null);
  const [sosSending, setSosSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [destination, setDestination] = useState('');
  const [stops, setStops] = useState<string[]>([]);
  const [newStop, setNewStop] = useState('');
  const [showStopInput, setShowStopInput] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'go_cash'>('cash');
  const [nearbyDrivers, setNearbyDrivers] = useState<any[]>([]);
  const [fareEstimate, setFareEstimate] = useState<number | null>(null);
  const [fareBreakdown, setFareBreakdown] = useState<FareResult | null>(null);
  // Full quote-fare response — holds the per-component numbers (legs, outskirts,
  // night, stops), the pre-discount rider_fare and the label the server picked.
  // Device never recomputes any of these; we just render what the server sent.
  const [quoteData, setQuoteData] = useState<any>(null);
  const [showFareDetails, setShowFareDetails] = useState(false);
  const [showPromoSheet, setShowPromoSheet] = useState(false);
  // null  = use whatever discount quote-fare picks on its own
  // 'none' = explicit skip (sent as no discount_id)
  // string = pass this discount_id to quote-fare
  const [selectedPromoId, setSelectedPromoId] = useState<string | 'none' | null>(null);
  const [availablePromos, setAvailablePromos] = useState<{ id: string; name: string; value_label: string }[]>([]);
  const [calculatingFare, setCalculatingFare] = useState(false);
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const [quoteExpiresAt, setQuoteExpiresAt] = useState<string | null>(null);
  const [distanceEstimated, setDistanceEstimated] = useState(false);
  const [fareError, setFareError] = useState<string | null>(null);
  const quoteRequestIdRef = useRef(0);
  const [requesting, setRequesting] = useState(false);
  const [lastRequestTime, setLastRequestTime] = useState(0);
  const [currentRide, setCurrentRide] = useState<any>(null);
  const [rideStatus, setRideStatus] = useState('');
  const [driverInfo, setDriverInfo] = useState<any>(null);
  const [showDriverCard, setShowDriverCard] = useState(false);
  const [eta, setEta] = useState<string | null>(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [selectedRating, setSelectedRating] = useState(0);
  const [completedRide, setCompletedRide] = useState<any>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [riderConfirmedPayment, setRiderConfirmedPayment] = useState(false);
  const [goCashBalance, setGoCashBalance] = useState<number>(0);
  // Supabase serializes Postgres `numeric` columns as strings, so despite the DB
  // value being a fare amount, final_fare_ghs/fare_ghs can arrive here as either type.
  const [finalFare, setFinalFare] = useState<number | string | null>(null);
  const [showFareAcceptModal, setShowFareAcceptModal] = useState(false);
  const [showCancelReasonModal, setShowCancelReasonModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [otherCancelReason, setOtherCancelReason] = useState('');
  const [cancellingRide, setCancellingRide] = useState(false);
  const rideSubscription = useRef<any>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const dispatchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDispatchingRef = useRef(false);
  const handledReofferAttemptRef = useRef(0);
  const requestingRef = useRef(false);
  // Pickup must be confirmed on the Adjust map once per booking. When the
  // rider taps Request without having confirmed, we open adjust mode first;
  // after they confirm we auto-continue only if the fresh quote matches the
  // one they saw, otherwise they tap Request a second time on the new fare.
  const pickupAdjustedThisBookingRef = useRef(false);
  const awaitPickupQuoteRef = useRef<{ fareBefore: number | null } | null>(null);
  const [dispatchAttempt, setDispatchAttempt] = useState(0);
  const locationRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const locationWatcherRef = useRef<Location.LocationSubscription | null>(null);
  const currentRideRef = useRef<any>(null);
  const rideStatusRef = useRef<string>('');
  const pulseLoopRef = useRef<Animated.CompositeAnimation | null>(null);
  const pulseAnim = useRef(new Animated.Value(0)).current;

  const [userMarkerTracks, setUserMarkerTracks] = useState(true);
  useEffect(() => {
    setUserMarkerTracks(true);
    const t = setTimeout(() => setUserMarkerTracks(false), 800);
    return () => clearTimeout(t);
  }, [userLat, userLng]);

  const didKickoffNearbyRef = useRef(false);
  useEffect(() => {
    if (!didKickoffNearbyRef.current && userLat != null && userLng != null) {
      didKickoffNearbyRef.current = true;
      fetchNearbyDrivers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLat, userLng]);
  const driverLocationAnim = useRef<any>(
    new AnimatedRegion({ latitude: 0, longitude: 0, latitudeDelta: 0.01, longitudeDelta: 0.01 })
  ).current;
  const destDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zoneIdRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);
  const regionZoneIdsRef = useRef<string[]>([]);
  const [selectedDestCoords, setSelectedDestCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [driverLocation, setDriverLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [trackingMarkerTracks, setTrackingMarkerTracks] = useState(true);
  const [routePoints, setRoutePoints] = useState<{ latitude: number; longitude: number }[]>([]);
  const [routeDistance, setRouteDistance] = useState<string | null>(null);
  const [discountResult, setDiscountResult] = useState<DiscountResult | null>(null);
  const [originalFare, setOriginalFare] = useState<number | null>(null);
  const [destinationSuggestions, setDestinationSuggestions] = useState<any[]>([]);
  const [loadingDestSuggestions, setLoadingDestSuggestions] = useState(false);
  const [stopSuggestions, setStopSuggestions] = useState<any[]>([]);
  const [loadingStopSuggestions, setLoadingStopSuggestions] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [hasBoarded, setHasBoarded] = useState(false);
  const [boardingLoading, setBoardingLoading] = useState(false);
  const [boardingWaitTime, setBoardingWaitTime] = useState('0:00');
  const boardingStartRef = useRef<number | null>(null);

  useEffect(() => {
    if (rideStatus !== 'rider_boarding') {
      boardingStartRef.current = null;
      setBoardingWaitTime('0:00');
      return;
    }
    if (boardingStartRef.current == null) boardingStartRef.current = Date.now();
    const tick = () => {
      const start = boardingStartRef.current;
      if (start == null) return;
      const elapsed = Math.floor((Date.now() - start) / 1000);
      const m = Math.floor(elapsed / 60);
      const s = elapsed % 60;
      setBoardingWaitTime(`${m}:${s.toString().padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [rideStatus]);
  const [pickupLocation, setPickupLocation] = useState('My Current Location');
  const [pickupLat, setPickupLat] = useState<number | null>(null);
  const [pickupLng, setPickupLng] = useState<number | null>(null);
  const [pickupSuggestions, setPickupSuggestions] = useState<any[]>([]);
  const [editingPickup, setEditingPickup] = useState(false);
  const [loadingPickupSuggestions, setLoadingPickupSuggestions] = useState(false);
  const pickupDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const [panelMode, setPanelMode] = useState<'idle' | 'search' | 'confirm'>('idle');
  // Measured height of whichever top banner is currently showing — so the SOS
  // button can sit clear of it on notched iPhones and tall Android devices.
  const [topBannerHeight, setTopBannerHeight] = useState(0);
  useEffect(() => { if (!currentRide) setTopBannerHeight(0); }, [currentRide]);
  const [showFareRecalcBanner, setShowFareRecalcBanner] = useState(false);
  useEffect(() => { if (!currentRide) setShowFareRecalcBanner(false); }, [currentRide]);

  // Progressive sheet: as soon as a destination resolves to coords we slide
  // the confirm sheet up — the fare quote can still be in flight (we show a
  // skeleton). Clearing the destination drops back to search.
  useEffect(() => {
    const cfg = LayoutAnimation.create(260, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity);
    if (selectedDestCoords) {
      if (panelMode !== 'confirm') {
        LayoutAnimation.configureNext(cfg);
        setPanelMode('confirm');
      }
    } else if (panelMode === 'confirm') {
      LayoutAnimation.configureNext(cfg);
      setPanelMode('search');
    }
  }, [fareEstimate, selectedDestCoords]);

  // When a ride ends and we return to the empty home, drop back to the idle card.
  useEffect(() => { if (!currentRide) setPanelMode('idle'); }, [currentRide]);

  // ---- Places (saved, recent, popular, landmark search, map pins) ----
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const [recentPlaces, setRecentPlaces] = useState<RecentPlace[]>([]);
  const [popularLandmarks, setPopularLandmarks] = useState<Landmark[]>([]);
  const [landmarkSearchResults, setLandmarkSearchResults] = useState<Landmark[]>([]);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveLabelChoice, setSaveLabelChoice] = useState<'Home' | 'Work' | 'Custom'>('Home');
  const [saveCustomLabel, setSaveCustomLabel] = useState('');
  const [savingPlace, setSavingPlace] = useState(false);
  const [visibleLandmarks, setVisibleLandmarks] = useState<Landmark[]>([]);
  const landmarksDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [savedPlacesReloadToken, setSavedPlacesReloadToken] = useState(0);

  const reloadPlacesLists = async () => {
    try {
      const saved = await fetchSavedPlaces();
      setSavedPlaces(saved);
    } catch {}
    try {
      const recent = await fetchRecentPlaces(6);
      setRecentPlaces(recent);
    } catch {}
    if (location) {
      try {
        const popular = await fetchNearbyLandmarks(location.latitude, location.longitude, 8);
        setPopularLandmarks(popular);
      } catch {}
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      reloadPlacesLists();
    }, [location?.latitude, location?.longitude, savedPlacesReloadToken]),
  );

  useEffect(() => {
    if (panelMode === 'search') reloadPlacesLists();
  }, [panelMode]);

  // Fetch available promotions once the confirm panel opens so the picker has
  // something to show. Cheap, infrequent — no realtime needed.
  useEffect(() => {
    if (panelMode !== 'confirm') return;
    (async () => {
      try {
        const { data } = await supabase.rpc('my_promotions');
        setAvailablePromos(((data as any[]) || []).map((p) => ({ id: p.id, name: p.name, value_label: p.value_label })));
      } catch {}
    })();
  }, [panelMode]);

  // Opens the Adjust-pin screen and routes the confirmed result back to the
  // correct piece of local state (pickup / drop-off / stop). The quote is
  // refetched by the existing effect on [selectedDestCoords, pickup*, stops].
  const openAdjust = (args: {
    kind: 'pickup' | 'dropoff' | 'stop';
    lat: number;
    lng: number;
    address: string;
    stopIndex?: number;
  }) => {
    if (!Number.isFinite(args.lat) || !Number.isFinite(args.lng)) return;
    expectAdjustResult((r: AdjustResult) => {
      if (r.kind === 'pickup') {
        setPickupLat(r.lat);
        setPickupLng(r.lng);
        setPickupLocation(r.address);
      } else if (r.kind === 'dropoff') {
        setDestination(r.address);
        setSelectedDestCoords({ lat: r.lat, lng: r.lng });
      } else if (r.kind === 'stop' && typeof r.stopIndex === 'number') {
        setStops((prev) => prev.map((s, i) => (i === r.stopIndex ? r.address : s)));
      }
    });
    router.push({
      pathname: '/places/adjust',
      params: {
        kind: args.kind,
        lat: String(args.lat),
        lng: String(args.lng),
        address: args.address,
        stopIndex: args.stopIndex != null ? String(args.stopIndex) : '',
        fallback: '/rider/home',
      },
    } as any);
  };

  // If the user navigates away without confirming, drop the pending listener
  // on unmount so a later adjust session doesn't fire a stale update.
  useEffect(() => clearAdjustExpect, []);

  // When a post-pickup-adjust quote arrives, auto-continue the request if the
  // fare didn't change; otherwise let the user tap Request again on the new
  // amount (handled by the Request button re-enabling once fareEstimate lands).
  useEffect(() => {
    const pending = awaitPickupQuoteRef.current;
    if (!pending) return;
    if (calculatingFare) return;
    if (!fareEstimate) return; // quote failed — fareError already showing
    awaitPickupQuoteRef.current = null;
    const fareBefore = pending.fareBefore;
    if (fareBefore != null && Math.ceil(fareEstimate) === Math.ceil(fareBefore)) {
      requestRide();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calculatingFare, fareEstimate]);

  const chooseLandmarkAsDestination = (lm: Landmark) => {
    if (destDebounceRef.current) clearTimeout(destDebounceRef.current);
    setDestination(lm.name);
    setDestinationSuggestions([]);
    setLandmarkSearchResults([]);
    setSelectedDestCoords({ lat: Number(lm.lat), lng: Number(lm.lng) });
  };

  const chooseSavedAsDestination = (p: SavedPlace) => {
    if (destDebounceRef.current) clearTimeout(destDebounceRef.current);
    setDestination(p.name);
    setDestinationSuggestions([]);
    setLandmarkSearchResults([]);
    setSelectedDestCoords({ lat: Number(p.lat), lng: Number(p.lng) });
  };

  const chooseRecentAsDestination = (r: RecentPlace) => {
    if (destDebounceRef.current) clearTimeout(destDebounceRef.current);
    setDestination(r.name);
    setDestinationSuggestions([]);
    setLandmarkSearchResults([]);
    setSelectedDestCoords({ lat: Number(r.lat), lng: Number(r.lng) });
  };

  const hideRecent = async (r: RecentPlace) => {
    await hideRecentPlace(Number(r.lat), Number(r.lng));
    setRecentPlaces((prev) =>
      prev.filter((x) => !(Number(x.lat) === Number(r.lat) && Number(x.lng) === Number(r.lng))),
    );
  };

  const openSavePlaceModal = () => {
    if (!destination || !selectedDestCoords) return;
    setSaveLabelChoice('Home');
    setSaveCustomLabel('');
    setShowSaveModal(true);
  };

  const commitSavePlace = async () => {
    if (!destination || !selectedDestCoords) return;
    const label =
      saveLabelChoice === 'Custom' ? saveCustomLabel.trim() : saveLabelChoice;
    if (!label) return;
    setSavingPlace(true);
    try {
      const res = await saveSavedPlace({
        label,
        name: destination,
        lat: selectedDestCoords.lat,
        lng: selectedDestCoords.lng,
        address: destination,
      });
      if (!res.success) {
        if (res.error === 'saved_places_limit') {
          Alert.alert('Too many saved places', 'You can save up to 10 places.');
        } else {
          Alert.alert('Could not save', res.error ?? 'Please try again.');
        }
      } else {
        setSavedPlacesReloadToken((x) => x + 1);
        setShowSaveModal(false);
      }
    } finally {
      setSavingPlace(false);
    }
  };

  const onMapLongPress = (e: any) => {
    // Only when the rider has no ride in flight — otherwise the long-press is
    // likely an accidental gesture while riding.
    if (currentRide || panelMode !== 'idle') return;
    const coord = e?.nativeEvent?.coordinate;
    if (!coord) return;
    router.push({ pathname: '/places/add', params: { lat: String(coord.latitude), lng: String(coord.longitude) } } as any);
  };

  const onMapRegionChange = (region: any) => {
    if (landmarksDebounceRef.current) clearTimeout(landmarksDebounceRef.current);
    if (!region || region.latitudeDelta == null || region.latitudeDelta > 0.02) {
      setVisibleLandmarks([]);
      return;
    }
    const halfLat = region.latitudeDelta / 2;
    const halfLng = region.longitudeDelta / 2;
    const minLat = region.latitude - halfLat;
    const maxLat = region.latitude + halfLat;
    const minLng = region.longitude - halfLng;
    const maxLng = region.longitude + halfLng;
    landmarksDebounceRef.current = setTimeout(async () => {
      const items = await fetchLandmarksInView(minLat, maxLat, minLng, maxLng);
      setVisibleLandmarks(items);
    }, 350);
  };

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardVisible(true);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    });
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  useEffect(() => { currentRideRef.current = currentRide; }, [currentRide]);
  useEffect(() => { rideStatusRef.current = rideStatus; }, [rideStatus]);

  const chatUnreadCount = useUnreadMessages(currentRide?.id ?? null, currentUserId);

  useEffect(() => {
    if (currentRide) {
      AsyncStorage.setItem('activeRide', JSON.stringify(currentRide));
      AsyncStorage.setItem('rideStatus', rideStatus);
    } else {
      AsyncStorage.removeItem('activeRide');
      AsyncStorage.removeItem('rideStatus');
    }
  }, [currentRide, rideStatus]);

  const restoreActiveRide = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Check Supabase for active ride first (most reliable)
      const { data: activeRideData } = await supabase
        .from('rides')
        .select('*')
        .eq('rider_id', user.id)
        .in('status', ['requested', 'accepted', 'rider_boarding', 'in_progress', 'arrived_destination', 'payment_pending'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (activeRideData) {
        setCurrentRide(activeRideData);
        setRideStatus(activeRideData.status);
        setHasBoarded(false);
        setBoardingLoading(false);

        subscribeToRideUpdates(activeRideData.id);

        if (activeRideData.driver_id && ['accepted', 'arrived_pickup', 'rider_boarding', 'in_progress'].includes(activeRideData.status)) {
          await fetchDriverInfo(activeRideData.id);
          await startDriverInfoPolling(activeRideData.id);
        } else if (activeRideData.driver_id) {
          await fetchDriverInfo(activeRideData.id);
        }
      }
    } catch (e) {
      console.log('Restore ride error:', e);
    }
  };

  useEffect(() => {
    restoreActiveRide();
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      // Re-check for active ride when tab is focused
      if (!currentRide) {
        restoreActiveRide();
      }
    }, [currentRide])
  );

  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextAppState: AppStateStatus) => {
      if (appStateRef.current.match(/inactive|background/) && nextAppState === 'active') {
        console.log('App came to foreground - restoring ride state');

        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          router.replace('/');
          appStateRef.current = nextAppState;
          return;
        }

        if (currentRide?.id) {
          const { data: ride } = await supabase
            .from('rides')
            .select('*')
            .eq('id', currentRide.id)
            .single();

          if (ride) {
            if (ride.status === 'completed' || ride.status === 'cancelled') {
              // Realtime socket is typically dropped while backgrounded, so the
              // subscription handler's own cleanup may have been missed — mirror it here.
              setShowDriverCard(false);
              setShowFareAcceptModal(false);
              setCurrentRide(null);
              setRideStatus('');
              setDriverInfo(null);
              setEta(null);
              setFinalFare(null);
              setHasBoarded(false);
              if (rideSubscription.current) { supabase.removeChannel(rideSubscription.current); rideSubscription.current = null; }
              stopDriverInfoPolling();
              if (pollIntervalRef.current) { clearInterval(pollIntervalRef.current); pollIntervalRef.current = null; }
              if (dispatchTimeoutRef.current) { clearTimeout(dispatchTimeoutRef.current); dispatchTimeoutRef.current = null; }
              isDispatchingRef.current = false;
              stopDriverTracking();
              if (ride.status === 'cancelled') Alert.alert('Ride Cancelled', 'Your ride was cancelled.');
            } else if (ride.status === 'requested') {
              await handleDriverCancelled(ride);
            } else {
              setCurrentRide(ride);
              setRideStatus(ride.status);
            }
          }
        }
      }
      appStateRef.current = nextAppState;
    });

    return () => subscription.remove();
  }, [currentRide]);

  useEffect(() => {
    requestLocationPermission();
    fetchNearbyDrivers();
    fetchUnreadCount();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      userIdRef.current = user.id;
      setCurrentUserId(user.id);
      supabase.from('profiles').select('zone_id, role').eq('id', user.id).single()
        .then(({ data }: { data: { zone_id: string | null; role: string } | null }) => {
          const zoneId = data?.zone_id ?? null;
          zoneIdRef.current = zoneId;
          if (zoneId) initZoneData(zoneId);
        });
    });
    const interval = setInterval(fetchNearbyDrivers, 5000);
    return () => {
      clearInterval(interval);
      if (rideSubscription.current) supabase.removeChannel(rideSubscription.current);
      stopDriverInfoPolling();
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      if (pulseLoopRef.current) pulseLoopRef.current.stop();
      if (destDebounceRef.current) clearTimeout(destDebounceRef.current);
      if (stopDebounceRef.current) clearTimeout(stopDebounceRef.current);
      if (pickupDebounceRef.current) clearTimeout(pickupDebounceRef.current);
      if (dispatchTimeoutRef.current) clearTimeout(dispatchTimeoutRef.current);
      isDispatchingRef.current = false;
      locationWatcherRef.current?.remove();
    };
  }, []);

  const requestLocationPermission = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Location Required', 'Please enable location to use PragyaGo.');
        return false;
      }
      getCurrentLocation();
      startLocationWatcher();
      return true;
    } catch (e) {
      console.error('Location permission error');
      Alert.alert('Error', 'Could not access location. Please check your settings.');
      return false;
    }
  };

  // Keeps userLat/userLng/location current for the whole session — not gated on
  // ride status, so it keeps running after a ride completes instead of going stale.
  const startLocationWatcher = async () => {
    if (locationWatcherRef.current) return;
    try {
      locationWatcherRef.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 10 },
        (loc) => {
          const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
          setUserLat(coords.latitude);
          setUserLng(coords.longitude);
          setLocation(coords);
          locationRef.current = coords;
        }
      );
    } catch (e) {
      console.log('Location watcher error:', e);
    }
  };

  const getCurrentLocation = async () => {
    try {
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      setLocation(coords);
      setUserLat(coords.latitude);
      setUserLng(coords.longitude);
      locationRef.current = coords;
      setLoading(false);
      mapRef.current?.animateToRegion({ ...coords, latitudeDelta: 0.05, longitudeDelta: 0.05 });

      const { data: { user } } = await supabase.auth.getUser();
      if (user) detectAndAssignZone(coords.latitude, coords.longitude, user.id);
    } catch { setLoading(false); }
  };

  useEffect(() => {
    if (!driverLocation) return;
    setTrackingMarkerTracks(true);
    const t = setTimeout(() => setTrackingMarkerTracks(false), 800);
    return () => clearTimeout(t);
  }, [driverLocation?.latitude, driverLocation?.longitude]);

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

  const fetchNearbyDrivers = async () => {
    try {
      const riderLat = locationRef.current?.latitude ?? null;
      const riderLng = locationRef.current?.longitude ?? null;
      if (riderLat == null || riderLng == null) return;
      const { data, error } = await supabase.rpc('nearby_drivers', {
        p_lat: riderLat,
        p_lng: riderLng,
        p_radius_km: 5,
      });
      if (error) { logPollError('nearby_drivers', error); return; }
      const rows = (data ?? []) as Array<{ id: string; lat: number; lng: number }>;
      // Map to the shape the marker component already consumes.
      setNearbyDrivers(rows.map(r => ({
        id: r.id,
        current_lat: r.lat,
        current_lng: r.lng,
      })));
    } catch (error) { logPollError('nearby_drivers', error); }
  };

  const driverInfoPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const applyRideDriverInfo = (data: any) => {
    // ride_driver_info returns:
    //   { driver_id, profile_id, full_name, phone, avatar_url,
    //     plate_number, pragya_color, rating, total_rides, current_lat, current_lng }
    setDriverInfo(data);
    const loc = locationRef.current;
    if (loc && data.current_lat != null && data.current_lng != null) {
      setEta(calculateETA(data.current_lat, data.current_lng, loc.latitude, loc.longitude));
    }
    if (data.current_lat != null && data.current_lng != null) {
      const coords = {
        latitude: parseFloat(data.current_lat as any),
        longitude: parseFloat(data.current_lng as any),
      };
      if (!Number.isNaN(coords.latitude) && !Number.isNaN(coords.longitude)) {
        setDriverLocation(coords);
        driverLocationAnim.timing({
          latitude: coords.latitude,
          longitude: coords.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
          duration: 1500,
          useNativeDriver: false,
        } as any).start();

        const ride = currentRideRef.current;
        const target = rideStatusRef.current === 'in_progress' && ride?.dropoff_lat
          ? { latitude: ride.dropoff_lat, longitude: ride.dropoff_lng }
          : ride?.pickup_lat
            ? { latitude: ride.pickup_lat, longitude: ride.pickup_lng }
            : locationRef.current;
        if (target) {
          fetchRoute(coords.latitude, coords.longitude, target.latitude, target.longitude);
        } else {
          mapRef.current?.animateCamera({ center: coords }, { duration: 500 });
        }
      }
    }
  };

  const pollRideDriverInfo = async (rideId: string) => {
    try {
      const { data, error } = await supabase.rpc('ride_driver_info', { p_ride_id: rideId });
      if (error) { logPollError('ride_driver_info', error); return; }
      if (!data) return;
      applyRideDriverInfo(data);
    } catch (e) {
      logPollError('ride_driver_info', e);
    }
  };

  const stopDriverInfoPolling = () => {
    if (driverInfoPollRef.current) {
      clearInterval(driverInfoPollRef.current);
      driverInfoPollRef.current = null;
    }
  };

  const startDriverInfoPolling = async (rideId: string) => {
    stopDriverInfoPolling();
    startPulseAnimation();
    await pollRideDriverInfo(rideId);
    driverInfoPollRef.current = setInterval(() => pollRideDriverInfo(rideId), 3000);
  };

  const fetchDriverInfo = async (rideId: string) => {
    try {
      const { data, error } = await supabase.rpc('ride_driver_info', { p_ride_id: rideId });
      if (error || !data) return;
      applyRideDriverInfo(data);
      setShowDriverCard(true);
    } catch (error) { console.error('Error fetching driver info:', error); }
  };

  const startPulseAnimation = () => {
    if (pulseLoopRef.current) pulseLoopRef.current.stop();
    pulseAnim.setValue(0);
    pulseLoopRef.current = Animated.loop(
      Animated.timing(pulseAnim, { toValue: 1, duration: 1500, useNativeDriver: true })
    );
    pulseLoopRef.current.start();
  };

  const stopDriverTracking = () => {
    if (pulseLoopRef.current) { pulseLoopRef.current.stop(); pulseLoopRef.current = null; }
    pulseAnim.setValue(0);
    setDriverLocation(null);
    setRoutePoints([]);
    setRouteDistance(null);
  };

  // Runs after a ride completes — currentRide/rideStatus/driverLocation are already
  // cleared by the 'completed' branch in subscribeToRideUpdates; this just resets the
  // request form and re-centers the map on a fresh GPS fix so it doesn't jump back to
  // wherever the map camera was left (e.g. the dropoff point) once the ride sheet closes.
  const resetAfterRide = async () => {
    setDestination('');
    setFareEstimate(0);
    setPickupLocation('My Current Location');
    pickupAdjustedThisBookingRef.current = false;
    awaitPickupQuoteRef.current = null;
    setSelectedPromoId(null);

    try {
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      setUserLat(coords.latitude);
      setUserLng(coords.longitude);
      setLocation(coords);
      locationRef.current = coords;

      mapRef.current?.animateToRegion({
        ...coords,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }, 1000);
    } catch (e) {
      console.log('Location reset error:', e);
    }
  };

  const fetchRoute = async (originLat: number, originLng: number, destLat: number, destLng: number) => {
    if (!GOOGLE_API_KEY) return;
    try {
      const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${originLat},${originLng}&destination=${destLat},${destLng}&key=${GOOGLE_API_KEY}&mode=driving`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.status !== 'OK' || !data.routes?.length) return;
      const route = data.routes[0];
      const leg = route.legs[0];
      const points = decodePolyline(route.overview_polyline.points);
      setRoutePoints(points);
      if (leg?.distance?.text) setRouteDistance(leg.distance.text);
      if (leg?.duration?.text) setEta(`~${leg.duration.text}`);
      if (points.length > 1) {
        mapRef.current?.fitToCoordinates(points, {
          edgePadding: { top: 80, right: 40, bottom: 220, left: 40 },
          animated: true,
        });
      }
    } catch (err) {
      console.error('Error fetching route:', err);
    }
  };


  const detectAndAssignZone = async (lat: number, lng: number, userId: string) => {
    try {
      // Check if rider already has a zone
      const { data: profile } = await supabase
        .from('profiles')
        .select('zone_id')
        .eq('id', userId)
        .single();

      if (profile?.zone_id) return; // already has zone, no need to reassign

      // Detect zone from coordinates
      const zoneId = await detectZoneFromCoordinates(lat, lng);

      if (zoneId) {
        await supabase
          .from('profiles')
          .update({ zone_id: zoneId })
          .eq('id', userId);
      }
    } catch (e) {
      console.error('Zone assignment error');
    }
  };

  const detectZoneFromCoordinates = async (lat: number, lng: number): Promise<string | null> => {
    try {
      // Find zone where rider is within radius
      let closestZoneId: string | null = null;
      let closestDistance = Infinity;

      for (const [zoneId, center] of Object.entries(ZONE_CENTERS)) {
        const distance = haversineDistanceKm(lat, lng, center.lat, center.lng);
        if (distance <= center.radiusKm && distance < closestDistance) {
          closestDistance = distance;
          closestZoneId = zoneId;
        }
      }

      // If within a zone return it
      if (closestZoneId) return closestZoneId;

      // If not within any zone return nearest zone
      let nearestZoneId: string | null = null;
      let nearestDistance = Infinity;

      for (const [zoneId, center] of Object.entries(ZONE_CENTERS)) {
        const distance = haversineDistanceKm(lat, lng, center.lat, center.lng);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestZoneId = zoneId;
        }
      }

      return nearestZoneId;
    } catch (e) {
      console.error('Zone detection error');
      return null;
    }
  };

  const initZoneData = async (riderZoneId: string) => {
    try {
      const { data: riderZone } = await supabase
        .from('zones')
        .select('id, region_id, boundary_lat_min, boundary_lat_max, boundary_lng_min, boundary_lng_max')
        .eq('id', riderZoneId)
        .single();
      if (!riderZone?.region_id) return;

      const { data: regionZones } = await supabase
        .from('zones')
        .select('id, boundary_lat_min, boundary_lat_max, boundary_lng_min, boundary_lng_max')
        .eq('region_id', riderZone.region_id);
      if (!regionZones || regionZones.length === 0) return;

      regionZoneIdsRef.current = regionZones.map((z: any) => z.id);
    } catch (err) {
      console.error('Error initializing zone data:', err);
    }
  };

  const fetchGooglePlacesSuggestions = async (query: string, lat?: number, lng?: number): Promise<any[]> => {
    if (!GOOGLE_API_KEY) return [];
    try {
      const locationBias = lat != null && lng != null
        ? `&location=${lat},${lng}&radius=20000&strictbounds=false`
        : '';
      const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(query)}&key=${GOOGLE_API_KEY}&components=country:gh${locationBias}&language=en`;
      const response = await fetch(url);
      const data = await response.json();
      if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') return [];
      return (data.predictions ?? []).map((p: any) => ({
        id: `gplace-${p.place_id}`,
        label: p.description,
        placeId: p.place_id,
        source: 'place' as const,
      }));
    } catch (e) {
      console.log('Places fetch error:', e);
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
    } catch { return null; }
  };

  const geocodeLabel = async (label: string): Promise<{ lat: number; lng: number } | null> => {
    if (!GOOGLE_API_KEY || !label.trim()) return null;
    try {
      const params = new URLSearchParams({ address: label, key: GOOGLE_API_KEY, region: 'gh' });
      const lat = location?.latitude;
      const lng = location?.longitude;
      if (lat != null && lng != null) {
        params.set('bounds', `${lat - 0.2},${lng - 0.2}|${lat + 0.2},${lng + 0.2}`);
      }
      const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`);
      const data = await res.json();
      if (data.status !== 'OK' || !data.results?.length) return null;
      const loc = data.results[0].geometry?.location;
      return loc ? { lat: loc.lat, lng: loc.lng } : null;
    } catch { return null; }
  };

  const handleDestinationChange = (text: string) => {
    setDestination(text);
    setSelectedDestCoords(null);
    clearFareState();
    setFareError(null);
    if (destDebounceRef.current) clearTimeout(destDebounceRef.current);
    if (text.length < 2) { setDestinationSuggestions([]); setLandmarkSearchResults([]); return; }
    destDebounceRef.current = setTimeout(async () => {
      setLoadingDestSuggestions(true);
      try {
        searchLandmarks(text, location?.latitude, location?.longitude)
          .then((lms) => setLandmarkSearchResults(lms))
          .catch(() => setLandmarkSearchResults([]));
        const fareZoneIds = regionZoneIdsRef.current.length > 0 ? regionZoneIdsRef.current : zoneIdRef.current;
        const [zoneSuggestions, placeSuggestions] = await Promise.all([
          getFareSuggestions(fareZoneIds, text),
          fetchGooglePlacesSuggestions(text, location?.latitude, location?.longitude),
        ]);
        console.log('Zone suggestions:', zoneSuggestions.length, 'Place suggestions:', placeSuggestions.length);
        const zoneItems = zoneSuggestions.map((z: any, i: number) => ({
          id: `zone-${i}`,
          label: z.to_location,
          fare: z.rider_fare,
          source: 'zone' as const,
        }));
        const combined = [...zoneItems, ...placeSuggestions];
        console.log('Total suggestions set:', combined.length);
        setDestinationSuggestions(combined);
      } catch (e) {
        console.log('Suggestion fetch error:', e);
        setDestinationSuggestions([]);
      }
      finally { setLoadingDestSuggestions(false); }
    }, 500);
  };

  const handlePickupChange = (text: string) => {
    setPickupLocation(text);
    if (text.trim().length === 0) {
      setPickupLat(null);
      setPickupLng(null);
      setPickupLocation('My Current Location');
    }
    if (pickupDebounceRef.current) clearTimeout(pickupDebounceRef.current);
    if (text.length < 2) { setPickupSuggestions([]); return; }
    pickupDebounceRef.current = setTimeout(async () => {
      setLoadingPickupSuggestions(true);
      const results = await fetchGooglePlacesSuggestions(text, location?.latitude, location?.longitude);
      setPickupSuggestions(results);
      setLoadingPickupSuggestions(false);
    }, 500);
  };

  const resetPickupToGPS = () => {
    setPickupLocation('My Current Location');
    setPickupLat(null);
    setPickupLng(null);
    setPickupSuggestions([]);
    setEditingPickup(false);
  };

  const handleStopChange = (text: string) => {
    setNewStop(text);
    if (stopDebounceRef.current) clearTimeout(stopDebounceRef.current);
    if (text.length >= 2) {
      stopDebounceRef.current = setTimeout(async () => {
        setLoadingStopSuggestions(true);
        const results = await fetchGooglePlacesSuggestions(text, location?.latitude, location?.longitude);
        setStopSuggestions(results);
        setLoadingStopSuggestions(false);
      }, 500);
    } else {
      setStopSuggestions([]);
    }
  };

  const addStop = () => {
    if (!newStop.trim()) { Alert.alert('Enter a stop location'); return; }
    if (stops.length >= 3) { Alert.alert('Maximum 3 stops allowed'); return; }
    setStops([...stops, newStop.trim()]);
    setNewStop('');
  };

  const removeStop = (index: number) => {
    setStops(stops.filter((_, i) => i !== index));
  };

  const clearFareState = () => {
    setFareEstimate(null);
    setFareBreakdown(null);
    setDiscountResult(null);
    setOriginalFare(null);
    setQuoteId(null);
    setQuoteExpiresAt(null);
    setDistanceEstimated(false);
    setQuoteData(null);
  };

  const calculateFareAuto = async (): Promise<{ id: string; expiresAt: string | null } | null> => {
    if (!destination.trim()) {
      clearFareState();
      setFareError(null);
      return null;
    }
    const resolvedPickupLat = pickupLat ?? location?.latitude;
    const resolvedPickupLng = pickupLng ?? location?.longitude;
    if (!selectedDestCoords || resolvedPickupLat == null || resolvedPickupLng == null) {
      clearFareState();
      setFareError('Choose your destination from the suggestions');
      return null;
    }

    const requestId = ++quoteRequestIdRef.current;
    setCalculatingFare(true);
    setFareError(null);
    try {
      const { data, error } = await supabase.functions.invoke('quote-fare', {
        body: {
          pickup_lat: resolvedPickupLat,
          pickup_lng: resolvedPickupLng,
          dropoff_lat: selectedDestCoords.lat,
          dropoff_lng: selectedDestCoords.lng,
          destination,
          stops_count: stops.length,
          // Rider chose a specific promotion → honor it. 'none' asks the server
          // to skip the auto-pick. null leaves it to the server.
          ...(selectedPromoId && selectedPromoId !== 'none' ? { discount_id: selectedPromoId } : {}),
          ...(selectedPromoId === 'none' ? { discount_id: null } : {}),
        },
      });

      if (requestId !== quoteRequestIdRef.current) return null; // stale

      if (error || !data || data.error) {
        clearFareState();
        setQuoteData(null);
        const code = data?.error as string | undefined;
        if (code === 'outside_service_area') {
          setFareError("That point is outside PragyaGo's towns. Adjust the pin and try again.");
        } else {
          setFareError("Couldn't get a fare. Please try again.");
        }
        return null;
      }

      const breakdown: FareResult = {
        baseFare: data.base_fare,
        multipliedFare: data.multiplied_fare,
        riderFare: data.rider_fare,
        expectedDistanceKm: data.distance_km,
        source: data.fare_source,
        breakdown: data.breakdown,
      };
      setFareBreakdown(breakdown);
      setDistanceEstimated(!!data.distance_estimated);

      if (data.discount_amount > 0) {
        setDiscountResult({
          discount: { id: 'server' },
          discountAmount: data.discount_amount,
          finalFare: data.final_fare,
          message: data.discount_message ?? null,
        });
        setOriginalFare(data.rider_fare);
      } else {
        setDiscountResult(null);
        setOriginalFare(null);
      }
      setFareEstimate(data.final_fare);
      setQuoteId(data.quote_id);
      setQuoteExpiresAt(data.expires_at ?? null);
      setQuoteData(data);
      return { id: data.quote_id, expiresAt: data.expires_at ?? null };
    } catch (_) {
      if (requestId !== quoteRequestIdRef.current) return null;
      clearFareState();
      setFareError("Couldn't get a fare. Please try again.");
      return null;
    } finally {
      if (requestId === quoteRequestIdRef.current) {
        setCalculatingFare(false);
      }
    }
  };

  useEffect(() => {
    if (selectedDestCoords) {
      calculateFareAuto();
      // Draw the route preview immediately so it feels like one flow — the
      // polyline and fit run in the background while the fare quote resolves.
      const originLat = pickupLat ?? location?.latitude;
      const originLng = pickupLng ?? location?.longitude;
      if (originLat != null && originLng != null) {
        fetchRoute(originLat, originLng, selectedDestCoords.lat, selectedDestCoords.lng);
      }
    } else {
      clearFareState();
      setFareError(null);
      setRoutePoints([]);
    }
  }, [stops, selectedDestCoords, pickupLat, pickupLng, selectedPromoId]);

  const requestedFitDoneRef = useRef<string | null>(null);
  useEffect(() => {
    if (rideStatus !== 'requested' || !currentRide?.id) {
      requestedFitDoneRef.current = null;
      return;
    }
    if (requestedFitDoneRef.current === currentRide.id) return;

    const pickup = currentRide.pickup_lat != null && currentRide.pickup_lng != null
      ? { latitude: Number(currentRide.pickup_lat), longitude: Number(currentRide.pickup_lng) }
      : (userLat != null && userLng != null ? { latitude: userLat, longitude: userLng } : null);
    if (!pickup) return;

    const points = [pickup];
    for (const d of nearbyDrivers) {
      const lat = parseFloat(d.current_lat);
      const lng = parseFloat(d.current_lng);
      if (!isNaN(lat) && !isNaN(lng)) points.push({ latitude: lat, longitude: lng });
    }

    requestedFitDoneRef.current = currentRide.id;
    startPulseAnimation();
    if (points.length >= 2) {
      mapRef.current?.fitToCoordinates(points, {
        edgePadding: { top: 120, right: 60, bottom: 320, left: 60 },
        animated: true,
      });
    } else {
      mapRef.current?.animateToRegion({
        ...pickup,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      });
    }
  }, [rideStatus, currentRide?.id, nearbyDrivers.length, userLat, userLng]);

  const handleDriverCancelled = async (ride: any) => {
    if (ride.status !== 'requested' || (ride.dispatch_attempt ?? 0) <= handledReofferAttemptRef.current) {
      return;
    }
    handledReofferAttemptRef.current = ride.dispatch_attempt;

    setCurrentRide(ride);
    setRideStatus('requested');
    setShowDriverCard(false);
    setDriverInfo(null);
    setEta(null);
    setHasBoarded(false);

    stopDriverInfoPolling();
    stopDriverTracking();

    // Restart the "no drivers accepted" backstop — the first driver's acceptance cleared it,
    // and we now need it running again while we wait for the re-offer to be picked up.
    if (dispatchTimeoutRef.current) {
      clearTimeout(dispatchTimeoutRef.current);
      dispatchTimeoutRef.current = null;
    }
    isDispatchingRef.current = false;
    dispatchToNearestDriver(ride.id);

    Vibration.vibrate([0, 300, 150, 300]);
  };

  const subscribeToRideUpdates = async (rideId: string) => {
    try {
      if (rideSubscription.current) await supabase.removeChannel(rideSubscription.current);
      const channel = supabase
        .channel(`ride-update-${rideId}-${Date.now()}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rides', filter: `id=eq.${rideId}` },
          async (payload) => {
            console.log('Ride UPDATE received, status:', payload.new?.status);
            const ride = payload.new;
            if (ride.id !== rideId) return;
            if (ride.status === 'requested') {
              await handleDriverCancelled(ride);
              return;
            }
            // When the server recalculates the fare mid-ride, surface the
            // banner exactly once per ride by comparing against the previous
            // in-memory flag.
            setCurrentRide((prev: any) => {
              const wasRecalculated = prev?.fare_recalculated === true;
              if (ride.fare_recalculated === true && !wasRecalculated) {
                setShowFareRecalcBanner(true);
              }
              return ride;
            });
            setRideStatus(ride.status);

            if (ride.status === 'accepted' && ride.driver_id) {
              if (dispatchTimeoutRef.current) {
                clearTimeout(dispatchTimeoutRef.current);
                dispatchTimeoutRef.current = null;
              }
              isDispatchingRef.current = false;
              setDispatchAttempt(0);
              Alert.alert('Driver Found!', 'Your Pragya driver is on the way!');
              await fetchDriverInfo(ride.id);
              await startDriverInfoPolling(ride.id);
            } else if (ride.status === 'rider_boarding') {
              setShowDriverCard(false);
              Vibration.vibrate([0, 400, 150, 400]);
            } else if (ride.status === 'in_progress') {
              setShowDriverCard(false);
              Alert.alert('Ride Started! 🎉', 'You are now on your way.');
            } else if (ride.status === 'arrived_destination' || ride.status === 'payment_pending') {
              // Driver has reached the destination — stop live route/pulse tracking,
              // but leave the driver marker visible at its last known position.
              if (pulseLoopRef.current) { pulseLoopRef.current.stop(); pulseLoopRef.current = null; }
              pulseAnim.setValue(0);
              setRoutePoints([]);
              setRouteDistance(null);
              const newFare = ride.final_fare_ghs || ride.fare_ghs;
              setFinalFare(newFare);
              // paymentPanel handles the rest automatically (rideStatus is already set above,
              // and it renders whenever rideStatus is 'arrived_destination' or 'payment_pending')
              if (ride.final_fare_ghs && Math.abs(ride.final_fare_ghs - ride.fare_ghs) > 0.5) {
                setShowFareAcceptModal(true);
              }
            } else if (ride.status === 'completed') {
              setShowDriverCard(false);
              setShowFareAcceptModal(false);
              setCompletedRide(ride);
              setShowReceiptModal(true);
              sendReceiptEmail(ride);
              setCurrentRide(null);
              setRideStatus('');
              setRiderConfirmedPayment(false);
              setFinalFare(null);
              setHasBoarded(false);
              if (rideSubscription.current) supabase.removeChannel(rideSubscription.current);
              stopDriverInfoPolling();
              if (pollIntervalRef.current) { clearInterval(pollIntervalRef.current); pollIntervalRef.current = null; }
              stopDriverTracking();
              await resetAfterRide();
            } else if (ride.status === 'cancelled') {
              Alert.alert('Ride Cancelled', 'Your ride was cancelled.');
              setShowDriverCard(false);
              setShowFareAcceptModal(false);
              setCurrentRide(null);
              setRideStatus('');
              setDriverInfo(null);
              setEta(null);
              setFinalFare(null);
              setHasBoarded(false);
              if (rideSubscription.current) supabase.removeChannel(rideSubscription.current);
              stopDriverInfoPolling();
              if (pollIntervalRef.current) { clearInterval(pollIntervalRef.current); pollIntervalRef.current = null; }
              if (dispatchTimeoutRef.current) { clearTimeout(dispatchTimeoutRef.current); dispatchTimeoutRef.current = null; }
              isDispatchingRef.current = false;
              stopDriverTracking();
            }
          });
      channel.subscribe((status) => {
        console.log('Rider subscription status:', status);
      });
      rideSubscription.current = channel;
    } catch (e) {
      console.error('Ride subscription error');
    }
  };

  const pollRideStatus = async (rideId: string) => {
    try {
      const { data: ride, error } = await supabase.from('rides').select('*').eq('id', rideId).single();
      if (error) { logPollError('pollRideStatus', error); return; }
      if (ride && ride.status !== rideStatusRef.current) {
        console.log('Poll detected ride status change:', ride.status);
        if (ride.status === 'requested') {
          await handleDriverCancelled(ride);
          return;
        }
        setCurrentRide(ride);
        setRideStatus(ride.status);
      }
    } catch (e) {
      logPollError('pollRideStatus', e);
    }
  };

  const confirmBoarding = async (rideId: string) => {
    if (boardingLoading) return; // prevent double tap
    setBoardingLoading(true);
    setHasBoarded(true); // optimistic — hides the button immediately, ahead of the DB round-trip
    try {
      const { error } = await supabase.from('rides').update({ rider_confirmed_boarding: true }).eq('id', rideId).in('status', ['accepted', 'arrived_pickup', 'rider_boarding']);
      if (error) {
        Alert.alert('Error', error.message);
        setHasBoarded(false);
        return;
      }
      if (currentRide) setCurrentRide({ ...currentRide, rider_confirmed_boarding: true });
      if (currentRide?.id) {
        const driverToken = await getPartnerToken(currentRide.id);
        if (driverToken) {
          await sendPushNotification(
            driverToken,
            '✅ Rider Confirmed Boarding!',
            'The rider has confirmed they are on board. You can start the ride.',
            { type: 'boarding_confirmed', rideId },
            'ride-updates'
          );
        }
      }
    } catch (e) {
      console.log('Boarding error:', e);
      setHasBoarded(false);
    } finally {
      setBoardingLoading(false);
    }
  };

  const acceptNewFare = async () => {
    if (!currentRide) return;
    try {
      const { error } = await supabase.from('rides').update({ fare_accepted: true }).eq('id', currentRide.id);

      if (error) {
        Alert.alert('Error', 'Could not accept fare. Please try again.');
        return;
      }

      setShowFareAcceptModal(false);
      setFinalFare(finalFare);
      // paymentPanel will show automatically since rideStatus is payment_pending
    } catch (e) {
      Alert.alert('Error', "Couldn't connect. Check your internet and try again.");
    }
  };

  const sendReceiptEmail = async (ride: any) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token || !ride?.id) return;

      await fetch('https://admin.pragyago.com/api/ride-receipt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ride_id: ride.id }),
      });
    } catch (e) {
      console.log('Receipt email error:', e);
    }
  };

  const fetchGoCashBalance = async () => {
    if (!GO_CASH_ENABLED) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from('profiles')
      .select('go_cash_balance')
      .eq('id', user.id)
      .single();
    if (data) setGoCashBalance(parseFloat(data.go_cash_balance || '0'));
  };

  useEffect(() => {
    if (!GO_CASH_ENABLED) return;
    if (rideStatus === 'arrived_destination' || rideStatus === 'payment_pending') {
      fetchGoCashBalance();
    }
  }, [rideStatus]);

  const confirmPayment = async (ride: any, fare: number | string) => {
    const fareAmount = typeof fare === 'string' ? parseFloat(fare) : fare;

    if (ride.payment_method === 'go_cash') {
      const { data, error } = await supabase.rpc('process_go_cash_payment', {
        p_ride_id: ride.id,
        p_rider_id: ride.rider_id,
        p_driver_id: ride.driver_id,
        p_amount: fareAmount,
      });

      if (error || !data?.success) {
        Alert.alert('Payment Failed', data?.error || 'Could not process Go Cash payment. Please try again.');
        return;
      }

      setRiderConfirmedPayment(true);
      setGoCashBalance(prev => prev - fareAmount);
      Alert.alert(
        '✅ Payment Sent!',
        `GH₵ ${Math.ceil(fareAmount)} has been deducted from your Go Cash wallet.\n\nRemaining balance: GH₵ ${(goCashBalance - fareAmount).toFixed(2)}`,
        [{ text: 'OK' }]
      );

      if (ride.id) {
        const driverToken = await getPartnerToken(ride.id);
        if (driverToken) {
          await sendPushNotification(
            driverToken,
            '💰 Go Cash Payment Received!',
            `GH₵ ${fareAmount} has been sent from rider's Go Cash wallet.`,
            { type: 'payment_confirmed', rideId: ride.id },
            'ride-updates'
          );
        }
      }
      return;
    }

    // Cash payment - existing flow unchanged
    setRiderConfirmedPayment(true);
    const { error: updateError } = await supabase
      .from('rides')
      .update({ rider_confirmed_payment: true })
      .eq('id', ride.id);

    if (updateError) {
      setRiderConfirmedPayment(false);
      Alert.alert('Error', 'Could not confirm payment. Please try again.');
      return;
    }

    Alert.alert('Payment Confirmed!', 'Waiting for driver to confirm...');

    if (ride.id) {
      const driverToken = await getPartnerToken(ride.id);
      if (driverToken) {
        await sendPushNotification(
          driverToken,
          '💰 Payment Confirmed!',
          `Payment of GH₵ ${fareAmount} confirmed via ${ride.payment_method === 'cash' ? 'Cash' : 'Go Cash'}.`,
          { type: 'payment_confirmed', rideId: ride.id },
          'ride-updates'
        );
      }
    }
  };

  const handleSOS = async () => {
    if (sosSending) return // prevent double tap

    Alert.alert(
      '🚨 Emergency SOS',
      'Are you in danger? This will alert PragyaGo and your emergency contact.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send SOS',
          style: 'destructive',
          onPress: async () => {
            setSosSending(true)
            try {
              // Get current location - fall back to last known if it fails
              let lat = userLat
              let lng = userLng

              try {
                const location = await Location.getCurrentPositionAsync({
                  accuracy: Location.Accuracy.Balanced,
                })
                lat = location.coords.latitude
                lng = location.coords.longitude
              } catch (e) {
                console.error('Location error - using last known')
              }

              if (!lat || !lng) {
                Alert.alert(
                  'Location Unavailable',
                  'Could not get your location. Please call 191 directly.',
                  [{ text: 'Call 191', onPress: () => Linking.openURL('tel:191') }]
                )
                return
              }

              const { data: { user } } = await supabase.auth.getUser()
              if (!user) {
                Alert.alert(
                  'SOS Failed',
                  'Could not send SOS alert. Please call emergency services directly.',
                  [
                    { text: 'Call Police (191)', onPress: () => Linking.openURL('tel:191') },
                    { text: 'Call Ambulance (193)', onPress: () => Linking.openURL('tel:193') },
                  ]
                )
                return
              }

              const rideId = currentRide?.id || null

              // Save SOS alert
              const { error: sosError } = await supabase
                .from('sos_alerts')
                .insert({
                  ride_id: rideId,
                  user_id: user.id,
                  user_role: 'rider',
                  lat,
                  lng,
                  triggered_at: new Date().toISOString(),
                })

              if (sosError) {
                Alert.alert(
                  'SOS Failed',
                  'Could not send SOS alert. Please call emergency services directly.',
                  [
                    { text: 'Call Police (191)', onPress: () => Linking.openURL('tel:191') },
                    { text: 'Call Ambulance (193)', onPress: () => Linking.openURL('tel:193') },
                  ]
                )
                return
              }

              // Update ride if active
              if (rideId) {
                const { error: rideError } = await supabase.from('rides').update({
                  sos_triggered: true,
                  sos_triggered_at: new Date().toISOString(),
                  sos_location_lat: lat,
                  sos_location_lng: lng,
                }).eq('id', rideId)
                if (rideError) {
                  console.error('SOS ride update error')
                  Alert.alert('SOS Error', 'Could not attach SOS to your ride. Your alert was still sent — please contact support.')
                }
              }

              Alert.alert(
                '🚨 SOS Sent!',
                `Your emergency alert has been sent to PragyaGo support.\n\nYour location has been recorded.\n\nPlease call Ghana Police: 191\nAmbulance: 193\nFire: 192`,
                [
                  { text: 'Call Police (191)', onPress: () => Linking.openURL('tel:191') },
                  { text: 'OK' },
                ]
              )
            } catch (e) {
              Alert.alert(
                'SOS Failed',
                'Could not send SOS alert. Please call emergency services directly.',
                [{ text: 'Call 191', onPress: () => Linking.openURL('tel:191') }]
              )
            } finally {
              setSosSending(false)
            }
          },
        },
      ]
    )
  }

  const dispatchToNearestDriver = async (rideId: string) => {
    if (isDispatchingRef.current) return;
    isDispatchingRef.current = true;

    try {
      const { data: rideRow } = await supabase
        .from('rides')
        .select('zone_id, status')
        .eq('id', rideId)
        .single();

      if (!rideRow || rideRow.status !== 'requested') return;

      // Broadcast model: all online drivers in the zone see the ride via their
      // realtime subscription. We just set a 2-minute cancellation backstop.
      dispatchTimeoutRef.current = setTimeout(async () => {
        const { data: check } = await supabase
          .from('rides')
          .select('status')
          .eq('id', rideId)
          .single();

        if (check?.status === 'requested') {
          const { error: autoCancelError } = await supabase.from('rides')
            .update({
              status: 'cancelled',
              cancellation_reason: 'No drivers accepted',
            })
            .eq('id', rideId)
            .eq('status', 'requested');
          if (autoCancelError) {
            Alert.alert('Error', 'Could not cancel the request automatically. Please try again.');
          }

          setCurrentRide(null);
          setRideStatus('');
          isDispatchingRef.current = false;
          Alert.alert(
            'No Drivers Available',
            'No drivers accepted your ride. Please try again.'
          );
        }
      }, 120000);
    } catch (e) {
      console.error('Dispatch error');
      isDispatchingRef.current = false;
    }
  };

  const requestRide = async () => {
    if (requestingRef.current) return; // synchronous guard — instant, no re-render lag

    // Uber-style: first tap on Request opens the pickup-adjust map. The
    // listener writes the new pickup and arms awaitPickupQuoteRef so the
    // post-quote watcher auto-continues iff the fare didn't change.
    if (!pickupAdjustedThisBookingRef.current) {
      if (!location) { Alert.alert('Location Error', 'Could not get your location.'); return; }
      const originLat = pickupLat ?? location.latitude;
      const originLng = pickupLng ?? location.longitude;
      if (!Number.isFinite(originLat) || !Number.isFinite(originLng)) return;
      awaitPickupQuoteRef.current = { fareBefore: fareEstimate };
      expectAdjustResult((r) => {
        if (r.kind !== 'pickup') return;
        setPickupLat(r.lat);
        setPickupLng(r.lng);
        setPickupLocation(r.address);
        pickupAdjustedThisBookingRef.current = true;
      });
      router.push({
        pathname: '/places/adjust',
        params: {
          kind: 'pickup',
          lat: String(originLat),
          lng: String(originLng),
          address: pickupLat ? pickupLocation : '',
          fallback: '/rider/home',
        },
      } as any);
      return;
    }

    requestingRef.current = true;
    setRequesting(true);
    try {
    if (!destination.trim()) { Alert.alert('Enter Destination', 'Please enter your final destination.'); return; }
    if (!location) { Alert.alert('Location Error', 'Could not get your location.'); return; }
    if (!fareEstimate) { Alert.alert('Estimate Fare', 'Please estimate fare first.'); return; }
    if (selectedDestCoords && userLat != null && userLng != null) {
      const distanceDiff = Math.abs(selectedDestCoords.lat - userLat) + Math.abs(selectedDestCoords.lng - userLng);
      if (distanceDiff < 0.001) {
        Alert.alert('Invalid destination', 'Your destination cannot be the same as your current location.');
        return;
      }
    }

    // Rate limit check
    const now = Date.now();
    if (lastRequestTime > 0 && now - lastRequestTime < REQUEST_COOLDOWN) {
      const secondsLeft = Math.ceil((REQUEST_COOLDOWN - (now - lastRequestTime)) / 1000);
      Alert.alert('Please wait', `You can request another ride in ${secondsLeft} seconds.`);
      return;
    }

    if (GO_CASH_ENABLED && paymentMethod === 'go_cash' && fareEstimate != null && goCashBalance < fareEstimate) {
      Alert.alert(
        'Top up Go Cash',
        `Your Go Cash balance (GH₵ ${goCashBalance.toFixed(2)}) is not enough for this fare (GH₵ ${Math.ceil(fareEstimate)}).`,
        [
          { text: 'Top Up', onPress: () => router.push('/rider-screens/gocash' as any) },
          { text: 'Pay with Cash', onPress: () => setPaymentMethod('cash') },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }

    // nearbyDrivers is kept fresh by a 5s poll (fetchNearbyDrivers) using the same
    // is_online + current_lat/lng filter, so it doubles as the "any driver online" check.
    if (nearbyDrivers.length === 0) {
      Alert.alert(
        'No Drivers Available',
        'There are no drivers available in your area right now. Please try again in a few minutes.',
        [{ text: 'OK' }]
      );
      return;
    }

    setRequesting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { Alert.alert('Error', 'Please login first.'); setRequesting(false); return; }
      const allStops = stops.map((stop, index) => ({ order: index + 1, address: stop, completed: false }));
      const resolvedPickupLat = pickupLat ?? location.latitude;
      const resolvedPickupLng = pickupLng ?? location.longitude;
      const pickupAddress = pickupLocation === 'My Current Location'
        ? await reverseGeocode(resolvedPickupLat, resolvedPickupLng)
        : pickupLocation;

      // Require a fresh quote. Re-quote when within 30s of expiry (or missing).
      let activeQuoteId = quoteId;
      const expiryMs = quoteExpiresAt ? new Date(quoteExpiresAt).getTime() : 0;
      if (!activeQuoteId || expiryMs - Date.now() < 30_000) {
        const q = await calculateFareAuto();
        if (!q) {
          Alert.alert('Error', "Couldn't get a fare. Please try again.");
          return;
        }
        activeQuoteId = q.id;
      }

      const { data: rpcResult, error: rpcError } = await supabase.rpc('create_ride_from_quote', {
        p_quote_id: activeQuoteId,
        p_pickup_address: pickupAddress,
        p_dropoff_address: destination,
        p_stops: allStops,
        p_payment_method: GO_CASH_ENABLED ? paymentMethod : 'cash',
      });

      if (rpcError) {
        Alert.alert('Error', rpcError.message ?? 'Could not create ride request. Please try again.');
        return;
      }

      if (!rpcResult?.success) {
        const code = rpcResult?.error;
        if (code === 'phone_not_verified') {
          Alert.alert('Please verify your phone number to continue');
          router.replace('/auth/verify-phone' as any);
          return;
        }
        if (code === 'quote_expired' || code === 'quote_used' || code === 'quote_not_found') {
          const q = await calculateFareAuto();
          if (q) {
            Alert.alert('Fare updated', `Your fare is now GH₵ ${fareEstimate != null ? Math.ceil(fareEstimate) : '--'}. Tap Request again to confirm.`);
          } else {
            Alert.alert('Error', "Couldn't refresh the fare. Please try again.");
          }
          return;
        }
        if (code === 'invalid_payment_method') {
          Alert.alert('Please choose Cash or Go Cash');
          return;
        }
        if (code === 'discount_unavailable') {
          const q = await calculateFareAuto();
          if (q) {
            Alert.alert('Discount no longer available', `Your fare is now GH₵ ${fareEstimate != null ? Math.ceil(fareEstimate) : '--'}. Tap Request again to confirm.`);
          } else {
            Alert.alert('Error', "Couldn't refresh the fare. Please try again.");
          }
          return;
        }
        Alert.alert('Error', code || 'Could not create ride request. Please try again.');
        return;
      }

      const ride = rpcResult.ride;
      setCurrentRide(ride); setRideStatus('requested');
      setLastRequestTime(Date.now());
      setHasBoarded(false);
      setBoardingLoading(false);
      setDispatchAttempt(0);
      handledReofferAttemptRef.current = 0;
      await subscribeToRideUpdates(ride.id);
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = setInterval(() => pollRideStatus(ride.id), 5000);

      // Sequential dispatch owns the "no driver responded" cancellation + alert from
      // here — dispatchToNearestDriver cascades through drivers on its own 30s timeout
      // and cancels the ride itself once no more candidates are left.
      dispatchToNearestDriver(ride.id);

      Alert.alert('Ride Requested 🛺', stops.length > 0 ? `Finding a driver... ${stops.length} stop(s) added.` : 'Finding a nearby driver...');
      setDestination(''); setStops([]);
      clearFareState();
      setFareError(null);
      setPickupLocation('My Current Location'); setPickupLat(null); setPickupLng(null);
      pickupAdjustedThisBookingRef.current = false;
      awaitPickupQuoteRef.current = null;
      setSelectedPromoId(null);
    } catch (error: any) {
      console.error('Ride request error:', error?.code || 'unknown');
      Alert.alert('Error', error?.message || 'Could not request ride. Please try again.');
    }
    finally { setRequesting(false); }
    } finally {
      requestingRef.current = false;
      setRequesting(false);
    }
  };

  const handleShareRide = async () => {
    try {
      const driverName = driverInfo?.full_name || 'Your driver';
      const plateNumber = driverInfo?.plate_number || '';
      const pragyaColor = driverInfo?.pragya_color || '';
      const pickup = currentRide?.pickup_address || 'Current location';
      const dropoff = currentRide?.dropoff_address || 'Destination';

      const message = `🛺 I'm on a PragyaGo ride!\n\nDriver: ${driverName}\nPragya: ${pragyaColor} - ${plateNumber}\nFrom: ${pickup}\nTo: ${dropoff}\n\nTrack my ride on PragyaGo`;

      await Share.share({
        message: message,
        title: 'Track My PragyaGo Ride'
      });
    } catch (e) {
      console.error('Share error:', e);
    }
  };

  const handleCancelRide = () => {
    setShowCancelReasonModal(true);
  };

  const cancelRide = async (reason: string) => {
    if (!currentRide) return;
    setCancellingRide(true);
    try {
      const { error } = await supabase
        .from('rides')
        .update({ status: 'cancelled', cancellation_reason: reason, cancelled_by: 'rider' })
        .eq('id', currentRide.id);

      if (error) {
        Alert.alert('Error', 'Could not cancel ride. Please try again.');
        return;
      }

      // Only reset state if cancellation actually succeeded
      setCurrentRide(null); setRideStatus(''); setDriverInfo(null);
      setShowDriverCard(false); setEta(null); setFinalFare(null);
      if (rideSubscription.current) await supabase.removeChannel(rideSubscription.current);
      stopDriverInfoPolling();
      if (pollIntervalRef.current) { clearInterval(pollIntervalRef.current); pollIntervalRef.current = null; }
      if (dispatchTimeoutRef.current) { clearTimeout(dispatchTimeoutRef.current); dispatchTimeoutRef.current = null; }
      isDispatchingRef.current = false;
      stopDriverTracking();
      setShowCancelReasonModal(false);
      setCancelReason('');
      setOtherCancelReason('');
      Alert.alert('Ride Cancelled', 'Your ride has been cancelled.');
    } catch (e) {
      Alert.alert('Error', "Couldn't connect. Check your internet and try again.");
    } finally {
      setCancellingRide(false);
    }
  };

  const confirmCancelRide = () => {
    if (!currentRide?.id) {
      Alert.alert('Error', 'No active ride found');
      return;
    }
    if (!cancelReason) { Alert.alert('Select a reason', 'Please choose why you are cancelling.'); return; }
    if (cancelReason === 'Other reason' && !otherCancelReason.trim()) {
      Alert.alert('Enter a reason', 'Please describe your reason for cancelling.');
      return;
    }
    const finalReason = cancelReason === 'Other reason' ? otherCancelReason.trim() : cancelReason;
    cancelRide(finalReason);
  };

  const submitRating = async () => {
    if (selectedRating === 0) { Alert.alert('Please select a rating'); return; }
    setSubmittingRating(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !completedRide || !driverInfo) return;
      const { error } = await supabase.from('ratings').insert([{
        ride_id: completedRide.id, rated_by: user.id,
        rated_user: driverInfo.profile_id, score: selectedRating,
        comment: ratingComment.trim() || null,
        created_at: new Date().toISOString(),
      }]);

      if (error) {
        Alert.alert('Error', 'Could not submit rating. Please try again.');
        return;
      }

      // Only close the modal and clear state if the insert actually succeeded
      Alert.alert('Thank you!', `You rated your driver ${selectedRating} star${selectedRating > 1 ? 's' : ''}!`);
      setShowRatingModal(false);
      setSelectedRating(0); setRatingComment(''); setCompletedRide(null); setDriverInfo(null); setEta(null);
    } catch (error) {
      console.error('Error submitting rating:', error);
      Alert.alert('Error', "Couldn't connect. Check your internet and try again.");
    } finally {
      setSubmittingRating(false);
    }
  };

  const fetchUnreadCount = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { count, error } = await supabase
        .from('user_notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false);
      if (error) { logPollError('fetchUnreadCount', error); return; }
      setUnreadCount(count ?? 0);
    } catch (e) {
      logPollError('fetchUnreadCount', e);
    }
  };

  const getRideStatusLabel = () => {
    if (rideStatus === 'requested') return '🔍 Finding your Pragya...';
    if (rideStatus === 'accepted') {
      const parts = [routeDistance, eta ? `ETA: ${eta}` : null].filter(Boolean).join('  ·  ');
      return `🛺 Driver on the way!${parts ? `  ${parts}` : ''}`;
    }
    if (rideStatus === 'rider_boarding') return '🛺 Driver has arrived!';
    if (rideStatus === 'in_progress') {
      return `🎉 Ride in progress${routeDistance ? `  ·  ${routeDistance} to go` : ''}${eta ? `  ·  ${eta}` : ''}`;
    }
    if (rideStatus === 'arrived_destination') return '📍 Arrived at destination';
    if (rideStatus === 'payment_pending') return '💰 Confirm payment';
    return '';
  };

  // Prefer the ride row's current final_fare_ghs so a mid-ride
  // fare_recalculated update flows straight into the payment panel without
  // needing a user action. Fall back to the stashed finalFare, then the row's
  // historical discounted_fare / fare_ghs for older rides.
  const displayFare = parseFloat(String(
    currentRide?.final_fare_ghs
      ?? (finalFare != null ? finalFare : (currentRide?.discounted_fare ?? currentRide?.fare_ghs ?? 0))
  ));
  const driverInitials = (driverInfo?.full_name || '')
    .split(' ').map((n: string) => n[0]).filter(Boolean).join('').toUpperCase().slice(0, 2) || '?';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
      {!keyboardVisible && (
      <View style={styles.mapContainer}>
        <TouchableOpacity
          style={[styles.bellBtn, { top: insets.top + 12, right: 16 }]}
          onPress={() => router.push('/notifications' as any)}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
        >
          <Feather name="bell" size={22} color={theme.text} />
          {unreadCount > 0 ? (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>{unreadCount}</Text>
            </View>
          ) : null}
        </TouchableOpacity>

        {currentRide && eta && ['accepted', 'rider_boarding', 'in_progress'].includes(rideStatus) ? (
          <View
            onLayout={(e) => setTopBannerHeight(e.nativeEvent.layout.height)}
            style={{
            position: 'absolute',
            top: insets.top + 60,
            left: 16,
            right: 16,
            zIndex: 15,
            backgroundColor: theme.card,
            borderRadius: 14,
            padding: 14,
            flexDirection: 'row',
            alignItems: 'center',
            elevation: 8,
            shadowColor: '#000',
            shadowOpacity: 0.15,
            shadowRadius: 8,
          }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>
                {rideStatus === 'accepted' ? 'Driver arriving in' :
                 rideStatus === 'rider_boarding' ? 'Driver is waiting' :
                 'Arriving at destination in'}
              </Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: theme.text }}>
                {rideStatus === 'rider_boarding' ? 'Board your Pragya' : eta}
              </Text>
              {routeDistance && rideStatus === 'accepted' ? (
                <Text style={{ fontSize: 13, color: theme.textSecondary, marginTop: 2 }}>
                  {routeDistance} away
                </Text>
              ) : null}
            </View>
            <View style={{
              width: 48, height: 48, borderRadius: 24,
              backgroundColor: theme.green,
              justifyContent: 'center', alignItems: 'center',
            }}>
              <Text style={{ fontSize: 24 }}>🛺</Text>
            </View>
          </View>
        ) : null}

        {currentRide && ['arrived_destination', 'payment_pending'].includes(rideStatus) ? (
          <View
            onLayout={(e) => setTopBannerHeight(e.nativeEvent.layout.height)}
            style={{
            position: 'absolute',
            top: 64,
            left: 16,
            right: 16,
            zIndex: 15,
            backgroundColor: theme.card,
            borderRadius: 14,
            padding: 14,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            elevation: 8,
            shadowColor: '#000',
            shadowOpacity: 0.15,
            shadowRadius: 8,
          }}>
            <Feather name="check-circle" size={22} color={theme.green} />
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.text }}>You have arrived!</Text>
          </View>
        ) : null}

        {currentRide && showFareRecalcBanner ? (
          <View
            style={{
              position: 'absolute',
              top: insets.top + 12 + (topBannerHeight > 0 ? topBannerHeight + 56 : 60),
              left: 16, right: 16,
              zIndex: 20,
              backgroundColor: theme.amberLight ?? theme.greenLight,
              borderRadius: 12,
              padding: 12,
              flexDirection: 'row', alignItems: 'center',
              elevation: 6,
              shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8,
            }}
          >
            <Feather name="alert-circle" size={18} color={theme.amber ?? theme.green} style={{ marginRight: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                Fare recalculated — GH₵ {Number(currentRide.final_fare_ghs ?? currentRide.fare_ghs ?? 0).toFixed(2)}
              </Text>
              {currentRide.fare_adjustment_reason ? (
                <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 2 }} numberOfLines={2}>
                  {currentRide.fare_adjustment_reason}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={() => setShowFareRecalcBanner(false)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Dismiss fare recalculated"
            >
              <Feather name="x" size={18} color={theme.text} />
            </TouchableOpacity>
          </View>
        ) : null}

        {currentRide ? (
          <TouchableOpacity
            onPress={handleSOS}
            accessibilityRole="button"
            accessibilityLabel="Emergency SOS"
            style={{
              position: 'absolute',
              // Sit under the status bar + whichever ride banner is showing
              // (ETA card or "arrived" card) so the SOS never overlaps text.
              top: insets.top + 12 + (topBannerHeight > 0 ? topBannerHeight + 56 : 0),
              left: 16,
              width: 52, height: 52,
              borderRadius: 26,
              backgroundColor: theme.red,
              justifyContent: 'center',
              alignItems: 'center',
              elevation: 8,
              shadowColor: theme.red,
              shadowOpacity: 0.5,
              shadowRadius: 8,
              zIndex: 100,
            }}
          >
            <ButtonText style={{ color: '#fff', fontSize: 11 }}>SOS</ButtonText>
          </TouchableOpacity>
        ) : null}

        {loading || !location ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#2563eb" />
            <Text style={styles.loadingText}>Getting your location...</Text>
          </View>
        ) : (
          <MapView ref={mapRef} style={styles.map} provider={PROVIDER_GOOGLE} customMapStyle={customMapStyle} mapType="standard" zoomEnabled={true} scrollEnabled={true}
            showsUserLocation={Platform.OS === 'android'}
            showsMyLocationButton={false}
            toolbarEnabled={false}
            mapPadding={{ top: 0, right: 0, bottom: 96, left: 0 }}
            onLongPress={onMapLongPress}
            onRegionChangeComplete={onMapRegionChange}
            initialRegion={{ latitude: location.latitude, longitude: location.longitude, latitudeDelta: 0.05, longitudeDelta: 0.05 }}>
            {userLat != null && userLng != null ? (
              <Marker
                coordinate={{ latitude: userLat, longitude: userLng }}
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={rideStatus === 'requested' ? true : userMarkerTracks}
              >
                <View collapsable={false} style={{ alignItems: 'center', justifyContent: 'center', width: 80, height: 80 }}>
                  {rideStatus === 'requested' ? (
                    <Animated.View
                      style={{
                        position: 'absolute',
                        width: 70, height: 70, borderRadius: 35,
                        backgroundColor: 'rgba(24,95,165,0.25)',
                        transform: [{ scale: pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.6] }) }],
                        opacity: pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
                      }}
                    />
                  ) : null}
                  {/* Outer pulse ring */}
                  <View style={{
                    position: 'absolute',
                    width: 56, height: 56, borderRadius: 28,
                    backgroundColor: 'rgba(24,95,165,0.12)',
                  }} />
                  {/* Middle ring */}
                  <View style={{
                    position: 'absolute',
                    width: 36, height: 36, borderRadius: 18,
                    backgroundColor: 'rgba(24,95,165,0.2)',
                  }} />
                  {/* Center dot */}
                  <View style={{
                    width: 20, height: 20, borderRadius: 10,
                    backgroundColor: '#185FA5',
                    borderWidth: 3,
                    borderColor: 'white',
                    elevation: 8,
                    shadowColor: '#185FA5',
                    shadowOpacity: 0.5,
                    shadowRadius: 6,
                  }} />
                </View>
              </Marker>
            ) : null}
            {visibleLandmarks.map((lm) => (
              <Marker
                key={`lm-${lm.id}`}
                coordinate={{ latitude: Number(lm.lat), longitude: Number(lm.lng) }}
                anchor={{ x: 0.5, y: 1 }}
                title={lm.name}
                tracksViewChanges={false}
              >
                <View style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  backgroundColor: theme.card,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: theme.border,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  elevation: 3,
                }}>
                  <Text style={{ fontSize: 13 }}>{PLACE_CATEGORY_ICON[lm.category] ?? '📍'}</Text>
                </View>
              </Marker>
            ))}
            {nearbyDrivers.map((driver) => (
              <NearbyDriverMarker key={driver.id} driver={driver}>
                <View collapsable={false} style={{
                  width: 44, height: 44, borderRadius: 22,
                  backgroundColor: theme.green,
                  borderWidth: 2.5,
                  borderColor: 'white',
                  justifyContent: 'center',
                  alignItems: 'center',
                  elevation: 6,
                  shadowColor: theme.green,
                  shadowOpacity: 0.4,
                  shadowRadius: 6,
                }}>
                  <Image source={TRICYCLE_ICON} style={{ width: 26, height: 26, borderRadius: 13 }} resizeMode="contain" />
                </View>
              </NearbyDriverMarker>
            ))}
            {driverLocation ? (
              <MarkerAnimated
                coordinate={driverLocationAnim}
                title="Your Driver"
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={trackingMarkerTracks}
              >
                <View collapsable={false} style={styles.trackingMarkerWrap}>
                  <Animated.View
                    style={[
                      styles.pulseCircle,
                      {
                        transform: [{ scale: pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.8] }) }],
                        opacity: pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
                      },
                    ]}
                  />
                  <View style={styles.tricycleMarker}>
                    <Image source={TRICYCLE_ICON} style={{ width: 28, height: 28, borderRadius: 14 }} resizeMode="contain" />
                  </View>
                </View>
              </MarkerAnimated>
            ) : null}
            {routePoints.length > 1 ? (
              <Polyline coordinates={routePoints} strokeColor={theme.green} strokeWidth={4} />
            ) : null}
          </MapView>
        )}
        {!loading && userLat != null && userLng != null ? (
          <TouchableOpacity
            style={styles.locateMeBtn}
            accessibilityRole="button"
            accessibilityLabel="Recenter map on my location"
            onPress={() => {
              mapRef.current?.animateToRegion({
                latitude: userLat,
                longitude: userLng,
                latitudeDelta: 0.05,
                longitudeDelta: 0.05,
              });
            }}
          >
            <Feather name="navigation" size={20} color={theme.blue} />
          </TouchableOpacity>
        ) : null}
      </View>
      )}

      {currentRide ? (
        <View
          style={{
            backgroundColor: theme.card,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingHorizontal: 20,
            paddingTop: 16,
            paddingBottom: Math.max(insets.bottom, 16),
            elevation: 8,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -4 },
            shadowOpacity: 0.1,
            shadowRadius: 12,
            maxHeight: '70%',
          }}
        >
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
          {rideStatus === 'requested' && currentRide ? (
            <RideSearchingSheet
              pickupAddress={currentRide.pickup_address || 'Pickup'}
              dropoffAddress={currentRide.dropoff_address || 'Destination'}
              stops={Array.isArray(currentRide.stops) ? currentRide.stops : []}
              fare={typeof displayFare === 'string' ? parseFloat(displayFare) : (displayFare ?? 0)}
              paymentMethod={currentRide.payment_method}
              nearbyCount={nearbyDrivers.length}
              driverCancelled={(currentRide.dispatch_attempt ?? 0) > 0}
              onCancel={handleCancelRide}
              theme={theme as any}
            />
          ) : null}
          {driverInfo && rideStatus === 'accepted' ? (
        <View style={styles.driverInlineCard}>
          <View style={styles.driverInlineTopRow}>
            {driverInfo?.avatar_url ? (
              <Image source={{ uri: driverInfo.avatar_url }} style={{ width: 44, height: 44, borderRadius: 22 }} />
            ) : (
              <View style={styles.driverInlineAvatar}>
                <Text style={styles.driverInlineAvatarText}>{driverInitials}</Text>
              </View>
            )}
            <View style={styles.driverInlineInfo}>
              <Text style={styles.driverInlineName} numberOfLines={1}>{driverInfo?.full_name || 'Driver'}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                <Feather name="star" size={12} color="#F59E0B" />
                <Text style={{ fontSize: 13, color: theme.textSecondary }}>
                  {driverInfo?.rating ? Number(driverInfo.rating).toFixed(1) : 'New'}
                </Text>
              </View>
            </View>
          </View>

          <View style={{ marginTop: 14, alignItems: 'center' }}>
            <PlateText style={{ fontSize: 28, color: theme.text, letterSpacing: 1 }}>
              {driverInfo?.plate_number || 'N/A'}
            </PlateText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
              <View style={styles.pragyaColorBadge}>
                <View style={[styles.pragyaColorBadgeDot, { backgroundColor: PRAGYA_COLOR_MAP[driverInfo?.pragya_color] || theme.textMuted }]} />
                <Text style={styles.pragyaColorBadgeText}>
                  {driverInfo?.pragya_color ? driverInfo.pragya_color.charAt(0).toUpperCase() + driverInfo.pragya_color.slice(1) : 'Unknown'}
                </Text>
              </View>
            </View>
          </View>

          <Text style={[styles.driverInlineStatus, { marginTop: 12 }]}>
            {eta ? `Arriving in ${eta}` : 'Your driver is on the way'}{routeDistance ? ` · ${routeDistance}` : ''}
          </Text>

          <View style={styles.driverInlineActions}>
            <TouchableOpacity
              style={[styles.driverInlineCallBtn, !driverInfo?.phone && { opacity: 0.5 }]}
              onPress={() => driverInfo?.phone && Linking.openURL(`tel:${driverInfo.phone}`)}
              disabled={!driverInfo?.phone}
              accessibilityRole="button"
              accessibilityLabel="Call driver"
            >
              <Feather name="phone" size={18} color={theme.blue} />
              <Text style={styles.driverInlineCallBtnText}>Call</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.driverInlineChatBtn}
              onPress={() => router.push(('/chat/' + currentRide.id) as any)}
              accessibilityRole="button"
              accessibilityLabel="Chat with driver"
            >
              <Feather name="message-circle" size={18} color={theme.green} />
              <Text style={styles.driverInlineChatBtnText}>Chat</Text>
              {chatUnreadCount > 0 && (
                <View style={{
                  position: 'absolute', top: -6, right: -6,
                  backgroundColor: theme.red, borderRadius: 10,
                  minWidth: 18, height: 18, justifyContent: 'center',
                  alignItems: 'center', paddingHorizontal: 4,
                }}>
                  <Text style={{ color: 'white', fontSize: 10, fontWeight: '700' }}>
                    {chatUnreadCount > 9 ? '9+' : chatUnreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.driverInlineCallBtn, { backgroundColor: theme.redLight }]}
              onPress={handleCancelRide}
              accessibilityRole="button"
              accessibilityLabel="Cancel ride"
            >
              <Feather name="x" size={18} color={theme.red} />
              <Text style={[styles.driverInlineCallBtnText, { color: theme.red }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {driverInfo && rideStatus === 'in_progress' ? (
        <View style={styles.driverInlineCard}>
          <Text style={{ fontSize: 13, color: theme.textSecondary, marginBottom: 4 }}>Heading to</Text>
          <Text style={{ fontSize: 16, fontWeight: '700', color: theme.text }} numberOfLines={2}>
            {currentRide?.dropoff_address || currentRide?.destination || 'Destination'}
          </Text>
          {(eta || routeDistance) ? (
            <Text style={{ marginTop: 6, fontSize: 13, color: theme.textSecondary }}>
              {eta ? `~${eta} remaining` : ''}{eta && routeDistance ? ' · ' : ''}{routeDistance || ''}
            </Text>
          ) : null}
          <View style={[styles.driverInlineActions, { marginTop: 12 }]}>
            <TouchableOpacity
              style={styles.driverInlineChatBtn}
              onPress={() => router.push(('/chat/' + currentRide.id) as any)}
              accessibilityRole="button"
              accessibilityLabel="Chat with driver"
            >
              <Feather name="message-circle" size={18} color={theme.green} />
              <Text style={styles.driverInlineChatBtnText}>Chat</Text>
              {chatUnreadCount > 0 && (
                <View style={{
                  position: 'absolute', top: -6, right: -6,
                  backgroundColor: theme.red, borderRadius: 10,
                  minWidth: 18, height: 18, justifyContent: 'center',
                  alignItems: 'center', paddingHorizontal: 4,
                }}>
                  <Text style={{ color: 'white', fontSize: 10, fontWeight: '700' }}>
                    {chatUnreadCount > 9 ? '9+' : chatUnreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {currentRide && rideStatus === 'rider_boarding' ? (
        <View style={styles.boardingPanel}>
          <Feather name="check-circle" size={32} color={theme.green} />
          <Text style={styles.boardingTitle}>Your Pragya is here</Text>
          <Text style={{ fontSize: 14, color: theme.textSecondary, textAlign: 'center', marginBottom: 6 }}>
            Look for plate {driverInfo?.plate_number || '—'}
            {driverInfo?.pragya_color ? ` · ${driverInfo.pragya_color.charAt(0).toUpperCase() + driverInfo.pragya_color.slice(1)}` : ''}
          </Text>
          <Text style={{ fontSize: 12, color: theme.textMuted, marginBottom: 12 }}>
            Waiting {boardingWaitTime}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
            <TouchableOpacity
              style={[styles.driverInlineCallBtn, !driverInfo?.phone && { opacity: 0.5 }]}
              onPress={() => driverInfo?.phone && Linking.openURL(`tel:${driverInfo.phone}`)}
              disabled={!driverInfo?.phone}
              accessibilityRole="button"
              accessibilityLabel="Call driver"
            >
              <Feather name="phone" size={18} color={theme.blue} />
              <Text style={styles.driverInlineCallBtnText}>Call</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.driverInlineChatBtn}
              onPress={() => router.push(('/chat/' + currentRide.id) as any)}
              accessibilityRole="button"
              accessibilityLabel="Chat with driver"
            >
              <Feather name="message-circle" size={18} color={theme.green} />
              <Text style={styles.driverInlineChatBtnText}>Chat</Text>
            </TouchableOpacity>
          </View>
          {hasBoarded || currentRide.rider_confirmed_boarding ? (
            <Text style={styles.boardingWaitingText}>Waiting for driver to start the ride...</Text>
          ) : (
            <TouchableOpacity
              style={[styles.boardingButton, boardingLoading && { backgroundColor: theme.greenLight }]}
              onPress={() => confirmBoarding(currentRide.id)}
              disabled={boardingLoading}
            >
              {boardingLoading ? (
                <ActivityIndicator color="white" />
              ) : (
                <ButtonText style={styles.boardingButtonText}>I'm Boarding</ButtonText>
              )}
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {currentRide && ['arrived_destination', 'payment_pending'].includes(rideStatus) ? (
        GO_CASH_ENABLED && currentRide.payment_method === 'go_cash' ? (
          (() => {
            const fareAmount = typeof displayFare === 'string' ? parseFloat(displayFare) : displayFare;
            const hasEnoughBalance = goCashBalance >= fareAmount;
            return (
              <View style={styles.paymentPanel}>
                <Text style={{ color: theme.green, fontSize: 16, fontWeight: '700', textAlign: 'center' }}>
                  GH₵ {displayFare}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 4 }}>
                  Payment will be deducted from your Go Cash wallet
                </Text>
                {!riderConfirmedPayment ? (
                  <>
                    <Text style={{ color: theme.textSecondary, fontSize: 12, textAlign: 'center', marginBottom: 8, marginTop: 8 }}>
                      Go Cash Balance: GH₵ {goCashBalance.toFixed(2)}
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        if (!hasEnoughBalance) {
                          Alert.alert(
                            'Insufficient Balance',
                            `Your Go Cash balance (GH₵ ${goCashBalance.toFixed(2)}) is not enough for this fare (GH₵ ${Math.ceil(fareAmount)}). Please top up your Go Cash wallet.`,
                            [
                              { text: 'Top Up', onPress: () => router.push('/rider-screens/gocash' as any) },
                              { text: 'Pay with Cash', onPress: async () => {
                                const { error: switchError } = await supabase.from('rides').update({ payment_method: 'cash' }).eq('id', currentRide?.id);
                                if (switchError) {
                                  Alert.alert('Error', 'Could not switch to cash. Please try again.');
                                }
                              }},
                            ]
                          );
                          return;
                        }
                        confirmPayment(currentRide, displayFare);
                      }}
                      style={{
                        backgroundColor: hasEnoughBalance ? theme.green : theme.border,
                        borderRadius: 12,
                        paddingVertical: 14,
                        alignItems: 'center',
                        marginTop: 12,
                      }}
                    >
                      <Text style={{ color: hasEnoughBalance ? 'white' : theme.textMuted, fontWeight: '700', fontSize: 16 }}>
                        {hasEnoughBalance ? 'Confirm Go Cash Payment' : 'Insufficient Balance'}
                      </Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 8 }}>
                    Payment confirmed! Waiting for driver to verify...
                  </Text>
                )}
              </View>
            );
          })()
        ) : (
          <View style={styles.paymentPanel}>
            <Text style={styles.paymentPanelLabel}>Amount Due</Text>
            <MoneyText value={String(displayFare)} style={styles.paymentPanelFare} />
            <Text style={styles.paymentPanelMethod}>Cash</Text>
            {!riderConfirmedPayment ? (
              <TouchableOpacity style={styles.paymentPanelButton} onPress={() => confirmPayment(currentRide, displayFare)}>
                <ButtonText style={styles.paymentPanelButtonText}>I've Paid</ButtonText>
              </TouchableOpacity>
            ) : (
              <Text style={styles.boardingWaitingText}>Payment confirmed! Waiting for driver to verify...</Text>
            )}
          </View>
        )
      ) : null}

        {!['requested', 'arrived_destination', 'payment_pending', 'rider_boarding'].includes(rideStatus) ? (
          <View style={styles.rideStatusBanner}>
            {rideStatus === 'in_progress' ? (
              <>
                <Text style={styles.rideStatusSub}>To: {currentRide.dropoff_address}</Text>
                {(currentRide.stops?.length ?? 0) > 0 ? (
                  <Text style={styles.rideStatusStops}>{`Stops: ${currentRide.stops.map((s: any) => s.address).join(' → ')}`}</Text>
                ) : null}
              </>
            ) : null}

            {rideStatus === 'requested' ? (
              <View style={styles.fareRow}>
                <Text style={styles.rideStatusFare}>GH₵ {displayFare}</Text>
              </View>
            ) : null}

            {driverInfo && (rideStatus === 'accepted' || rideStatus === 'in_progress') ? (
              <TouchableOpacity
                onPress={handleShareRide}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  paddingVertical: 12,
                  backgroundColor: theme.card,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: theme.border,
                  marginTop: 8,
                }}
              >
                <Feather name="share-2" size={16} color={theme.green} />
                <Text style={{ color: theme.green, fontSize: 14, fontWeight: '600' }}>Share Ride</Text>
              </TouchableOpacity>
            ) : null}

            {rideStatus === 'accepted' ? (
              <TouchableOpacity
                onPress={handleCancelRide}
                style={{
                  borderWidth: 1,
                  borderColor: theme.red,
                  borderRadius: 12,
                  paddingVertical: 12,
                  alignItems: 'center',
                  marginTop: 8,
                }}
              >
                <Text style={{ color: theme.red, fontSize: 15, fontWeight: '600' }}>
                  Cancel Ride
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
          </ScrollView>
        </View>
      ) : null}

      {!currentRide && panelMode === 'idle' ? (
        <View
          style={{
            backgroundColor: theme.card,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingHorizontal: 20,
            paddingTop: 16,
            paddingBottom: 16,
            elevation: 8,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -2 },
            shadowOpacity: 0.08,
            shadowRadius: 8,
          }}
        >
          <TouchableOpacity
            onPress={() => setPanelMode('search')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Enter destination"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: theme.input,
              borderRadius: 14,
              paddingHorizontal: 16,
              paddingVertical: 14,
              gap: 10,
            }}
          >
            <Feather name="search" size={18} color={theme.textSecondary} />
            <Text style={{ flex: 1, fontSize: 15, color: theme.textSecondary, fontWeight: '600' }}>
              Where to?
            </Text>
          </TouchableOpacity>
          {nearbyDrivers.length > 0 ? (
            <Text style={[styles.driversCount, { marginTop: 10, marginBottom: 0 }]}>
              🛺 {nearbyDrivers.length} Pragya driver{nearbyDrivers.length > 1 ? 's' : ''} nearby
            </Text>
          ) : (
            <Text style={{ marginTop: 10, fontSize: 13, color: theme.textSecondary }}>
              No Pragyas nearby right now. Try again in a moment.
            </Text>
          )}
        </View>
      ) : null}

      {!currentRide && panelMode === 'search' ? (
        <View
          style={{
            flex: 1,
            backgroundColor: theme.card,
            paddingTop: 8,
            elevation: 8,
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 8 }}>
            <TouchableOpacity
              onPress={() => { Keyboard.dismiss(); setPanelMode('idle'); }}
              style={{ padding: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Feather name="arrow-left" size={22} color={theme.text} />
            </TouchableOpacity>
            <Text style={{ fontSize: 17, fontWeight: '700', color: theme.text, marginLeft: 6 }}>Plan your ride</Text>
          </View>
          <ScrollView
            ref={scrollViewRef}
            keyboardShouldPersistTaps="always"
            keyboardDismissMode="none"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingBottom: 24,
              flexGrow: 1,
            }}
          >
          {/* Route column: dots on the left aligned with each input on the right */}
          <View style={{ flexDirection: 'row' }}>
            <RouteColumn
              rows={1 /* pickup */ + stops.length + (showStopInput && stops.length < 3 ? 1 : 0) + 1 /* destination */}
              lastIsBlue
              rowHeight={ROUTE_ROW_HEIGHT}
              dotColor={theme.textSecondary}
              startColor={theme.green}
              endColor={theme.blue}
              lineColor={theme.border}
            />
            <View style={{ flex: 1, marginLeft: 12 }}>
              {/* Pickup */}
              <View style={{ minHeight: ROUTE_ROW_HEIGHT, justifyContent: 'center' }}>
                <View style={styles.pickupInputContainer}>
                  {editingPickup ? (
                    <View style={styles.inputWrapper}>
                      <RouteInput
                        style={[styles.inputWithClear, styles.pickupTextInput]}
                        placeholder="Search pickup location..."
                        value={pickupLocation}
                        onChangeText={handlePickupChange}
                        autoFocus
                        placeholderTextColor={theme.placeholder}
                      />
                      <TouchableOpacity style={styles.clearBtn} onPress={resetPickupToGPS}>
                        <Text style={styles.clearBtnText}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity style={styles.pickupDisplay} onPress={() => {
                      if (pickupLocation === 'My Current Location') setPickupLocation('');
                      setEditingPickup(true);
                    }}>
                      <RouteText style={[styles.pickupDisplayText, pickupLat ? styles.pickupDisplayTextCustom : styles.pickupDisplayTextDefault]} numberOfLines={1}>
                        {pickupLat ? pickupLocation : 'My Current Location'}
                      </RouteText>
                      {pickupLat ? (
                        <TouchableOpacity onPress={resetPickupToGPS} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                          <Text style={styles.clearBtnText}>✕</Text>
                        </TouchableOpacity>
                      ) : null}
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Existing stops */}
              {stops.map((stop, index) => (
                <View key={`stop-${index}`} style={{ minHeight: ROUTE_ROW_HEIGHT, flexDirection: 'row', alignItems: 'center' }}>
                  <RouteText style={{ flex: 1, fontSize: 14, color: theme.text }} numberOfLines={1}>{stop}</RouteText>
                  <TouchableOpacity
                    onPress={() => removeStop(index)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="Remove stop"
                  >
                    <Text style={{ fontSize: 16, color: theme.textSecondary, paddingHorizontal: 6 }}>✕</Text>
                  </TouchableOpacity>
                </View>
              ))}

              {/* New stop input (revealed by the "+ Add stop" link) */}
              {showStopInput && stops.length < 3 ? (
                <View style={{ minHeight: ROUTE_ROW_HEIGHT, flexDirection: 'row', alignItems: 'center' }}>
                  <RouteInput
                    style={[styles.inputWithClear, { flex: 1, paddingVertical: 10 }]}
                    placeholder="Add a stop"
                    value={newStop}
                    onChangeText={handleStopChange}
                    placeholderTextColor={theme.placeholder}
                    autoFocus
                  />
                  <TouchableOpacity
                    onPress={() => { setNewStop(''); setStopSuggestions([]); setShowStopInput(false); }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel adding stop"
                    style={{ paddingLeft: 10 }}
                  >
                    <Text style={{ fontSize: 16, color: theme.textSecondary }}>✕</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* Destination */}
              <View style={{ minHeight: ROUTE_ROW_HEIGHT, justifyContent: 'center' }}>
                <View style={styles.destInputContainer}>
                  <View style={styles.inputWrapper}>
                    <RouteInput
                      style={styles.inputWithClear}
                      placeholder="Where to?"
                      value={destination}
                      onChangeText={handleDestinationChange}
                      placeholderTextColor={theme.placeholder}
                      autoFocus
                    />
                    {destination.length > 0 ? (
                      <TouchableOpacity style={styles.clearBtn} onPress={() => { setDestination(''); setDestinationSuggestions([]); setLandmarkSearchResults([]); setFareEstimate(0); setFareBreakdown(null); setDiscountResult(null); setOriginalFare(null); setSelectedDestCoords(null); pickupAdjustedThisBookingRef.current = false; awaitPickupQuoteRef.current = null; }}>
                        <Text style={styles.clearBtnText}>✕</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              </View>
            </View>
          </View>

          {/* Pickup suggestions */}
          {loadingPickupSuggestions ? <ActivityIndicator size="small" color={theme.green} style={styles.suggestionsLoader} /> : null}
          {pickupSuggestions.length > 0 ? (
            <View style={[styles.suggestionsCard, { position: 'relative', top: 0, marginTop: 6 }]}>
              {pickupSuggestions.map((item, index) => (
                <TouchableOpacity
                  key={item.id ?? index}
                  style={[styles.suggestionItem, index < pickupSuggestions.length - 1 && styles.suggestionItemBorder]}
                  onPress={async () => {
                    if (pickupDebounceRef.current) clearTimeout(pickupDebounceRef.current);
                    setPickupLocation(item.label);
                    setPickupSuggestions([]);
                    setEditingPickup(false);
                    if (item.placeId) {
                      const coords = await fetchPlaceDetails(item.placeId);
                      if (coords) {
                        setPickupLat(coords.lat);
                        setPickupLng(coords.lng);
                      }
                    }
                  }}
                >
                  <Text style={styles.suggestionText} numberOfLines={2}>📍 {item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          {/* Stop suggestions */}
          {showStopInput && stops.length < 3 ? (
            <>
              {loadingStopSuggestions ? <ActivityIndicator size="small" color={theme.blue} style={styles.suggestionsLoader} /> : null}
              {stopSuggestions.length > 0 ? (
                <View style={[styles.suggestionsCard, { position: 'relative', top: 0, marginTop: 6 }]}>
                  {stopSuggestions.map((item, index) => (
                    <TouchableOpacity
                      key={item.id ?? index}
                      style={[styles.suggestionItem, index < stopSuggestions.length - 1 && styles.suggestionItemBorder]}
                      onPress={() => {
                        // Commit the chosen stop and close the inline input so the "+ Add stop" link returns.
                        setStops([...stops, item.label]);
                        setNewStop('');
                        setStopSuggestions([]);
                        setShowStopInput(false);
                      }}
                    >
                      <Text style={styles.suggestionText} numberOfLines={2}>📌 {item.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}

          {/* Destination suggestions */}
          {loadingDestSuggestions ? <ActivityIndicator size="small" color={theme.blue} style={styles.suggestionsLoader} /> : null}
          {destinationSuggestions.length > 0 ? (
            <View style={[styles.suggestionsCard, { position: 'relative', top: 0, marginTop: 6 }]}>
              {destinationSuggestions.map((item, index) => {
                const prev = index > 0 ? destinationSuggestions[index - 1] : null;
                const showFaresHeader = item.source === 'zone' && prev?.source !== 'zone';
                const showPlacesHeader = item.source === 'place' && prev?.source !== 'place';
                return (
                  <React.Fragment key={item.id ?? index}>
                    {showFaresHeader ? <Text style={styles.sectionLabel}>📍 Fixed Fares</Text> : null}
                    {showPlacesHeader ? <Text style={styles.sectionLabel}>🗺️ All Places</Text> : null}
                    <TouchableOpacity
                      style={[
                        styles.suggestionItem,
                        item.source === 'zone' && styles.suggestionItemZone,
                        index < destinationSuggestions.length - 1 && styles.suggestionItemBorder,
                      ]}
                      onPress={async () => {
                        if (destDebounceRef.current) clearTimeout(destDebounceRef.current);
                        setDestination(item.label);
                        setDestinationSuggestions([]);
                        let coords: { lat: number; lng: number } | null = null;
                        if (item.source === 'place' && item.placeId) {
                          coords = await fetchPlaceDetails(item.placeId);
                        } else if (item.source === 'zone') {
                          coords = await geocodeLabel(item.label);
                        }
                        if (coords) {
                          setSelectedDestCoords(coords);
                        } else {
                          clearFareState();
                          setFareError('Choose your destination from the suggestions');
                        }
                      }}
                    >
                      {item.source === 'zone' ? (
                        <View style={styles.suggestionRowZone}>
                          <Text style={styles.suggestionTextZone} numberOfLines={1}>📍 {item.label}</Text>
                          <Text style={styles.suggestionFare}>GH₵ {item.fare}</Text>
                        </View>
                      ) : (
                        <Text style={styles.suggestionText} numberOfLines={2}>🗺️ {item.label}</Text>
                      )}
                    </TouchableOpacity>
                  </React.Fragment>
                );
              })}
            </View>
          ) : null}

          {/* + Add stop link (hidden while the inline input is open or we're at the cap) */}
          {stops.length < 3 && !showStopInput ? (
            <TouchableOpacity
              onPress={() => setShowStopInput(true)}
              style={{ alignSelf: 'flex-start', paddingVertical: 10, marginTop: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Add a stop to the route"
            >
              <Text style={{ color: theme.green, fontSize: 14, fontWeight: '600' }}>+ Add stop</Text>
            </TouchableOpacity>
          ) : null}

          {calculatingFare ? (
            <ActivityIndicator color={theme.green} style={{ marginVertical: 12 }} />
          ) : null}
          {!calculatingFare && !fareEstimate && fareError ? (
            <Text style={{ fontSize: 13, color: theme.textSecondary, textAlign: 'center', marginVertical: 12 }}>
              {fareError}
            </Text>
          ) : null}

          {/* Matching saved places (shown when typing ≥ 2 chars) */}
          {destination.length >= 2 ? (() => {
            const q = destination.trim().toLowerCase();
            const matches = savedPlaces.filter((p) =>
              p.label.toLowerCase().includes(q) || p.name.toLowerCase().includes(q),
            );
            if (matches.length === 0) return null;
            return (
              <View style={{ marginTop: 14 }}>
                <Text style={styles.placesSectionLabel}>⭐ Your saved places</Text>
                <View style={styles.placesList}>
                  {matches.map((p, idx) => (
                    <TouchableOpacity
                      key={p.id}
                      style={[styles.placeRow, idx < matches.length - 1 && styles.placeRowBorder]}
                      onPress={() => chooseSavedAsDestination(p)}
                    >
                      <Feather name="star" size={18} color={theme.amber} style={{ marginRight: 10 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.placeName} numberOfLines={1}>{p.label}</Text>
                        <Text style={styles.placeSub} numberOfLines={1}>{p.name}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            );
          })() : null}

          {/* Landmark search results (shown when typing ≥ 2 chars) */}
          {destination.length >= 2 && landmarkSearchResults.length > 0 ? (
            <View style={{ marginTop: 14 }}>
              <Text style={styles.placesSectionLabel}>📍 PragyaGo places</Text>
              <View style={styles.placesList}>
                {landmarkSearchResults.map((lm, idx) => {
                  const isOwnPending =
                    lm.status === 'pending' && lm.submitted_by === currentUserId;
                  return (
                    <TouchableOpacity
                      key={lm.id}
                      style={[styles.placeRow, idx < landmarkSearchResults.length - 1 && styles.placeRowBorder]}
                      onPress={() => chooseLandmarkAsDestination(lm)}
                    >
                      <Text style={styles.placeIcon}>{PLACE_CATEGORY_ICON[lm.category] ?? '📍'}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.placeName} numberOfLines={1}>{lm.name}</Text>
                        {isOwnPending ? (
                          <Text style={styles.placePendingTag}>Pending review</Text>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Empty query: Saved + Recent + Popular nearby */}
          {destination.length < 2 ? (
            <View style={{ marginTop: 10 }}>
              {savedPlaces.length > 0 ? (
                <View style={{ marginBottom: 14 }}>
                  <Text style={styles.placesSectionLabel}>⭐ Saved</Text>
                  <View style={styles.placesList}>
                    {savedPlaces.map((p, idx) => (
                      <TouchableOpacity
                        key={p.id}
                        style={[styles.placeRow, idx < savedPlaces.length - 1 && styles.placeRowBorder]}
                        onPress={() => chooseSavedAsDestination(p)}
                      >
                        <Feather name="star" size={18} color={theme.amber} style={{ marginRight: 10 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.placeName} numberOfLines={1}>{p.label}</Text>
                          <Text style={styles.placeSub} numberOfLines={1}>{p.name}</Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null}

              {recentPlaces.length > 0 ? (
                <View style={{ marginBottom: 14 }}>
                  <Text style={styles.placesSectionLabel}>🕘 Recent</Text>
                  <View style={styles.placesList}>
                    {recentPlaces.map((r, idx) => (
                      <View
                        key={`${r.lat}-${r.lng}-${idx}`}
                        style={[styles.placeRow, idx < recentPlaces.length - 1 && styles.placeRowBorder]}
                      >
                        <TouchableOpacity
                          onPress={() => chooseRecentAsDestination(r)}
                          style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                        >
                          <Feather name="clock" size={18} color={theme.textSecondary} style={{ marginRight: 10 }} />
                          <Text style={styles.placeName} numberOfLines={1}>{r.name}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => hideRecent(r)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          style={{ paddingHorizontal: 6 }}
                          accessibilityLabel="Hide from recent"
                        >
                          <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {popularLandmarks.length > 0 ? (
                <View style={{ marginBottom: 14 }}>
                  <Text style={styles.placesSectionLabel}>📍 Popular nearby</Text>
                  <View style={styles.placesList}>
                    {popularLandmarks.map((lm, idx) => (
                      <TouchableOpacity
                        key={lm.id}
                        style={[styles.placeRow, idx < popularLandmarks.length - 1 && styles.placeRowBorder]}
                        onPress={() => chooseLandmarkAsDestination(lm)}
                      >
                        <Text style={styles.placeIcon}>{PLACE_CATEGORY_ICON[lm.category] ?? '📍'}</Text>
                        <Text style={styles.placeName} numberOfLines={1}>{lm.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Save star action once a destination is picked */}
          {destination.length > 0 && selectedDestCoords ? (
            <TouchableOpacity
              onPress={openSavePlaceModal}
              style={{ alignSelf: 'flex-start', marginTop: 10, paddingVertical: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Save this destination"
            >
              <Text style={{ color: theme.amber, fontSize: 14, fontWeight: '700' }}>⭐ Save</Text>
            </TouchableOpacity>
          ) : null}

          {/* Can't find it? Add a place */}
          <TouchableOpacity
            onPress={() => router.push('/places/add' as any)}
            style={{ alignSelf: 'center', marginTop: 20, paddingVertical: 10 }}
            accessibilityRole="button"
          >
            <Text style={{ color: theme.green, fontSize: 14, fontWeight: '600' }}>
              Can't find it? Add a place
            </Text>
          </TouchableOpacity>
          </ScrollView>
        </View>
      ) : null}

      {!currentRide && panelMode === 'confirm' ? (
        <View
          style={{
            backgroundColor: theme.card,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingTop: 12,
            paddingBottom: 12,
            elevation: 10,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -2 },
            shadowOpacity: 0.1,
            shadowRadius: 10,
            maxHeight: windowHeight * 0.75,
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, flexGrow: 1 }}
          >
            {/* Route summary */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <TouchableOpacity
                onPress={() => setPanelMode('search')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Edit route"
                style={{ paddingRight: 10 }}
              >
                <Feather name="edit-2" size={16} color={theme.textSecondary} />
              </TouchableOpacity>
              <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: theme.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Route
              </Text>
            </View>
            <View style={{ flexDirection: 'row', marginBottom: 14 }}>
              <View style={{ alignItems: 'center', width: 18, paddingTop: 6 }}>
                <View style={styles.connectorDotGreen} />
                {stops.length > 0 ? stops.map((_, i) => (
                  <React.Fragment key={`sep-${i}`}>
                    <View style={[styles.connectorLine, { height: 20 }]} />
                    <View style={[styles.connectorDotGreen, { backgroundColor: theme.textSecondary }]} />
                  </React.Fragment>
                )) : null}
                <View style={[styles.connectorLine, { height: 20 }]} />
                <View style={styles.connectorDotBlue} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                  <Text style={{ flex: 1, fontSize: 14, color: theme.text }} numberOfLines={2}>
                    {pickupLat ? pickupLocation : 'My Current Location'}
                  </Text>
                  <TouchableOpacity
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    onPress={() => {
                      const lat = pickupLat ?? location?.latitude;
                      const lng = pickupLng ?? location?.longitude;
                      if (lat == null || lng == null) return;
                      openAdjust({ kind: 'pickup', lat, lng, address: pickupLat ? pickupLocation : '' });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Adjust pickup pin"
                  >
                    <Text style={{ fontSize: 13, color: theme.green, fontWeight: '700', paddingHorizontal: 6 }}>Edit</Text>
                  </TouchableOpacity>
                </View>
                {stops.map((s, i) => (
                  <View key={`stop-${i}`} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                    <Text style={{ flex: 1, fontSize: 13, color: theme.textSecondary }} numberOfLines={2}>
                      {s}
                    </Text>
                    <TouchableOpacity
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      onPress={async () => {
                        const coords = await geocodeLabel(s);
                        if (!coords) {
                          Alert.alert("Couldn't locate stop", 'Please re-enter this stop address.');
                          return;
                        }
                        openAdjust({ kind: 'stop', lat: coords.lat, lng: coords.lng, address: s, stopIndex: i });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Adjust stop ${i + 1}`}
                    >
                      <Text style={{ fontSize: 13, color: theme.green, fontWeight: '700', paddingHorizontal: 6 }}>Edit</Text>
                    </TouchableOpacity>
                  </View>
                ))}
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ flex: 1, fontSize: 14, color: theme.text, fontWeight: '600' }} numberOfLines={2}>
                    {destination}
                  </Text>
                  <TouchableOpacity
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    onPress={() => {
                      if (!selectedDestCoords) return;
                      openAdjust({
                        kind: 'dropoff',
                        lat: selectedDestCoords.lat,
                        lng: selectedDestCoords.lng,
                        address: destination,
                      });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Adjust drop-off pin"
                  >
                    <Text style={{ fontSize: 13, color: theme.green, fontWeight: '700', paddingHorizontal: 6 }}>Edit</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {fareEstimate ? (
              <View style={styles.fareBadgeWrapper}>
                <View style={styles.fareBadge}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <MoneyText value={String(Math.ceil(fareEstimate))} style={styles.fareBadgeAmount} />
                    {quoteData && Number(quoteData.discount_amount || 0) > 0 ? (
                      <Text style={{ fontSize: 14, color: theme.textSecondary, textDecorationLine: 'line-through' }}>
                        GH₵ {Math.ceil(Number(quoteData.rider_fare || 0))}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.fareBadgeLabel}>Estimated Fare</Text>
                  {quoteData && Number(quoteData.discount_amount || 0) > 0 && quoteData.discount_label ? (
                    <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 6 }}>
                      <View style={{ backgroundColor: theme.greenLight, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Feather name="tag" size={12} color={theme.green} />
                        <Text style={{ color: theme.green, fontSize: 12, fontWeight: '700' }}>{quoteData.discount_label}</Text>
                      </View>
                    </View>
                  ) : null}
                </View>
                {distanceEstimated ? (
                  <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 6, textAlign: 'center' }}>
                    Couldn't measure the distance — fare is an estimate.
                  </Text>
                ) : null}

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, gap: 10 }}>
                  <TouchableOpacity
                    onPress={() => setShowFareDetails(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel="Show fare details"
                  >
                    <Feather name="info" size={14} color={theme.green} />
                    <Text style={{ color: theme.green, fontWeight: '700', fontSize: 13 }}>Fare details</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setShowPromoSheet(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel="Choose promo"
                  >
                    <Feather name="gift" size={14} color={theme.green} />
                    <Text style={{ color: theme.green, fontWeight: '700', fontSize: 13 }}>
                      {selectedPromoId === 'none' ? 'Promo: None' : quoteData?.discount_label ? `Promo: ${quoteData.discount_label}` : 'Promo'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : calculatingFare ? (
              <View style={styles.fareBadgeWrapper}>
                <View style={[styles.fareBadge, { opacity: 0.5 }]}>
                  <View style={styles.fareSkeletonBar} />
                  <Text style={styles.fareBadgeLabel}>Estimating fare…</Text>
                </View>
              </View>
            ) : fareError ? (
              <View style={styles.fareBadgeWrapper}>
                <Text style={{ fontSize: 13, color: theme.red, textAlign: 'center', marginVertical: 12 }}>
                  {fareError}
                </Text>
              </View>
            ) : null}

            {GO_CASH_ENABLED && (
              <View style={styles.paymentContainer}>
                <Text style={styles.paymentLabel}>Payment Method</Text>
                <View style={styles.paymentOptions}>
                  <TouchableOpacity style={[styles.paymentOption, paymentMethod === 'cash' ? styles.paymentActiveCash : null]} onPress={() => setPaymentMethod('cash')}>
                    <Text style={[styles.paymentText, paymentMethod === 'cash' ? styles.paymentTextActive : null]}>Cash</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.paymentOption, paymentMethod === 'go_cash' ? styles.paymentActiveMomo : null]} onPress={() => setPaymentMethod('go_cash')}>
                    <Text style={[styles.paymentText, paymentMethod === 'go_cash' ? styles.paymentTextActive : null]}>Go Cash</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <TouchableOpacity
              style={[styles.requestButton, (requesting || calculatingFare || !fareEstimate) && styles.buttonDisabled]}
              onPress={requestRide}
              disabled={requesting || calculatingFare || !fareEstimate}
            >
              {requesting || calculatingFare ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <ButtonText style={styles.requestButtonText}>🛺 Request Pragya</ButtonText>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      ) : null}

      {/* Fare details bottom sheet — reads only non-zero fields from the
          quote-fare response. No device-side arithmetic. */}
      <Modal visible={showFareDetails} transparent animationType="slide" onRequestClose={() => setShowFareDetails(false)}>
        <View style={[styles.modalOverlay, { justifyContent: 'flex-end' }]}>
          <View style={{ backgroundColor: theme.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: Math.max(insets.bottom, 16) }}>
            <View style={{ padding: 20 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: theme.text }}>Fare details</Text>
                <TouchableOpacity
                  onPress={() => setShowFareDetails(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Close fare details"
                >
                  <Feather name="x" size={22} color={theme.text} />
                </TouchableOpacity>
              </View>

              {quoteData ? (() => {
                const q = quoteData;
                const rows: { label: string; value: string; green?: boolean }[] = [];
                const legs = Number(q.legs || 0);
                const legFare = Number(q.leg_fare || 0);
                if (legs > 0 && legFare > 0) {
                  const legLabel = legs === 1 ? 'Trip' : `${legs} legs`;
                  rows.push({ label: legLabel, value: `GH₵ ${(legs * legFare).toFixed(2)}` });
                }
                if (Number(q.off_road_extra || 0) > 0) {
                  rows.push({ label: 'Off main road', value: `GH₵ ${Number(q.off_road_extra).toFixed(2)}` });
                }
                if (Number(q.outskirts_extra || 0) > 0) {
                  const km = Number(q.outskirts_km || 0);
                  rows.push({
                    label: km > 0 ? `Outside town (${km.toFixed(1)} km)` : 'Outside town',
                    value: `GH₵ ${Number(q.outskirts_extra).toFixed(2)}`,
                  });
                }
                if (q.night && Number(q.night_extra || 0) > 0) {
                  rows.push({ label: 'Night fare', value: `GH₵ ${Number(q.night_extra).toFixed(2)}` });
                }
                if (Number(q.stops_charge || 0) > 0) {
                  rows.push({ label: 'Stops', value: `GH₵ ${Number(q.stops_charge).toFixed(2)}` });
                }
                if (Number(q.discount_amount || 0) > 0) {
                  rows.push({
                    label: q.discount_label ? `Discount (${q.discount_label})` : 'Discount',
                    value: `− GH₵ ${Number(q.discount_amount).toFixed(2)}`,
                    green: true,
                  });
                }
                return (
                  <View>
                    {rows.map((r, i) => (
                      <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }}>
                        <Text style={{ fontSize: 14, color: theme.textSecondary }}>{r.label}</Text>
                        <Text style={{ fontSize: 14, color: r.green ? theme.green : theme.text, fontWeight: '600' }}>{r.value}</Text>
                      </View>
                    ))}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12 }}>
                      <Text style={{ fontSize: 16, color: theme.text, fontWeight: '800' }}>Total</Text>
                      <Text style={{ fontSize: 16, color: theme.text, fontWeight: '800' }}>GH₵ {Number(q.final_fare || 0).toFixed(2)}</Text>
                    </View>
                    <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 14, textAlign: 'center' }}>
                      Pay your driver in cash.
                    </Text>
                  </View>
                );
              })() : (
                <Text style={{ color: theme.textSecondary }}>No fare yet.</Text>
              )}
            </View>
          </View>
        </View>
      </Modal>

      {/* Promo picker — rider chooses one from their added promotions, 'None'
          to skip, or opens the Promotions screen to add a new code. The choice
          triggers a fresh quote-fare via the effect dependency. */}
      <Modal visible={showPromoSheet} transparent animationType="slide" onRequestClose={() => setShowPromoSheet(false)}>
        <View style={[styles.modalOverlay, { justifyContent: 'flex-end' }]}>
          <View style={{ backgroundColor: theme.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: Math.max(insets.bottom, 16), maxHeight: '80%' }}>
            <View style={{ padding: 20 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: theme.text }}>Promotions</Text>
                <TouchableOpacity
                  onPress={() => setShowPromoSheet(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Close promotions"
                >
                  <Feather name="x" size={22} color={theme.text} />
                </TouchableOpacity>
              </View>

              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 360 }}>
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }}
                  onPress={() => { setSelectedPromoId('none'); setShowPromoSheet(false); }}
                >
                  <View style={{
                    width: 20, height: 20, borderRadius: 10,
                    borderWidth: 2, borderColor: selectedPromoId === 'none' ? theme.green : theme.border,
                    backgroundColor: selectedPromoId === 'none' ? theme.green : 'transparent',
                    marginRight: 12,
                  }} />
                  <Text style={{ flex: 1, fontSize: 15, color: theme.text }}>None</Text>
                </TouchableOpacity>

                {availablePromos.length === 0 ? (
                  <Text style={{ fontSize: 13, color: theme.textSecondary, paddingVertical: 14, textAlign: 'center' }}>
                    You have no promotions yet.
                  </Text>
                ) : (
                  availablePromos.map((p) => {
                    const active = selectedPromoId === p.id || (selectedPromoId == null && quoteData?.discount_id === p.id);
                    return (
                      <TouchableOpacity
                        key={p.id}
                        style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }}
                        onPress={() => { setSelectedPromoId(p.id); setShowPromoSheet(false); }}
                      >
                        <View style={{
                          width: 20, height: 20, borderRadius: 10,
                          borderWidth: 2, borderColor: active ? theme.green : theme.border,
                          backgroundColor: active ? theme.green : 'transparent',
                          marginRight: 12,
                        }} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 15, color: theme.text, fontWeight: '600' }} numberOfLines={1}>{p.name}</Text>
                          <Text style={{ fontSize: 12, color: theme.textSecondary }}>{p.value_label}</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>

              <TouchableOpacity
                onPress={() => { setShowPromoSheet(false); router.push('/rider-screens/promotions' as any); }}
                style={{ marginTop: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.green, alignItems: 'center' }}
                accessibilityRole="button"
                accessibilityLabel="Enter a promo code"
              >
                <Text style={{ color: theme.green, fontWeight: '700' }}>Enter a promo code</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Save Place Modal */}
      <Modal visible={showSaveModal} transparent animationType="fade">
        <View style={[styles.modalOverlay, { paddingTop: insets.top, justifyContent: 'center', paddingHorizontal: 24 }]}>
          <View style={{ backgroundColor: theme.card, borderRadius: 14, padding: 18 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.text, marginBottom: 10 }}>
              Save this place
            </Text>
            <Text style={{ fontSize: 13, color: theme.textSecondary, marginBottom: 12 }} numberOfLines={2}>
              {destination}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {(['Home', 'Work', 'Custom'] as const).map((opt) => (
                <TouchableOpacity
                  key={opt}
                  onPress={() => setSaveLabelChoice(opt)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 20,
                    backgroundColor: saveLabelChoice === opt ? theme.green : theme.background2,
                    borderWidth: 1,
                    borderColor: saveLabelChoice === opt ? theme.green : theme.border,
                  }}
                >
                  <Text style={{ color: saveLabelChoice === opt ? '#fff' : theme.text, fontWeight: '600' }}>
                    {opt}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {saveLabelChoice === 'Custom' ? (
              <TextInput
                style={{
                  backgroundColor: theme.input,
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  color: theme.text,
                  fontSize: 15,
                  marginBottom: 12,
                }}
                value={saveCustomLabel}
                onChangeText={(t) => setSaveCustomLabel(t.slice(0, 20))}
                placeholder="Label (max 20 chars)"
                placeholderTextColor={theme.placeholder}
                maxLength={20}
                autoFocus
              />
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity
                onPress={() => setShowSaveModal(false)}
                style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.background2 }}
              >
                <Text style={{ color: theme.text, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={commitSavePlace}
                disabled={savingPlace || (saveLabelChoice === 'Custom' && saveCustomLabel.trim().length === 0)}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderRadius: 10,
                  backgroundColor: theme.green,
                  opacity:
                    savingPlace || (saveLabelChoice === 'Custom' && saveCustomLabel.trim().length === 0)
                      ? 0.5
                      : 1,
                }}
              >
                {savingPlace ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Cancellation Reason Modal */}
      <Modal visible={showCancelReasonModal} transparent animationType="slide">
        <View style={[styles.modalOverlay, { paddingTop: insets.top }]}>
          <View style={[styles.cancelReasonCard, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.cancelReasonTitle}>Why are you cancelling?</Text>
            {CANCEL_REASONS.map((reason) => (
              <TouchableOpacity
                key={reason}
                style={styles.cancelReasonRow}
                onPress={() => setCancelReason(reason)}
              >
                <View style={[styles.radioOuter, cancelReason === reason && styles.radioOuterActive]}>
                  {cancelReason === reason ? <View style={styles.radioInner} /> : null}
                </View>
                <Text style={styles.cancelReasonText}>{reason}</Text>
              </TouchableOpacity>
            ))}
            {cancelReason === 'Other reason' ? (
              <TextInput
                style={styles.cancelReasonInput}
                placeholder="Please describe your reason..."
                placeholderTextColor={theme.placeholder}
                value={otherCancelReason}
                onChangeText={setOtherCancelReason}
                multiline
              />
            ) : null}
            <View style={styles.cancelReasonActions}>
              <TouchableOpacity
                style={styles.cancelReasonCancelBtn}
                onPress={() => { setShowCancelReasonModal(false); setCancelReason(''); setOtherCancelReason(''); }}
                disabled={cancellingRide}
              >
                <Text style={styles.cancelReasonCancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.cancelReasonConfirmBtn, cancellingRide && styles.buttonDisabled]}
                onPress={confirmCancelRide}
                disabled={cancellingRide}
              >
                {cancellingRide
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={styles.cancelReasonConfirmBtnText}>Confirm Cancellation</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Fare Accept Modal */}
      <Modal visible={showFareAcceptModal} transparent animationType="slide">
        <View style={[styles.modalOverlay, { paddingTop: insets.top }]}>
          <View style={[styles.fareAcceptCard, { paddingBottom: insets.bottom + 24 }]}>
            <Text style={styles.fareAcceptTitle}>Fare Updated</Text>
            <Text style={styles.fareAcceptSubtitle}>
              {currentRide?.expected_distance_km && currentRide?.actual_distance_km
                ? `You travelled ${Math.round(currentRide.actual_distance_km * 10) / 10} km instead of ${Math.round(currentRide.expected_distance_km * 10) / 10} km expected.`
                : 'Based on your actual trip distance, the fare has been recalculated.'}
            </Text>
            <View style={styles.fareCompare}>
              <View style={styles.fareCompareItem}>
                <Text style={styles.fareCompareLabel}>Estimated</Text>
                <MoneyText value={String(currentRide?.fare_ghs ?? '0.00')} style={styles.fareCompareOld} />
              </View>
              <Text style={styles.fareArrow}>→</Text>
              <View style={styles.fareCompareItem}>
                <Text style={styles.fareCompareLabel}>Final</Text>
                <MoneyText value={String(finalFare)} style={styles.fareCompareNew} />
              </View>
            </View>
            {currentRide?.actual_distance_km ? (
              <Text style={styles.fareDistance}>{`Actual distance: ${currentRide.actual_distance_km} km`}</Text>
            ) : null}
            <TouchableOpacity style={styles.acceptFareButton} onPress={acceptNewFare}>
              <ButtonText style={styles.acceptFareButtonText}>Accept & Pay GH₵ {finalFare}</ButtonText>
            </TouchableOpacity>
            <Text style={styles.fareAcceptNote}>By accepting, you agree to pay the updated fare.</Text>
          </View>
        </View>
      </Modal>

      {/* Receipt Modal */}
      <Modal visible={showReceiptModal} transparent animationType="slide">
        <View style={[styles.modalOverlay, { paddingTop: insets.top }]}>
          <View style={[styles.receiptCard, { paddingBottom: insets.bottom + 16 }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={{ alignItems: 'center' }}>
                <Image source={require('@/assets/images/icon.png')} style={styles.receiptLogo} resizeMode="contain" />
                <Text style={styles.receiptTitle}>Ride Receipt</Text>
                <Text style={styles.receiptDate}>
                  {new Date().toLocaleDateString()} · {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>

              <View style={styles.receiptDivider} />

              <View style={styles.receiptDetailRow}>
                <Text style={styles.receiptDetailLabel}>From</Text>
                <Text style={styles.receiptDetailValue} numberOfLines={2}>{completedRide?.pickup_address}</Text>
              </View>
              <View style={styles.receiptDetailRow}>
                <Text style={styles.receiptDetailLabel}>To</Text>
                <Text style={styles.receiptDetailValue} numberOfLines={2}>{completedRide?.dropoff_address}</Text>
              </View>
              <View style={styles.receiptDetailRow}>
                <Text style={styles.receiptDetailLabel}>Driver</Text>
                <Text style={styles.receiptDetailValue}>
                  {driverInfo?.full_name || 'Your Driver'}{driverInfo?.plate_number ? ` · ${driverInfo.plate_number}` : ''}
                </Text>
              </View>
              {completedRide?.actual_distance_km || completedRide?.expected_distance_km ? (
                <View style={styles.receiptDetailRow}>
                  <Text style={styles.receiptDetailLabel}>Distance</Text>
                  <Text style={styles.receiptDetailValue}>
                    {Number(completedRide?.actual_distance_km || completedRide?.expected_distance_km).toFixed(1)} km
                  </Text>
                </View>
              ) : null}
              <View style={styles.receiptDetailRow}>
                <Text style={styles.receiptDetailLabel}>Payment</Text>
                <Text style={styles.receiptDetailValue}>
                  {completedRide?.payment_method === 'cash' || !GO_CASH_ENABLED ? 'Cash' : 'Go Cash'}
                </Text>
              </View>

              <View style={styles.receiptDivider} />

              <View style={{ alignItems: 'center' }}>
                <Text style={styles.receiptFareLabel}>Fare</Text>
                <MoneyText value={String(completedRide?.final_fare_ghs || completedRide?.fare_ghs || '0.00')} style={styles.receiptFareAmount} />
                <Text style={styles.receiptThanks}>Thank you for riding with PragyaGo! 🛺</Text>
              </View>

              <TouchableOpacity
                style={styles.receiptShareBtn}
                onPress={() => Share.share({
                  message: `PragyaGo Ride Receipt\nFrom: ${completedRide?.pickup_address}\nTo: ${completedRide?.dropoff_address}\nFare: GH₵ ${completedRide?.final_fare_ghs || completedRide?.fare_ghs}`
                })}
              >
                <Feather name="share-2" size={18} color={theme.green} />
                <Text style={styles.receiptShareBtnText}>Share Receipt</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.receiptDoneBtn}
                onPress={() => { setShowReceiptModal(false); setShowRatingModal(true); }}
              >
                <Text style={styles.receiptDoneBtnText}>Done</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Rating Modal */}
      <Modal visible={showRatingModal} transparent animationType="slide">
        <View style={[styles.modalOverlay, { paddingTop: insets.top }]}>
          <View style={[styles.ratingCard, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.ratingTitle}>Ride Complete!</Text>
            <MoneyText value={String(completedRide?.final_fare_ghs || completedRide?.fare_ghs || '0.00')} style={styles.ratingTopFare} />
            <Text style={styles.ratingSubtitle}>How was your experience?</Text>
            {driverInfo?.avatar_url ? (
              <Image source={{ uri: driverInfo.avatar_url }} style={styles.ratingDriverPhoto} />
            ) : (
              <View style={styles.ratingDriverPhotoPlaceholder}>
                <Feather name="user" size={40} color={theme.green} />
              </View>
            )}
            <Text style={styles.ratingDriverName}>{driverInfo?.full_name || 'Your Driver'}</Text>
            {completedRide?.discount_amount > 0 ? (
              <View style={styles.receiptBox}>
                <Text style={styles.receiptRow}>Original fare: <MoneyText value={String(completedRide.final_fare_ghs || completedRide.fare_ghs || '0.00')} style={styles.receiptValue} /></Text>
                <Text style={styles.receiptRow}>Discount: <MoneyText value={`-${completedRide.discount_amount}`} style={styles.receiptDiscount} /></Text>
                <Text style={styles.receiptRowTotal}>You paid: <MoneyText value={String(completedRide.discounted_fare ?? (completedRide.fare_ghs - completedRide.discount_amount))} style={styles.receiptTotal} /></Text>
              </View>
            ) : (
              <Text style={styles.ratingFare}>Fare paid: <MoneyText value={String(completedRide?.final_fare_ghs || completedRide?.fare_ghs || '0.00')} style={styles.ratingFare} /></Text>
            )}
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <TouchableOpacity key={star} onPress={() => setSelectedRating(star)}>
                  <Feather name="star" size={36} color={selectedRating >= star ? '#F59E0B' : theme.border} />
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.ratingLabel}>
              {selectedRating === 1 ? 'Poor' : selectedRating === 2 ? 'Fair' : selectedRating === 3 ? 'Good' : selectedRating === 4 ? 'Very Good' : selectedRating === 5 ? 'Excellent!' : 'Tap a star to rate'}
            </Text>
            <TextInput
              style={styles.ratingCommentInput}
              placeholder="Add a comment (optional)"
              placeholderTextColor={theme.placeholder}
              value={ratingComment}
              onChangeText={setRatingComment}
              multiline
              numberOfLines={3}
            />
            <TouchableOpacity style={[styles.submitRatingButton, (selectedRating === 0 || submittingRating) && styles.buttonDisabled]} onPress={submitRating} disabled={selectedRating === 0 || submittingRating}>
              {submittingRating ? <ActivityIndicator color="#fff" /> : <ButtonText style={styles.submitRatingText}>Submit Rating</ButtonText>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.skipRatingButton} onPress={() => { setShowRatingModal(false); setSelectedRating(0); setRatingComment(''); setCompletedRide(null); setDriverInfo(null); }}>
              <Text style={styles.skipRatingText}>Skip</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>) {
  return StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: c.background },
  mapContainer: { flex: 1, minHeight: 300 },
  map: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, fontSize: 14, color: c.textSecondary },
  rideStatusBanner: { backgroundColor: c.blue, padding: 16, borderRadius: 10 },
  dispatchAttemptText: { fontSize: 12, color: '#E6F1FB', marginBottom: 2 },
  driverInlineCard: { backgroundColor: c.card, borderLeftWidth: 4, borderLeftColor: c.green, borderRadius: 16, padding: 16, marginBottom: 12 },
  driverInlineTopRow: { flexDirection: 'row', alignItems: 'center' },
  driverInlineAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.green, justifyContent: 'center', alignItems: 'center' },
  driverInlineAvatarText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  driverInlineInfo: { flex: 1, marginLeft: 12 },
  driverInlineName: { fontSize: 15, fontWeight: '700', color: c.text },
  driverInlineBadgesRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 8 },
  pragyaColorBadge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pragyaColorBadgeDot: { width: 9, height: 9, borderRadius: 4.5 },
  pragyaColorBadgeText: { fontSize: 12, color: c.textSecondary },
  platePill: { backgroundColor: c.background2, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  platePillText: { fontSize: 12, fontWeight: '600', color: c.textSecondary },
  driverInlineRating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  driverInlineRatingText: { fontSize: 13, fontWeight: '700', color: c.text },
  driverInlineStatus: { fontSize: 13, color: c.green, fontWeight: '600', marginTop: 12 },
  driverInlineActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  driverInlineChatBtn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, backgroundColor: c.greenLight, borderRadius: 10, paddingVertical: 10 },
  driverInlineChatBtnText: { fontSize: 13, fontWeight: '600', color: c.green },
  driverInlineCallBtn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, backgroundColor: c.blueLight, borderRadius: 10, paddingVertical: 10 },
  driverInlineCallBtnText: { fontSize: 13, fontWeight: '600', color: c.blue },
  rideStatusText: { fontSize: 15, fontWeight: 'bold', color: '#fff', marginBottom: 4 },
  rideStatusSub: { fontSize: 13, color: '#E6F1FB', marginBottom: 2 },
  rideStatusStops: { fontSize: 12, color: '#E6F1FB', marginBottom: 2, fontStyle: 'italic' },
  fareRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  rideStatusFare: { fontSize: 14, color: '#fff', fontWeight: 'bold' },
  originalFare: { fontSize: 11, color: '#E6F1FB' },
  rideActions: { flexDirection: 'row', gap: 10 },
  cancelButton: { flex: 1, backgroundColor: c.red, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  cancelButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  boardingPanel: { backgroundColor: c.card, alignItems: 'center', padding: 20, gap: 4 },
  boardingTitle: { fontSize: 18, fontWeight: '700', color: c.text, marginTop: 8 },
  boardingSubtitle: { fontSize: 13, color: c.textSecondary, textAlign: 'center', marginBottom: 12 },
  boardingButton: { backgroundColor: c.green, borderRadius: 14, paddingVertical: 16, width: '100%', alignItems: 'center' },
  boardingButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  boardingWaitingText: { fontSize: 13, color: c.textSecondary, fontStyle: 'italic', marginTop: 4 },
  paymentPanel: { backgroundColor: c.card, alignItems: 'center', padding: 20 },
  paymentPanelLabel: { fontSize: 13, color: c.textSecondary, fontWeight: '600' },
  paymentPanelFare: { fontSize: 36, fontWeight: '900', color: c.green, marginVertical: 4 },
  paymentPanelMethod: { fontSize: 13, color: c.textSecondary, marginBottom: 16 },
  paymentPanelButton: { backgroundColor: c.green, borderRadius: 14, paddingVertical: 16, width: '100%', alignItems: 'center' },
  paymentPanelButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  viewDriverButton: { flex: 1, backgroundColor: c.card, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  viewDriverButtonText: { color: c.blue, fontWeight: 'bold', fontSize: 14 },
  panelTitle: { fontSize: 18, fontWeight: 'bold', color: c.text, marginBottom: 4 },
  driversCount: { fontSize: 13, color: c.green, marginBottom: 12 },
  inputLabel: { fontSize: 13, fontWeight: '600', color: c.textSecondary, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: c.border, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, backgroundColor: c.input, color: c.text, marginBottom: 10 },
  pickupInputContainer: { position: 'relative', zIndex: 10000, backgroundColor: 'rgba(29,158,117,0.08)', borderWidth: 1, borderColor: 'rgba(29,158,117,0.2)', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 2, marginBottom: 0 },
  pickupDisplay: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  pickupDisplayText: { flex: 1, fontSize: 14, fontWeight: '600' },
  pickupDisplayTextDefault: { color: c.green },
  pickupDisplayTextCustom: { color: c.text },
  pickupTextInput: { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: 4, paddingVertical: 0 },
  routeConnector: { paddingLeft: 16, paddingVertical: 3 },
  connectorContent: { alignItems: 'center', width: 12 },
  connectorDotGreen: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.green },
  connectorLine: { width: 2, height: 14, backgroundColor: c.border, marginVertical: 1 },
  connectorDotBlue: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.blue },
  destInputContainer: { position: 'relative', zIndex: 9999, marginBottom: 10 },
  inputWrapper: { position: 'relative' },
  inputWithClear: { borderWidth: 1, borderColor: c.border, borderRadius: 8, paddingHorizontal: 16, paddingRight: 40, paddingVertical: 12, fontSize: 14, backgroundColor: c.input, color: c.text },
  clearBtn: { position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 4 },
  clearBtnText: { fontSize: 14, color: c.textSecondary, fontWeight: '600' },
  stopsContainer: { backgroundColor: c.input, borderRadius: 8, padding: 10, marginBottom: 10 },
  stopsTitle: { fontSize: 13, fontWeight: '600', color: c.text, marginBottom: 8 },
  stopRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: c.border },
  stopNumber: { width: 24, height: 24, borderRadius: 12, backgroundColor: c.blue, color: '#fff', textAlign: 'center', lineHeight: 24, fontSize: 12, fontWeight: 'bold', marginRight: 10 },
  stopText: { flex: 1, fontSize: 13, color: c.text },
  removeStop: { fontSize: 16, color: c.red, paddingHorizontal: 8 },
  addStopRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  stopInput: { flex: 1, borderWidth: 1, borderColor: c.border, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, backgroundColor: c.input, color: c.text },
  addStopButton: { backgroundColor: c.green, paddingHorizontal: 14, borderRadius: 8, justifyContent: 'center' },
  addStopButtonText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  estimateButton: { backgroundColor: c.card, paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginBottom: 10 },
  estimateButtonText: { color: c.text, fontWeight: '600' },
  fareContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: c.greenLight, padding: 12, borderRadius: 8, marginBottom: 10 },
  fareInfo: { flex: 1, marginRight: 8 },
  fareLabel: { fontSize: 14, color: c.green, fontWeight: '600' },
  fareNote: { fontSize: 11, color: c.green, marginTop: 1 },
  fareBadgeWrapper: { marginBottom: 12, alignItems: 'center' },
  fareBadge: { backgroundColor: c.green, borderRadius: 12, paddingVertical: 16, paddingHorizontal: 24, alignItems: 'center', width: '100%', shadowColor: c.green, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 6, marginBottom: 8 },
  fareBadgeOriginal: { fontSize: 14, color: 'rgba(255,255,255,0.6)', textDecorationLine: 'line-through', marginBottom: 2 },
  fareBadgeAmount: { fontSize: 28, fontWeight: 'bold', color: '#fff', marginBottom: 2 },
  fareBadgeLabel: { fontSize: 13, color: 'rgba(255,255,255,0.8)' },
  fareBreakdownText: { fontSize: 12, color: c.textSecondary, textAlign: 'center', marginBottom: 2 },
  fareDistanceText: { fontSize: 11, color: c.textSecondary, textAlign: 'center', marginBottom: 2 },
  fareBreakdown: { fontSize: 11, color: c.green, marginTop: 1 },
  fareSourceZone: { fontSize: 11, color: c.green, fontWeight: '600', marginTop: 2 },
  fareSourceDistance: { fontSize: 11, color: c.blue, fontWeight: '600', marginTop: 2 },
  discountMessage: { fontSize: 12, color: c.green, fontWeight: '600', marginTop: 4 },
  fareAmountContainer: { alignItems: 'flex-end' },
  fareOriginal: { fontSize: 13, color: c.textSecondary, textDecorationLine: 'line-through', marginBottom: 2 },
  fareAmount: { fontSize: 18, fontWeight: 'bold', color: c.green },
  paymentContainer: { marginBottom: 12 },
  paymentLabel: { fontSize: 13, fontWeight: '600', color: c.text, marginBottom: 8 },
  paymentOptions: { flexDirection: 'row', gap: 10 },
  paymentOption: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, alignItems: 'center', backgroundColor: c.input },
  paymentActiveCash: { backgroundColor: c.green, borderColor: c.green },
  paymentActiveMomo: { backgroundColor: c.blue, borderColor: c.blue },
  paymentText: { fontSize: 14, fontWeight: '600', color: c.textSecondary },
  paymentTextActive: { color: '#fff' },
  requestButton: { backgroundColor: c.green, paddingVertical: 16, borderRadius: 14, alignItems: 'center' },
  buttonDisabled: { opacity: 0.6 },
  requestButtonText: { color: 'white', fontSize: 17, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  fareAcceptCard: { backgroundColor: c.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  receiptCard: { backgroundColor: c.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '85%' },
  receiptLogo: { width: 56, height: 56, borderRadius: 14, marginBottom: 8 },
  receiptTitle: { fontSize: 20, fontWeight: '700', color: c.text },
  receiptDate: { fontSize: 13, color: c.textSecondary, marginTop: 4 },
  receiptDivider: { height: 1, backgroundColor: c.border, marginVertical: 16 },
  receiptDetailRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  receiptDetailLabel: { fontSize: 13, color: c.textSecondary, width: 80 },
  receiptDetailValue: { fontSize: 13, color: c.text, fontWeight: '600', flex: 1, textAlign: 'right' },
  receiptFareLabel: { fontSize: 13, color: c.textSecondary },
  receiptFareAmount: { fontSize: 32, fontWeight: '900', color: c.green, marginVertical: 4 },
  receiptThanks: { fontSize: 13, color: c.textSecondary, marginTop: 8, textAlign: 'center' },
  receiptShareBtn: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.green, borderRadius: 14, paddingVertical: 14, marginTop: 20 },
  receiptShareBtnText: { fontSize: 15, fontWeight: '700', color: c.green },
  receiptDoneBtn: { backgroundColor: c.green, borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 10 },
  receiptDoneBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  cancelReasonCard: { backgroundColor: c.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, width: '100%' },
  cancelReasonTitle: { fontSize: 18, fontWeight: '700', color: c.text, marginBottom: 16 },
  cancelReasonRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 },
  radioOuter: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.border, justifyContent: 'center', alignItems: 'center' },
  radioOuterActive: { borderColor: c.green },
  radioInner: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.green },
  cancelReasonText: { fontSize: 14, color: c.text, flex: 1 },
  cancelReasonInput: { borderWidth: 1, borderColor: c.inputBorder, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: c.text, backgroundColor: c.input, minHeight: 70, textAlignVertical: 'top', marginTop: 8 },
  cancelReasonActions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  cancelReasonCancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center', backgroundColor: c.background2 },
  cancelReasonCancelBtnText: { fontSize: 15, fontWeight: '600', color: c.textSecondary },
  cancelReasonConfirmBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center', backgroundColor: c.red },
  cancelReasonConfirmBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },
  fareAcceptTitle: { fontSize: 20, fontWeight: 'bold', color: c.text, textAlign: 'center', marginBottom: 8 },
  fareAcceptSubtitle: { fontSize: 14, color: c.textSecondary, textAlign: 'center', marginBottom: 20 },
  fareCompare: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16, marginBottom: 12 },
  fareCompareItem: { alignItems: 'center' },
  fareCompareLabel: { fontSize: 12, color: c.textSecondary, marginBottom: 4 },
  fareCompareOld: { fontSize: 20, color: c.textSecondary, textDecorationLine: 'line-through' },
  fareCompareNew: { fontSize: 28, fontWeight: 'bold', color: c.green },
  fareArrow: { fontSize: 20, color: c.textSecondary },
  fareDistance: { fontSize: 13, color: c.textSecondary, textAlign: 'center', marginBottom: 16 },
  acceptFareButton: { backgroundColor: c.green, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginBottom: 8 },
  acceptFareButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  fareAcceptNote: { fontSize: 12, color: c.textSecondary, textAlign: 'center' },
  driverCard: { backgroundColor: c.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  driverCardTitle: { fontSize: 18, fontWeight: 'bold', color: c.text, textAlign: 'center', marginBottom: 8 },
  etaBadge: { backgroundColor: c.greenLight, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 4, alignSelf: 'center', marginBottom: 12 },
  etaText: { color: c.green, fontWeight: '600', fontSize: 14 },
  driverPhotoSection: { alignItems: 'center', marginBottom: 12, position: 'relative' },
  driverPhoto: { width: 90, height: 90, borderRadius: 45, borderWidth: 3, borderColor: c.green },
  driverPhotoPlaceholder: { width: 90, height: 90, borderRadius: 45, backgroundColor: c.greenLight, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: c.green },
  driverRatingBadge: { position: 'absolute', bottom: 0, right: '30%', backgroundColor: '#FFD60A', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  driverRatingText: { fontSize: 12, fontWeight: 'bold', color: '#333' },
  driverName: { fontSize: 20, fontWeight: 'bold', color: c.text, textAlign: 'center', marginBottom: 4 },
  driverRides: { fontSize: 13, color: c.textSecondary, textAlign: 'center', marginBottom: 16 },
  pragyaDetails: { backgroundColor: c.input, borderRadius: 12, padding: 14, marginBottom: 16 },
  pragyaDetailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 0.5, borderBottomColor: c.border },
  pragyaDetailLabel: { fontSize: 13, color: c.textSecondary },
  pragyaDetailValue: { fontSize: 13, fontWeight: '600', color: c.text },
  pragyaColorRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pragyaColorDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: c.border },
  closeCardButton: { backgroundColor: c.green, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  closeCardButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  ratingCard: { backgroundColor: c.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, alignItems: 'center' },
  ratingTitle: { fontSize: 22, fontWeight: 'bold', color: c.text, marginBottom: 4 },
  ratingTopFare: { fontSize: 32, fontWeight: '900', color: c.green, marginBottom: 8 },
  ratingSubtitle: { fontSize: 14, color: c.textSecondary, textAlign: 'center', marginBottom: 16 },
  ratingDriverPhoto: { width: 80, height: 80, borderRadius: 40, borderWidth: 3, borderColor: c.green, marginBottom: 8 },
  ratingDriverPhotoPlaceholder: { width: 80, height: 80, borderRadius: 40, backgroundColor: c.greenLight, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
  ratingDriverName: { fontSize: 16, fontWeight: '700', color: c.text, marginBottom: 12 },
  ratingFare: { fontSize: 14, color: c.green, fontWeight: '600', marginBottom: 16 },
  receiptBox: { backgroundColor: c.greenLight, borderRadius: 8, padding: 12, marginBottom: 16, width: '100%' },
  receiptRow: { fontSize: 13, color: c.text, marginBottom: 4 },
  receiptValue: { fontWeight: '600', color: c.text },
  receiptDiscount: { fontWeight: '600', color: c.red },
  receiptRowTotal: { fontSize: 14, color: c.green, fontWeight: '700', marginTop: 4, borderTopWidth: 1, borderTopColor: c.greenLight, paddingTop: 4 },
  receiptTotal: { color: c.green },
  starsRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  ratingLabel: { fontSize: 14, color: c.textSecondary, marginBottom: 12, height: 20 },
  ratingCommentInput: { borderWidth: 1, borderColor: c.inputBorder, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: c.text, backgroundColor: c.input, width: '100%', minHeight: 70, textAlignVertical: 'top', marginBottom: 16 },
  submitRatingButton: { backgroundColor: c.green, paddingVertical: 14, paddingHorizontal: 40, borderRadius: 10, alignItems: 'center', width: '100%', marginBottom: 10 },
  submitRatingText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  skipRatingButton: { paddingVertical: 10 },
  skipRatingText: { color: c.textSecondary, fontSize: 14 },
  suggestionsCard: { position: 'absolute', top: 46, left: 0, right: 0, zIndex: 9999, backgroundColor: c.card, borderRadius: 12, borderWidth: 0.5, borderColor: c.border, elevation: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8, maxHeight: 300, overflow: 'hidden' },
  suggestionItem: { backgroundColor: c.card, padding: 14 },
  suggestionItemZone: { backgroundColor: c.greenLight },
  suggestionItemBorder: { borderBottomWidth: 0.5, borderBottomColor: c.border },
  suggestionRowZone: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  suggestionText: { fontSize: 14, fontWeight: '600', color: c.text, lineHeight: 18 },
  suggestionTextZone: { fontSize: 14, color: c.text, fontWeight: '600', flex: 1, marginRight: 8 },
  suggestionFare: { fontSize: 13, color: c.green, fontWeight: '700' },
  sectionLabel: { fontSize: 11, fontWeight: '700', color: c.textSecondary, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4, backgroundColor: c.input, textTransform: 'uppercase', letterSpacing: 0.5 },
  placesSectionLabel: { fontSize: 11, fontWeight: '700', color: c.textSecondary, paddingVertical: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  placesList: { backgroundColor: c.card, borderRadius: 12, borderWidth: 0.5, borderColor: c.border, overflow: 'hidden' },
  placeRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 12 },
  placeRowBorder: { borderBottomWidth: 0.5, borderBottomColor: c.border },
  placeIcon: { fontSize: 18, marginRight: 10 },
  placeName: { fontSize: 14, color: c.text, fontWeight: '500' },
  placeSub: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
  placePendingTag: { fontSize: 11, color: c.amber, fontWeight: '600', marginTop: 2 },
  fareSkeletonBar: { width: 120, height: 28, borderRadius: 6, backgroundColor: c.background2, marginBottom: 6 },
  suggestionsLoader: { alignSelf: 'center', marginBottom: 6 },
  tricycleMarker: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.green, borderWidth: 3, borderColor: 'white', justifyContent: 'center', alignItems: 'center', elevation: 6, shadowColor: c.green, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.4, shadowRadius: 8 },
  tricycleEmoji: { fontSize: 20 },
  trackingMarkerWrap: { width: 50, height: 50, justifyContent: 'center', alignItems: 'center' },
  pulseCircle: { position: 'absolute', width: 50, height: 50, borderRadius: 25, backgroundColor: c.green },
  bellBtn: { position: 'absolute', top: 12, right: 12, zIndex: 10, width: 40, height: 40, borderRadius: 20, backgroundColor: c.card, justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 3, elevation: 5 },
  locateMeBtn: { position: 'absolute', right: 16, bottom: 16, zIndex: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: c.card, justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 6 },
  bellBadge: { position: 'absolute', top: 0, right: 0, backgroundColor: c.red, borderRadius: 8, minWidth: 16, height: 16, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 3 },
  bellBadgeText: { color: '#fff', fontSize: 9, fontWeight: 'bold' },
  });
}
