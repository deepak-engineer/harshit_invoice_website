import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MapPin, ShieldCheck } from 'lucide-react-native';
import { CronsRadii } from '@crons/shared';
import { useAppTheme } from '../context/ThemeContext';

interface Props {
  visible: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * Prominent in-app location disclosure displayed BEFORE Android OS permission prompt.
 * Clearly limits tracking to Check-In -> Check-Out with automatic 14-hour stop.
 */
export const LocationConsentModal: React.FC<Props> = ({ visible, onAccept, onDecline }) => {
  const theme = useAppTheme();

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onDecline}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={[styles.iconWrap, { backgroundColor: theme.infoBg }]}>
              <MapPin size={26} color={theme.info} />
            </View>

            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Location Access Disclosure
            </Text>
            <Text style={[styles.lead, { color: theme.textSecondary }]}>
              Crons Workforce uses device GPS telemetry to verify attendance at assigned bank
              branches and guide you to sites without camera photos or file uploads.
            </Text>

            <View style={[styles.box, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
              <View style={styles.row}>
                <ShieldCheck size={16} color={theme.success} />
                <Text style={[styles.bulletTitle, { color: theme.textPrimary }]}>
                  Active Shift Only (Between Check-In & Check-Out)
                </Text>
              </View>
              <Text style={[styles.bulletBody, { color: theme.textSecondary }]}>
                Tracking runs only via an Android foreground notification while you are checked in
                (updates ~30s moving / ~120s stationary) and automatically stops on Check-Out or after 14 hours.
              </Text>
            </View>

            <View style={[styles.box, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
              <Text style={[styles.bulletTitle, { color: theme.textPrimary }]}>
                Privacy & Permissions
              </Text>
              <Text style={[styles.bulletBody, { color: theme.textSecondary }]}>
                This app never accesses your camera, photos, or storage. You can stop shift
                tracking at any time by checking out.
              </Text>
            </View>
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              onPress={onDecline}
              style={[styles.btnSecondary, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel="Not now"
            >
              <Text style={[styles.btnSecondaryText, { color: theme.textSecondary }]}>Not Now</Text>
            </Pressable>
            <Pressable
              onPress={onAccept}
              style={[styles.btnPrimary, { backgroundColor: theme.primary }]}
              accessibilityRole="button"
              accessibilityLabel="Allow location permission"
            >
              <Text style={styles.btnPrimaryText}>Agree & Continue</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(9,9,11,0.72)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  sheet: {
    borderRadius: CronsRadii.xl,
    borderWidth: 1,
    padding: 20,
    maxHeight: '85%',
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 8,
  },
  lead: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14,
  },
  box: {
    borderWidth: 1,
    borderRadius: CronsRadii.md,
    padding: 12,
    marginBottom: 10,
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bulletTitle: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  bulletBody: {
    fontSize: 12,
    lineHeight: 18,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  btnSecondary: {
    flex: 1,
    borderWidth: 1,
    borderRadius: CronsRadii.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  btnSecondaryText: {
    fontSize: 14,
    fontWeight: '600',
  },
  btnPrimary: {
    flex: 1.3,
    borderRadius: CronsRadii.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  btnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
