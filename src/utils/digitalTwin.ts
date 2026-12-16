import type {
  AlertLogEntry,
  DailyWaterComparison,
  DetectionKind,
  EvaluatedReading,
  FaultType,
  NasaHourlyPoint,
  SensorReading,
  SimulationScenario,
  SiteSettings,
  SmsLanguage,
  SystemStatus,
  WaporDailyPoint,
} from '../types/solar';

const NORMAL_MOTOR_TEMP_C = 35;

export const FAULT_LABELS: Record<FaultType, string> = {
  normal: 'Normal Operation',
  soiling: 'Panel Soiling',
  string: 'String Disconnection',
  inverter: 'Inverter Derating',
  dry_run: 'Pump Dry-Run',
  sensor: 'Sensor Fault',
};

export const SMS_LANGUAGES: Array<{ id: SmsLanguage; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'lg', label: 'Luganda' },
  { id: 'sw', label: 'Swahili' },
];

const SMS_TEMPLATES: Record<SmsLanguage, Record<Exclude<FaultType, 'normal'>, string>> = {
  en: {
    soiling: 'Solar output is falling. Clean the panels within 24 hours.',
    string: 'Part of the solar array is not producing. Check cables and string fuses.',
    inverter: 'The controller is limiting power. Check it for heat and dust.',
    dry_run: 'Pump may be running dry. Stop the pump and check the borehole level.',
    sensor: 'A sensor is giving wrong readings. Check its wiring.',
  },
  lg: {
    soiling: "Amaanyi g'enjuba gakendeera. Longoosa amabaati g'enjuba mu ssaawa 24.",
    string: "Ekitundu ky'amabaati g'enjuba tekikola. Kebera waya ne fyuuzi.",
    inverter: "Ekyuma ekifuga amasannyalaze kikekendeza. Kebera ebbugumu n'enfuufu.",
    dry_run: "Ppaampu eyinza okuba ng'esika empewo. Giyimirize okebere amazzi mu nayikondo.",
    sensor: 'Sensaa ewa ebipimo ebitali bituufu. Kebera waya zaayo.',
  },
  sw: {
    soiling: 'Nguvu ya jua inapungua. Safisha paneli ndani ya saa 24.',
    string: 'Sehemu ya paneli za jua haizalishi umeme. Kagua nyaya na fyuuzi.',
    inverter: 'Kidhibiti kinapunguza nguvu. Kagua joto na vumbi.',
    dry_run: 'Pampu inaweza kufanya kazi bila maji. Zima pampu na uangalie kisima.',
    sensor: 'Kihisi kinatoa vipimo visivyo sahihi. Kagua nyaya zake.',
  },
};

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;

export function parseTimestampMs(isoOrTimestamp: string): number {
  const trimmed = isoOrTimestamp.trim();
  if (!trimmed) return Number.NaN;

  // If timestamp has explicit timezone offset or Z, parse directly
  if (/([zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    return new Date(trimmed).getTime();
  }

  // Interpret naive timestamps (e.g. YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm:ss) as East Africa Time (+03:00)
  const normalized = trimmed.includes(' ') && !trimmed.includes('T')
    ? trimmed.replace(' ', 'T')
    : trimmed;

  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    return new Date(`${normalized}T00:00:00+03:00`).getTime();
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized)) {
    return new Date(`${normalized}:00+03:00`).getTime();
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(normalized)) {
    return new Date(`${normalized}+03:00`).getTime();
  }

  return new Date(normalized).getTime();
}

