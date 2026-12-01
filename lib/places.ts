import { supabase } from '@/lib/supabase';

export type SavedPlace = {
  id: string;
  user_id: string;
  label: string;
  name: string;
  lat: number;
  lng: number;
  address: string | null;
  created_at: string;
};

export type RecentPlace = {
  name: string;
  lat: number;
  lng: number;
  address: string | null;
  last_used_at: string | null;
};

export type Landmark = {
  id: string;
  zone_id: string | null;
  name: string;
  category: string;
  lat: number;
  lng: number;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected';
  submitted_by: string | null;
  possible_duplicate_of: string | null;
  merged_into: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
};

export const LANDMARK_CATEGORIES = [
  'market',
  'school',
  'church',
  'mosque',
  'junction',
  'shop',
  'hospital',
  'station',
  'office',
  'hotel',
  'restaurant',
  'other',
] as const;

export type LandmarkCategory = (typeof LANDMARK_CATEGORIES)[number];

export const CATEGORY_ICON: Record<string, string> = {
  market: '🛒',
  school: '🏫',
  church: '⛪',
  mosque: '🕌',
  junction: '🚦',
  shop: '🏪',
  hospital: '🏥',
  station: '🚉',
  office: '🏢',
  hotel: '🏨',
  restaurant: '🍽️',
  other: '📍',
};

const prettyCategory = (c: string) =>
  c ? c.charAt(0).toUpperCase() + c.slice(1) : '';

export const categoryLabel = (c: string) => prettyCategory(c);

export async function fetchSavedPlaces(): Promise<SavedPlace[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from('saved_places')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error) {
    console.warn('fetchSavedPlaces error:', error.message);
    return [];
  }
  return (data ?? []) as SavedPlace[];
}

export async function fetchRecentPlaces(limit = 6): Promise<RecentPlace[]> {
  const { data, error } = await supabase.rpc('my_recent_places', { p_limit: limit });
  if (error) {
    console.warn('fetchRecentPlaces error:', error.message);
    return [];
  }
  return (data ?? []) as RecentPlace[];
}

export async function hideRecentPlace(lat: number, lng: number): Promise<void> {
  const { error } = await supabase.rpc('hide_recent_place', { p_lat: lat, p_lng: lng });
  if (error) console.warn('hideRecentPlace error:', error.message);
}

export async function fetchNearbyLandmarks(lat: number, lng: number, limit = 8): Promise<Landmark[]> {
  const { data, error } = await supabase.rpc('nearby_landmarks', { p_lat: lat, p_lng: lng, p_limit: limit });
  if (error) {
    console.warn('fetchNearbyLandmarks error:', error.message);
    return [];
  }
  return (data ?? []) as Landmark[];
}

export async function searchLandmarks(query: string, lat?: number, lng?: number): Promise<Landmark[]> {
  const { data, error } = await supabase.rpc('search_landmarks', {
    p_query: query,
    p_lat: lat ?? null,
    p_lng: lng ?? null,
  });
  if (error) {
    console.warn('searchLandmarks error:', error.message);
    return [];
  }
  return (data ?? []) as Landmark[];
}

export async function fetchLandmarksInView(
  minLat: number,
  maxLat: number,
  minLng: number,
  maxLng: number,
): Promise<Landmark[]> {
  const { data, error } = await supabase.rpc('landmarks_in_view', {
    p_min_lat: minLat,
    p_max_lat: maxLat,
    p_min_lng: minLng,
    p_max_lng: maxLng,
  });
  if (error) {
    console.warn('fetchLandmarksInView error:', error.message);
    return [];
  }
  return (data ?? []) as Landmark[];
}

export type SubmitLandmarkResult = {
  success: boolean;
  error?: string;
  id?: string;
  status?: string;
  possible_duplicate?: boolean;
};

export async function submitLandmark(
  name: string,
  category: string,
  reason: string,
  lat: number,
  lng: number,
): Promise<SubmitLandmarkResult> {
  const { data, error } = await supabase.rpc('submit_landmark', {
    p_name: name,
    p_category: category,
    p_reason: reason,
    p_lat: lat,
    p_lng: lng,
  });
  if (error) {
    return { success: false, error: error.message };
  }
  return (data ?? { success: false, error: 'unknown' }) as SubmitLandmarkResult;
}

export const SUBMIT_LANDMARK_MESSAGES: Record<string, string> = {
  phone_not_verified: 'Please verify your phone number first.',
  invalid_name: 'Use a clear place name, 3–40 letters.',
  invalid_reason: 'Please add a short reason (5–200 letters) so our team can review.',
  outside_service_area: "This spot is outside PragyaGo's towns.",
  daily_limit: 'You can add up to 3 places a day.',
};

export function friendlySubmitError(code: string | undefined): string {
  if (!code) return 'Something went wrong. Please try again.';
  return SUBMIT_LANDMARK_MESSAGES[code] ?? 'Something went wrong. Please try again.';
}

export async function fetchMyLandmarks(): Promise<Landmark[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from('landmarks')
    .select('*')
    .eq('submitted_by', user.id)
    .order('created_at', { ascending: false });
  if (error) {
    console.warn('fetchMyLandmarks error:', error.message);
    return [];
  }
  return (data ?? []) as Landmark[];
}

export async function saveSavedPlace(input: {
  label: string;
  name: string;
  lat: number;
  lng: number;
  address?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'not_signed_in' };
  const { error } = await supabase
    .from('saved_places')
    .insert({
      user_id: user.id,
      label: input.label.slice(0, 20),
      name: input.name,
      lat: input.lat,
      lng: input.lng,
      address: input.address ?? null,
    });
  if (error) {
    const msg = error.message ?? '';
    if (/saved_places_limit/i.test(msg)) return { success: false, error: 'saved_places_limit' };
    return { success: false, error: msg };
  }
  return { success: true };
}

export async function renameSavedPlace(id: string, label: string): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase
    .from('saved_places')
    .update({ label: label.slice(0, 20) })
    .eq('id', id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteSavedPlace(id: string): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase.from('saved_places').delete().eq('id', id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}
