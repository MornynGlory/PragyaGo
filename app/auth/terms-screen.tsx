import { useTheme } from '@/lib/theme';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export const TERMS_ACCEPTED_KEY = 'pendingTermsAcceptance';
export const TERMS_VERSION = '1.0';

const TERMS_URL = 'https://pragyago.com/terms';
const PRIVACY_URL = 'https://pragyago.com/privacy-policy';

export default function TermsScreen() {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const router = useRouter();

  const [accepted, setAccepted] = useState(false);

  const openTerms = () => WebBrowser.openBrowserAsync(TERMS_URL);
  const openPrivacy = () => WebBrowser.openBrowserAsync(PRIVACY_URL);

  const handleDecline = () => {
    router.replace('/');
  };

  const handleAccept = async () => {
    if (!accepted) return;
    await AsyncStorage.setItem(TERMS_ACCEPTED_KEY, JSON.stringify({
      accepted: true,
      version: TERMS_VERSION,
      acceptedAt: new Date().toISOString(),
    }));
    router.push('/auth/register' as any);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Terms &amp; Privacy</Text>
      </View>

      <View style={styles.content}>
        <Text style={styles.intro}>
          Before you continue, please read our Terms of Service and Privacy Policy.
        </Text>

        <TouchableOpacity style={styles.linkBtn} onPress={openTerms} accessibilityRole="button" accessibilityLabel="Open Terms of Service">
          <Feather name="file-text" size={20} color={theme.green} />
          <Text style={styles.linkBtnText}>Terms of Service</Text>
          <Feather name="external-link" size={18} color={theme.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.linkBtn} onPress={openPrivacy} accessibilityRole="button" accessibilityLabel="Open Privacy Policy">
          <Feather name="shield" size={20} color={theme.green} />
          <Text style={styles.linkBtnText}>Privacy Policy</Text>
          <Feather name="external-link" size={18} color={theme.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.checkRow}
          onPress={() => setAccepted(v => !v)}
          accessibilityRole="button"
          accessibilityLabel="I agree to the Terms and Privacy Policy"
        >
          <View style={[styles.checkbox, accepted && styles.checkboxOn]}>
            {accepted ? <Feather name="check" size={14} color="#fff" /> : null}
          </View>
          <Text style={styles.checkText}>
            I have read and agree to the Terms of Service and Privacy Policy.
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.declineBtn} onPress={handleDecline}>
          <Text style={styles.declineBtnText}>Decline</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.acceptBtn, !accepted && styles.acceptBtnDisabled]}
          onPress={handleAccept}
          disabled={!accepted}
        >
          <Text style={styles.acceptBtnText}>Continue</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function makeStyles(theme: ReturnType<typeof useTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
    headerTitle: { fontSize: 22, fontWeight: '800', color: theme.text },
    content: { flex: 1, paddingHorizontal: 20, paddingTop: 24, gap: 14 },
    intro: { fontSize: 15, color: theme.textSecondary, lineHeight: 22, marginBottom: 8 },
    linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16 },
    linkBtnText: { flex: 1, fontSize: 15, fontWeight: '600', color: theme.text },
    checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 20, paddingVertical: 8 },
    checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: theme.border, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
    checkboxOn: { backgroundColor: theme.green, borderColor: theme.green },
    checkText: { flex: 1, fontSize: 14, color: theme.text, lineHeight: 20 },
    footer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
    declineBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.border, alignItems: 'center' },
    declineBtnText: { color: theme.text, fontSize: 15, fontWeight: '600' },
    acceptBtn: { flex: 2, paddingVertical: 14, borderRadius: 12, backgroundColor: theme.green, alignItems: 'center' },
    acceptBtnDisabled: { opacity: 0.4 },
    acceptBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  });
}
