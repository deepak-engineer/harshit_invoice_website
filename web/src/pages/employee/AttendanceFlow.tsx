import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  MapPin,
  CheckCircle,
  Navigation,
  ShieldAlert,
  Clock,
  RefreshCw,
} from 'lucide-react';
import type { AttendanceRecord, EmployeeProfile, PaginatedAttendanceResponse } from '@crons/shared';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { Banner } from '@astryxdesign/core/Banner';
import { Badge } from '@astryxdesign/core/Badge';
import { PageHeader, AppCard, StatusBadge, LoadingView } from '../../components/ui/AstryxUI';
import { extractApiError, v1Api } from '../../utils/api';
import { toIstDate, formatIstDateTime } from '@crons/shared';
import toast from 'react-hot-toast';

const TARGET_ACCURACY_METERS = 50;
const FIX_WAIT_MS = 20000;

interface GpsFix {
  lat: number;
  lng: number;
  accuracy_m: number;
  captured_at: string;
}

interface ApprovalOffer {
  action: 'check-in' | 'check-out';
  fix: GpsFix;
  code: string;
  reason: string;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getWebDeviceId(): string {
  const key = 'crons_web_device_id';
  let id = localStorage.getItem(key);
  if (!id || id.length < 3) {
    id = `web-${generateUuid()}`;
    localStorage.setItem(key, id);
  }
  return id;
}

function acquireBestGpsFix(onUpdate?: (fix: GpsFix) => void): Promise<GpsFix> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser.'));
      return;
    }

    let bestFix: GpsFix | null = null;
    let settled = false;
    let watchId: number | null = null;

    const finish = (): void => {
      if (settled) return;
      settled = true;
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
      }
      if (bestFix) {
        resolve(bestFix);
      } else {
        reject(new Error('Unable to obtain a GPS position fix. Please enable Location services.'));
      }
    };

    const timer = setTimeout(finish, FIX_WAIT_MS);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const fix: GpsFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: Number(pos.coords.accuracy ?? 999),
          captured_at: new Date(pos.timestamp || Date.now()).toISOString(),
        };

        if (!bestFix || fix.accuracy_m < bestFix.accuracy_m) {
          bestFix = fix;
          onUpdate?.(fix);
        }

        if (fix.accuracy_m <= TARGET_ACCURACY_METERS) {
          clearTimeout(timer);
          finish();
        }
      },
      (err) => {
        if (!bestFix) {
          clearTimeout(timer);
          settled = true;
          if (watchId !== null) navigator.geolocation.clearWatch(watchId);
          reject(new Error(err.message || 'Location permission denied or unavailable.'));
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: FIX_WAIT_MS,
      },
    );
  });
}

function extractApiCode(err: unknown): string {
  if (!axios.isAxiosError(err)) return '';
  const data: unknown = err.response?.data;
  if (typeof data !== 'object' || data === null) return '';
  const nested = 'error' in data ? data.error : null;
  if (typeof nested === 'object' && nested !== null && 'code' in nested && typeof nested.code === 'string') {
    return nested.code;
  }
  return '';
}

