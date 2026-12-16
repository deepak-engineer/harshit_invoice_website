import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { CronsRadii, type LatLng } from '@crons/shared';
import { useAppTheme } from '../context/ThemeContext';

interface Props {
  origin: LatLng | null;
  destination: LatLng & { name: string; code?: string; radiusM: number };
  routePoints: LatLng[];
  tileUrl?: string | null;
  tileAttribution?: string | null;
}

/**
 * Self-contained interactive canvas route visualizer rendered inside Android WebView.
 * Supports optional XYZ tiles from server MAP_TILE_URL and renders an offline-ready
 * vector grid fallback without bundling any map API secret in the APK.
 */
export const SiteRouteMap: React.FC<Props> = ({
  origin,
  destination,
  routePoints,
  tileUrl,
  tileAttribution,
}) => {
  const theme = useAppTheme();

  const html = useMemo(() => {
    const payload = JSON.stringify({
      origin,
      destination,
      routePoints,
      tileUrl: tileUrl || null,
      tileAttribution: tileAttribution || null,
      isDark: theme.isDark,
    });

    return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    html,body,#wrap{width:100%;height:100%;overflow:hidden;font-family:system-ui,-apple-system,sans-serif}
    canvas{width:100%;height:100%;display:block}
    .badge{position:absolute;bottom:8px;left:8px;right:8px;font-size:11px;padding:6px 10px;border-radius:8px;display:flex;justify-content:space-between;align-items:center}
  </style>
</head>
<body>
  <div id="wrap">
    <canvas id="c"></canvas>
    <div id="attr" class="badge"></div>
  </div>
  <script>
    const D = ${payload};
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    const attr = document.getElementById('attr');

    attr.style.background = D.isDark ? 'rgba(18,18,22,0.88)' : 'rgba(255,255,255,0.92)';
    attr.style.color = D.isDark ? '#D4D4D8' : '#3F3F46';
    attr.style.border = D.isDark ? '1px solid #27272A' : '1px solid #E4E4E7';
    attr.textContent = D.tileUrl ? (D.tileAttribution || 'Map tiles active') : 'Vector Route Canvas (Server route polyline)';

    function lat2y(lat) {
      const s = Math.sin(lat * Math.PI / 180);
      return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
    }
    function lng2x(lng) { return (lng + 180) / 360; }

    function draw() {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.scale(dpr, dpr);

      ctx.fillStyle = D.isDark ? '#0D0E12' : '#F4F4F7';
      ctx.fillRect(0, 0, w, h);

      // Subtle coordinate grid
      ctx.strokeStyle = D.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(24,24,27,0.06)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 32) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke(); }
      for (let gy = 0; gy < h; gy += 32) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }

      const allPts = [];
      if (D.origin) allPts.push(D.origin);
      allPts.push(D.destination);
      for (const p of (D.routePoints || [])) allPts.push(p);

      let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
      for (const p of allPts) {
        if (p.lat < minLat) minLat = p.lat;
        if (p.lat > maxLat) maxLat = p.lat;
        if (p.lng < minLng) minLng = p.lng;
        if (p.lng > maxLng) maxLng = p.lng;
      }

      const centerLat = (minLat + maxLat) / 2;
      const centerLng = (minLng + maxLng) / 2;
      const spanX = Math.max(0.0025, Math.abs(lng2x(maxLng) - lng2x(minLng)));
      const spanY = Math.max(0.0025, Math.abs(lat2y(minLat) - lat2y(maxLat)));
      const worldSize = Math.min((w * 0.7) / spanX, (h * 0.65) / spanY);
      const zoom = Math.max(4, Math.min(17, Math.floor(Math.log2(worldSize / 256))));
      const scale = Math.pow(2, zoom) * 256;
      const cx = lng2x(centerLng) * scale;
      const cy = lat2y(centerLat) * scale;

      function proj(pt) {
        return {
          x: w / 2 + (lng2x(pt.lng) * scale - cx),
          y: h / 2 + (lat2y(pt.lat) * scale - cy)
        };
      }

      if (D.tileUrl) {
        const tilesX = Math.ceil(w / 256) + 2;
        const tilesY = Math.ceil(h / 256) + 2;
        const startX = Math.floor((cx - w / 2) / 256);
        const startY = Math.floor((cy - h / 2) / 256);
        const maxTile = Math.pow(2, zoom);
        for (let tx = startX; tx <= startX + tilesX; tx++) {
          for (let ty = startY; ty <= startY + tilesY; ty++) {
            if (tx < 0 || ty < 0 || tx >= maxTile || ty >= maxTile) continue;
            const img = new Image();
            const px = w / 2 + (tx * 256 - cx);
            const py = h / 2 + (ty * 256 - cy);
            img.onload = () => {
              ctx.drawImage(img, px, py, 256, 256);
              drawVectors();
            };
            img.src = D.tileUrl.replace('{z}', String(zoom)).replace('{x}', String(tx)).replace('{y}', String(ty));
          }
        }
      }

      function drawVectors() {
        // Geofence circle around site
        const destPx = proj(D.destination);
        const metersPerPx = (40075016.686 * Math.cos(D.destination.lat * Math.PI / 180)) / scale;
        const radiusPx = Math.max(12, (D.destination.radiusM || 150) / metersPerPx);
        ctx.beginPath();
        ctx.arc(destPx.x, destPx.y, radiusPx, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(149, 100, 221, 0.16)';
        ctx.fill();
        ctx.strokeStyle = '#7C3AED';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Route polyline
        const rPts = D.routePoints || [];
        if (rPts.length >= 2) {
          ctx.beginPath();
          const p0 = proj(rPts[0]);
          ctx.moveTo(p0.x, p0.y);
          for (let i = 1; i < rPts.length; i++) {
            const pi = proj(rPts[i]);
            ctx.lineTo(pi.x, pi.y);
          }
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 4.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
        } else if (D.origin) {
          const op = proj(D.origin);
          ctx.beginPath();
          ctx.setLineDash([6, 6]);
          ctx.moveTo(op.x, op.y);
          ctx.lineTo(destPx.x, destPx.y);
          ctx.strokeStyle = '#7C3AED';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Destination pin
        ctx.beginPath();
        ctx.arc(destPx.x, destPx.y, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#3E0F8D';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Origin marker
        if (D.origin) {
          const op = proj(D.origin);
          ctx.beginPath();
          ctx.arc(op.x, op.y, 9, 0, Math.PI * 2);
          ctx.fillStyle = '#059669';
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }

      drawVectors();
    }

    draw();
    window.addEventListener('resize', draw);
  </script>
</body>
</html>`;
  }, [origin, destination, routePoints, tileUrl, tileAttribution, theme.isDark]);

  return (
    <View style={[styles.frame, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <WebView
        source={{ html }}
        style={styles.webview}
        scrollEnabled={false}
        javaScriptEnabled
        domStorageEnabled={false}
        originWhitelist={['*']}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    height: 310,
    borderRadius: CronsRadii.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