export function getEatParts(ms: number) {
  const shifted = new Date(ms + EAT_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const mStr = String(month).padStart(2, '0');
  const dStr = String(day).padStart(2, '0');
  const hhStr = String(hour).padStart(2, '0');
  const mmStr = String(minute).padStart(2, '0');
  return {
    year,
    month,
    day,
    hour,
    minute,
    dateKey: `${year}-${mStr}-${dStr}`,
    timeLabel: `${hhStr}:${mmStr}`,
    inputValue: `${year}-${mStr}-${dStr}T${hhStr}:${mmStr}`,
    isoEat: `${year}-${mStr}-${dStr}T${hhStr}:${mmStr}:00+03:00`,
  };
}

export function getSyncedEatMinuteMs(nowMs = Date.now()): number {
  return Math.floor((nowMs - 60_000) / 60_000) * 60_000;
}

export function formatTimeShort(isoOrTimestamp: string): string {
  const ms = parseTimestampMs(isoOrTimestamp);
  if (!Number.isFinite(ms)) return isoOrTimestamp.slice(11, 16) || isoOrTimestamp;
  return getEatParts(ms).timeLabel;
}

export function formatDateKey(isoOrTimestamp: string): string {
  const ms = parseTimestampMs(isoOrTimestamp);
  if (!Number.isFinite(ms)) return isoOrTimestamp.slice(0, 10);
  return getEatParts(ms).dateKey;
}

export function formatLocalIsoMinute(d: Date | number): string {
  const ms = typeof d === 'number' ? d : d.getTime();
  return getEatParts(ms).inputValue;
}

export function formatEatTimestamp(ms: number): string {
  return getEatParts(ms).isoEat;
}

export function buildSmsMessage(
  siteName: string,
  timestamp: string,
  faultType: Exclude<FaultType, 'normal'>,
  language: SmsLanguage = 'en'
): string {
  const timeStr = formatTimeShort(timestamp);
  const templates = SMS_TEMPLATES[language] ?? SMS_TEMPLATES.en;
  const body = templates[faultType];
  const prefixMax = Math.max(8, 160 - body.length - timeStr.length - 4);
  const cleanSite = (siteName || 'SolarPump').trim().slice(0, prefixMax);
  const full = `${cleanSite} ${timeStr}: ${body}`;
  return full.slice(0, 160);
}

/**
 * Matches a sensor timestamp to the nearest NASA POWER hourly irradiance/weather point.
 * Uses exact date+hour match first, falling back to same hour-of-day from the latest fetched climate profile
 * (since NASA POWER hourly data lags by a few days behind live readings).
 */
export function matchWeatherForReading(
  reading: SensorReading,
  nasaHourly: NasaHourlyPoint[]
): { irradianceWm2: number; ambientTempC: number } {
  if (typeof reading.irradianceOverrideWm2 === 'number' && Number.isFinite(reading.irradianceOverrideWm2)) {
    return {
      irradianceWm2: reading.irradianceOverrideWm2,
      ambientTempC: 25,
    };
  }

  const ms = parseTimestampMs(reading.timestamp);
  if (nasaHourly.length === 0 || !Number.isFinite(ms)) {
    const parts = Number.isFinite(ms) ? getEatParts(ms) : null;
    const hour = parts ? parts.hour + parts.minute / 60 : 12;
    return {
      irradianceWm2: syntheticUgandaIrradiance(hour),
      ambientTempC: Number((21 + 6 * Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI))).toFixed(1)),
    };
  }

  const parts = getEatParts(ms);
  const targetDate = parts.dateKey;
  const targetHour = parts.hour;

  const exact = nasaHourly.find((h) => h.date === targetDate && h.hour === targetHour && h.isValid);
  if (exact) {
    return { irradianceWm2: exact.irradianceWm2, ambientTempC: exact.tempC };
  }

  // Fallback to matching hour-of-day from the latest valid NASA POWER climate day
  const sameHourPoints = nasaHourly.filter((h) => h.hour === targetHour && h.isValid);
  if (sameHourPoints.length > 0) {
    const latest = sameHourPoints[sameHourPoints.length - 1];
    return { irradianceWm2: latest.irradianceWm2, ambientTempC: latest.tempC };
  }

  return {
    irradianceWm2: syntheticUgandaIrradiance(targetHour + parts.minute / 60),
    ambientTempC: 25,
  };
}

export function syntheticUgandaIrradiance(hourFloat: number): number {
  if (hourFloat < 6 || hourFloat > 18.5) return 0;
  const solarAngle = ((hourFloat - 6.2) / 12.1) * Math.PI;
  const raw = 860 * Math.pow(Math.max(0, Math.sin(solarAngle)), 1.15);
  return Number(Math.max(0, raw).toFixed(1));
}

/**
 * Evaluates all sensor readings using the exact digital twin physics and predictive fault rules.
 */