const AttendanceFlow: React.FC = () => {
  const [employee, setEmployee] = useState<EmployeeProfile | null>(null);
  const [openAttendance, setOpenAttendance] = useState<AttendanceRecord | null>(null);
  const [todayAttendance, setTodayAttendance] = useState<AttendanceRecord | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [processing, setProcessing] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [lastFix, setLastFix] = useState<GpsFix | null>(null);
  const [approvalOffer, setApprovalOffer] = useState<ApprovalOffer | null>(null);

  const fetchMe = useCallback(async (): Promise<void> => {
    try {
      const [meRes, attRes] = await Promise.all([
        v1Api.get<EmployeeProfile>('/me'),
        v1Api.get<PaginatedAttendanceResponse>('/me/attendance', { params: { per_page: 20 } }),
      ]);
      const empData = meRes.data;
      setEmployee(empData);

      const records = Array.isArray(attRes.data?.data) ? attRes.data.data : [];
      const todayIst = toIstDate(new Date());
      const openRec = records.find((r) => r.status === 'OPEN') || null;
      const todayRec = records.find((r) => r.attendance_date === todayIst) || null;
      setOpenAttendance(openRec);
      setTodayAttendance(todayRec);

      const firstSite = empData?.sites?.[0];
      if (empData?.sites?.length === 1 && firstSite && !selectedSiteId) {
        setSelectedSiteId(String(firstSite.id));
      }
    } catch {
      toast.error('Failed to load attendance profile.');
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId]);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  const submitAction = async (
    action: 'check-in' | 'check-out',
    requestApproval = false,
    reusedFix: GpsFix | null = null,
  ): Promise<void> => {
    if (action === 'check-in' && !selectedSiteId) {
      toast.error('Please select your site first.');
      return;
    }

    setProcessing(true);
    setApprovalOffer(null);

    try {
      let fix = reusedFix;
      if (!fix) {
        setGpsStatus('Acquiring accurate GPS fix (aiming for <= 50m)...');
        fix = await acquireBestGpsFix((partial) => {
          setLastFix(partial);
          setGpsStatus(`GPS fix ±${Math.round(partial.accuracy_m)}m...`);
        });
        setLastFix(fix);
      }

      if (fix.accuracy_m > TARGET_ACCURACY_METERS && !requestApproval) {
        setApprovalOffer({
          action,
          fix,
          code: 'LOW_GPS_ACCURACY',
          reason: `Best GPS accuracy was ±${Math.round(fix.accuracy_m)}m (threshold 50m). Submit with Admin Approval?`,
        });
        setGpsStatus(`Low GPS accuracy (±${Math.round(fix.accuracy_m)}m).`);
        return;
      }

      const clientUuid = generateUuid();
      const deviceId = getWebDeviceId();
      const payload = {
        lat: fix.lat,
        lng: fix.lng,
        accuracy_m: fix.accuracy_m,
        is_mock: false,
        captured_at: fix.captured_at,
        client_uuid: clientUuid,
        device_id: deviceId,
        source: 'web',
        ...(requestApproval ? { request_approval: true } : {}),
        ...(action === 'check-in' ? { site_id: Number(selectedSiteId) } : {}),
      };

      const endpoint = action === 'check-in' ? '/me/attendance/check-in' : '/me/attendance/check-out';
      setGpsStatus(action === 'check-in' ? 'Recording check-in...' : 'Recording check-out...');

      const res = await v1Api.post<{ message?: string }>(endpoint, payload, {
        headers: { 'Idempotency-Key': clientUuid },
      });

      toast.success(res.data?.message || 'Attendance recorded.');
      setGpsStatus('');
      await fetchMe();
    } catch (error) {
      const code = extractApiCode(error);
      const msg = extractApiError(error, 'Attendance submission failed.');

      if ((code === 'LOW_GPS_ACCURACY' || code === 'DEVICE_MISMATCH') && lastFix && !requestApproval) {
        setApprovalOffer({ action, fix: lastFix, code, reason: msg });
      }
      toast.error(msg);
      setGpsStatus(msg);
    } finally {
      setProcessing(false);
    }
  };

  if (loading) return <LoadingView label="Loading attendance station..." />;

  if (!employee?.sites || employee.sites.length === 0) {
    return (
      <div className="max-w-lg mx-auto py-8">
        <Banner
          status="error"
          title="No Claimed Sites"
          description="You do not have any claimed sites yet. Please claim your branch from the Sites directory first."
        />
      </div>
    );
  }

  const activeOpen = openAttendance;
  const completedRecord = !activeOpen ? todayAttendance : null;
  const activeSite = activeOpen
    ? employee.sites.find((s) => s.id === activeOpen.site_id)
    : employee.sites.find((s) => String(s.id) === String(selectedSiteId));

  const siteOptions = [
    { value: '', label: 'Select your active site...' },
    ...employee.sites.map((s) => ({
      value: String(s.id),
      label: `${s.name}${s.code ? ` (${s.code})` : ''}`,
    })),
  ];

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <PageHeader
        eyebrow="Field Attendance (IST)"
        title="Attendance"
        subtitle={todayFormatted}
        icon={Navigation}
      />

      {activeSite && activeSite.location_status === 'UNVERIFIED' && (
        <Banner
          status="warning"
          title="Site Coordinates Unverified"
          description="Geofence check is bypassed for this site and check-in will be flagged for admin review."
        />
      )}

      {approvalOffer && (
        <Banner
          status="warning"
          title="Admin Approval Required"
          description={approvalOffer.reason}
          endContent={
            <Button
              size="sm"
              variant="primary"
              label="Request Approval & Submit"
              isLoading={processing}
              onClick={() => submitAction(approvalOffer.action, true, approvalOffer.fix)}
            />
          }
        />
      )}

      <AppCard padding={0} className="overflow-hidden">
        <div className="p-5 bg-zinc-50/80 dark:bg-white/[0.02] border-b border-zinc-200/70 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
              Active Site
            </p>
            {activeOpen ? (
              <p className="font-display font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#3E0F8D] dark:text-[#9564DD] shrink-0" />
                <span className="truncate">{activeOpen.site_name || activeSite?.name || 'Claimed Site'}</span>
              </p>
            ) : (
              <Selector
                label="Select Site"
                isLabelHidden
                size="md"
                width="100%"
                value={String(selectedSiteId)}
                onChange={(val) => setSelectedSiteId(val ? String(val) : '')}
                options={siteOptions}
              />
            )}
          </div>

          {activeOpen && (
            <div className="sm:text-right shrink-0">
              <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                Checked In
              </p>
              <StatusBadge
                status="OPEN"
                label={
                  activeOpen.check_in_time
                    ? formatIstDateTime(`${activeOpen.check_in_time.replace(' ', 'T')}Z`)
                    : activeOpen.attendance_date
                }
              />
            </div>
          )}
        </div>

        {completedRecord ? (
          <div className="p-8 text-center flex flex-col items-center space-y-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400">
              <CheckCircle className="w-8 h-8" />
            </div>
            <h3 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50">
              Today&apos;s Attendance Recorded
            </h3>
            <div className="flex items-center gap-2">
              <StatusBadge status={completedRecord.status} />
              {completedRecord.working_minutes > 0 && (
                <Badge
                  variant="neutral"
                  label={`${Math.floor(completedRecord.working_minutes / 60)}h ${completedRecord.working_minutes % 60}m`}
                />
              )}
            </div>
            {Array.isArray(completedRecord.review_flags) && completedRecord.review_flags.length > 0 && (
              <p className="text-xs font-mono text-amber-600 dark:text-amber-400">
                Flags: {completedRecord.review_flags.join(', ')}
              </p>
            )}
          </div>
        ) : activeOpen ? (
          <div className="p-6 sm:p-8 text-center space-y-6">
            <div className="w-20 h-20 bg-amber-50 dark:bg-amber-500/10 rounded-full flex items-center justify-center mx-auto border border-amber-200 dark:border-amber-500/20">
              <Clock className="w-9 h-9 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h3 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50 mb-1">
                Shift In Progress
              </h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Started {activeOpen.attendance_date}. Check out with GPS verification when finished.
              </p>
            </div>
            <Button
              type="button"
              variant="destructive"
              size="lg"
              width="100%"
              icon={<Navigation className="w-4 h-4" />}
              label={processing ? 'Acquiring GPS & Checking Out...' : 'Check Out'}
              isLoading={processing}
              onClick={() => submitAction('check-out', false)}
            />
          </div>
        ) : (
          <div className="p-6 sm:p-8 text-center space-y-6">
            <div className="w-20 h-20 bg-[#E6DCF4]/60 dark:bg-[#9564DD]/10 rounded-full flex items-center justify-center mx-auto border border-[#C6B1EC] dark:border-[#9564DD]/30">
              <MapPin className="w-9 h-9 text-[#3E0F8D] dark:text-[#9564DD]" />
            </div>
            <div>
              <h3 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50 mb-1">
                GPS Check-In Ready
              </h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                No camera or photo required. Verify location within your site geofence (&le; 50m GPS accuracy).
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="lg"
              width="100%"
              icon={<Navigation className="w-4 h-4" />}
              label={processing ? 'Acquiring GPS & Checking In...' : 'Check In Now'}
              isLoading={processing}
              isDisabled={!selectedSiteId}
              onClick={() => submitAction('check-in', false)}
            />
          </div>
        )}

        {(gpsStatus || lastFix) && (
          <div className="px-5 py-3 bg-zinc-50/70 dark:bg-white/[0.02] border-t border-zinc-200/70 dark:border-white/10 flex items-center justify-between text-xs font-mono text-zinc-500 dark:text-zinc-400">
            <span className="flex items-center gap-1.5 truncate">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              {gpsStatus || 'GPS Ready'}
            </span>
            {lastFix && (
              <span className="shrink-0 ml-2">
                ±{Math.round(lastFix.accuracy_m)}m
              </span>
            )}
          </div>
        )}
      </AppCard>

      <div className="flex justify-center">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          icon={<RefreshCw className="w-3.5 h-3.5" />}
          label="Refresh Status"
          onClick={fetchMe}
        />
      </div>
    </div>
  );
};

export default AttendanceFlow;
