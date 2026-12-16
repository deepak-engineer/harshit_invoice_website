import React, { useEffect, useState } from 'react';
import { Compass, CheckCircle2, Sparkles } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { Banner } from '@astryxdesign/core/Banner';
import type { SiteLocationSuggestion, SiteSummary } from '@crons/shared';
import toast from 'react-hot-toast';
import { AppModal, StatusBadge } from '../../../components/ui/AstryxUI';
import { MapView } from '../../../components/ui/MapView';
import { useAppConfig } from '../../../hooks/useAppConfig';
import { extractApiError } from '../../../utils/api';
import {
  geocodeSingleSite,
  fetchSiteLocationSuggestion,
  verifySitePinLocation,
} from '../api/sitesApi';

export interface VerifyLocationModalProps {
  site: SiteSummary | null;
  onClose: () => void;
  onVerified: (shouldClose: boolean) => void;
}

export const VerifyLocationModal: React.FC<VerifyLocationModalProps> = ({
  site,
  onClose,
  onVerified,
}) => {
  const appConfig = useAppConfig();
  const [lat, setLat] = useState<string>('');
  const [lng, setLng] = useState<string>('');
  const [radius, setRadius] = useState<string>('150');
  const [suggestion, setSuggestion] = useState<SiteLocationSuggestion | null>(null);
  const [geocoding, setGeocoding] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!site) return;
    setLat(site.latitude != null ? String(site.latitude) : '');
    setLng(site.longitude != null ? String(site.longitude) : '');
    setRadius(String(site.geofence_radius || 150));
    setSuggestion(null);
    fetchSiteLocationSuggestion(site.id).then(setSuggestion).catch(() => setSuggestion(null));
  }, [site]);

  const handleGeocode = async (): Promise<void> => {
    if (!site) return;
    setGeocoding(true);
    try {
      const res = await geocodeSingleSite(site.id);
      if (res.found && res.site) {
        setLat(String(res.site.latitude ?? ''));
        setLng(String(res.site.longitude ?? ''));
        toast.success(`Nominatim matched "${res.query_used ?? ''}" (confidence ${Math.round(res.confidence * 100)}%). Review pin and click Verify.`);
      } else {
        toast.error('Nominatim could not match this address. Drag pin or enter coordinates.');
      }
      onVerified(false);
    } catch (err) {
      toast.error(extractApiError(err, 'Geocode lookup failed'));
    } finally {
      setGeocoding(false);
    }
  };

  const handleConfirmPin = async (): Promise<void> => {
    if (!site) return;
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng) || lat === '' || lng === '') {
      toast.error('Enter valid coordinates or use Nominatim / first check-in suggestion.');
      return;
    }
    setSaving(true);
    try {
      await verifySitePinLocation(site.id, {
        latitude: parsedLat,
        longitude: parsedLng,
        geofence_radius: Number(radius) || 150,
      });
      toast.success('Site location verified.');
      onVerified(true);
    } catch (err) {
      toast.error(extractApiError(err, 'Verification failed'));
      setSaving(false);
    }
  };

  const handleConfirmFirstCheckin = async (): Promise<void> => {
    if (!site) return;
    setSaving(true);
    try {
      await verifySitePinLocation(site.id, {
        use_first_checkin: true,
        geofence_radius: Number(radius) || 150,
      });
      toast.success('Site verified from first employee check-in.');
      onVerified(true);
    } catch (err) {
      toast.error(extractApiError(err, 'Confirmation failed'));
      setSaving(false);
    }
  };

  const hasCoords = lat !== '' && lng !== '' && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
  const pinCenter: [number, number] = hasCoords ? [Number(lat), Number(lng)] : [22.9734, 78.6569];

  return (
    <AppModal
      isOpen={Boolean(site)}
      onClose={onClose}
      title={site ? `Verify Location: ${site.name}` : 'Verify Location'}
      subtitle={site ? `${site.code} • Drag marker pin to exact branch entrance` : ''}
      width={680}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <Button variant="secondary" icon={<Compass className="w-4 h-4" aria-hidden="true" />} label="Geocode (Nominatim)" isLoading={geocoding} onClick={handleGeocode} />
          <div className="flex items-center gap-2">
            <Button variant="secondary" label="Close" onClick={onClose} />
            <Button variant="primary" icon={<CheckCircle2 className="w-4 h-4" aria-hidden="true" />} label="Verify Pin Location" isLoading={saving} onClick={handleConfirmPin} />
          </div>
        </div>
      }
    >
      <div className="space-y-3.5">
        <div className="flex items-center justify-between text-xs">
          <StatusBadge status={site?.location_status || 'UNVERIFIED'} />
          {site?.geocode_confidence != null && (
            <span className="font-mono text-zinc-600 dark:text-zinc-300">
              Geocode confidence: {Math.round(Number(site.geocode_confidence) * 100)}%
            </span>
          )}
        </div>

        {suggestion?.has_suggestion && suggestion.lat != null && suggestion.lng != null && (
          <Banner
            status="info"
            title={`First check-in recorded by ${suggestion.employee_name ?? 'Employee'}`}
            description={`${suggestion.lat.toFixed(5)}, ${suggestion.lng.toFixed(5)} (±${Math.round(Number(suggestion.accuracy_m || 0))}m)`}
            endContent={
              <Button size="sm" variant="primary" icon={<Sparkles className="w-3.5 h-3.5" aria-hidden="true" />} label="Use First Check-in" isLoading={saving} onClick={handleConfirmFirstCheckin} />
            }
          />
        )}

        <MapView
          tileUrl={appConfig.data?.map_tile_url || ''}
          tileAttribution={appConfig.data?.map_attribution || ''}
          heightClass="h-[260px]"
          center={pinCenter}
          zoom={hasCoords ? 16 : 5}
          draggablePin={hasCoords ? { lat: Number(lat), lng: Number(lng), radius: Number(radius) || 150 } : null}
          onPinDragEnd={(pos) => {
            setLat(String(pos.lat));
            setLng(String(pos.lng));
          }}
          ariaLabel="Site pin verification map"
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="pin-lat" className="block text-xs font-mono uppercase font-semibold mb-1">Latitude</label>
            <input id="pin-lat" type="number" step="any" value={lat} onChange={(e) => setLat(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-zinc-300 dark:border-white/20 text-xs font-mono" />
          </div>
          <div>
            <label htmlFor="pin-lng" className="block text-xs font-mono uppercase font-semibold mb-1">Longitude</label>
            <input id="pin-lng" type="number" step="any" value={lng} onChange={(e) => setLng(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-zinc-300 dark:border-white/20 text-xs font-mono" />
          </div>
          <div>
            <label htmlFor="pin-radius" className="block text-xs font-mono uppercase font-semibold mb-1">Radius (m)</label>
            <input id="pin-radius" type="number" min="10" max="50000" value={radius} onChange={(e) => setRadius(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-zinc-300 dark:border-white/20 text-xs font-mono" />
          </div>
        </div>
      </div>
    </AppModal>
  );
};

export default VerifyLocationModal;
