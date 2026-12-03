import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { GO_CASH_ENABLED } from '@/constants/features';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

const userRole = 'driver' as const;

export default function DriverSettingsScreen() {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const deleteScrollRef = useRef<ScrollView>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [totalRides, setTotalRides] = useState(0);

  const [myRatings, setMyRatings] = useState<any[]>([]);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletionReason, setDeletionReason] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => { fetchProfile(); }, []);

  const fetchProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name, phone')
        .eq('id', user.id)
        .single();
      if (profile) {
        setFullName(profile.full_name || '');
        setPhone(profile.phone || '');
      }
      const { data: driver } = await supabase
        .from('drivers')
        .select('photo_url, rating, total_rides')
        .eq('profile_id', user.id)
        .single();
      if (driver) {
        setPhotoUrl(driver.photo_url || null);
        setRating(driver.rating || 0);
        setTotalRides(driver.total_rides || 0);
      }
      const { data: ratingRows } = await supabase
        .from('ratings')
        .select('id, score, comment, created_at')
        .eq('rated_user', user.id)
        .order('created_at', { ascending: false })
        .limit(20);
      if (ratingRows) setMyRatings(ratingRows);
    } catch (error) {
      console.error('Error fetching profile:', error);
    }
  };

  const formatRatingDate = (iso: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const handleLogout = () => {
    Alert.alert('Log Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          await supabase.auth.signOut();
          router.replace('/' as any);
        },
      },
    ]);
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword) return;
    setDeletingAccount(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Verify password first
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: user.email!,
        password: deletePassword
      });

      if (signInError) {
        Alert.alert('Incorrect Password', 'Please enter your correct password.');
        setDeletingAccount(false);
        return;
      }

      // drivers.id (not the profile/auth id) is what rides.driver_id and
      // drivers.commission_owed are keyed on — resolve it once, reuse for both checks below.
      const { data: driver } = await supabase
        .from('drivers')
        .select('id, commission_owed, wallet_balance')
        .eq('profile_id', user.id)
        .single();

      if (driver && driver.commission_owed > 0) {
        Alert.alert('Cannot Delete', `You have unpaid commission of GH₵ ${Number(driver.commission_owed || 0).toFixed(2)}. Please settle before deleting your account.`);
        setDeletingAccount(false);
        return;
      }

      // Check for active ride
      if (driver) {
        const { data: activeRide } = await supabase
          .from('rides')
          .select('id')
          .eq('driver_id', driver.id)
          .in('status', ['accepted', 'rider_boarding', 'in_progress', 'arrived_destination', 'payment_pending'])
          .maybeSingle();

        if (activeRide) {
          Alert.alert('Cannot Delete', 'You have an active ride. Please complete or cancel it first.');
          setDeletingAccount(false);
          return;
        }
      }

      // Go Cash is a rider-side wallet in this app — drivers don't accrue a refundable balance here.
      const goCashBalance = 0;
      const refundEligible = false;
      const refundAmount = 0;

      // Calculate grace period end date (30 days from now)
      const gracePeriodEnds = new Date();
      gracePeriodEnds.setDate(gracePeriodEnds.getDate() + 30);

      // Create deletion record
      await supabase.from('account_deletions').insert({
        user_id: user.id,
        role: userRole,
        reason: deletionReason,
        go_cash_balance: goCashBalance,
        refund_eligible: refundEligible,
        refund_amount: refundAmount,
        refund_status: refundEligible ? 'pending' : 'not_applicable',
        deletion_requested_at: new Date().toISOString(),
        grace_period_ends_at: gracePeriodEnds.toISOString(),
        status: 'pending'
      });

      // Mark profile as deleted
      await supabase.from('profiles').update({
        is_deleted: true,
        deletion_requested_at: new Date().toISOString(),
        deletion_reason: deletionReason,
      }).eq('id', user.id);

      // Sign out
      await supabase.auth.signOut();

      // Show farewell message
      Alert.alert(
        'Account Deletion Requested',
        'Your account has been deactivated. You have 30 days to change your mind by logging back in. After 30 days your account will be permanently deleted.',
        [{ text: 'OK', onPress: () => router.replace('/' as any) }]
      );

    } catch (e) {
      Alert.alert('Error', 'Could not delete account. Please try again.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const initials = fullName.split(' ').map(n => n[0]).filter(Boolean).join('').toUpperCase().slice(0, 2) || '?';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView showsVerticalScrollIndicator={false}>

        {/* Profile header */}
        <View style={styles.header}>
          {photoUrl ? (
            <Image source={{ uri: photoUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.initials}>{initials}</Text>
            </View>
          )}
          <Text style={styles.name}>{fullName || 'Driver'}</Text>
          {!!phone && <Text style={styles.phone}>{phone}</Text>}
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>★ {rating.toFixed(1)}</Text>
              <Text style={styles.statLabel}>Rating</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{totalRides}</Text>
              <Text style={styles.statLabel}>Rides</Text>
            </View>
          </View>
        </View>

        {/* Main menu */}
        <View style={styles.section}>
          <MenuItem icon="user" label="My Profile" onPress={() => router.push('/driver-screens/edit-profile' as any)} styles={styles} theme={theme} />
          {GO_CASH_ENABLED && (
            <MenuItem icon="dollar-sign" label="My Wallet" onPress={() => router.push('/driver-screens/wallet' as any)} styles={styles} theme={theme} />
          )}
          <MenuItem icon="bar-chart-2" label="Daily Report" onPress={() => router.push('/driver/earnings' as any)} styles={styles} theme={theme} />
          <MenuItem icon="bell" label="Notifications" onPress={() => router.push('/notifications' as any)} styles={styles} theme={theme} />
          <MenuItem icon="star" label="Saved places" onPress={() => router.push('/places/saved' as any)} styles={styles} theme={theme} />
          <MenuItem icon="map-pin" label="My places" onPress={() => router.push('/places/mine' as any)} styles={styles} theme={theme} />
          <MenuItem icon="headphones" label="Support" onPress={() => router.push('/support' as any)} styles={styles} theme={theme} last />
        </View>

        {/* Switch mode */}
        <View style={styles.section}>
          <MenuItem icon="refresh-cw" label="Switch to Rider Mode" onPress={() => router.replace('/rider/home' as any)} styles={styles} theme={theme} last />
        </View>

        {/* My ratings */}
        <View style={{ marginHorizontal: 16, marginTop: 16 }}>
          <Text style={styles.sectionHeading}>My ratings</Text>
          <View style={styles.section}>
            {myRatings.length === 0 ? (
              <View style={{ padding: 20, alignItems: 'center' }}>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>No ratings yet</Text>
              </View>
            ) : (
              myRatings.map((r, i) => (
                <View
                  key={r.id}
                  style={[
                    styles.ratingRow,
                    i === myRatings.length - 1 && styles.menuItemLast,
                  ]}
                >
                  <View style={styles.ratingHeader}>
                    <Text style={styles.ratingStars}>
                      {'★'.repeat(Math.max(0, Math.min(5, Math.round(r.score || 0))))}
                      <Text style={{ color: theme.border }}>
                        {'★'.repeat(5 - Math.max(0, Math.min(5, Math.round(r.score || 0))))}
                      </Text>
                    </Text>
                    <Text style={styles.ratingDate}>{formatRatingDate(r.created_at)}</Text>
                  </View>
                  {!!r.comment && (
                    <Text style={styles.ratingComment}>{r.comment}</Text>
                  )}
                </View>
              ))
            )}
          </View>
        </View>

        {/* Privacy */}
        <View style={styles.section}>
          <MenuItem icon="trash-2" label="Delete Account" onPress={() => setShowDeleteModal(true)} styles={styles} theme={theme} destructive last />
        </View>

        {/* Logout */}
        <View style={styles.section}>
          <MenuItem icon="log-out" label="Log Out" onPress={handleLogout} styles={styles} theme={theme} destructive last />
        </View>

      </ScrollView>

      <Modal visible={showDeleteModal} transparent animationType="slide">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.5)',
            justifyContent: 'flex-end',
          }}>
            <View style={{
              backgroundColor: theme.card,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              paddingBottom: Math.max(insets.bottom, 16),
              maxHeight: '90%',
            }}>
              <ScrollView
                ref={deleteScrollRef}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ padding: 24 }}
              >
                <View style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 20,
                }}>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: theme.text }}>
                    Delete Account
                  </Text>
                  <TouchableOpacity onPress={() => {
                    setShowDeleteModal(false);
                    setDeletionReason('');
                    setDeletePassword('');
                  }}>
                    <Feather name="x" size={24} color={theme.text} />
                  </TouchableOpacity>
                </View>

                <View style={{
                  width: 64, height: 64, borderRadius: 32,
                  backgroundColor: theme.redLight,
                  justifyContent: 'center', alignItems: 'center',
                  alignSelf: 'center',
                  marginBottom: 16,
                }}>
                  <Feather name="trash-2" size={32} color={theme.red} />
                </View>

                <Text style={{ fontSize: 14, color: theme.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: 20 }}>
              Are you sure you want to delete your account? This action cannot be undone after 30 days.
            </Text>

            {/* What will be deleted */}
            <View style={{
              backgroundColor: theme.redLight,
              borderRadius: 12,
              padding: 16,
              marginBottom: 20,
            }}>
              <Text style={{ color: theme.red, fontWeight: '700', marginBottom: 8 }}>
                What will be deleted:
              </Text>
              <Text style={{ color: theme.red, fontSize: 13, lineHeight: 22 }}>
                • Your profile and personal information{'\n'}
                • Your ride history visibility{'\n'}
                • Your saved preferences
              </Text>
            </View>

            {/* What is kept */}
            <View style={{
              backgroundColor: theme.greenLight,
              borderRadius: 12,
              padding: 16,
              marginBottom: 20,
            }}>
              <Text style={{ color: theme.green, fontWeight: '700', marginBottom: 8 }}>
                What is retained (legal requirement):
              </Text>
              <Text style={{ color: theme.green, fontSize: 13, lineHeight: 22 }}>
                • Payment records (7 years){'\n'}
                • Ride records anonymized (2 years)
                {GO_CASH_ENABLED ? `\n• Go Cash balances of GH₵ 15.00 or more are refunded to your Mobile Money number within 3–5 business days; balances under GH₵ 15.00 are forfeited because of transfer charges` : ''}
              </Text>
            </View>

            {/* Reason picker */}
            <Text style={{ color: theme.text, fontWeight: '600', marginBottom: 8 }}>
              Why are you leaving? (optional)
            </Text>

            {[
              'I no longer need the service',
              'Privacy concerns',
              'Switching to another service',
              'Too many issues with the app',
              'Other'
            ].map((reason) => (
              <TouchableOpacity
                key={reason}
                onPress={() => setDeletionReason(reason)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 10,
                  borderBottomWidth: 0.5,
                  borderBottomColor: theme.border,
                }}
              >
                <View style={{
                  width: 20, height: 20, borderRadius: 10,
                  borderWidth: 2,
                  borderColor: deletionReason === reason ? theme.red : theme.border,
                  backgroundColor: deletionReason === reason ? theme.red : 'transparent',
                  marginRight: 12,
                }} />
                <Text style={{ color: theme.text, fontSize: 14 }}>{reason}</Text>
              </TouchableOpacity>
            ))}

            {/* Password confirmation */}
            <TextInput
              placeholder="Enter your password to confirm"
              placeholderTextColor={theme.placeholder}
              secureTextEntry
              value={deletePassword}
              onChangeText={setDeletePassword}
              onFocus={() => {
                setTimeout(() => {
                  deleteScrollRef.current?.scrollToEnd({ animated: true });
                }, 300);
              }}
              style={{
                backgroundColor: theme.input,
                borderRadius: 10,
                padding: 14,
                color: theme.text,
                marginTop: 16,
                marginBottom: 20,
              }}
            />

            {/* Delete button */}
            <TouchableOpacity
              onPress={handleDeleteAccount}
              disabled={!deletePassword || deletingAccount}
              style={{
                backgroundColor: !deletePassword ? theme.border : theme.red,
                borderRadius: 14,
                paddingVertical: 16,
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              {deletingAccount ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={{ color: 'white', fontSize: 16, fontWeight: '700' }}>
                  Delete My Account
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setShowDeleteModal(false);
                setDeletionReason('');
                setDeletePassword('');
              }}
              style={{ paddingVertical: 12, alignItems: 'center' }}
              disabled={deletingAccount}
            >
              <Text style={{ color: theme.textSecondary, fontSize: 15 }}>Cancel</Text>
            </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function MenuItem({ icon, label, onPress, styles, theme, destructive, last }: {
  icon: string;
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
  theme: ReturnType<typeof useTheme>;
  destructive?: boolean;
  last?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.menuItem, last && styles.menuItemLast]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={[styles.menuIconBox, destructive && styles.menuIconBoxRed]}>
        <Feather name={icon as any} size={18} color={destructive ? theme.red : theme.green} />
      </View>
      <Text style={[styles.menuLabel, destructive && { color: theme.red }]}>{label}</Text>
      <Feather name="chevron-right" size={16} color={theme.textMuted} />
    </TouchableOpacity>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: c.background2 },
    header: { alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, backgroundColor: c.green },
    avatar: { width: 88, height: 88, borderRadius: 44, borderWidth: 3, borderColor: '#fff', marginBottom: 12 },
    avatarPlaceholder: { width: 88, height: 88, borderRadius: 44, backgroundColor: 'rgba(255,255,255,0.25)', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)', marginBottom: 12 },
    initials: { fontSize: 30, fontWeight: '700', color: '#fff' },
    name: { fontSize: 20, fontWeight: '700', color: '#fff', marginBottom: 4 },
    phone: { fontSize: 13, color: '#d4f5e9', marginBottom: 16 },
    statsRow: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 24, marginTop: 8 },
    statItem: { flex: 1, alignItems: 'center' },
    statValue: { fontSize: 18, fontWeight: '700', color: '#fff' },
    statLabel: { fontSize: 11, color: '#d4f5e9', marginTop: 2 },
    statDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.3)', marginHorizontal: 16 },
    section: { backgroundColor: c.card, marginHorizontal: 16, marginTop: 16, borderRadius: 14, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: c.cardBorder },
    menuItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
    menuItemLast: { borderBottomWidth: 0 },
    menuIconBox: { width: 34, height: 34, borderRadius: 8, backgroundColor: c.greenLight, justifyContent: 'center', alignItems: 'center' },
    menuIconBoxRed: { backgroundColor: c.redLight },
    menuLabel: { flex: 1, fontSize: 15, fontWeight: '500', color: c.text },
    sectionHeading: { fontSize: 13, fontWeight: '700', color: c.textSecondary, marginBottom: 8, marginLeft: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
    ratingRow: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
    ratingHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
    ratingStars: { fontSize: 14, color: '#F59E0B', fontWeight: '700' },
    ratingDate: { fontSize: 12, color: c.textSecondary },
    ratingComment: { fontSize: 13, color: c.text, lineHeight: 19 },
  });
}
