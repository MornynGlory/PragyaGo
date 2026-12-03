import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/inter'
import { Feather } from '@expo/vector-icons'
import * as Notifications from 'expo-notifications'
import { Stack, useRouter } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useRef, useState } from 'react'
import { Linking, Modal, Text, TextInput, TouchableOpacity, useColorScheme, View } from 'react-native'
import 'react-native-reanimated'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { version as currentVersion } from '../package.json'
import { registerForPushNotifications } from '@/lib/notifications'
import { supabase } from '@/lib/supabase'
import { useTheme } from '@/lib/theme'
import { GO_CASH_ENABLED } from '@/constants/features'

SplashScreen.preventAutoHideAsync().catch(() => {})

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.mornynglory.pragyago'

if (process.env.NODE_ENV === 'production') {
  console.log = () => {}
  console.warn = () => {}
  console.debug = () => {}
}

// Cap accessibility text scaling so very large OS text settings can't break layouts.
const TextAny = Text as any
TextAny.defaultProps = TextAny.defaultProps || {}
TextAny.defaultProps.maxFontSizeMultiplier = 1.3

const TextInputAny = TextInput as any
TextInputAny.defaultProps = TextInputAny.defaultProps || {}
TextInputAny.defaultProps.maxFontSizeMultiplier = 1.3

function compareVersions(v1: string, v2: string): number {
  const parts1 = v1.split('.').map(Number)
  const parts2 = v2.split('.').map(Number)

  for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
    const p1 = parts1[i] || 0
    const p2 = parts2[i] || 0
    if (p1 < p2) return -1
    if (p1 > p2) return 1
  }
  return 0
}

export default function RootLayout() {
  const colorScheme = useColorScheme()
  const router = useRouter()
  const notificationListener = useRef<Notifications.EventSubscription | null>(null)
  const responseListener = useRef<Notifications.EventSubscription | null>(null)

  // Inter is the bundled font for layout-critical text (money, plates, OTPs,
  // primary buttons, route rows, turn cards, badges). Everything else keeps
  // the phone's system font. Splash stays up until these weights are ready so
  // layout-sensitive screens don't flash a reflow on first paint.
  const [fontsLoaded, fontsError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  })

  // Don't let a font fetch failure keep the splash on screen forever — if
  // Inter can't load we fall back to the system font and keep shipping UI.
  const fontsReady = fontsLoaded || !!fontsError

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {})
  }, [fontsReady])

  const [showForceUpdate, setShowForceUpdate] = useState(false)
  const [showSoftUpdate, setShowSoftUpdate] = useState(false)
  const [updateMessage, setUpdateMessage] = useState('')

  const checkForUpdates = async () => {
    try {
      const { data: settings } = await supabase
        .from('platform_settings')
        .select('minimum_version, latest_version, force_update, force_update_message, soft_update_message')
        .single()

      if (!settings) return

      console.log('Current version:', currentVersion)
      console.log('Minimum version:', settings.minimum_version)
      console.log('Latest version:', settings.latest_version)

      // Compare versions
      const isForceUpdate = compareVersions(currentVersion, settings.minimum_version) < 0
      const isSoftUpdate = compareVersions(currentVersion, settings.latest_version) < 0 && !isForceUpdate

      if (isForceUpdate || settings.force_update) {
        setShowForceUpdate(true)
        setUpdateMessage(settings.force_update_message)
      } else if (isSoftUpdate) {
        setShowSoftUpdate(true)
        setUpdateMessage(settings.soft_update_message)
      }
    } catch (e) {
      console.log('Version check error:', e)
    }
  }

  useEffect(() => {
    checkForUpdates()
  }, [])

  useEffect(() => {
    registerForPushNotifications()

    notificationListener.current = Notifications.addNotificationReceivedListener(() => {
      console.log('Notification received')
    })
    responseListener.current = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as { type?: string } | undefined

      // Navigate based on notification type — mirrors the types actually sent by
      // sendPushNotification() call sites (driver/home.tsx, rider/home.tsx).
      if (data?.type === 'ride_request' || data?.type === 'boarding_confirmed') {
        router.push('/driver/home')
      } else if (data?.type === 'payment_confirmed') {
        router.push(GO_CASH_ENABLED ? '/driver-screens/wallet' : '/driver/home')
      } else if (data?.type === 'ride_update') {
        router.push('/rider/home')
      }
    })
    return () => {
      notificationListener.current?.remove()
      responseListener.current?.remove()
    }
  }, [])

  if (!fontsReady) return null

  return (
    <SafeAreaProvider>
      <Stack>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="auth" options={{ headerShown: false }} />
        <Stack.Screen name="rider" options={{ headerShown: false }} />
        <Stack.Screen name="rider-screens/gocash" options={{ headerShown: false }} />
        <Stack.Screen name="rider-screens/edit-profile" options={{ headerShown: false }} />
        <Stack.Screen name="rider-screens/promotions" options={{ headerShown: false }} />
        <Stack.Screen name="driver" options={{ headerShown: false }} />
        <Stack.Screen name="driver-screens/wallet" options={{ headerShown: false }} />
        <Stack.Screen name="driver-screens/edit-profile" options={{ headerShown: false }} />
        <Stack.Screen name="support" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen name="chat/[rideId]" options={{ headerShown: false }} />
        <Stack.Screen name="places/add" options={{ headerShown: false }} />
        <Stack.Screen name="places/saved" options={{ headerShown: false }} />
        <Stack.Screen name="places/mine" options={{ headerShown: false }} />
        <Stack.Screen name="places/adjust" options={{ headerShown: false }} />
      </Stack>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />

      {showSoftUpdate && (
        <UpdateBanner
          message={updateMessage}
          onUpdate={() => Linking.openURL(PLAY_STORE_URL)}
          onDismiss={() => setShowSoftUpdate(false)}
        />
      )}

      <Modal visible={showForceUpdate} transparent animationType="fade" onRequestClose={() => {}}>
        <ForceUpdateModal
          message={updateMessage}
          onUpdate={() => Linking.openURL(PLAY_STORE_URL)}
        />
      </Modal>
    </SafeAreaProvider>
  )
}

