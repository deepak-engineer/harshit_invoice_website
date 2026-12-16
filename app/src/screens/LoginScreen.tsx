import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ArrowLeft, KeyRound, Mail, ShieldCheck } from 'lucide-react-native';
import { CronsApiError, CronsRadii } from '@crons/shared';
import { APP_CONFIG } from '../config/env';
import { useAuth } from '../context/AuthContext';
import { useAppTheme } from '../context/ThemeContext';

export const LoginScreen: React.FC = () => {
  const theme = useAppTheme();
  const { requestOtp, verifyOtp, deviceId } = useAuth();

  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');

  const handleRequestOtp = async () => {
    setError('');
    setInfo('');
    if (!email.trim()) {
      setError('Enter your registered company email address.');
      return;
    }
    setLoading(true);
    try {
      const msg = await requestOtp(email);
      setInfo(msg);
      setStep('otp');
    } catch (err) {
      if (err instanceof CronsApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Unable to send OTP. Check your network connection.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError('');
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit verification code from your email.');
      return;
    }
    setLoading(true);
    try {
      await verifyOtp(email, otp);
    } catch (err) {
      if (err instanceof CronsApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Verification failed. Try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: theme.canvas }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.brandHeader}>
            <View style={[styles.badge, { backgroundColor: `${theme.primary}18` }]}>
              <ShieldCheck size={20} color={theme.primary} />
            </View>
            <Text style={[styles.brandName, { color: theme.primary }]}>CRONS WORKFORCE</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              {step === 'email' ? 'Field Engineer Sign In' : 'Verify One-Time Code'}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {step === 'email'
                ? 'OTP authentication binds securely to your Android device.'
                : `Enter the 6-digit code sent to ${email.trim().toLowerCase()}`}
            </Text>
          </View>

          {error ? (
            <View style={[styles.alert, { backgroundColor: theme.dangerBg, borderColor: theme.danger }]}>
              <Text style={[styles.alertText, { color: theme.danger }]}>{error}</Text>
            </View>
          ) : null}

          {info ? (
            <View style={[styles.alert, { backgroundColor: theme.successBg, borderColor: theme.success }]}>
              <Text style={[styles.alertText, { color: theme.success }]}>{info}</Text>
            </View>
          ) : null}

          {step === 'email' ? (
            <View style={styles.form}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>WORK EMAIL</Text>
              <View style={[styles.inputBox, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle }]}>
                <Mail size={16} color={theme.textMuted} />
                <TextInput
                  style={[styles.input, { color: theme.textPrimary }]}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="engineer@crons.online"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              <Pressable
                onPress={handleRequestOtp}
                disabled={loading}
                style={[styles.btnPrimary, { backgroundColor: theme.primary }]}
                accessibilityRole="button"
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnText}>Send Login OTP</Text>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>6-DIGIT OTP</Text>
              <View style={[styles.inputBox, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle }]}>
                <KeyRound size={16} color={theme.textMuted} />
                <TextInput
                  style={[styles.input, { color: theme.textPrimary, letterSpacing: 6, fontWeight: '700' }]}
                  value={otp}
                  onChangeText={setOtp}
                  placeholder="000000"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                />
              </View>

              <Pressable
                onPress={handleVerifyOtp}
                disabled={loading}
                style={[styles.btnPrimary, { backgroundColor: theme.primary }]}
                accessibilityRole="button"
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnText}>Verify & Sign In</Text>
                )}
              </Pressable>

              <View style={styles.rowActions}>
                <Pressable
                  onPress={() => {
                    setStep('email');
                    setOtp('');
                    setError('');
                  }}
                  style={styles.linkBtn}
                >
                  <ArrowLeft size={14} color={theme.textSecondary} />
                  <Text style={[styles.linkText, { color: theme.textSecondary }]}>Change Email</Text>
                </Pressable>
                <Pressable onPress={handleRequestOtp} disabled={loading} style={styles.linkBtn}>
                  <Text style={[styles.linkText, { color: theme.primary }]}>Resend Code</Text>
                </Pressable>
              </View>
            </View>
          )}

          <Text style={[styles.footerMeta, { color: theme.textMuted }]}>
            v{APP_CONFIG.appVersion} ({APP_CONFIG.appEnv}) • Device {deviceId ? deviceId.slice(0, 14) : '...'}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    borderRadius: CronsRadii.xl,
    borderWidth: 1,
    padding: 22,
    gap: 16,
  },
  brandHeader: {
    alignItems: 'center',
    gap: 6,
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  brandName: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  alert: {
    borderWidth: 1,
    borderRadius: CronsRadii.md,
    padding: 12,
  },
  alertText: {
    fontSize: 13,
    fontWeight: '600',
  },
  form: {
    gap: 10,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: CronsRadii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  input: {
    flex: 1,
    fontSize: 15,
    padding: 0,
  },
  btnPrimary: {
    marginTop: 6,
    borderRadius: CronsRadii.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  rowActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '600',
  },
  footerMeta: {
    fontSize: 11,
    textAlign: 'center',
  },
});