export function evaluateReadings(
  readings: SensorReading[],
  site: SiteSettings,
  nasaHourly: NasaHourlyPoint[]
): EvaluatedReading[] {
  const sorted = [...readings].sort(
    (a, b) => parseTimestampMs(a.timestamp) - parseTimestampMs(b.timestamp)
  );

  const ratedWatts = Math.max(100, site.arrayKwPeak * 1000);
  const evaluated: EvaluatedReading[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    const tsMs = parseTimestampMs(r.timestamp);
    const weather = matchWeatherForReading(r, nasaHourly);
    const irradiance = weather.irradianceWm2;

    // Digital Twin formula:
    // Expected PV power = 5000 × 0.97 × (irradiance / 1000) × (1 − 0.004 × (panel temp − 25))
    const expectedPvW = Math.max(
      0,
      Number(
        (
          ratedWatts *
          0.97 *
          (Math.max(0, Math.min(1400, irradiance)) / 1000) *
          (1 - 0.004 * (r.panelTempC - 25))
        ).toFixed(1)
      )
    );

    const pvDeficitPct =
      irradiance > 200 && expectedPvW > 50
        ? Number((((1 - r.pvPowerW / expectedPvW) * 100)).toFixed(2))
        : null;

    // Gather valid deficits in the past 60 minutes (inclusive of current reading)
    const oneHourAgoMs = tsMs - 60 * 60 * 1000;
    const window1h: number[] = [];
    if (pvDeficitPct !== null) window1h.push(pvDeficitPct);
    for (let j = i - 1; j >= 0; j--) {
      const prev = evaluated[j];
      const prevMs = parseTimestampMs(prev.timestamp);
      if (prevMs < oneHourAgoMs) break;
      if (prev.pvDeficitPct !== null) window1h.push(prev.pvDeficitPct);
    }

    const rolling1hDeficitPct =
      window1h.length > 0
        ? Number((window1h.reduce((acc, v) => acc + v, 0) / window1h.length).toFixed(2))
        : null;

    // Compare against 24 hours earlier (or earliest available valid rolling window if < 24h)
    const target24hMs = tsMs - 24 * 60 * 60 * 1000;
    let baselineDeficit: number | null = null;
    for (let j = 0; j < evaluated.length; j++) {
      const prev = evaluated[j];
      if (prev.rolling1hDeficitPct === null) continue;
      const prevMs = parseTimestampMs(prev.timestamp);
      if (prevMs <= target24hMs || baselineDeficit === null) {
        baselineDeficit = prev.rolling1hDeficitPct;
        if (prevMs >= target24hMs) break;
      }
    }

    const deficitChange24hPct =
      rolling1hDeficitPct !== null && baselineDeficit !== null
        ? Number((rolling1hDeficitPct - baselineDeficit).toFixed(2))
        : null;

    // Check prior 1-hour window (1h to 2h ago) to detect sudden inverter derating
    const twoHoursAgoMs = tsMs - 2 * 60 * 60 * 1000;
    const priorHourDeficits: number[] = [];
    for (let j = i - 1; j >= 0; j--) {
      const prev = evaluated[j];
      const prevMs = parseTimestampMs(prev.timestamp);
      if (prevMs < twoHoursAgoMs) break;
      if (prevMs < oneHourAgoMs && prev.pvDeficitPct !== null) {
        priorHourDeficits.push(prev.pvDeficitPct);
      }
    }
    const prevHourAvg =
      priorHourDeficits.length > 0
        ? priorHourDeficits.reduce((a, b) => a + b, 0) / priorHourDeficits.length
        : evaluated[i - 1]?.rolling1hDeficitPct ?? 0;

    // Fault Rule 1: Sensor fault (impossible physical values)
    const hasSensorFault =
      irradiance < 0 ||
      irradiance > 1400 ||
      r.motorTempC < -5 ||
      r.motorTempC > 150 ||
      r.tankLevelPct < 0 ||
      r.tankLevelPct > 100 ||
      r.batterySocPct < 0 ||
      r.batterySocPct > 100;

    // Fault Rule 5: Pump dry-run
    const pumpIsOn = r.pumpPowerW > 120;
    const hasDryRun =
      pumpIsOn &&
      r.flowLpm < 20 &&
      (r.vibrationMmS > 4 || r.motorTempC > NORMAL_MOTOR_TEMP_C + 15);

    // Fault Rule 2: String disconnection (1-hour PV deficit >= 30%)
    const hasStringFault = rolling1hDeficitPct !== null && rolling1hDeficitPct >= 30;

    // Fault Rule 3: Inverter derating (1-hour PV deficit 15-30% appearing suddenly)
    const isSuddenJump =
      rolling1hDeficitPct !== null && rolling1hDeficitPct - prevHourAvg >= 8;
    const hasInverterFault =
      rolling1hDeficitPct !== null &&
      rolling1hDeficitPct >= 15 &&
      rolling1hDeficitPct < 30 &&
      isSuddenJump;

    // Fault Rule 4: Soiling ANTICIPATED (deficit 8-15% and rising over 24h)
    const hasSoilingAnticipated =
      rolling1hDeficitPct !== null &&
      rolling1hDeficitPct >= 8 &&
      rolling1hDeficitPct < 15 &&
      deficitChange24hPct !== null &&
      deficitChange24hPct > 1.5;

    // Compute combined risk score [0, 1] and select primary fault
    let riskScore = 0.06;
    let faultType: FaultType = 'normal';
    let detectionKind: DetectionKind = 'none';
    let faultReason = 'All solar and pump readings match expected weather performance.';

    if (hasSensorFault) {
      riskScore = 0.88;
      faultType = 'sensor';
      detectionKind = 'detected';
      const bad: string[] = [];
      if (irradiance < 0 || irradiance > 1400) bad.push(`irradiance ${irradiance} W/m²`);
      if (r.motorTempC < -5 || r.motorTempC > 150) bad.push(`motor temp ${r.motorTempC} °C`);
      if (r.tankLevelPct < 0 || r.tankLevelPct > 100) bad.push(`tank ${r.tankLevelPct}%`);
      if (r.batterySocPct < 0 || r.batterySocPct > 100) bad.push(`battery ${r.batterySocPct}%`);
      faultReason = `Impossible sensor reading (${bad.join(', ')}). Check sensor wiring.`;
    } else if (hasDryRun) {
      riskScore = Math.min(
        0.98,
        0.82 + (r.vibrationMmS > 4 ? 0.08 : 0) + (r.motorTempC > NORMAL_MOTOR_TEMP_C + 15 ? 0.08 : 0)
      );
      faultType = 'dry_run';
      detectionKind = 'detected';
      faultReason = `Pump running (${r.pumpPowerW.toFixed(0)} W) with low flow (${r.flowLpm.toFixed(1)} L/min), vibration ${r.vibrationMmS.toFixed(1)} mm/s, motor ${r.motorTempC.toFixed(1)} °C.`;
    } else if (hasStringFault && rolling1hDeficitPct !== null) {
      riskScore = Math.min(0.96, 0.78 + ((rolling1hDeficitPct - 30) / 70) * 0.18);
      faultType = 'string';
      detectionKind = 'detected';
      faultReason = `1-hour PV deficit is ${rolling1hDeficitPct.toFixed(1)}% (≥ 30% threshold), indicating a disconnected PV string or blown fuse.`;
    } else if (hasInverterFault && rolling1hDeficitPct !== null) {
      riskScore = Number((0.68 + ((rolling1hDeficitPct - 15) / 15) * 0.1).toFixed(2));
      faultType = 'inverter';
      detectionKind = 'detected';
      faultReason = `Sudden 1-hour PV deficit of ${rolling1hDeficitPct.toFixed(1)}% (+${(rolling1hDeficitPct - prevHourAvg).toFixed(1)}% jump), indicating inverter thermal or power derating.`;
    } else if (hasSoilingAnticipated && rolling1hDeficitPct !== null) {
      riskScore = Number((0.61 + ((rolling1hDeficitPct - 8) / 7) * 0.09).toFixed(2));
      faultType = 'soiling';
      detectionKind = 'anticipated';
      faultReason = `PV deficit is ${rolling1hDeficitPct.toFixed(1)}% and rising (+${deficitChange24hPct?.toFixed(1)}% over 24h) — likely to reach 10% loss within 24 hours.`;
    } else {
      // Gradual sub-alarm risk score for early warning visibility
      let subRisk = 0.05;
      if (rolling1hDeficitPct !== null && rolling1hDeficitPct > 3) {
        subRisk = Math.max(subRisk, Math.min(0.54, 0.12 + (rolling1hDeficitPct / 15) * 0.38));
      }
      if (pumpIsOn && r.flowLpm < 25) {
        subRisk = Math.max(subRisk, 0.42);
      }
      if (r.motorTempC > 46) {
        subRisk = Math.max(subRisk, 0.38);
      }
      if (r.batterySocPct < 20) {
        subRisk = Math.max(subRisk, 0.35);
      }
      riskScore = Number(subRisk.toFixed(2));

      if (riskScore >= 0.35) {
        faultReason =
          rolling1hDeficitPct !== null && rolling1hDeficitPct > 5
            ? `Mild PV output drift (${rolling1hDeficitPct.toFixed(1)}% deficit). Monitoring before alarm threshold.`
            : 'Mild operating stress detected (low battery or elevated motor temperature).';
      }
    }

    riskScore = Number(Math.max(0, Math.min(1, riskScore)).toFixed(2));

    let status: SystemStatus = 'normal';
    if (riskScore >= 0.6) {
      status = detectionKind === 'anticipated' ? 'warning' : 'fault';
    } else if (riskScore >= 0.32) {
      status = 'warning';
    }

    evaluated.push({
      ...r,
      timeLabel: formatTimeShort(r.timestamp),
      irradianceWm2: Number(irradiance.toFixed(1)),
      ambientTempC: weather.ambientTempC,
      expectedPvW,
      pvDeficitPct,
      rolling1hDeficitPct,
      deficitChange24hPct,
      riskScore,
      status,
      faultType,
      faultLabel: FAULT_LABELS[faultType],
      detectionKind,
      faultReason,
    });
  }

  return evaluated;
}

