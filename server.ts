import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { fromUrl } from 'geotiff';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

interface WaporCacheEntry {
  expiresAt: number;
  data: unknown;
}

const waporCache = new Map<string, WaporCacheEntry>();
const CACHE_TTL_MS = 30 * 60 * 1000;

function formatYyyymmdd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function parseCoords(rawLat: unknown, rawLon: unknown): { lat: number; lon: number } | null {
  const lat = Number(rawLat ?? 0.5);
  const lon = Number(rawLon ?? 32.54);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat: Number(lat.toFixed(4)), lon: Number(lon.toFixed(4)) };
}

function isValidYyyymmdd(val: unknown): val is string {
  return typeof val === 'string' && /^\d{8}$/.test(val);
}

function toWm2(rawValue: number, unit: string): number {
  if (!Number.isFinite(rawValue) || rawValue <= -900) return 0;
  const u = unit.toLowerCase();
  if (u.includes('mj')) {
    // NASA POWER AG community returns ALLSKY_SFC_SW_DWN in MJ/m2/hr (reported as "MJ/hr")
    return Math.max(0, Number(((rawValue * 1_000_000) / 3600).toFixed(1)));
  }
  if (u.includes('kwh')) {
    return Math.max(0, Number((rawValue * 1000).toFixed(1)));
  }
  return Math.max(0, Number(rawValue.toFixed(1)));
}

async function fetchNasaPowerWindow(lat: number, lon: number, start: string, end: string) {
  const url =
    `https://power.larc.nasa.gov/api/temporal/hourly/point` +
    `?parameters=ALLSKY_SFC_SW_DWN,T2M,RH2M,WS2M` +
    `&community=AG&latitude=${lat}&longitude=${lon}` +
    `&start=${start}&end=${end}&format=JSON`;

  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`NASA POWER HTTP ${response.status}`);
  }

  const json = (await response.json()) as {
    parameters?: Record<string, { units?: string; longname?: string }>;
    properties?: {
      parameter?: {
        ALLSKY_SFC_SW_DWN?: Record<string, number>;
        T2M?: Record<string, number>;
        RH2M?: Record<string, number>;
        WS2M?: Record<string, number>;
      };
    };
  };

  const paramMeta = json.parameters ?? {};
  const radUnit = paramMeta.ALLSKY_SFC_SW_DWN?.units ?? 'MJ/hr';
  const params = json.properties?.parameter;
  if (!params || !params.ALLSKY_SFC_SW_DWN) {
    return { url, radUnit, hourly: [], validCount: 0 };
  }

  const keys = Object.keys(params.ALLSKY_SFC_SW_DWN).sort();
  const hourly = [];
  let validCount = 0;

  for (const key of keys) {
    const rawRad = params.ALLSKY_SFC_SW_DWN[key];
    const rawTemp = params.T2M?.[key] ?? -999;
    const rawRh = params.RH2M?.[key] ?? -999;
    const rawWs = params.WS2M?.[key] ?? -999;

    const hasValidRad = typeof rawRad === 'number' && rawRad > -900;
    const hasValidTemp = typeof rawTemp === 'number' && rawTemp > -900;
    if (hasValidRad) validCount += 1;

    const year = key.slice(0, 4);
    const month = key.slice(4, 6);
    const day = key.slice(6, 8);
    const hour = key.slice(8, 10);

    hourly.push({
      key,
      date: `${year}-${month}-${day}`,
      hour: Number(hour),
      hourLabel: `${hour}:00`,
      timestampIso: `${year}-${month}-${day}T${hour}:00:00`,
      irradianceWm2: hasValidRad ? toWm2(rawRad, radUnit) : 0,
      tempC: hasValidTemp ? Number(rawTemp.toFixed(1)) : 24,
      humidityPct: typeof rawRh === 'number' && rawRh > -900 ? Number(rawRh.toFixed(1)) : 65,
      windSpeedMs: typeof rawWs === 'number' && rawWs > -900 ? Number(rawWs.toFixed(1)) : 2.1,
      isValid: hasValidRad,
    });
  }

  return { url, radUnit, hourly, validCount };
}

