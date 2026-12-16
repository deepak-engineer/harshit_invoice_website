import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  XCircle,
} from 'lucide-react-native';
import { CronsRadii } from '@crons/shared';
import { useAppTheme } from '../context/ThemeContext';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const STATUS_MAP: Record<string, { tone: Tone; icon: typeof CheckCircle2; fallback: string }> = {
  PRESENT: { tone: 'success', icon: CheckCircle2, fallback: 'Present' },
  APPROVED: { tone: 'success', icon: CheckCircle2, fallback: 'Approved' },
  ACTIVE: { tone: 'success', icon: CheckCircle2, fallback: 'Active' },
  VERIFIED: { tone: 'success', icon: CheckCircle2, fallback: 'Verified' },
  OPEN: { tone: 'info', icon: Clock, fallback: 'Shift Open' },
  HOLIDAY: { tone: 'info', icon: CheckCircle2, fallback: 'Holiday' },
  HALF_DAY: { tone: 'warning', icon: Clock, fallback: 'Half Day' },
  PENDING_REVIEW: { tone: 'warning', icon: AlertTriangle, fallback: 'Pending Review' },
  PENDING: { tone: 'warning', icon: Clock, fallback: 'Pending' },
  UNVERIFIED: { tone: 'warning', icon: ShieldAlert, fallback: 'Unverified' },
  LOCKED: { tone: 'neutral', icon: Lock, fallback: 'Locked' },
  WEEKLY_OFF: { tone: 'neutral', icon: Clock, fallback: 'Weekly Off' },
  ABSENT: { tone: 'danger', icon: XCircle, fallback: 'Absent' },
  REJECTED: { tone: 'danger', icon: XCircle, fallback: 'Rejected' },
};

export const StatusBadge: React.FC<{ status?: string | null; label?: string }> = ({
  status,
  label,
}) => {
  const theme = useAppTheme();
  const key = String(status || 'PENDING').toUpperCase();
  const fallbackMeta: { tone: Tone; icon: typeof CheckCircle2; fallback: string } = {
    tone: 'neutral',
    icon: Clock,
    fallback: key.replace(/_/g, ' '),
  };
  const meta = STATUS_MAP[key] ?? fallbackMeta;

  let fg = theme.textSecondary;
  let bg = theme.surfaceSubtle;
  if (meta.tone === 'success') {
    fg = theme.success;
    bg = theme.successBg;
  } else if (meta.tone === 'warning') {
    fg = theme.warning;
    bg = theme.warningBg;
  } else if (meta.tone === 'danger') {
    fg = theme.danger;
    bg = theme.dangerBg;
  } else if (meta.tone === 'info') {
    fg = theme.info;
    bg = theme.infoBg;
  }

  const Icon = meta.icon;

  return (
    <View style={[styles.pill, { backgroundColor: bg, borderColor: `${fg}35` }]}>
      <Icon size={12} color={fg} />
      <Text style={[styles.text, { color: fg }]} numberOfLines={1}>
        {label || meta.fallback}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: CronsRadii.full,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
  },
});