/**
 * Computes baseline alert log from evaluated history, merging repeated alarms of the same fault within 60 minutes.
 */
export function buildInitialAlertLog(
  evaluated: EvaluatedReading[],
  site: SiteSettings,
  language: SmsLanguage = 'en'
): AlertLogEntry[] {
  const logs: AlertLogEntry[] = [];
  const lastSentByFault = new Map<FaultType, number>();

  for (const r of evaluated) {
    if (r.riskScore < 0.6 || r.faultType === 'normal') continue;
    const tsMs = parseTimestampMs(r.timestamp);
    const prevMs = lastSentByFault.get(r.faultType);

    if (prevMs !== undefined && tsMs - prevMs < 60 * 60 * 1000) {
      continue; // Merged within 60-minute window
    }

    lastSentByFault.set(r.faultType, tsMs);
    logs.push({
      id: `alert-${r.id}`,
      timestamp: r.timestamp,
      timeLabel: formatTimeShort(r.timestamp),
      faultType: r.faultType,
      faultLabel: r.faultLabel,
      detectionKind: r.detectionKind,
      riskScore: r.riskScore,
      smsText: buildSmsMessage(site.siteName, r.timestamp, r.faultType, language),
      recipient: site.clientPhone,
      status: 'LOGGED',
      detail: 'On-screen log',
    });
  }

  return logs.reverse();
}