function UpdateBanner({ message, onUpdate, onDismiss }: { message: string; onUpdate: () => void; onDismiss: () => void }) {
  const theme = useTheme()
  return (
    <View style={{
      position: 'absolute',
      top: 0, left: 0, right: 0,
      backgroundColor: theme.green,
      padding: 12,
      flexDirection: 'row',
      alignItems: 'center',
      zIndex: 9999,
    }}>
      <Text style={{ color: '#fff', flex: 1, fontSize: 13 }}>{message}</Text>
      <TouchableOpacity onPress={onUpdate} style={{ marginRight: 8 }} accessibilityRole="button" accessibilityLabel="Update app">
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Update</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dismiss update banner">
        <Feather name="x" size={18} color="#fff" />
      </TouchableOpacity>
    </View>
  )
}

function ForceUpdateModal({ message, onUpdate }: { message: string; onUpdate: () => void }) {
  const theme = useTheme()
  return (
    <View style={{
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.9)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
    }}>
      <View style={{
        backgroundColor: theme.card,
        borderRadius: 20,
        padding: 28,
        width: '100%',
        alignItems: 'center',
      }}>
        <Text style={{ fontSize: 48, marginBottom: 16 }}>🛺</Text>
        <Text style={{ fontSize: 22, fontWeight: '900', color: theme.text, textAlign: 'center', marginBottom: 12 }}>
          Update Required
        </Text>
        <Text style={{ fontSize: 14, color: theme.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: 28 }}>
          {message}
        </Text>
        <TouchableOpacity
          onPress={onUpdate}
          style={{
            backgroundColor: theme.green,
            borderRadius: 14,
            paddingVertical: 16,
            paddingHorizontal: 32,
            width: '100%',
            alignItems: 'center',
          }}
          accessibilityRole="button"
          accessibilityLabel="Update app now"
        >
          <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>Update Now</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
}
