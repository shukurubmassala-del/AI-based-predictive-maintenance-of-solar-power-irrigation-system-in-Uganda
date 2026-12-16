import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertsSection } from './components/AlertsSection';
import { DataInputsPanel } from './components/DataInputsPanel';
import { MaterialIcon } from './components/MaterialIcon';
import { ResourcesDropdown, type FeatureModalId } from './components/ResourcesDropdown';
import { SettingsPanel } from './components/SettingsPanel';
import { StatusHero } from './components/StatusHero';
import { TelemetryCharts } from './components/TelemetryCharts';
import {
  DEFAULT_SITE_SETTINGS,
  DEFAULT_SMS_SETTINGS,
  type AlertLogEntry,
  type FaultType,
  type NasaHourlyPoint,
  type SensorReading,
  type SimulationScenario,
  type SiteSettings,
  type SmsDeliveryStatus,
  type SmsLanguage,
  type SmsProviderSettings,
  type WaporDailyPoint,
} from './types/solar';
import {
  FAULT_LABELS,
  buildDailyWaterComparison,
  buildInitialAlertLog,
  buildSmsMessage,
  createLiveEatBaselinePoint,
  evaluateReadings,
  formatDateKey,
  formatTimeShort,
  generateBaselineReadings,
  generateNextSimulatedReading,
  getSyncedEatMinuteMs,
  parseTimestampMs,
} from './utils/digitalTwin';
import { createOrGetAudioContext, playWarningTone } from './utils/warningAlarm';

const SITE_STORAGE_KEY = 'solarpump_site_settings_v1';
const SMS_LANG_STORAGE_KEY = 'solarpump_sms_language_v1';