/**
 * Integrates pump flow (L/min) across readings per day and compares against FAO WaPOR crop water need.
 */
export function buildDailyWaterComparison(
  evaluated: EvaluatedReading[],
  waporDays: WaporDailyPoint[],
  site: SiteSettings
): DailyWaterComparison[] {
  const pumpedByDate = new Map<string, number>();

  for (let i = 0; i < evaluated.length; i++) {
    const curr = evaluated[i];
    const dateKey = formatDateKey(curr.timestamp);
    let durationMin = 15; // default sample interval
    if (i > 0) {
      const prev = evaluated[i - 1];
      const diffMin =
        (parseTimestampMs(curr.timestamp) - parseTimestampMs(prev.timestamp)) / 60000;
      if (diffMin > 0 && diffMin <= 90) {
        durationMin = diffMin;
      }
    }
    const liters = Math.max(0, curr.flowLpm) * durationMin;
    pumpedByDate.set(dateKey, (pumpedByDate.get(dateKey) ?? 0) + liters);
  }

  const areaM2 = Math.max(100, site.irrigatedAreaHa * 10_000);
  const kc = Math.max(0.2, site.cropFactorKc);
  const latestEt =
    waporDays.length > 0 ? waporDays[waporDays.length - 1] : { date: '', et0MmDay: 4.8, source: 'manual' as const };

  // Build 7-day view combining WaPOR dates or reading dates
  const datesSet = new Set<string>();
  for (const w of waporDays.slice(-7)) datesSet.add(w.date);
  for (const d of pumpedByDate.keys()) datesSet.add(d);

  const sortedDates = Array.from(datesSet).sort().slice(-7);

  return sortedDates.map((date) => {
    const wMatch = waporDays.find((w) => w.date === date);
    const et0 = wMatch?.et0MmDay ?? latestEt.et0MmDay;
    const etSource = wMatch?.source ?? latestEt.source;
    const cropNeedLiters = Math.round(et0 * kc * areaM2);
    // If a historical WaPOR date doesn't have sensor rows yet, estimate nominal daily pumped or show actual
    const actualPumped = pumpedByDate.get(date);
    const waterPumpedLiters =
      actualPumped !== undefined ? Math.round(actualPumped) : 0;

    return {
      date,
      shortDate: date.slice(5),
      waterPumpedLiters,
      cropWaterNeedLiters: cropNeedLiters,
      et0MmDay: et0,
      etSource,
    };
  });
}

