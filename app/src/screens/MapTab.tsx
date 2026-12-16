import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Compass, ExternalLink, Navigation, RefreshCw, Route as RouteIcon } from 'lucide-react-native';
import {
  CronsRadii,
  decodePolyline,
  shouldRerouteLocation,
  type LatLng,
  type RouteResponse,
} from '@crons/shared';
import * as Location from 'expo-location';
import { apiClient } from '../api/client';
import { SiteRouteMap } from '../components/SiteRouteMap';
import { StatusBadge } from '../components/StatusBadge';
import { useAppTheme } from '../context/ThemeContext';
import { useAppGate } from '../hooks/useAppGate';
import { useMyAttendance, useMyProfile } from '../hooks/useEmployeeQueries';
import { readCache, writeCache } from '../storage/database';

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  }
  return `${mins} min`;
}

export const MapTab: React.FC = () => {
  const theme = useAppTheme();
  const { config } = useAppGate();
  const profileQ = useMyProfile();
  const attendanceQ = useMyAttendance();

  const sites = useMemo(
    () =>
      (profileQ.data?.payload?.sites ?? []).filter(
        (s) => s.latitude != null && s.longitude != null
      ),
    [profileQ.data]
  );

  const openSiteId = attendanceQ.data?.openRecord?.site_id ?? null;
  const [selectedSiteId, setSelectedSiteId] = useState<number | null>(null);
  const activeSite = useMemo(
    () =>
      sites.find((s) => s.id === (selectedSiteId ?? openSiteId)) ?? sites[0] ?? null,
    [sites, selectedSiteId, openSiteId]
  );

  const [currentPos, setCurrentPos] = useState<LatLng | null>(null);
  const [route, setRoute] = useState<RouteResponse | null>(null);
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [routeError, setRouteError] = useState('');
  const lastRoutedAtRef = useRef<number | null>(null);

  const decodedPoints = useMemo(
    () => (route?.encoded_polyline ? decodePolyline(route.encoded_polyline) : []),
    [route]
  );

  const fetchRouteFromServer = useCallback(
    async (origin: LatLng, siteLat: number, siteLng: number, siteId: number) => {
      setLoadingRoute(true);
      setRouteError('');
      const cacheKey = `route_site_${siteId}`;
      try {
        const res = await apiClient.getRoute({
          from: `${origin.lat},${origin.lng}`,
          to: `${siteLat},${siteLng}`,
        });
        setRoute(res);
        lastRoutedAtRef.current = Date.now();
        writeCache(cacheKey, res);
      } catch (err) {
        const cached = readCache<RouteResponse>(cacheKey);
        if (cached) {
          setRoute(cached.data);
        }
        setRouteError(err instanceof Error ? err.message : 'Unable to fetch route.');
      } finally {
        setLoadingRoute(false);
      }
    },
    []
  );

  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let active = true;

    (async () => {
      const fg = await Location.getForegroundPermissionsAsync();
      if (fg.status !== 'granted' || !active) return;

      const initial = await Location.getLastKnownPositionAsync();
      if (initial && active) {
        setCurrentPos({ lat: initial.coords.latitude, lng: initial.coords.longitude });
      }

      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 10_000, distanceInterval: 20 },
        (loc) => {
          if (active) {
            setCurrentPos({ lat: loc.coords.latitude, lng: loc.coords.longitude });
          }
        }
      );
    })().catch(() => {});

    return () => {
      active = false;
      sub?.remove();
    };
  }, []);

  useEffect(() => {
    if (!currentPos || !activeSite?.latitude || !activeSite?.longitude) {
      return;
    }
    const decision = shouldRerouteLocation(
      currentPos,
      route?.encoded_polyline ?? null,
      lastRoutedAtRef.current
    );
    if (decision.shouldReroute) {
      fetchRouteFromServer(
        currentPos,
        Number(activeSite.latitude),
        Number(activeSite.longitude),
        activeSite.id
      );
    }
  }, [currentPos, activeSite, route?.encoded_polyline, fetchRouteFromServer]);

  const openGoogleMapsNavigation = () => {
    if (!activeSite?.latitude || !activeSite?.longitude) return;
    const lat = Number(activeSite.latitude);
    const lng = Number(activeSite.longitude);
    const navUri = `google.navigation:q=${lat},${lng}`;
    const webUri = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

    Linking.canOpenURL(navUri)
      .then((supported) => Linking.openURL(supported ? navUri : webUri))
      .catch(() => Alert.alert('Maps Unavailable', 'Could not launch Google Maps on this device.'));
  };

  if (sites.length === 0 || !activeSite) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: theme.canvas }]}>
        <Compass size={36} color={theme.textMuted} />
        <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>No Geocoded Claimed Sites</Text>
        <Text style={[styles.meta, { color: theme.textSecondary, textAlign: 'center' }]}>
          Claim a site with coordinates or ask your admin to verify site coordinates to preview routes.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.canvas }]}
      contentContainerStyle={styles.content}
    >
      {/* Site selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {sites.map((s) => {
          const isSel = s.id === activeSite.id;
          return (
            <Pressable
              key={s.id}
              onPress={() => {
                lastRoutedAtRef.current = null;
                setRoute(null);
                setSelectedSiteId(s.id);
              }}
              style={[
                styles.siteChip,
                {
                  borderColor: isSel ? theme.primary : theme.border,
                  backgroundColor: isSel ? theme.primary : theme.surface,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: isSel ? '#FFFFFF' : theme.textPrimary }]}>
                {s.code} • {s.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <SiteRouteMap
        origin={currentPos}
        destination={{
          lat: Number(activeSite.latitude),
          lng: Number(activeSite.longitude),
          name: activeSite.name,
          code: activeSite.code,
          radiusM: Number(activeSite.geofence_radius || 150),
        }}
        routePoints={decodedPoints}
        tileUrl={config?.map_tile_url}
        tileAttribution={config?.map_attribution}
      />

      {/* ETA + Distance Card */}
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.cardHeader}>
          <View style={styles.flexOne}>
            <Text style={[styles.siteTitle, { color: theme.textPrimary }]}>{activeSite.name}</Text>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              {activeSite.code} • Geofence {activeSite.geofence_radius || 150}m
            </Text>
          </View>
          {route ? (
            <StatusBadge
              status={route.is_fallback ? 'UNVERIFIED' : 'VERIFIED'}
              label={route.is_fallback ? 'Straight-Line Fallback' : route.provider.toUpperCase()}
            />
          ) : null}
        </View>

        {loadingRoute && !route ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={theme.primary} />
            <Text style={[styles.meta, { color: theme.textSecondary }]}>Calculating route & ETA...</Text>
          </View>
        ) : route ? (
          <View style={styles.metricsRow}>
            <View style={[styles.metricBox, { backgroundColor: theme.surfaceSubtle }]}>
              <Text style={[styles.metricLabel, { color: theme.textMuted }]}>DISTANCE</Text>
              <Text style={[styles.metricVal, { color: theme.textPrimary }]}>
                {formatDistance(route.distance_m)}
              </Text>
            </View>
            <View style={[styles.metricBox, { backgroundColor: theme.surfaceSubtle }]}>
              <Text style={[styles.metricLabel, { color: theme.textMuted }]}>ESTIMATED ETA</Text>
              <Text style={[styles.metricVal, { color: theme.primary }]}>
                {formatDuration(route.duration_s)}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {currentPos
              ? routeError || 'Waiting for route response...'
              : 'Grant foreground location permission on the Today tab to compute route ETA.'}
          </Text>
        )}

        <View style={styles.actionsRow}>
          <Pressable
            onPress={() => {
              if (currentPos) {
                fetchRouteFromServer(
                  currentPos,
                  Number(activeSite.latitude),
                  Number(activeSite.longitude),
                  activeSite.id
                );
              }
            }}
            disabled={!currentPos || loadingRoute}
            style={[styles.refreshBtn, { borderColor: theme.border }]}
          >
            <RefreshCw size={16} color={theme.textPrimary} />
            <Text style={[styles.refreshText, { color: theme.textPrimary }]}>Reroute</Text>
          </Pressable>

          <Pressable
            onPress={openGoogleMapsNavigation}
            style={[styles.navBtn, { backgroundColor: theme.primary }]}
            accessibilityRole="button"
          >
            <Navigation size={16} color="#FFFFFF" />
            <Text style={styles.navText}>Navigate</Text>
            <ExternalLink size={14} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.hintRow}>
          <RouteIcon size={13} color={theme.textMuted} />
          <Text style={[styles.meta, { color: theme.textMuted }]}>
            Auto-reroutes only when &gt;150m off path or after 5 min.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 32 },
  chipRow: { gap: 8, paddingVertical: 2 },
  siteChip: { borderWidth: 1, borderRadius: CronsRadii.full, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 12, fontWeight: '700' },
  card: { borderRadius: CronsRadii.lg, borderWidth: 1, padding: 16, gap: 12 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  flexOne: { flex: 1 },
  siteTitle: { fontSize: 16, fontWeight: '800' },
  meta: { fontSize: 12 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  metricsRow: { flexDirection: 'row', gap: 10 },
  metricBox: { flex: 1, borderRadius: CronsRadii.md, padding: 12, gap: 4 },
  metricLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  metricVal: { fontSize: 20, fontWeight: '900' },
  actionsRow: { flexDirection: 'row', gap: 10 },
  refreshBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: CronsRadii.md,
    paddingVertical: 13,
  },
  refreshText: { fontSize: 14, fontWeight: '700' },
  navBtn: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: CronsRadii.md,
    paddingVertical: 13,
  },
  navText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: '800' },
});