function loadSavedSiteSettings(): SiteSettings {
  try {
    const raw = window.localStorage.getItem(SITE_STORAGE_KEY);
    if (!raw) return DEFAULT_SITE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SiteSettings>;
    return {
      siteName:
        typeof parsed.siteName === 'string' && parsed.siteName.trim()
          ? parsed.siteName
          : DEFAULT_SITE_SETTINGS.siteName,
      latitude:
        typeof parsed.latitude === 'number' && Number.isFinite(parsed.latitude)
          ? parsed.latitude
          : DEFAULT_SITE_SETTINGS.latitude,
      longitude:
        typeof parsed.longitude === 'number' && Number.isFinite(parsed.longitude)
          ? parsed.longitude
          : DEFAULT_SITE_SETTINGS.longitude,
      arrayKwPeak:
        typeof parsed.arrayKwPeak === 'number' && parsed.arrayKwPeak > 0
          ? parsed.arrayKwPeak
          : DEFAULT_SITE_SETTINGS.arrayKwPeak,
      batteryKwh:
        typeof parsed.batteryKwh === 'number' && parsed.batteryKwh > 0
          ? parsed.batteryKwh
          : DEFAULT_SITE_SETTINGS.batteryKwh,
      batteryVoltage:
        typeof parsed.batteryVoltage === 'number' && parsed.batteryVoltage > 0
          ? parsed.batteryVoltage
          : DEFAULT_SITE_SETTINGS.batteryVoltage,
      pumpPowerKw:
        typeof parsed.pumpPowerKw === 'number' && parsed.pumpPowerKw > 0
          ? parsed.pumpPowerKw
          : DEFAULT_SITE_SETTINGS.pumpPowerKw,
      irrigatedAreaHa:
        typeof parsed.irrigatedAreaHa === 'number' && parsed.irrigatedAreaHa > 0
          ? parsed.irrigatedAreaHa
          : DEFAULT_SITE_SETTINGS.irrigatedAreaHa,
      cropFactorKc:
        typeof parsed.cropFactorKc === 'number' && parsed.cropFactorKc > 0
          ? parsed.cropFactorKc
          : DEFAULT_SITE_SETTINGS.cropFactorKc,
      clientName:
        typeof parsed.clientName === 'string' && parsed.clientName.trim()
          ? parsed.clientName
          : DEFAULT_SITE_SETTINGS.clientName,
      clientPhone:
        typeof parsed.clientPhone === 'string' && parsed.clientPhone.trim()
          ? parsed.clientPhone
          : DEFAULT_SITE_SETTINGS.clientPhone,
    };
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

function loadSavedSmsLanguage(): SmsLanguage {
  try {
    const raw = window.localStorage.getItem(SMS_LANG_STORAGE_KEY);
    if (raw === 'en' || raw === 'lg' || raw === 'sw') return raw;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SMS_SETTINGS.smsLanguage;
}

export default function App() {
  const [site, setSite] = useState<SiteSettings>(() => loadSavedSiteSettings());
  const [smsSettings, setSmsSettings] = useState<SmsProviderSettings>(() => ({
    ...DEFAULT_SMS_SETTINGS,
    smsLanguage: loadSavedSmsLanguage(),
  }));

  const [nasaHourly, setNasaHourly] = useState<NasaHourlyPoint[]>([]);
  const [nasaMeta, setNasaMeta] = useState<{
    status: 'idle' | 'loading' | 'live' | 'fallback' | 'error';
    detail: string;
    lastSync?: string;
  }>({
    status: 'idle',
    detail: 'Connecting to NASA POWER hourly climate API...',
  });

  const [waporDaily, setWaporDaily] = useState<WaporDailyPoint[]>(() => {
    const today = formatDateKey(new Date().toISOString());
    return [{ date: today, et0MmDay: 4.9, source: 'manual' }];
  });
  const [waporMeta, setWaporMeta] = useState<{
    status: 'idle' | 'loading' | 'live' | 'fallback' | 'error';
    detail: string;
    lastSync?: string;
  }>({
    status: 'idle',
    detail: 'Connecting to FAO WaPOR v3 evapotranspiration API...',
  });

  const [rawReadings, setRawReadings] = useState<SensorReading[]>(() =>
    generateBaselineReadings(site, [])
  );
  const [userModifiedReadings, setUserModifiedReadings] = useState(false);

  const [alerts, setAlerts] = useState<AlertLogEntry[]>([]);
  const [isSimulating, setIsSimulating] = useState(false);
  const [hasStoppedSimulation, setHasStoppedSimulation] = useState(false);
  const [scenario, setScenario] = useState<SimulationScenario>('soiling');
  const [activeFeature, setActiveFeature] = useState<FeatureModalId | null>(null);
  const [isAlarmMuted, setIsAlarmMuted] = useState(false);

  const lastSmsSentByFaultRef = useRef<Map<FaultType, number>>(new Map());
  const smsLanguageRef = useRef<SmsLanguage>(smsSettings.smsLanguage);
  smsLanguageRef.current = smsSettings.smsLanguage;
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rawReadingsRef = useRef<SensorReading[]>(rawReadings);
  rawReadingsRef.current = rawReadings;

  const evaluatedReadings = useMemo(
    () => evaluateReadings(rawReadings, site, nasaHourly),
    [rawReadings, site, nasaHourly]
  );

  const latestReading = evaluatedReadings[evaluatedReadings.length - 1];

  const waterComparison = useMemo(
    () => buildDailyWaterComparison(evaluatedReadings, waporDaily, site),
    [evaluatedReadings, waporDaily, site]
  );

  useEffect(() => {
    if (!userModifiedReadings && evaluatedReadings.length > 0 && alerts.length === 0) {
      const initialAlerts = buildInitialAlertLog(evaluatedReadings, site, smsLanguageRef.current);
      if (initialAlerts.length > 0) {
        setAlerts(initialAlerts);
        const map = new Map<FaultType, number>();
        for (const a of initialAlerts) {
          const ms = parseTimestampMs(a.timestamp);
          const prev = map.get(a.faultType) ?? 0;
          if (ms > prev) map.set(a.faultType, ms);
        }
        lastSmsSentByFaultRef.current = map;
      }
    }
  }, [evaluatedReadings, userModifiedReadings, alerts.length, site]);

  const isAlertMode = latestReading?.status === 'warning' || latestReading?.status === 'fault';
  const alarmActiveRef = useRef(false);
  alarmActiveRef.current = isAlertMode && !isAlarmMuted;

  useEffect(() => {
    if (!isAlertMode || isAlarmMuted) {
      return;
    }

    const ctx = createOrGetAudioContext(audioCtxRef.current);
    audioCtxRef.current = ctx;
    if (!ctx) return;

    const triggerIfActive = () => {
      if (!alarmActiveRef.current) return;
      if (ctx.state === 'running') {
        playWarningTone(ctx);
      } else if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => {
            if (alarmActiveRef.current) {
              playWarningTone(ctx);
            }
          })
          .catch(() => {});
      }
    };

    triggerIfActive();
    const intervalId = window.setInterval(triggerIfActive, 2600);

    const unlockOnGesture = () => {
      if (!alarmActiveRef.current) return;
      if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => {
            if (alarmActiveRef.current) {
              playWarningTone(ctx);
            }
          })
          .catch(() => {});
      }
    };

    window.addEventListener('click', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true });

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('click', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
  }, [isAlertMode, isAlarmMuted]);

  function handleToggleAlarmMute() {
    setIsAlarmMuted((prev) => {
      const nextMuted = !prev;
      alarmActiveRef.current = isAlertMode && !nextMuted;
      if (!nextMuted && isAlertMode) {
        const ctx = createOrGetAudioContext(audioCtxRef.current);
        audioCtxRef.current = ctx;
        if (ctx) {
          if (ctx.state === 'suspended') {
            void ctx
              .resume()
              .then(() => {
                if (alarmActiveRef.current) {
                  playWarningTone(ctx);
                }
              })
              .catch(() => {});
          } else {
            playWarningTone(ctx);
          }
        }
      }
      return nextMuted;
    });
  }

  // Close feature overlay with Escape key
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && activeFeature !== null) {
        setActiveFeature(null);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activeFeature]);

  const dispatchSmsForFault = useCallback(
    async (
      faultType: Exclude<FaultType, 'normal'>,
      timestamp: string,
      riskScore: number,
      detectionKind: 'detected' | 'anticipated'
    ) => {
      const tsMs = parseTimestampMs(timestamp);
      const prevMs = lastSmsSentByFaultRef.current.get(faultType);

      if (prevMs !== undefined && tsMs - prevMs < 60 * 60 * 1000) {
        return;
      }

      lastSmsSentByFaultRef.current.set(faultType, tsMs);
      const smsText = buildSmsMessage(site.siteName, timestamp, faultType, smsSettings.smsLanguage);
      const entryId = `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      let status: SmsDeliveryStatus = 'LOGGED';
      let detail = 'On-screen log';

      if (smsSettings.mode !== 'demo') {
        try {
          const res = await fetch('/api/send-sms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: smsSettings.mode,
              to: site.clientPhone,
              message: smsText,
              credentials: {
                atUsername: smsSettings.atUsername,
                atApiKey: smsSettings.atApiKey,
                atSenderId: smsSettings.atSenderId,
                twilioAccountSid: smsSettings.twilioAccountSid,
                twilioAuthToken: smsSettings.twilioAuthToken,
                twilioFromNumber: smsSettings.twilioFromNumber,
              },
            }),
          });
          const data = (await res.json()) as { ok?: boolean; detail?: string; error?: string };
          if (res.ok && data.ok) {
            status = 'SENT';
            detail = data.detail || `Sent via ${smsSettings.mode}`;
          } else {
            status = 'FAILED';
            detail = data.error || 'SMS gateway error';
          }
        } catch (err) {
          status = 'FAILED';
          detail = err instanceof Error ? err.message : 'Network error';
        }
      }

      const newEntry: AlertLogEntry = {
        id: entryId,
        timestamp,
        timeLabel: formatTimeShort(timestamp),
        faultType,
        faultLabel: FAULT_LABELS[faultType],
        detectionKind,
        riskScore,
        smsText,
        recipient: site.clientPhone,
        status,
        detail,
      };

      setAlerts((prev) => [newEntry, ...prev]);
    },
    [site.siteName, site.clientPhone, smsSettings]
  );

  const appendAndEvaluateReading = useCallback(
    (nextReading: SensorReading) => {
      setUserModifiedReadings(true);
      const updated = [...rawReadingsRef.current, nextReading];
      rawReadingsRef.current = updated;
      setRawReadings(updated);

      const evaluated = evaluateReadings(updated, site, nasaHourly);
      const latest = evaluated[evaluated.length - 1];
      if (latest && latest.riskScore >= 0.6 && latest.faultType !== 'normal') {
        const kind = latest.detectionKind === 'anticipated' ? 'anticipated' : 'detected';
        void dispatchSmsForFault(latest.faultType, latest.timestamp, latest.riskScore, kind);
      }
    },
    [site, nasaHourly, dispatchSmsForFault]
  );

  const fetchNasaPower = useCallback(async (lat: number, lon: number) => {
    setNasaMeta({ status: 'loading', detail: 'Fetching NASA POWER...' });
    try {
      const res = await fetch(`/api/nasa-power?latitude=${lat}&longitude=${lon}`);
      const data = (await res.json()) as {
        hourly?: NasaHourlyPoint[];
        observationStart?: string;
        observationEnd?: string;
        rawIrradianceUnit?: string;
        error?: string;
      };
      if (!res.ok || !data.hourly || data.hourly.length === 0) {
        throw new Error(data.error || 'NASA POWER unavailable');
      }
      setNasaHourly(data.hourly);
      setNasaMeta({
        status: 'live',
        detail: `${data.observationStart}–${data.observationEnd}`,
        lastSync: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'NASA POWER failed';
      setNasaMeta({
        status: 'error',
        detail: msg,
      });
    }
  }, []);

  const fetchWapor = useCallback(async (lat: number, lon: number) => {
    setWaporMeta({ status: 'loading', detail: 'Fetching FAO WaPOR...' });
    try {
      const res = await fetch(`/api/wapor?latitude=${lat}&longitude=${lon}`);
      const data = (await res.json()) as {
        daily?: WaporDailyPoint[];
        latestDate?: string;
        latestEt0MmDay?: number;
        error?: string;
      };
      if (!res.ok || !data.daily || data.daily.length === 0) {
        throw new Error(data.error || 'FAO WaPOR unavailable');
      }
      setWaporDaily(data.daily);
      setWaporMeta({
        status: 'live',
        detail: `${data.latestDate}: ${data.latestEt0MmDay} mm/day`,
        lastSync: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'FAO WaPOR failed';
      setWaporMeta({
        status: 'error',
        detail: msg,
      });
    }
  }, []);

  const initialCoordsRef = useRef({ latitude: site.latitude, longitude: site.longitude });

  useEffect(() => {
    void fetchNasaPower(initialCoordsRef.current.latitude, initialCoordsRef.current.longitude);
    void fetchWapor(initialCoordsRef.current.latitude, initialCoordsRef.current.longitude);
  }, [fetchNasaPower, fetchWapor]);

  useEffect(() => {
    if (!userModifiedReadings && nasaHourly.length > 0) {
      const aligned = generateBaselineReadings(site, nasaHourly);
      rawReadingsRef.current = aligned;
      setRawReadings(aligned);
      const evals = evaluateReadings(aligned, site, nasaHourly);
      const initialAlerts = buildInitialAlertLog(evals, site, smsLanguageRef.current);
      setAlerts(initialAlerts);
      const map = new Map<FaultType, number>();
      for (const a of initialAlerts) {
        const ms = parseTimestampMs(a.timestamp);
        const prev = map.get(a.faultType) ?? 0;
        if (ms > prev) map.set(a.faultType, ms);
      }
      lastSmsSentByFaultRef.current = map;
    }
  }, [nasaHourly, userModifiedReadings, site]);

  useEffect(() => {
    if (userModifiedReadings || isSimulating) return;

    let timeoutId: number | undefined;

    const syncToEatMinute = () => {
      const targetMs = getSyncedEatMinuteMs(Date.now());
      const current = rawReadingsRef.current;
      const last = current[current.length - 1];
      const lastMs = last ? parseTimestampMs(last.timestamp) : 0;
      const lastMinuteMs = Number.isFinite(lastMs) ? Math.floor(lastMs / 60_000) * 60_000 : 0;

      if (targetMs > lastMinuteMs) {
        const nextPoint = createLiveEatBaselinePoint(
          targetMs,
          1,
          Math.floor(targetMs / 60_000),
          `live-eat-${targetMs}`,
          site,
          nasaHourly
        );
        const updated = [...current, nextPoint].slice(-96);
        rawReadingsRef.current = updated;
        setRawReadings(updated);

        const evaluated = evaluateReadings(updated, site, nasaHourly);
        const latestEval = evaluated[evaluated.length - 1];
        if (latestEval && latestEval.riskScore >= 0.6 && latestEval.faultType !== 'normal') {
          const kind = latestEval.detectionKind === 'anticipated' ? 'anticipated' : 'detected';
          void dispatchSmsForFault(
            latestEval.faultType,
            latestEval.timestamp,
            latestEval.riskScore,
            kind
          );
        }
      }
    };

    const scheduleNextMinuteTick = () => {
      const msUntilNextMinute = 60_000 - (Date.now() % 60_000) + 40;
      timeoutId = window.setTimeout(() => {
        syncToEatMinute();
        scheduleNextMinuteTick();
      }, msUntilNextMinute);
    };

    syncToEatMinute();
    scheduleNextMinuteTick();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncToEatMinute();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [userModifiedReadings, isSimulating, site, nasaHourly, dispatchSmsForFault]);

  useEffect(() => {
    if (!isSimulating) return;
    const timer = window.setInterval(() => {
      const next = generateNextSimulatedReading(latestReading, scenario, site, nasaHourly);
      appendAndEvaluateReading(next);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isSimulating, latestReading, scenario, site, nasaHourly, appendAndEvaluateReading]);

  const handleToggleSimulation = useCallback(() => {
    if (isSimulating) {
      setIsSimulating(false);
      setHasStoppedSimulation(true);
      return;
    }
    setHasStoppedSimulation(false);
    const nextReading = generateNextSimulatedReading(latestReading, scenario, site, nasaHourly);
    appendAndEvaluateReading(nextReading);
    setIsSimulating(true);
  }, [isSimulating, latestReading, scenario, site, nasaHourly, appendAndEvaluateReading]);

  function handleStepSimulation() {
    const next = generateNextSimulatedReading(latestReading, scenario, site, nasaHourly);
    appendAndEvaluateReading(next);
  }

  function handleScenarioSelect(nextScenario: SimulationScenario) {
    setScenario(nextScenario);
    setUserModifiedReadings(true);

    let working = [...rawReadingsRef.current];
    let currentEval = evaluateReadings(working, site, nasaHourly);
    let lastEval = currentEval[currentEval.length - 1];

    // If switching into inverter derating from a high-deficit fault, insert a clean 1h baseline
    // first so the sudden 15-30% jump rule triggers deterministically.
    if (nextScenario === 'inverter' && (lastEval?.rolling1hDeficitPct ?? 0) >= 14) {
      for (let step = 0; step < 4; step++) {
        const recovery = generateNextSimulatedReading(lastEval, 'normal', site, nasaHourly);
        working = [...working, recovery];
        currentEval = evaluateReadings(working, site, nasaHourly);
        lastEval = currentEval[currentEval.length - 1];
      }
    }

    // Inject 4 x 15-minute readings (1 hour) so the rolling 1-hour deficit window
    // and dashboard status immediately reflect the chosen operating state or fault.
    for (let step = 0; step < 4; step++) {
      const injected = generateNextSimulatedReading(lastEval, nextScenario, site, nasaHourly);
      working = [...working, injected];
      currentEval = evaluateReadings(working, site, nasaHourly);
      lastEval = currentEval[currentEval.length - 1];
    }

    const trimmed = working.slice(-240);
    rawReadingsRef.current = trimmed;
    setRawReadings(trimmed);

    const finalEvaluated = evaluateReadings(trimmed, site, nasaHourly);
    const latest = finalEvaluated[finalEvaluated.length - 1];
    if (latest && latest.riskScore >= 0.6 && latest.faultType !== 'normal') {
      const kind = latest.detectionKind === 'anticipated' ? 'anticipated' : 'detected';
      void dispatchSmsForFault(latest.faultType, latest.timestamp, latest.riskScore, kind);
    }
  }

  function handleResetBaseline() {
    setIsSimulating(false);
    setHasStoppedSimulation(false);
    setIsAlarmMuted(false);
    setScenario('soiling');
    setUserModifiedReadings(false);
    const fresh = generateBaselineReadings(site, nasaHourly);
    rawReadingsRef.current = fresh;
    setRawReadings(fresh);
    const evals = evaluateReadings(fresh, site, nasaHourly);
    const initialAlerts = buildInitialAlertLog(evals, site, smsSettings.smsLanguage);
    setAlerts(initialAlerts);
    const map = new Map<FaultType, number>();
    for (const a of initialAlerts) {
      const ms = parseTimestampMs(a.timestamp);
      const prev = map.get(a.faultType) ?? 0;
      if (ms > prev) map.set(a.faultType, ms);
    }
    lastSmsSentByFaultRef.current = map;
  }

  function handleImportSensorCsv(imported: SensorReading[]) {
    setIsSimulating(false);
    setUserModifiedReadings(true);
    rawReadingsRef.current = imported;
    setRawReadings(imported);
    const evals = evaluateReadings(imported, site, nasaHourly);
    const importedAlerts = buildInitialAlertLog(evals, site, smsSettings.smsLanguage);
    setAlerts(importedAlerts);

    const map = new Map<FaultType, number>();
    for (const a of importedAlerts) {
      const ms = parseTimestampMs(a.timestamp);
      const prev = map.get(a.faultType) ?? 0;
      if (ms > prev) map.set(a.faultType, ms);
    }
    lastSmsSentByFaultRef.current = map;
  }

  function handleSmsLanguageChange(nextLanguage: SmsLanguage) {
    try {
      window.localStorage.setItem(SMS_LANG_STORAGE_KEY, nextLanguage);
    } catch {
      // ignore storage errors
    }
    setSmsSettings((prev) => ({ ...prev, smsLanguage: nextLanguage }));
    setAlerts((prev) =>
      prev.map((a) =>
        a.status !== 'SENT' && a.faultType !== 'normal'
          ? {
              ...a,
              smsText: buildSmsMessage(site.siteName, a.timestamp, a.faultType, nextLanguage),
            }
          : a
      )
    );
  }

  function handleSaveSettings(nextSite: SiteSettings, nextSms: SmsProviderSettings) {
    try {
      window.localStorage.setItem(SITE_STORAGE_KEY, JSON.stringify(nextSite));
      window.localStorage.setItem(SMS_LANG_STORAGE_KEY, nextSms.smsLanguage);
    } catch {
      // ignore storage errors
    }

    const coordsChanged =
      nextSite.latitude !== site.latitude || nextSite.longitude !== site.longitude;
    const msgFieldsChanged =
      nextSite.siteName !== site.siteName ||
      nextSite.clientPhone !== site.clientPhone ||
      nextSms.smsLanguage !== smsSettings.smsLanguage;

    if (msgFieldsChanged) {
      setAlerts((prev) =>
        prev.map((a) =>
          a.status !== 'SENT' && a.faultType !== 'normal'
            ? {
                ...a,
                recipient: nextSite.clientPhone,
                smsText: buildSmsMessage(
                  nextSite.siteName,
                  a.timestamp,
                  a.faultType,
                  nextSms.smsLanguage
                ),
              }
            : a
        )
      );
    }

    setSite(nextSite);
    setSmsSettings(nextSms);

    if (coordsChanged) {
      void fetchNasaPower(nextSite.latitude, nextSite.longitude);
      void fetchWapor(nextSite.latitude, nextSite.longitude);
    }
  }

  async function handleSendTestSms(
    overrideSite?: SiteSettings,
    overrideSms?: SmsProviderSettings
  ): Promise<{ ok: boolean; detail: string }> {
    const activeSite = overrideSite ?? site;
    const activeSms = overrideSms ?? smsSettings;
    const ts = new Date().toISOString();
    const text = buildSmsMessage(activeSite.siteName, ts, 'soiling', activeSms.smsLanguage);

    if (activeSms.mode === 'demo') {
      const demoEntry: AlertLogEntry = {
        id: `test-${Date.now()}`,
        timestamp: ts,
        timeLabel: formatTimeShort(ts),
        faultType: 'soiling',
        faultLabel: 'Test Alert',
        detectionKind: 'anticipated',
        riskScore: latestReading?.riskScore ?? 0.62,
        smsText: text,
        recipient: activeSite.clientPhone,
        status: 'LOGGED',
        detail: 'Test alert (on-screen log)',
      };
      setAlerts((prev) => [demoEntry, ...prev]);
      return { ok: true, detail: 'Recorded in on-screen log.' };
    }

    try {
      const res = await fetch('/api/send-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: activeSms.mode,
          to: activeSite.clientPhone,
          message: text,
          credentials: {
            atUsername: activeSms.atUsername,
            atApiKey: activeSms.atApiKey,
            atSenderId: activeSms.atSenderId,
            twilioAccountSid: activeSms.twilioAccountSid,
            twilioAuthToken: activeSms.twilioAuthToken,
            twilioFromNumber: activeSms.twilioFromNumber,
          },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string; error?: string };
      const status: SmsDeliveryStatus = res.ok && data.ok ? 'SENT' : 'FAILED';
      const detail = res.ok && data.ok ? data.detail || 'Sent' : data.error || 'Failed';

      setAlerts((prev) => [
        {
          id: `test-${Date.now()}`,
          timestamp: ts,
          timeLabel: formatTimeShort(ts),
          faultType: 'soiling',
          faultLabel: 'Test Alert',
          detectionKind: 'anticipated',
          riskScore: latestReading?.riskScore ?? 0.62,
          smsText: text,
          recipient: activeSite.clientPhone,
          status,
          detail,
        },
        ...prev,
      ]);

      return { ok: status === 'SENT', detail };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : 'Request failed' };
    }
  }

  const featureQuickTabs: Array<{ id: FeatureModalId; label: string }> = [
    { id: 'charts', label: 'Charts' },
    { id: 'inputs-simulate', label: 'Simulate' },
    { id: 'inputs-manual', label: 'Manual' },
    { id: 'inputs-climate', label: 'CSV & APIs' },
    { id: 'alerts', label: 'Alerts' },
    { id: 'settings', label: 'Settings' },
    { id: 'sources', label: 'Sources' },
  ];

  const inputTabForModal =
    activeFeature === 'inputs-manual'
      ? 'manual'
      : activeFeature === 'inputs-climate'
        ? 'climate'
        : 'simulate';

  const isMainDashboard = activeFeature === null;

  return (
    <div className="min-h-screen lg:h-screen lg:p-2.5 lg:bg-[#070B10] flex flex-col lg:overflow-hidden">
      <div
        className={`flex-1 min-h-0 flex flex-col lg:rounded-[28px] lg:overflow-hidden lg:ring-1 lg:ring-white/20 lg:shadow-[0_24px_60px_rgba(0,0,0,0.5)] ${
          isMainDashboard
            ? 'bg-[linear-gradient(180deg,#7DD3FC_0%,#38BDF8_25%,#0369A1_53%,#1A7F5A_77%,#2E8B3C_100%)] text-slate-900'
            : 'bg-[#071317] text-slate-100'
        }`}
      >
        {/* Top Bar Contract: 3 zones (Wordmark — Resources Dropdown — Primary CTA) */}
        <header
          className={`shrink-0 z-20 transition-colors ${
            isMainDashboard
              ? 'bg-[#063A5C]/88 backdrop-blur-md border-b border-sky-200/35 text-white shadow-sm'
              : 'bg-[#0B1C21] border-b border-[#1E3A40] text-slate-100'
          }`}
        >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              setActiveFeature(null);
            }}
            className="group inline-flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-white font-display whitespace-nowrap shrink-0"
          >
            <span
              className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl overflow-hidden shrink-0 ring-1 shadow-[0_2px_10px_rgba(3,105,161,0.35)] transition-colors ${
                isMainDashboard
                  ? 'ring-sky-200/60 bg-[linear-gradient(170deg,#38BDF8_0%,#0369A1_54%,#1A7F5A_100%)]'
                  : 'ring-teal-300/40 bg-[linear-gradient(170deg,#0E7490_0%,#0B1C21_58%,#115E59_100%)]'
              }`}
            >
              <img
                src="/assets/aistudio/Gemini_Generated_Image_8f6z2b8f6z2b8f6z_542c1de1.jpeg"
                alt="SolarPump Guard logo"
                className="w-full h-full object-cover object-center scale-[1.16] brightness-[1.04] contrast-[1.07] saturate-[1.06] logo-harmonized-mask"
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 rounded-xl mix-blend-soft-light ${
                  isMainDashboard
                    ? 'bg-[linear-gradient(180deg,rgba(125,211,252,0.35)_0%,rgba(3,105,161,0.22)_55%,rgba(46,139,60,0.30)_100%)]'
                    : 'bg-[linear-gradient(180deg,rgba(56,189,248,0.24)_0%,rgba(13,148,136,0.20)_55%,rgba(11,28,33,0.35)_100%)]'
                }`}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/25"
              />
            </span>
            <span className="transition-colors group-hover:text-sky-100">
              SolarPump <span className="text-amber-300">Guard</span>
            </span>
          </a>

          <ResourcesDropdown onSelectFeature={(id) => setActiveFeature(id)} />

          <div className="relative flex items-center shrink-0">
            <button
              type="button"
              onClick={handleToggleSimulation}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs sm:text-sm font-bold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                isSimulating
                  ? 'bg-rose-600 text-white hover:bg-rose-500 shadow-xs'
                  : 'bg-[linear-gradient(90deg,#22D3EE_0%,#3B82F6_100%)] text-white hover:brightness-110 shadow-[0_4px_16px_rgba(34,211,238,0.32)]'
              }`}
            >
              {isSimulating ? (
                <>
                  <MaterialIcon name="stop_circle" className="text-[17px]" />
                  <span>Stop Live</span>
                </>
              ) : (
                <>
                  <MaterialIcon name="play_circle" className="text-[17px]" />
                  <span>Simulate Live</span>
                </>
              )}
            </button>

            {hasStoppedSimulation && !isSimulating && activeFeature !== 'inputs-simulate' && (
              <button
                type="button"
                onClick={() => {
                  setActiveFeature('inputs-simulate');
                  setHasStoppedSimulation(false);
                }}
                className="absolute right-0 top-full mt-1.5 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-sky-300/60 bg-[#141E30]/95 text-cyan-200 hover:bg-[#1E2E4A] hover:text-white shadow-lg backdrop-blur-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <MaterialIcon name="tune" className="text-[15px] text-cyan-300" />
                <span>Go to Simulation</span>
                <MaterialIcon name="arrow_forward" className="text-[14px]" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Viewport: switches cleanly between Main Dashboard and Full-Screen Resource View */}
      <main
        id="overview"
        className="flex-1 min-h-0 max-w-7xl w-full mx-auto px-4 sm:px-6 py-3 flex flex-col overflow-y-auto lg:overflow-hidden"
      >
        {activeFeature === null ? (
          <div className="flex-1 flex flex-col justify-center min-h-0">
            <StatusHero
              latest={latestReading}
              lastSms={alerts[0]}
              site={site}
              isSimulating={isSimulating}
              latestEt0MmDay={waporDaily[waporDaily.length - 1]?.et0MmDay}
              isAlarmMuted={isAlarmMuted}
              onToggleAlarmMute={handleToggleAlarmMute}
            />
          </div>
        ) : (
          <div className="flex-1 min-h-0 rounded-2xl lg:rounded-[22px] border border-[#BBD9EE] bg-[#EDF6FC]/95 p-4 sm:p-5 flex flex-col gap-3.5 shadow-sm overflow-hidden text-slate-900">
            {/* Resource View Sub-Header: Quick Switcher + Back to Dashboard */}
            <div className="shrink-0 pb-3 border-b border-[#CDE3F3] flex items-center justify-between gap-4">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {featureQuickTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveFeature(tab.id)}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activeFeature === tab.id
                        ? 'bg-sky-700 text-white font-semibold'
                        : 'font-medium text-slate-800 hover:text-slate-950 hover:bg-[#DCEEF9]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setActiveFeature(null)}
                aria-label="Return to main dashboard"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#B6D5EA] bg-[#F6FAFE] text-slate-900 hover:bg-[#DCEEF9] transition-colors shrink-0"
              >
                <MaterialIcon name="grid_view" className="text-[16px] text-sky-700" />
                <span>Dashboard</span>
              </button>
            </div>

            {/* Resource Content filling 100% of remaining height & width */}
            <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
              {activeFeature === 'charts' && (
                <TelemetryCharts
                  readings={evaluatedReadings}
                  waterComparison={waterComparison}
                  irrigatedAreaHa={site.irrigatedAreaHa}
                />
              )}

              {(activeFeature === 'inputs-simulate' ||
                activeFeature === 'inputs-manual' ||
                activeFeature === 'inputs-climate') && (
                <DataInputsPanel
                  site={site}
                  isSimulating={isSimulating}
                  onToggleSimulation={handleToggleSimulation}
                  scenario={scenario}
                  onScenarioChange={handleScenarioSelect}
                  onStepSimulation={handleStepSimulation}
                  onResetBaseline={handleResetBaseline}
                  onAddReading={appendAndEvaluateReading}
                  onImportSensorCsv={handleImportSensorCsv}
                  nasaHourly={nasaHourly}
                  nasaMeta={nasaMeta}
                  onRefreshNasa={() => void fetchNasaPower(site.latitude, site.longitude)}
                  onImportNasaCsv={(points) => {
                    setNasaHourly(points);
                    setNasaMeta({
                      status: 'fallback',
                      detail: `${points.length} hrs`,
                    });
                  }}
                  waporDaily={waporDaily}
                  waporMeta={waporMeta}
                  onRefreshWapor={() => void fetchWapor(site.latitude, site.longitude)}
                  onSetManualEt={(mmDay) => {
                    const today = formatDateKey(new Date().toISOString());
                    setWaporDaily((prev) => {
                      const filtered = prev.filter((p) => p.date !== today);
                      return [...filtered, { date: today, et0MmDay: mmDay, source: 'manual' }];
                    });
                    setWaporMeta({
                      status: 'fallback',
                      detail: `${mmDay.toFixed(1)} mm/day`,
                    });
                  }}
                  onImportWaporCsv={(points) => {
                    setWaporDaily(points);
                    setWaporMeta({
                      status: 'fallback',
                      detail: `${points.length} days`,
                    });
                  }}
                  initialTab={inputTabForModal}
                />
              )}

              {activeFeature === 'alerts' && (
                <AlertsSection
                  alerts={alerts}
                  smsMode={smsSettings.mode}
                  smsLanguage={smsSettings.smsLanguage}
                  onChangeSmsLanguage={handleSmsLanguageChange}
                />
              )}

              {activeFeature === 'settings' && (
                <SettingsPanel
                  site={site}
                  smsSettings={smsSettings}
                  onSaveSettings={handleSaveSettings}
                  onSendTestSms={handleSendTestSms}
                  onSyncClimate={(lat, lon) => {
                    void fetchNasaPower(lat, lon);
                    void fetchWapor(lat, lon);
                  }}
                  isSyncingClimate={
                    nasaMeta.status === 'loading' || waporMeta.status === 'loading'
                  }
                />
              )}

              {activeFeature === 'sources' && (
                <section aria-label="Data sources" className="h-full flex flex-col gap-3.5 min-h-0">
                  <h2 className="shrink-0 flex items-center gap-2 text-base sm:text-lg font-semibold text-slate-900">
                    <MaterialIcon name="database" className="text-[20px] text-sky-700" />
                    <span>Data Sources</span>
                  </h2>
                  <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <a
                      href="https://power.larc.nasa.gov/data-access-viewer/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-full group rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-6 hover:border-sky-600 transition-colors flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2.5 text-lg font-semibold text-slate-900 group-hover:text-sky-800">
                          <img
                            src="/assets/aistudio/image_afda5501.png"
                            alt=""
                            aria-hidden="true"
                            className="w-6 h-6 object-contain mix-blend-multiply saturate-[0.96] shrink-0 select-none"
                          />
                          <span>NASA POWER Agroclimatology</span>
                        </span>
                        <MaterialIcon name="open_in_new" className="text-[19px] text-amber-700" />
                      </div>
                      <div className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-amber-700">
                        {nasaHourly.length} hours · {site.latitude.toFixed(2)}° N, {site.longitude.toFixed(2)}° E
                      </div>
                      <span className="text-xs italic font-medium text-slate-600">
                        power.larc.nasa.gov
                      </span>
                    </a>

                    <a
                      href="https://www.fao.org/in-action/remote-sensing-for-water-productivity/wapor-data-access/en"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-full group rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-6 hover:border-sky-600 transition-colors flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2.5 text-lg font-semibold text-slate-900 group-hover:text-sky-800">
                          <MaterialIcon name="public" className="text-[22px] text-sky-700" />
                          <span>FAO WaPOR v3 Water Productivity</span>
                        </span>
                        <MaterialIcon name="open_in_new" className="text-[19px] text-sky-700" />
                      </div>
                      <div className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-sky-800">
                        {waporDaily[waporDaily.length - 1]?.et0MmDay.toFixed(1) ?? '—'} mm/day · {waporDaily.length} days
                      </div>
                      <span className="text-xs italic font-medium text-slate-600">
                        data.apps.fao.org/gismgr/api/v2
                      </span>
                    </a>
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
      </main>
      </div>
    </div>
  );
}