export function createLiveEatBaselinePoint(
  timestampMs: number,
  progress: number,
  jitterSeed: number,
  id: string,
  site: SiteSettings,
  nasaHourly: NasaHourlyPoint[]
): SensorReading {
  const iso = formatEatTimestamp(timestampMs);
  const parts = getEatParts(timestampMs);
  const hourFloat = parts.hour + parts.minute / 60;

  const weather = matchWeatherForReading(
    {
      id: 'tmp',
      timestamp: iso,
      pvPowerW: 0,
      panelTempC: 25,
      pumpPowerW: 0,
      flowLpm: 0,
      motorTempC: 30,
      vibrationMmS: 1.2,
      boreholeLevelM: 18,
      tankLevelPct: 60,
      batterySocPct: 50,
    },
    nasaHourly
  );

  const irr = weather.irradianceWm2;
  const ambient = weather.ambientTempC;
  const panelTempC = Number((ambient + 0.025 * irr).toFixed(1));
  const idealPv =
    site.arrayKwPeak *
    1000 *
    0.97 *
    (irr / 1000) *
    (1 - 0.004 * (panelTempC - 25));

  // Gentle rising dust soiling over the 24h window: 2% early -> 9.8% at current time
  const soilingFactor = 0.02 + progress * 0.078;
  const jitter = Math.sin(jitterSeed * 1.7) * 0.008;
  const actualPvW = irr > 20 ? Math.max(0, Number((idealPv * (1 - soilingFactor + jitter)).toFixed(0))) : 0;

  const daytimePumpOn = hourFloat >= 7.5 && hourFloat <= 16.5 && (irr > 180 || progress > 0.87);
  const pumpPowerW = daytimePumpOn ? Number((1650 + Math.sin(jitterSeed) * 90).toFixed(0)) : 0;
  const flowLpm = daytimePumpOn ? Number((42 + Math.cos(jitterSeed * 0.8) * 3.5).toFixed(1)) : 0;
  const motorTempC = daytimePumpOn
    ? Number((34 + (irr / 900) * 6 + Math.sin(jitterSeed) * 0.8).toFixed(1))
    : Number((ambient + 2).toFixed(1));
  const vibrationMmS = daytimePumpOn ? Number((1.8 + Math.abs(Math.sin(jitterSeed)) * 0.5).toFixed(2)) : 0.1;
  const boreholeLevelM = daytimePumpOn ? Number((18.5 + (hourFloat - 7) * 0.45).toFixed(1)) : 16.2;
  const batterySocPct = Number(
    Math.max(25, Math.min(96, 48 + Math.sin(((hourFloat - 7) / 14) * Math.PI) * 38)).toFixed(1)
  );
  const tankLevelPct = Number(
    Math.max(22, Math.min(94, 42 + progress * 28 + Math.sin(jitterSeed * 0.5) * 4)).toFixed(1)
  );

  return {
    id,
    timestamp: iso,
    pvPowerW: actualPvW,
    panelTempC,
    pumpPowerW,
    flowLpm,
    motorTempC,
    vibrationMmS,
    boreholeLevelM,
    tankLevelPct,
    batterySocPct,
  };
}

/**
 * Generates a realistic 24-hour Uganda field dataset ending exactly 1 minute behind actual EAT,
 * with a gentle rising panel soiling pattern so the digital twin immediately demonstrates real telemetry.
 */
