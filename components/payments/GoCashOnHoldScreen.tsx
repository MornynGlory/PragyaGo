import React from 'react'
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Feather } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { useTheme } from '@/lib/theme'
import { goBackOr } from '@/lib/nav'

// Shown in place of the rider Go Cash wallet and driver Wallet screens while
// Go Cash is on regulatory hold. Reachable only if someone deep-links to the
// old route — regular navigation entry points are hidden by GO_CASH_ENABLED.
const SUPPORT_WHATSAPP = 'https://wa.me/233544444444'

export default function GoCashOnHoldScreen({ fallback }: { fallback: string }) {
  const theme = useTheme()
  const router = useRouter()

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBackOr(router, fallback)} style={styles.headerBtn}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Wallet</Text>
        <View style={styles.headerBtn} />
      </View>

      <View style={styles.body}>
        <View style={[styles.iconBubble, { backgroundColor: theme.greenLight }]}>
          <Feather name="clock" size={36} color={theme.green} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>Wallet temporarily unavailable</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          Mobile Money payments are coming soon. For anything urgent, contact support.
        </Text>

        <TouchableOpacity
          style={[styles.primary, { backgroundColor: theme.green }]}
          onPress={() => Linking.openURL(SUPPORT_WHATSAPP)}
          accessibilityRole="button"
        >
          <Feather name="message-circle" size={18} color="#fff" />
          <Text style={styles.primaryText}>Contact support on WhatsApp</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8, paddingVertical: 12,
  },
  headerBtn: { width: 48, height: 40, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 16 },
  iconBubble: { width: 80, height: 80, borderRadius: 40, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  subtitle: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primary: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14, paddingHorizontal: 20, borderRadius: 12, marginTop: 12,
  },
  primaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
})
