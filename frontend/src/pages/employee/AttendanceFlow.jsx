import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MapPin, CheckCircle, Camera, RefreshCcw } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector } from '@astryxdesign/core/Selector';
import { Banner } from '@astryxdesign/core/Banner';
import { PageHeader, AppCard, StatusBadge, AppModal, LoadingView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import Webcam from 'react-webcam';

const AttendanceFlow = () => {
  const [employee, setEmployee] = useState(null);
  const [attendance, setAttendance] = useState(null);
  const [loading, setLoading] = useState(true);

  const [status, setStatus] = useState('Ready to mark attendance');
  const [processing, setProcessing] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const webcamRef = useRef(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [photoBase64, setPhotoBase64] = useState(null);
  const [selectedSiteId, setSelectedSiteId] = useState('');

  useEffect(() => {
    if (employee?.sites?.length === 1 && !selectedSiteId) {
      setSelectedSiteId(employee.sites[0].id);
    }
  }, [employee, selectedSiteId]);

  const fetchMe = async () => {
    try {
      const [meRes, attRes] = await Promise.all([
        api.get('/me'),
        api.get('/me/attendance'),
      ]);
      setEmployee(meRes.data);
      setAttendance(attRes.data.today);
    } catch (error) {
      toast.error('Failed to load profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMe();
  }, []);

  const capture = useCallback(() => {
    if (!webcamRef.current) return;
    const imageSrc = webcamRef.current.getScreenshot();
    setPhotoPreview(imageSrc);
    setPhotoBase64(imageSrc);
  }, [webcamRef]);

  const triggerCheckIn = () => {
    if (!selectedSiteId) {
      toast.error('Please select a site first.');
      return;
    }
    setShowModal(true);
    setPhotoPreview(null);
    setPhotoBase64(null);
  };

  const handleAction = async (type) => {
    if (type === 'CHECK IN' && !photoBase64) {
      toast.error('Please upload a photo of the register entry first.');
      return;
    }

    setProcessing(true);
    try {
      setStatus(`Marking ${type}...`);

      const payload = {
        site_id: type === 'CHECK IN' ? selectedSiteId : attendance.site_id,
        photo: photoBase64,
      };

      if (type === 'CHECK IN') {
        await api.post('/attendance/check-in', payload);
        toast.success('Checked in successfully!');
        setShowModal(false);
      } else {
        const res = await api.post('/attendance/check-out', payload);
        toast.success(
          `Checked out! Worked ${Math.floor(res.data.minutes / 60)}h ${res.data.minutes % 60}m`,
        );
      }

      setPhotoPreview(null);
      setPhotoBase64(null);
      fetchMe();
      setStatus('Success');
    } catch (error) {
      console.error(error);
      const msg = error.response?.data?.error || error.message || 'Operation failed';
      setStatus(`Failed: ${msg}`);
      toast.error(msg);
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
          title="No assigned sites"
          subtitle="You do not have any assigned sites. Please pick a site from your dashboard or Sites directory."
        />
      </div>
    );
  }

  const isCheckedIn = attendance && attendance.status === 'WORKING';
  const isCompleted = attendance && attendance.status !== 'WORKING';
  const assignedSiteOptions = [
    { value: '', label: 'Select a site...' },
    ...(employee.sites || []).map((site) => ({
      value: String(site.id),
      label: site.name,
    })),
  ];

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <PageHeader
        eyebrow="Field Station"
        title="Attendance"
        subtitle={todayFormatted}
        icon={Camera}
      />

      <AppCard padding={0} className="overflow-hidden">
        <div className="p-5 bg-zinc-50/80 dark:bg-white/[0.02] border-b border-zinc-200/70 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
              Assigned Site
            </p>
            {isCheckedIn || isCompleted ? (
              <p className="font-display font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#3E0F8D] dark:text-[#9564DD] shrink-0" />
                <span className="truncate">
                  {employee.sites?.find((s) => s.id === attendance.site_id)?.name || 'Unknown Site'}
                </span>
              </p>
            ) : (
              <Selector
                label="Assigned Site"
                isLabelHidden
                size="md"
                width="100%"
                value={selectedSiteId ? String(selectedSiteId) : ''}
                onChange={(val) => setSelectedSiteId(val ? Number(val) : '')}
                options={assignedSiteOptions}
              />
            )}
          </div>
          {isCheckedIn && (
            <div className="sm:text-right shrink-0">
              <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                Checked In
              </p>
              <StatusBadge
                status="WORKING"
                label={new Date(attendance.check_in_time).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              />
            </div>
          )}
        </div>

        {isCompleted ? (
          <div className="p-8 text-center flex flex-col items-center space-y-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400">
              <CheckCircle className="w-8 h-8" />
            </div>
            <h3 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50">
              Attendance Completed
            </h3>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              You have completed your attendance for today.
            </p>
          </div>
        ) : (
          <div className="p-8 text-center space-y-6">
            <div className="space-y-1">
              <span className="font-mono text-[11px] uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                Station Status
              </span>
              <p
                className={`text-sm font-medium ${
                  processing ? 'text-[#3E0F8D] dark:text-[#9564DD] animate-pulse' : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {status}
              </p>
            </div>

            <Button
              variant={isCheckedIn ? 'destructive' : 'primary'}
              size="lg"
              width="100%"
              label={
                processing
                  ? 'Processing...'
                  : isCheckedIn
                    ? 'CHECK OUT'
                    : 'CHECK IN'
              }
              icon={isCheckedIn ? <CheckCircle className="w-5 h-5" /> : <Camera className="w-5 h-5" />}
              isLoading={processing}
              isDisabled={processing}
              onClick={() => {
                if (isCheckedIn) {
                  handleAction('CHECK OUT');
                } else {
                  triggerCheckIn();
                }
              }}
            />
          </div>
        )}
      </AppCard>

      <AppModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title="Upload Entry Register Photo"
        subtitle="Capture a clear photo of the branch register before confirming check-in."
        width={480}
        footer={
          <div className="flex gap-3 w-full">
            {photoPreview ? (
              <>
                <Button
                  variant="secondary"
                  size="lg"
                  label="Retake"
                  width="38%"
                  onClick={() => setPhotoPreview(null)}
                />
                <Button
                  variant="primary"
                  size="lg"
                  label="Confirm & Check In"
                  width="62%"
                  isLoading={processing}
                  isDisabled={processing}
                  onClick={() => handleAction('CHECK IN')}
                />
              </>
            ) : (
              <Button
                variant="primary"
                size="lg"
                width="100%"
                label="Capture Photo"
                icon={<Camera className="w-5 h-5" />}
                onClick={capture}
              />
            )}
          </div>
        }
      >
        <div className="flex flex-col items-center">
          {photoPreview ? (
            <div className="w-full relative rounded-xl overflow-hidden border border-zinc-300 dark:border-white/20 bg-zinc-950">
              <img src={photoPreview} alt="Captured" className="w-full h-auto object-cover" />
            </div>
          ) : (
            <div className="w-full relative rounded-xl overflow-hidden bg-black border border-zinc-300 dark:border-white/20">
              <Webcam
                audio={false}
                ref={webcamRef}
                screenshotFormat="image/jpeg"
                videoConstraints={{ facingMode, width: { ideal: 720 }, height: { ideal: 720 } }}
                className="w-full h-auto object-cover"
              />
              <div className="absolute top-2.5 right-2.5">
                <IconButton
                  variant="secondary"
                  size="sm"
                  label="Flip Camera"
                  tooltip="Flip Camera"
                  icon={<RefreshCcw className="w-4 h-4" />}
                  onClick={() => setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))}
                />
              </div>
            </div>
          )}
        </div>
      </AppModal>
    </div>
  );
};

export default AttendanceFlow;