export function generateBaselineReadings(
  site: SiteSettings,
  nasaHourly: NasaHourlyPoint[],
  referenceNowMs = Date.now()
): SensorReading[] {
  const endMs = getSyncedEatMinuteMs(referenceNowMs);
  const readings: SensorReading[] = [];
  const totalPoints = 48; // 24 hours ending at actual EAT - 1 minute

  for (let idx = totalPoints - 1; idx >= 0; idx--) {
    const tMs = endMs - idx * 30 * 60 * 1000;
    const progress = (totalPoints - 1 - idx) / (totalPoints - 1);
    readings.push(createLiveEatBaselinePoint(tMs, progress, idx, `base-${idx}`, site, nasaHourly));
  }

  return readings;
}

/**
 * Generates the next simulated live reading (+15 minutes from last reading) for a selected fault scenario.
 */
export function generateNextSimulatedReading(
  lastReading: EvaluatedReading | undefined,
  scenario: SimulationScenario,
  site: SiteSettings,
  nasaHourly: NasaHourlyPoint[]
): SensorReading {
  const prevTime = lastReading ? parseTimestampMs(lastReading.timestamp) : getSyncedEatMinuteMs();
  const nextMs = prevTime + 15 * 60 * 1000;
  const iso = formatEatTimestamp(nextMs);
  const parts = getEatParts(nextMs);
  const hourFloat = parts.hour + parts.minute / 60;

  // Ensure daytime irradiance during live fault simulation tests if user clicks at night,
  // or use actual NASA POWER hour if daytime (> 250 W/m2)
  const matched = matchWeatherForReading(
    {
      id: 'sim',
      timestamp: iso,
      pvPowerW: 0,
      panelTempC: 25,
      pumpPowerW: 0,
      flowLpm: 0,
      motorTempC: 30,
      vibrationMmS: 1,
      boreholeLevelM: 18,
      tankLevelPct: 60,
      batterySocPct: 60,
    },
    nasaHourly
  );

  const irr = matched.irradianceWm2 > 260 ? matched.irradianceWm2 : Number((680 + Math.sin(hourFloat) * 60).toFixed(1));
  const ambient = matched.ambientTempC;
  const panelTempC = Number((ambient + 0.026 * irr).toFixed(1));
  const expectedPv =
    site.arrayKwPeak * 1000 * 0.97 * (irr / 1000) * (1 - 0.004 * (panelTempC - 25));

  let pvPowerW = Number((expectedPv * 0.98).toFixed(0));
  let pumpPowerW = 1720;
  let flowLpm = 43.5;
  let motorTempC = 37.5;
  let vibrationMmS = 1.9;
  let boreholeLevelM = 19.4;
  let tankLevelPct = Math.min(98, (lastReading?.tankLevelPct ?? 64) + 0.8);
  let batterySocPct = Math.min(98, (lastReading?.batterySocPct ?? 72) + 0.6);
  let irradianceOverrideWm2: number | undefined = matched.irradianceWm2 > 260 ? undefined : irr;

  if (scenario === 'soiling') {
    // 11.5% deficit -> triggers ANTICIPATED soiling alert (8-15% and rising over 24h)
    pvPowerW = Number((expectedPv * 0.885).toFixed(0));
  } else if (scenario === 'string') {
    // ~36% deficit -> triggers String disconnection (>= 30%)
    pvPowerW = Number((expectedPv * 0.63).toFixed(0));
  } else if (scenario === 'inverter') {
    // ~22% sudden deficit -> triggers Inverter derating (15-30% sudden jump)
    pvPowerW = Number((expectedPv * 0.77).toFixed(0));
  } else if (scenario === 'dry_run') {
    pumpPowerW = 1580;
    flowLpm = 11.2; // < 20 L/min
    vibrationMmS = 5.4; // > 4 mm/s
    motorTempC = 54.0; // > 35 + 15 = 50°C
    boreholeLevelM = 28.6;
  } else if (scenario === 'sensor') {
    motorTempC = 168; // > 150°C impossible value
    irradianceOverrideWm2 = irr;
  }

  return {
    id: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: iso,
    pvPowerW,
    panelTempC,
    pumpPowerW,
    flowLpm,
    motorTempC,
    vibrationMmS,
    boreholeLevelM,
    tankLevelPct: Number(tankLevelPct.toFixed(1)),
    batterySocPct: Number(batterySocPct.toFixed(1)),
    irradianceOverrideWm2,
  };
}
