import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { escapeHtml, createEmployeeIcon, createSiteIcon } from './mapLayers';

const DEFAULT_INDIA_CENTER = [22.9734, 78.6569];

/**
 * Reusable interactive Leaflet map supporting clustered employees, accuracy circles,
 * site geofence circles, draggable verification pins, trails, and routes.
 */
export const MapView = ({
  tileUrl,
  tileAttribution,
  heightClass = 'h-[420px]',
  employees = [],
  sites = [],
  selectedEmployeeId = null,
  onSelectEmployee,
  trailPoints = [],
  routePoints = [],
  draggablePin = null,
  onPinDragEnd,
  center = null,
  zoom = 12,
  ariaLabel = 'Interactive operational map',
}) => {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const clusterGroupRef = useRef(null);
  const tileLayerRef = useRef(null);
  const pinRef = useRef(null);
  const onSelectEmployeeRef = useRef(onSelectEmployee);
  const onPinDragEndRef = useRef(onPinDragEnd);
  const initialCenterRef = useRef(center);
  const initialZoomRef = useRef(zoom);

  useEffect(() => {
    onSelectEmployeeRef.current = onSelectEmployee;
    onPinDragEndRef.current = onPinDragEnd;
  }, [onSelectEmployee, onPinDragEnd]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, {
      center: initialCenterRef.current || DEFAULT_INDIA_CENTER,
      zoom: initialCenterRef.current ? initialZoomRef.current : 5,
      zoomControl: true,
    });

    const layerGroup = L.layerGroup().addTo(map);
    const clusterGroup = new MarkerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 42,
      iconCreateFunction: (cluster) =>
        L.divIcon({
          html: `<div class="crons-cluster-badge" style="width:32px;height:32px">${cluster.getChildCount()}</div>`,
          className: '',
          iconSize: L.point(32, 32),
        }),
    }).addTo(map);

    mapRef.current = map;
    layerGroupRef.current = layerGroup;
    clusterGroupRef.current = clusterGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      clusterGroupRef.current = null;
      tileLayerRef.current = null;
      pinRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    if (tileUrl) {
      tileLayerRef.current = L.tileLayer(tileUrl, {
        attribution: tileAttribution || 'Map data',
        maxZoom: 19,
      }).addTo(map);
    }
  }, [tileUrl, tileAttribution]);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    const clusterGroup = clusterGroupRef.current;
    if (!map || !layerGroup || !clusterGroup) return;

    layerGroup.clearLayers();
    clusterGroup.clearLayers();
    if (pinRef.current) {
      layerGroup.removeLayer(pinRef.current);
      pinRef.current = null;
    }

    const bounds = [];

    sites.forEach((site) => {
      if (site.latitude == null || site.longitude == null) return;
      const lat = Number(site.latitude);
      const lng = Number(site.longitude);
      bounds.push([lat, lng]);
      const verified = String(site.location_status || 'UNVERIFIED').toUpperCase() === 'VERIFIED';

      L.circle([lat, lng], {
        radius: Number(site.geofence_radius || 150),
        color: verified ? '#3E0F8D' : '#d97706',
        fillColor: verified ? '#9564DD' : '#f59e0b',
        fillOpacity: 0.12,
        weight: 1.5,
      }).addTo(layerGroup);

      L.marker([lat, lng], { icon: createSiteIcon(verified, false) })
        .bindPopup(
          `<strong>${escapeHtml(site.name)}</strong><br/>Code: ${escapeHtml(site.code)}<br/>Status: ${verified ? 'VERIFIED' : 'UNVERIFIED'} (${Number(site.geofence_radius || 150)}m)`,
        )
        .addTo(layerGroup);
    });

    employees.forEach((emp) => {
      if (emp.lat == null || emp.lng == null) return;
      const lat = Number(emp.lat);
      const lng = Number(emp.lng);
      bounds.push([lat, lng]);
      const isSelected = emp.employee_id === selectedEmployeeId;

      if (emp.accuracy_m != null) {
        L.circle([lat, lng], {
          radius: Math.max(10, Number(emp.accuracy_m)),
          color: emp.is_stale ? '#d97706' : '#059669',
          fillOpacity: isSelected ? 0.16 : 0.07,
          weight: 1,
          dashArray: '4 4',
        }).addTo(layerGroup);
      }

      const marker = L.marker([lat, lng], {
        icon: createEmployeeIcon(Boolean(emp.is_stale), Boolean(emp.is_mock), isSelected),
      }).bindPopup(
        `<strong>${escapeHtml(emp.employee_name)}</strong> (${escapeHtml(emp.emp_id)})<br/>Status: ${emp.is_stale ? 'STALE' : 'LIVE'} (±${Math.round(Number(emp.accuracy_m || 0))}m)`,
      );

      marker.on('click', () => onSelectEmployeeRef.current?.(emp));
      clusterGroup.addLayer(marker);
    });

    if (trailPoints.length >= 2) {
      const coords = trailPoints.map((p) => [Number(p.lat), Number(p.lng)]);
      bounds.push(...coords);
      L.polyline(coords, { color: '#2563EB', weight: 3.5, opacity: 0.85 }).addTo(layerGroup);
    }

    if (routePoints.length >= 2) {
      const rCoords = routePoints.map((p) => [Number(p.lat), Number(p.lng)]);
      bounds.push(...rCoords);
      L.polyline(rCoords, { color: '#7C3AED', weight: 4, dashArray: '8 6', opacity: 0.9 }).addTo(layerGroup);
    }

    if (draggablePin && draggablePin.lat != null && draggablePin.lng != null) {
      const pLat = Number(draggablePin.lat);
      const pLng = Number(draggablePin.lng);
      bounds.push([pLat, pLng]);

      L.circle([pLat, pLng], {
        radius: Number(draggablePin.radius || 150),
        color: '#3E0F8D',
        fillColor: '#9564DD',
        fillOpacity: 0.16,
        weight: 2,
      }).addTo(layerGroup);

      const pin = L.marker([pLat, pLng], { draggable: true }).addTo(layerGroup);
      pin.on('dragend', () => {
        const pos = pin.getLatLng();
        onPinDragEndRef.current?.({ lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) });
      });
      pinRef.current = pin;
    }

    if (center && center.length === 2) {
      map.setView(center, zoom);
    } else if (bounds.length > 0 && !selectedEmployeeId) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
    }
  }, [employees, sites, selectedEmployeeId, trailPoints, routePoints, draggablePin, center, zoom]);

  return (
    <div className="relative rounded-2xl border border-zinc-200/90 dark:border-white/12 overflow-hidden bg-zinc-100 dark:bg-zinc-900">
      {!tileUrl && (
        <div className="absolute top-2.5 left-12 right-2.5 z-[400] rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/90 dark:text-amber-100">
          Map tile URL not configured in server <code className="font-mono">MAP_TILE_URL</code>. Showing vector coordinate canvas; configure a non-OSM tile provider before production.
        </div>
      )}
      <div
        ref={containerRef}
        role="region"
        aria-label={ariaLabel}
        className={`w-full ${heightClass}`}
      />
    </div>
  );
};

export default MapView;
