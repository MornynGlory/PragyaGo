import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { Feather } from '@expo/vector-icons'
import { useFocusEffect, useRouter } from 'expo-router'

import { useTheme } from '@/lib/theme'
import { supabase } from '@/lib/supabase'
import { goBackOr } from '@/lib/nav'

type Promotion = {
  id: string
  name: string
  value_label: string
  valid_until: string | null
  uses_left: number | null
  minimum_fare: number | null
}

const ADD_CODE_MESSAGES: Record<string, string> = {
  invalid_code: "That promo code isn't valid.",
  expired: 'This promo code has expired.',
  already_added: "You've already added this promo code.",
}

function friendlyAddCodeError(err?: string | null): string {
  if (!err) return "We couldn't add that code. Please try again."
  return ADD_CODE_MESSAGES[err] || "We couldn't add that code. Please try again."
}

function formatDate(iso: string | null): string {
  if (!iso) return 'No expiry'
  try {
    return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return 'No expiry'
  }
}

export default function PromotionsScreen() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const styles = makeStyles(theme)

  const [code, setCode] = useState('')
  const [adding, setAdding] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [promotions, setPromotions] = useState<Promotion[]>([])

  const loadPromotions = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('my_promotions')
      if (error) throw error
      setPromotions((data as Promotion[]) || [])
    } catch (e) {
      console.log('my_promotions error:', e)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useFocusEffect(useCallback(() => { loadPromotions() }, [loadPromotions]))

  useEffect(() => { loadPromotions() }, [loadPromotions])

  const onAdd = async () => {
    const trimmed = code.trim()
    if (!trimmed) return
    setAdding(true)
    try {
      const { data, error } = await supabase.rpc('add_promo_code', { p_code: trimmed })
      if (error) {
        Alert.alert('Oops', friendlyAddCodeError(error.message))
        return
      }
      const result = (data as { success?: boolean; error?: string } | null) || null
      if (!result?.success) {
        Alert.alert('Oops', friendlyAddCodeError(result?.error))
        return
      }
      setCode('')
      Alert.alert('Added!', 'Promo code added to your account.')
      loadPromotions()
    } catch (e: any) {
      Alert.alert('Oops', friendlyAddCodeError(e?.message))
    } finally {
      setAdding(false)
    }
  }

  const onRefresh = () => {
    setRefreshing(true)
    loadPromotions()
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => goBackOr(router, '/rider/home')}
          style={styles.headerBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Promotions</Text>
        <View style={styles.headerBtn} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 0}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom + 20, 32) }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.green} />}
        >
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Enter promo code</Text>
            <View style={styles.codeRow}>
              <TextInput
                value={code}
                onChangeText={setCode}
                placeholder="E.g. WELCOME10"
                placeholderTextColor={theme.placeholder}
                autoCapitalize="characters"
                autoCorrect={false}
                style={styles.codeInput}
                maxLength={32}
              />
              <TouchableOpacity
                style={[styles.addBtn, (!code.trim() || adding) && styles.addBtnDisabled]}
                onPress={onAdd}
                disabled={!code.trim() || adding}
              >
                {adding ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.addBtnText}>Add</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>

          <Text style={styles.listHeader}>Your promotions</Text>

          {loading ? (
            <ActivityIndicator color={theme.green} style={{ marginTop: 24 }} />
          ) : promotions.length === 0 ? (
            <View style={styles.emptyCard}>
              <Feather name="gift" size={28} color={theme.textMuted} />
              <Text style={styles.emptyText}>No promotions yet. Add a code above to get started.</Text>
            </View>
          ) : (
            promotions.map((p) => (
              <View key={p.id} style={styles.promoCard}>
                <View style={styles.promoHeader}>
                  <Text style={styles.promoName} numberOfLines={2}>{p.name}</Text>
                  <View style={styles.promoBadge}>
                    <Text style={styles.promoBadgeText}>{p.value_label}</Text>
                  </View>
                </View>
                <View style={styles.promoMetaRow}>
                  <Feather name="calendar" size={13} color={theme.textSecondary} />
                  <Text style={styles.promoMeta}>Valid until {formatDate(p.valid_until)}</Text>
                </View>
                {p.uses_left != null ? (
                  <View style={styles.promoMetaRow}>
                    <Feather name="repeat" size={13} color={theme.textSecondary} />
                    <Text style={styles.promoMeta}>{p.uses_left} use{p.uses_left === 1 ? '' : 's'} left</Text>
                  </View>
                ) : null}
                {p.minimum_fare != null && p.minimum_fare > 0 ? (
                  <View style={styles.promoMetaRow}>
                    <Feather name="dollar-sign" size={13} color={theme.textSecondary} />
                    <Text style={styles.promoMeta}>Minimum fare GH₵ {Number(p.minimum_fare).toFixed(2)}</Text>
                  </View>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function makeStyles(c: ReturnType<typeof useTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: c.background },
    header: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingHorizontal: 8, paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border,
    },
    headerBtn: { width: 48, height: 40, justifyContent: 'center', alignItems: 'center' },
    headerTitle: { fontSize: 17, fontWeight: '700', color: c.text },

    card: { backgroundColor: c.card, borderRadius: 14, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: c.cardBorder },
    sectionLabel: { fontSize: 13, fontWeight: '600', color: c.textSecondary, marginBottom: 8 },
    codeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    codeInput: {
      flex: 1,
      backgroundColor: c.input,
      borderWidth: 1, borderColor: c.inputBorder,
      borderRadius: 10,
      paddingHorizontal: 12, paddingVertical: 12,
      color: c.text, fontSize: 15,
    },
    addBtn: {
      backgroundColor: c.green,
      paddingHorizontal: 18, paddingVertical: 12,
      borderRadius: 10,
      minWidth: 72, alignItems: 'center', justifyContent: 'center',
    },
    addBtnDisabled: { opacity: 0.5 },
    addBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },

    listHeader: {
      fontSize: 12, fontWeight: '700', color: c.textMuted,
      textTransform: 'uppercase', letterSpacing: 0.5,
      marginTop: 22, marginBottom: 10,
    },

    emptyCard: {
      backgroundColor: c.card, borderRadius: 14, padding: 20,
      borderWidth: StyleSheet.hairlineWidth, borderColor: c.cardBorder,
      alignItems: 'center', gap: 8,
    },
    emptyText: { fontSize: 14, color: c.textSecondary, textAlign: 'center' },

    promoCard: {
      backgroundColor: c.card, borderRadius: 14, padding: 14,
      borderWidth: StyleSheet.hairlineWidth, borderColor: c.cardBorder,
      marginBottom: 10,
    },
    promoHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 },
    promoName: { flex: 1, fontSize: 15, fontWeight: '700', color: c.text },
    promoBadge: { backgroundColor: c.greenLight, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
    promoBadgeText: { color: c.green, fontSize: 12, fontWeight: '800' },
    promoMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    promoMeta: { fontSize: 13, color: c.textSecondary },
  })
}
