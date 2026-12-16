import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Lock,
  Calendar,
  Navigation,
  Shield,
  CircleDashed,
  type LucideIcon,
} from 'lucide-react';
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge';

interface StatusStyle {
  variant: BadgeVariant;
  Icon: LucideIcon;
}

const DEFAULT_META: StatusStyle = { variant: 'neutral', Icon: CircleDashed };

const STATUS_META: Record<string, StatusStyle> = {
  PAID: { variant: 'green', Icon: CheckCircle2 },
  APPROVED: { variant: 'green', Icon: CheckCircle2 },
  COMPLETED: { variant: 'green', Icon: CheckCircle2 },
  PRESENT: { variant: 'green', Icon: CheckCircle2 },
  ACTIVE: { variant: 'green', Icon: CheckCircle2 },
  VERIFIED: { variant: 'green', Icon: CheckCircle2 },
  LIVE: { variant: 'green', Icon: CheckCircle2 },
  'READY TO HANDOVER': { variant: 'green', Icon: CheckCircle2 },
  OPEN: { variant: 'blue', Icon: Navigation },
  HOLIDAY: { variant: 'blue', Icon: Calendar },
  'UNDER SURVEILLANCE': { variant: 'blue', Icon: Shield },
  PENDING_REVIEW: { variant: 'yellow', Icon: AlertTriangle },
  WORKING: { variant: 'yellow', Icon: Clock },
  HALF_DAY: { variant: 'yellow', Icon: Clock },
  'HALF DAY': { variant: 'yellow', Icon: Clock },
  PENDING: { variant: 'yellow', Icon: Clock },
  STALE: { variant: 'yellow', Icon: Clock },
  UNVERIFIED: { variant: 'yellow', Icon: AlertTriangle },
  INCOMPLETE: { variant: 'yellow', Icon: AlertTriangle },
  LOCKED: { variant: 'gray', Icon: Lock },
  DRAFT: { variant: 'gray', Icon: Lock },
  WEEKLY_OFF: { variant: 'neutral', Icon: Calendar },
  REQUIREMENTS: { variant: 'purple', Icon: Shield },
  REJECTED: { variant: 'red', Icon: XCircle },
  ABSENT: { variant: 'red', Icon: XCircle },
  INACTIVE: { variant: 'red', Icon: XCircle },
  BLOCKED: { variant: 'red', Icon: XCircle },
  'N/A': { variant: 'neutral', Icon: CircleDashed },
};

export interface StatusBadgeProps {
  status?: string | null;
  label?: React.ReactNode;
  icon?: React.ReactNode;
}

/**
 * Accessible status indicator: never relies on color alone (always renders an icon + label).
 */
export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label, icon }) => {
  const normalized = String(status || 'N/A').trim().toUpperCase();
  const meta = STATUS_META[normalized] ?? DEFAULT_META;
  const IconComp = meta.Icon;

  return (
    <Badge
      variant={meta.variant}
      label={label || status || 'N/A'}
      icon={icon || <IconComp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
    />
  );
};

export default StatusBadge;