async function sampleCogPixel(tifUrl: string, lat: number, lon: number, scale: number, offset: number): Promise<number | null> {
  // Validate strict allowlist before fetching
  const parsed = new URL(tifUrl);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'storage.googleapis.com' || !parsed.pathname.startsWith('/fao-gismgr-wapor-3-data/')) {
    throw new Error('Disallowed WaPOR raster URL');
  }

  const tiff = await fromUrl(tifUrl);
  const image = await tiff.getImage();
  const [ox, oy] = image.getOrigin();
  const [rx, ry] = image.getResolution();
  const width = image.getWidth();
  const height = image.getHeight();

  const col = Math.floor((lon - ox) / rx);
  const row = Math.floor((lat - oy) / ry);

  if (col < 0 || col >= width || row < 0 || row >= height) {
    return null;
  }

  const rasters = await image.readRasters({ window: [col, row, col + 1, row + 1] });
  const raw = Number(rasters[0][0]);
  const noData = image.getGDALNoData();

  if (!Number.isFinite(raw) || (noData !== null && raw === noData) || raw < -900) {
    return null;
  }

  return Number((raw * scale + offset).toFixed(2));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // 1. Real-time NASA POWER hourly climate API proxy
  app.get('/api/nasa-power', async (req, res) => {
    try {
      const coords = parseCoords(req.query.latitude, req.query.longitude);
      if (!coords) {
        return res.status(400).json({ error: 'Invalid latitude or longitude.' });
      }

      const customStart = req.query.start;
      const customEnd = req.query.end;

      // If caller passed explicit YYYYMMDD dates, fetch them directly
      if (isValidYyyymmdd(customStart) && isValidYyyymmdd(customEnd)) {
        const result = await fetchNasaPowerWindow(coords.lat, coords.lon, customStart, customEnd);
        return res.json({
          source: 'NASA POWER API (Hourly AG)',
          sourceUrl: result.url,
          latitude: coords.lat,
          longitude: coords.lon,
          observationStart: customStart,
          observationEnd: customEnd,
          rawIrradianceUnit: result.radUnit,
          validHours: result.validCount,
          hourly: result.hourly,
        });
      }

      // Fetch last 120 days in one call to automatically pick the latest valid hourly observations
      // (NASA POWER hourly CERES irradiance can lag real-time UTC by days to ~3 months)
      const now = new Date();
      const startD = new Date(now.getTime() - 120 * 86400_000);
      const startStr = formatYyyymmdd(startD);
      const endStr = formatYyyymmdd(now);

      const result = await fetchNasaPowerWindow(coords.lat, coords.lon, startStr, endStr);
      const validRows = result.hourly.filter((h) => h.isValid);

      if (validRows.length >= 12) {
        const latest48 = validRows.slice(-48);
        return res.json({
          source: 'NASA POWER API (Hourly AG)',
          sourceUrl: result.url,
          latitude: coords.lat,
          longitude: coords.lon,
          observationStart: latest48[0].date.replace(/-/g, ''),
          observationEnd: latest48[latest48.length - 1].date.replace(/-/g, ''),
          rawIrradianceUnit: result.radUnit,
          validHours: latest48.length,
          hourly: latest48,
        });
      }

      return res.status(502).json({
        error: 'NASA POWER returned no valid observations for recent dates. Upload a NASA POWER CSV instead.',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch NASA POWER data';
      return res.status(502).json({ error: message });
    }
  });

  // 2. Real-time FAO WaPOR v3 Evapotranspiration API proxy (GISMGR 2.0 + Cloud-Optimized GeoTIFF pixel sampler)
  app.get('/api/wapor', async (req, res) => {
    try {
      const coords = parseCoords(req.query.latitude, req.query.longitude);
      if (!coords) {
        return res.status(400).json({ error: 'Invalid latitude or longitude.' });
      }

      const cacheKey = `${coords.lat.toFixed(2)},${coords.lon.toFixed(2)}`;
      const cached = waporCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json(cached.data);
      }

      // Query mapset stats to discover the latest ingested daily L1-RET-E dates
      const retMetaRes = await fetch(
        'https://data.apps.fao.org/gismgr/api/v2/catalog/workspaces/WAPOR-3/mapsets/L1-RET-E/stats',
        { signal: AbortSignal.timeout(10000) }
      );
      if (!retMetaRes.ok) {
        throw new Error(`FAO WaPOR catalog HTTP ${retMetaRes.status}`);
      }
      const retMeta = (await retMetaRes.json()) as {
        response?: {
          rasters?: {
            lastIngested?: { code?: string };
            lastDaysWithIngestedRasters?: Record<string, number>;
          };
        };
      };

      const latestCode = retMeta.response?.rasters?.lastIngested?.code ?? '';
      const latestDateFromCode = latestCode.match(/(\d{4}-\d{2}-\d{2})$/)?.[1];

      // Build candidate dates from lastIngested date stepping back 10 days, plus lastDaysWithIngestedRasters
      const candidateDatesSet = new Set<string>();
      if (latestDateFromCode) {
        const baseMs = new Date(`${latestDateFromCode}T00:00:00Z`).getTime();
        for (let i = 0; i < 10; i++) {
          const d = new Date(baseMs - i * 86400_000);
          candidateDatesSet.add(d.toISOString().slice(0, 10));
        }
      }
      const recentIngestedKeys = Object.keys(retMeta.response?.rasters?.lastDaysWithIngestedRasters ?? {});
      for (const d of recentIngestedKeys) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
          candidateDatesSet.add(d);
        }
      }

      const candidateDates = Array.from(candidateDatesSet).sort().slice(-7);
      if (candidateDates.length === 0) {
        throw new Error('No FAO WaPOR L1-RET-E raster dates found.');
      }

      const dailySeries = await Promise.all(
        candidateDates.map(async (date) => {
          const code = `WAPOR-3.L1-RET-E.${date}`;
          try {
            const metaRes = await fetch(
              `https://data.apps.fao.org/gismgr/api/v2/catalog/workspaces/WAPOR-3/mapsets/L1-RET-E/rasters/${encodeURIComponent(code)}`,
              { signal: AbortSignal.timeout(10000) }
            );
            if (!metaRes.ok) {
              return { date, code, et0MmDay: null, source: 'wapor-api' as const };
            }
            const metaJson = (await metaRes.json()) as {
              response?: {
                downloadUrl?: string;
                scale?: number;
                offset?: number;
              };
            };
            const downloadUrl = metaJson.response?.downloadUrl;
            if (!downloadUrl) {
              return { date, code, et0MmDay: null, source: 'wapor-api' as const };
            }
            const scale = typeof metaJson.response?.scale === 'number' ? metaJson.response.scale : 0.1;
            const offset = typeof metaJson.response?.offset === 'number' ? metaJson.response.offset : 0;
            const et0 = await sampleCogPixel(downloadUrl, coords.lat, coords.lon, scale, offset);
            return {
              date,
              code,
              et0MmDay: et0,
              source: 'wapor-api' as const,
            };
          } catch {
            return { date, code, et0MmDay: null, source: 'wapor-api' as const };
          }
        })
      );

      const validDays = dailySeries.filter((d) => d.et0MmDay !== null);
      if (validDays.length === 0) {
        throw new Error('Coordinates outside WaPOR raster coverage or pixel read failed.');
      }

      const payload = {
        source: 'FAO WaPOR v3 (L1-RET-E Reference Evapotranspiration)',
        catalogUrl: 'https://data.apps.fao.org/gismgr/api/v2/catalog/workspaces/WAPOR-3/mapsets/L1-RET-E',
        latitude: coords.lat,
        longitude: coords.lon,
        latestDate: validDays[validDays.length - 1].date,
        latestEt0MmDay: validDays[validDays.length - 1].et0MmDay,
        daily: validDays,
      };

      waporCache.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        data: payload,
      });

      return res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch FAO WaPOR data';
      return res.status(502).json({ error: message });
    }
  });

  // 3. SMS Provider Proxy (Africa's Talking / Twilio using user-entered credentials)
  app.post('/api/send-sms', async (req, res) => {
    try {
      const body = req.body as {
        provider?: string;
        to?: string;
        message?: string;
        credentials?: {
          atUsername?: string;
          atApiKey?: string;
          atSenderId?: string;
          twilioAccountSid?: string;
          twilioAuthToken?: string;
          twilioFromNumber?: string;
        };
      };

      const provider = body.provider;
      const to = typeof body.to === 'string' ? body.to.trim() : '';
      const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
      const message = rawMessage.slice(0, 160);

      if (!/^\+[1-9]\d{6,14}$/.test(to)) {
        return res.status(400).json({ error: 'Phone number must be in international format, e.g. +2567XXXXXXXX.' });
      }
      if (!message) {
        return res.status(400).json({ error: 'SMS message cannot be empty.' });
      }

      if (provider === 'africastalking') {
        const username = body.credentials?.atUsername?.trim() ?? '';
        const apiKey = body.credentials?.atApiKey?.trim() ?? '';
        const senderId = body.credentials?.atSenderId?.trim() ?? '';

        if (!username || !apiKey) {
          return res.status(400).json({ error: "Missing Africa's Talking username or API key." });
        }

        const endpoint =
          username.toLowerCase() === 'sandbox'
            ? 'https://api.sandbox.africastalking.com/version1/messaging'
            : 'https://api.africastalking.com/version1/messaging';

        const params = new URLSearchParams({
          username,
          to,
          message,
        });
        if (senderId) {
          params.set('from', senderId);
        }

        const atRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
            apiKey,
          },
          body: params.toString(),
          signal: AbortSignal.timeout(12000),
        });

        const atJson = (await atRes.json().catch(() => ({}))) as {
          SMSMessageData?: { Message?: string; Recipients?: Array<{ status?: string; messageId?: string }> };
          errorMessage?: string;
        };

        if (!atRes.ok) {
          return res.status(502).json({
            error: atJson.errorMessage || `Africa's Talking HTTP ${atRes.status}`,
          });
        }

        const recipientStatus = atJson.SMSMessageData?.Recipients?.[0]?.status ?? 'Submitted';
        return res.json({
          ok: true,
          provider: "Africa's Talking",
          detail: atJson.SMSMessageData?.Message || recipientStatus,
        });
      }

      if (provider === 'twilio') {
        const sid = body.credentials?.twilioAccountSid?.trim() ?? '';
        const token = body.credentials?.twilioAuthToken?.trim() ?? '';
        const from = body.credentials?.twilioFromNumber?.trim() ?? '';

        if (!sid || !token || !from) {
          return res.status(400).json({ error: 'Missing Twilio Account SID, Auth Token, or From number.' });
        }
        if (!/^AC[a-zA-Z0-9]{10,40}$/.test(sid)) {
          return res.status(400).json({ error: 'Invalid Twilio Account SID format.' });
        }

        const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
        const params = new URLSearchParams({
          To: to,
          From: from,
          Body: message,
        });

        const basicAuth = Buffer.from(`${sid}:${token}`).toString('base64');
        const twRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
          signal: AbortSignal.timeout(12000),
        });

        const twJson = (await twRes.json().catch(() => ({}))) as {
          sid?: string;
          status?: string;
          message?: string;
        };

        if (!twRes.ok) {
          return res.status(502).json({
            error: twJson.message || `Twilio HTTP ${twRes.status}`,
          });
        }

        return res.json({
          ok: true,
          provider: 'Twilio',
          detail: `SID ${twJson.sid ?? 'created'} (${twJson.status ?? 'queued'})`,
        });
      }

      return res.status(400).json({ error: 'Unsupported SMS provider.' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'SMS request failed';
      return res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SolarPump Guard running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
