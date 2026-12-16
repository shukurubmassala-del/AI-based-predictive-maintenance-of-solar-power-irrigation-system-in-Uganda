import Papa from 'papaparse';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type {
  NasaHourlyPoint,
  SensorReading,
  SimulationScenario,
  SiteSettings,
  WaporDailyPoint,
} from '../types/solar';
import { formatLocalIsoMinute } from '../utils/digitalTwin';
import {
  MotorTempImgIcon,
  NormalStatusImgIcon,
  TintedSilhouetteIcon,
  WarningStatusImgIcon,
} from './DashboardIcon';
import { DownloadConfirmModal, type PendingDownloadRequest } from './DownloadConfirmModal';
import { MaterialIcon } from './MaterialIcon';

interface DataInputsPanelProps {
  site: SiteSettings;
  isSimulating: boolean;
  onToggleSimulation: () => void;
  scenario: SimulationScenario;
  onScenarioChange: (scenario: SimulationScenario) => void;
  onStepSimulation: () => void;
  onResetBaseline: () => void;
  onAddReading: (reading: SensorReading) => void;
  onImportSensorCsv: (readings: SensorReading[]) => void;
  nasaHourly: NasaHourlyPoint[];
  nasaMeta: {
    status: 'idle' | 'loading' | 'live' | 'fallback' | 'error';
    detail: string;
    lastSync?: string;
  };
  onRefreshNasa: () => void;
  onImportNasaCsv: (points: NasaHourlyPoint[]) => void;
  waporDaily: WaporDailyPoint[];
  waporMeta: {
    status: 'idle' | 'loading' | 'live' | 'fallback' | 'error';
    detail: string;
    lastSync?: string;
  };
  onRefreshWapor: () => void;
  onSetManualEt: (mmDay: number) => void;
  onImportWaporCsv: (points: WaporDailyPoint[]) => void;
  initialTab?: InputTab;
}

type InputTab = 'simulate' | 'manual' | 'climate';

const SCENARIO_OPTIONS: Array<{
  code: string;
  value: SimulationScenario;
  label: string;
  severity: 'Normal' | 'Anticipated' | 'Detected Fault' | 'Critical Fault';
  severityTone: 'normal' | 'warning' | 'fault';
  tag: string;
}> = [
  {
    code: '01',
    value: 'normal',
    label: 'Normal Operation',
    severity: 'Normal',
    severityTone: 'normal',
    tag: '98% PV Output · 43.5 L/min Flow',
  },
  {
    code: '02',
    value: 'soiling',
    label: 'Panel Soiling (24h Trend)',
    severity: 'Anticipated',
    severityTone: 'warning',
    tag: '8%–15% 1h Deficit · Rising 24h',
  },
  {
    code: '03',
    value: 'string',
    label: 'String Disconnection',
    severity: 'Critical Fault',
    severityTone: 'fault',
    tag: '≥ 30% 1-Hour PV Deficit',
  },
  {
    code: '04',
    value: 'inverter',
    label: 'Inverter Derating',
    severity: 'Detected Fault',
    severityTone: 'fault',
    tag: '15%–30% Sudden PV Drop',
  },
  {
    code: '05',
    value: 'dry_run',
    label: 'Pump Dry-Run',
    severity: 'Critical Fault',
    severityTone: 'fault',
    tag: 'Flow < 20 L/min · Vib > 4.0 mm/s',
  },
  {
    code: '06',
    value: 'sensor',
    label: 'Sensor Fault',
    severity: 'Detected Fault',
    severityTone: 'fault',
    tag: 'Out-of-Range (> 150 °C Motor)',
  },
];

function renderScenarioIcon(value: SimulationScenario) {
  switch (value) {
    case 'normal':
      return <NormalStatusImgIcon className="w-6 h-6" />;
    case 'soiling':
      return <WarningStatusImgIcon className="w-6 h-6" />;
    case 'string':
      return (
        <img
          src="/assets/aistudio/image_6e98aa33.png"
          alt=""
          aria-hidden="true"
          className="w-6 h-6 object-contain mix-blend-multiply saturate-[0.92] shrink-0 select-none"
        />
      );
    case 'inverter':
      return (
        <img
          src="/assets/aistudio/image_b2a4fe6e.png"
          alt=""
          aria-hidden="true"
          className="w-6 h-6 object-contain mix-blend-multiply saturate-[0.95] shrink-0 select-none"
        />
      );
    case 'dry_run':
      return (
        <TintedSilhouetteIcon
          src="/assets/aistudio/image_f7cbcab9.png"
          tintClass="bg-[#BE123C]"
          className="w-6 h-6"
        />
      );
    case 'sensor':
      return <MotorTempImgIcon className="w-6 h-6" isAlert />;
  }
}

export function DataInputsPanel({
  site,
  isSimulating,
  onToggleSimulation,
  scenario,
  onScenarioChange,
  onStepSimulation,
  onResetBaseline,
  onAddReading,
  onImportSensorCsv,
  nasaHourly,
  nasaMeta,
  onRefreshNasa,
  onImportNasaCsv,
  waporDaily,
  waporMeta,
  onRefreshWapor,
  onSetManualEt,
  onImportWaporCsv,
  initialTab = 'simulate',
}: DataInputsPanelProps) {
  const [activeTab, setActiveTab] = useState<InputTab>(initialTab);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [pendingDownload, setPendingDownload] = useState<PendingDownloadRequest | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [manualForm, setManualForm] = useState({
    timestamp: formatLocalIsoMinute(Date.now() - 60_000),
    pvPowerW: '3150',
    panelTempC: '38',
    pumpPowerW: '1680',
    flowLpm: '41.5',
    motorTempC: '37.2',
    vibrationMmS: '1.9',
    boreholeLevelM: '19.1',
    tankLevelPct: '68',
    batterySocPct: '74',
    irradianceOverrideWm2: '',
  });

  const latestWaporEt0 = waporDaily[waporDaily.length - 1]?.et0MmDay;
  const [manualEtInput, setManualEtInput] = useState<string>(
    latestWaporEt0 !== undefined ? latestWaporEt0.toFixed(1) : '4.9'
  );

  useEffect(() => {
    if (typeof latestWaporEt0 === 'number' && Number.isFinite(latestWaporEt0)) {
      setManualEtInput(latestWaporEt0.toFixed(1));
    }
  }, [latestWaporEt0]);

  function parseNumericField(raw: string | undefined, fallback: number): number {
    if (raw === undefined || raw.trim() === '') return fallback;
    const n = Number(raw.trim());
    return Number.isFinite(n) ? n : fallback;
  }

  function pickCsvField(row: Record<string, string>, aliases: string[]): string | undefined {
    const normalizedEntries = new Map<string, string>();
    for (const [k, v] of Object.entries(row)) {
      normalizedEntries.set(k.replace(/^\uFEFF/, '').trim().toLowerCase(), v);
    }
    for (const alias of aliases) {
      const hit = normalizedEntries.get(alias.toLowerCase());
      if (hit !== undefined && hit.trim() !== '') return hit.trim();
    }
    return undefined;
  }

  function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    const reading: SensorReading = {
      id: `manual-${Date.now()}`,
      timestamp: manualForm.timestamp || new Date().toISOString().slice(0, 16),
      pvPowerW: parseNumericField(manualForm.pvPowerW, 0),
      panelTempC: parseNumericField(manualForm.panelTempC, 25),
      pumpPowerW: parseNumericField(manualForm.pumpPowerW, 0),
      flowLpm: parseNumericField(manualForm.flowLpm, 0),
      motorTempC: parseNumericField(manualForm.motorTempC, 35),
      vibrationMmS: parseNumericField(manualForm.vibrationMmS, 0),
      boreholeLevelM: parseNumericField(manualForm.boreholeLevelM, 18),
      tankLevelPct: parseNumericField(manualForm.tankLevelPct, 60),
      batterySocPct: parseNumericField(manualForm.batterySocPct, 70),
      irradianceOverrideWm2:
        manualForm.irradianceOverrideWm2.trim() !== '' &&
        Number.isFinite(Number(manualForm.irradianceOverrideWm2))
          ? Number(manualForm.irradianceOverrideWm2)
          : undefined,
    };
    onAddReading(reading);
    setUploadNotice(`Added ${reading.timestamp.replace('T', ' ')}`);
  }

  function handleSensorCsvUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const parsed: SensorReading[] = [];
        results.data.forEach((row, idx) => {
          const rawTs = pickCsvField(row, ['timestamp', 'time', 'date', 'datetime']);
          if (!rawTs) return;
          const normalizedTs = rawTs.includes(' ') && !rawTs.includes('T')
            ? rawTs.replace(' ', 'T')
            : rawTs;
          if (Number.isNaN(new Date(normalizedTs).getTime())) return;

          const irrStr = pickCsvField(row, [
            'irradiance_wm2',
            'irradiancewm2',
            'irradiance',
            'irradiance (w/m2)',
            'irradiance (w/m²)',
          ]);
          const irrNum = irrStr !== undefined ? Number(irrStr) : NaN;

          parsed.push({
            id: `csv-${Date.now()}-${idx}`,
            timestamp: normalizedTs,
            pvPowerW: parseNumericField(
              pickCsvField(row, ['pv_power_w', 'pvpowerw', 'pv power (w)', 'pv_w']),
              0
            ),
            panelTempC: parseNumericField(
              pickCsvField(row, ['panel_temp_c', 'paneltempc', 'panel temperature (°c)', 'panel_temp']),
              30
            ),
            pumpPowerW: parseNumericField(
              pickCsvField(row, ['pump_power_w', 'pumppowerw', 'pump power (w)', 'pump_w']),
              0
            ),
            flowLpm: parseNumericField(
              pickCsvField(row, ['flow_lpm', 'flowlpm', 'flow (l/min)', 'flow']),
              0
            ),
            motorTempC: parseNumericField(
              pickCsvField(row, ['motor_temp_c', 'motortempc', 'motor temperature (°c)', 'motor_temp']),
              35
            ),
            vibrationMmS: parseNumericField(
              pickCsvField(row, ['vibration_mm_s', 'vibrationmms', 'vibration (mm/s)', 'vibration']),
              1.5
            ),
            boreholeLevelM: parseNumericField(
              pickCsvField(row, [
                'borehole_level_m',
                'boreholelevelm',
                'borehole water level (m)',
                'borehole_m',
              ]),
              18
            ),
            tankLevelPct: parseNumericField(
              pickCsvField(row, ['tank_level_pct', 'tanklevelpct', 'tank level (%)', 'tank_pct']),
              60
            ),
            batterySocPct: parseNumericField(
              pickCsvField(row, [
                'battery_soc_pct',
                'batterysocpct',
                'battery charge (%)',
                'battery_pct',
              ]),
              70
            ),
            irradianceOverrideWm2: Number.isFinite(irrNum) ? irrNum : undefined,
          });
        });
        if (parsed.length > 0) {
          onImportSensorCsv(parsed);
          setUploadNotice(`Imported ${parsed.length} sensor rows`);
        } else {
          setUploadNotice('No valid sensor rows found. Check timestamp and numeric columns.');
        }
      },
      error: () => {
        setUploadNotice('Could not read the sensor CSV file.');
      },
    });
    e.target.value = '';
  }

  function handleNasaCsvUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse<string[]>(file, {
      skipEmptyLines: true,
      complete: (results) => {
        const rows = results.data;
        const headerIdx = rows.findIndex((r) => {
          const cleaned = r.map((c) => c.replace(/^\uFEFF/, '').trim().toUpperCase());
          return (
            cleaned.includes('ALLSKY_SFC_SW_DWN') ||
            (cleaned.includes('YEAR') && cleaned.includes('HR'))
          );
        });
        if (headerIdx === -1) {
          setUploadNotice('Invalid NASA POWER CSV header (expected ALLSKY_SFC_SW_DWN).');
          return;
        }

        const preamble = rows
          .slice(0, headerIdx)
          .map((r) => r.join(' '))
          .join(' ')
          .toLowerCase();
        const declaredWm2 = preamble.includes('w/m^2') || preamble.includes('w/m2');
        const declaredMj = preamble.includes('mj/hr') || preamble.includes('mj/m^2');

        const headers = rows[headerIdx].map((h) => h.replace(/^\uFEFF/, '').trim().toUpperCase());
        const idxYear = headers.indexOf('YEAR');
        const idxMo = headers.indexOf('MO');
        const idxDy = headers.indexOf('DY');
        const idxHr = headers.indexOf('HR');
        const idxDate = headers.indexOf('YYYYMMDD') >= 0 ? headers.indexOf('YYYYMMDD') : headers.indexOf('DATE');
        const idxRad = headers.indexOf('ALLSKY_SFC_SW_DWN');
        const idxTemp = headers.indexOf('T2M');
        const idxRh = headers.indexOf('RH2M');
        const idxWs = headers.indexOf('WS2M');

        if (idxRad < 0 || ((idxYear < 0 || idxMo < 0 || idxDy < 0) && idxDate < 0)) {
          setUploadNotice('Missing NASA POWER date or irradiance columns.');
          return;
        }

        const points: NasaHourlyPoint[] = [];
        for (let i = headerIdx + 1; i < rows.length; i++) {
          const r = rows[i];
          if (!r || r.length < 2) continue;

          let y = '';
          let m = '';
          let d = '';
          if (idxYear >= 0 && idxMo >= 0 && idxDy >= 0) {
            y = String(r[idxYear] ?? '').trim();
            m = String(r[idxMo] ?? '').trim().padStart(2, '0');
            d = String(r[idxDy] ?? '').trim().padStart(2, '0');
          } else if (idxDate >= 0) {
            const rawDate = String(r[idxDate] ?? '').trim().replace(/-/g, '');
            if (/^\d{8}$/.test(rawDate)) {
              y = rawDate.slice(0, 4);
              m = rawDate.slice(4, 6);
              d = rawDate.slice(6, 8);
            }
          }
          if (!/^\d{4}$/.test(y)) continue;

          const h = idxHr >= 0 ? String(r[idxHr] ?? '12').trim().padStart(2, '0') : '12';
          const rawRad = Number(r[idxRad] ?? -999);
          const valid = Number.isFinite(rawRad) && rawRad > -900;
          const isMj = declaredMj || (!declaredWm2 && rawRad <= 5);
          const irradianceWm2 = valid
            ? isMj
              ? Number(((rawRad * 1_000_000) / 3600).toFixed(1))
              : Number(rawRad.toFixed(1))
            : 0;

          points.push({
            key: `${y}${m}${d}${h}`,
            date: `${y}-${m}-${d}`,
            hour: Number(h),
            hourLabel: `${h}:00`,
            timestampIso: `${y}-${m}-${d}T${h}:00:00`,
            irradianceWm2,
            tempC: idxTemp >= 0 && Number(r[idxTemp]) > -900 ? Number(r[idxTemp]) : 24,
            humidityPct: idxRh >= 0 && Number(r[idxRh]) > -900 ? Number(r[idxRh]) : 65,
            windSpeedMs: idxWs >= 0 && Number(r[idxWs]) > -900 ? Number(r[idxWs]) : 2.0,
            isValid: valid,
          });
        }

        if (points.length > 0) {
          onImportNasaCsv(points);
          setUploadNotice(`Loaded ${points.length} NASA POWER hourly records`);
        } else {
          setUploadNotice('No valid NASA POWER rows found in CSV.');
        }
      },
      error: () => {
        setUploadNotice('Could not read the NASA POWER CSV file.');
      },
    });
    e.target.value = '';
  }

  function handleWaporCsvUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const points: WaporDailyPoint[] = [];
        for (const row of results.data) {
          const date = pickCsvField(row, ['date', 'day', 'datetime', 'time', 'dekad']);
          const etStr = pickCsvField(row, [
            'et0_mm_day',
            'et0',
            'et',
            'ret',
            'l1_ret_e',
            'aeti',
            'mm/day',
            'value',
          ]);
          const etRaw = etStr !== undefined ? Number(etStr) : NaN;
          if (date && Number.isFinite(etRaw) && etRaw >= 0) {
            points.push({
              date: date.slice(0, 10),
              et0MmDay: Number(etRaw.toFixed(2)),
              source: 'wapor-csv',
            });
          }
        }
        if (points.length > 0) {
          onImportWaporCsv(points);
          setUploadNotice(`Imported ${points.length} WaPOR daily records`);
        } else {
          setUploadNotice('Expected date and et0_mm_day (or value) columns in WaPOR CSV.');
        }
      },
      error: () => {
        setUploadNotice('Could not read the WaPOR CSV file.');
      },
    });
    e.target.value = '';
  }

  function requestDownloadSampleSensorCsv() {
    setPendingDownload({
      title: 'Sample Sensor Readings Template',
      filename: 'solarpump_sample_readings.csv',
      formatLabel: 'CSV Table',
      detail: '6 sample sensor reading rows',
      onConfirm: downloadSampleSensorCsv,
    });
  }

  function downloadSampleSensorCsv() {
    const now = new Date();
    const rows = [
      'timestamp,pv_power_w,panel_temp_c,pump_power_w,flow_lpm,motor_temp_c,vibration_mm_s,borehole_level_m,tank_level_pct,battery_soc_pct',
    ];
    for (let i = 5; i >= 0; i--) {
      const t = formatLocalIsoMinute(new Date(now.getTime() - i * 20 * 60 * 1000));
      rows.push(`${t},3120,38.5,1680,41.2,37.4,1.9,19.2,65,72`);
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'solarpump_sample_readings.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const latestNasaPeak = nasaHourly.reduce((max, p) => Math.max(max, p.irradianceWm2), 0);
  const latestWapor = waporDaily[waporDaily.length - 1];

  return (
    <section
      id="inputs"
      aria-label="Data inputs and climate APIs"
      className="h-full flex flex-col gap-3.5 min-h-0"
    >
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base sm:text-lg font-semibold text-slate-900">
          <MaterialIcon name="tune" className="text-[20px] text-sky-700" />
          <span>Data Inputs</span>
        </h2>

        <div className="inline-flex items-center gap-1 p-1 bg-[#DCEEF9] rounded-lg border border-[#BBD9EE] self-start">
          <button
            type="button"
            onClick={() => setActiveTab('simulate')}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'simulate'
                ? 'bg-sky-700 text-white font-semibold'
                : 'font-medium text-slate-800 hover:text-slate-950'
            }`}
          >
            Live Simulation
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'manual'
                ? 'bg-sky-700 text-white font-semibold'
                : 'font-medium text-slate-800 hover:text-slate-950'
            }`}
          >
            Manual Reading
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('climate')}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'climate'
                ? 'bg-sky-700 text-white font-semibold'
                : 'font-medium text-slate-800 hover:text-slate-950'
            }`}
          >
            CSV &amp; Climate APIs
          </button>
        </div>
      </div>

      {uploadNotice && (
        <div className="shrink-0 rounded-lg border border-sky-600/30 bg-[#F6FAFE] px-4 py-2 text-xs font-medium text-sky-900 flex items-center justify-between gap-3">
          <span>{uploadNotice}</span>
          <button
            type="button"
            onClick={() => setUploadNotice(null)}
            className="font-semibold text-sky-700 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: Live Simulation & Fault Scenarios */}
      {activeTab === 'simulate' && (
        <div className="flex-1 min-h-0 rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto lg:overflow-hidden">
          <div className="shrink-0 flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3.5 border-b border-[#D2E6F5]">
            <h3 className="flex items-center gap-2 text-sm sm:text-base font-semibold text-slate-900">
              <MaterialIcon name="play_circle" className="text-[19px] text-sky-700 shrink-0" />
              <span>Live Simulation &amp; Fault Injection</span>
            </h3>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleSimulation}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSimulating
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-[#141E30] text-white hover:bg-[#1E2E4A]'
                }`}
              >
                {isSimulating ? (
                  <>
                    <MaterialIcon name="stop_circle" className="text-[17px]" />
                    <span>Stop Live Feed</span>
                  </>
                ) : (
                  <>
                    <MaterialIcon name="play_circle" className="text-[17px] text-cyan-300" />
                    <span>Start Live Feed</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onStepSimulation}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-[#B6D5EA] bg-[#EDF6FC] text-slate-900 hover:bg-[#DCEEF9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MaterialIcon name="add_circle" className="text-[17px] text-sky-700" />
                <span>Step +15 min</span>
              </button>

              <button
                type="button"
                onClick={onResetBaseline}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-[#B6D5EA] bg-[#EDF6FC] text-slate-800 hover:text-slate-950 hover:bg-[#DCEEF9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MaterialIcon name="restart_alt" className="text-[17px] text-slate-700" />
                <span>Reset 24h Baseline</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 lg:grid-rows-2 gap-3.5">
            {SCENARIO_OPTIONS.map((opt) => {
              const selected = scenario === opt.value;
              const topAccent =
                opt.severityTone === 'normal'
                  ? 'from-emerald-400 via-teal-400 to-cyan-400'
                  : opt.severityTone === 'warning'
                    ? 'from-amber-400 via-orange-400 to-amber-300'
                    : 'from-rose-500 via-rose-400 to-amber-400';

              const badgeClasses = selected
                ? opt.severityTone === 'normal'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                  : opt.severityTone === 'warning'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                    : 'bg-rose-500/15 text-rose-300 border-rose-400/40'
                : opt.severityTone === 'normal'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : opt.severityTone === 'warning'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200';

              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onScenarioChange(opt.value)}
                  aria-pressed={selected}
                  className={`relative overflow-hidden h-full text-left rounded-xl border p-4 sm:p-5 flex flex-col justify-between gap-3 transition-all cursor-pointer ${
                    selected
                      ? 'border-[#2B436B] bg-[#141E30] text-white shadow-md ring-1 ring-sky-400/45'
                      : 'border-[#C6DFF1] bg-[#FBFDFF] text-slate-900 hover:bg-[#F1F8FD] hover:border-[#7FB4D9] shadow-2xs'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r ${topAccent} ${
                      selected ? 'opacity-100' : 'opacity-70'
                    }`}
                  />

                  <div className="flex items-start justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center justify-center px-2 py-0.5 text-[11px] font-bold font-mono tabular-nums rounded-md border ${
                          selected
                            ? 'bg-sky-400/20 text-cyan-300 border-sky-400/45'
                            : 'bg-[#EDF6FC] text-slate-700 border-[#C6DFF1]'
                        }`}
                      >
                        {opt.code}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded border ${badgeClasses}`}
                      >
                        {opt.severity}
                      </span>
                    </div>

                    <span
                      className={`w-9 h-9 rounded-xl bg-[#EAF3FF] ring-1 ring-inset inline-flex items-center justify-center shrink-0 p-1 ${
                        selected ? 'ring-sky-200/45' : 'ring-[#C6DFF1]'
                      }`}
                    >
                      {renderScenarioIcon(opt.value)}
                    </span>
                  </div>

                  <div className="text-base font-semibold tracking-tight leading-snug">
                    {opt.label}
                  </div>

                  <div
                    className={`pt-2.5 border-t flex items-center justify-between gap-2 text-xs font-medium font-mono tabular-nums ${
                      selected
                        ? 'border-[#2E4468] text-sky-200'
                        : 'border-[#E1EEF8] text-slate-600'
                    }`}
                  >
                    <span className="truncate">{opt.tag}</span>
                    {selected && (
                      <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-cyan-300 shrink-0">
                        Active
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Manual Sensor Reading Form */}
      {activeTab === 'manual' && (
        <form
          onSubmit={handleManualSubmit}
          className="flex-1 min-h-0 rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-5 flex flex-col justify-between gap-4"
        >
          <div className="shrink-0 pb-3 border-b border-[#D2E6F5]">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <MaterialIcon name="electric_meter" className="text-[18px] text-sky-700" />
              <span>Manual Sensor Reading</span>
            </h3>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 content-center">
            <FormField
              label="Timestamp"
              type="datetime-local"
              value={manualForm.timestamp}
              onChange={(v) => setManualForm((s) => ({ ...s, timestamp: v }))}
            />
            <FormField
              label="PV Power (W)"
              type="number"
              step="1"
              value={manualForm.pvPowerW}
              onChange={(v) => setManualForm((s) => ({ ...s, pvPowerW: v }))}
            />
            <FormField
              label="Panel Temp (°C)"
              type="number"
              step="0.1"
              value={manualForm.panelTempC}
              onChange={(v) => setManualForm((s) => ({ ...s, panelTempC: v }))}
            />
            <FormField
              label="Pump Power (W)"
              type="number"
              step="1"
              value={manualForm.pumpPowerW}
              onChange={(v) => setManualForm((s) => ({ ...s, pumpPowerW: v }))}
            />
            <FormField
              label="Flow Rate (L/min)"
              type="number"
              step="0.1"
              value={manualForm.flowLpm}
              onChange={(v) => setManualForm((s) => ({ ...s, flowLpm: v }))}
            />
            <FormField
              label="Motor Temp (°C)"
              type="number"
              step="0.1"
              value={manualForm.motorTempC}
              onChange={(v) => setManualForm((s) => ({ ...s, motorTempC: v }))}
            />
            <FormField
              label="Vibration (mm/s)"
              type="number"
              step="0.1"
              value={manualForm.vibrationMmS}
              onChange={(v) => setManualForm((s) => ({ ...s, vibrationMmS: v }))}
            />
            <FormField
              label="Borehole Level (m)"
              type="number"
              step="0.1"
              value={manualForm.boreholeLevelM}
              onChange={(v) => setManualForm((s) => ({ ...s, boreholeLevelM: v }))}
            />
            <FormField
              label="Tank Level (%)"
              type="number"
              step="0.1"
              value={manualForm.tankLevelPct}
              onChange={(v) => setManualForm((s) => ({ ...s, tankLevelPct: v }))}
            />
            <FormField
              label="Battery Charge (%)"
              type="number"
              step="0.1"
              value={manualForm.batterySocPct}
              onChange={(v) => setManualForm((s) => ({ ...s, batterySocPct: v }))}
            />
            <FormField
              label="Irradiance (W/m²)"
              type="number"
              step="1"
              placeholder="Auto NASA"
              value={manualForm.irradianceOverrideWm2}
              onChange={(v) => setManualForm((s) => ({ ...s, irradianceOverrideWm2: v }))}
            />
          </div>

          <div className="shrink-0 pt-3 border-t border-[#D2E6F5] flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 transition-colors"
            >
              <MaterialIcon name="add_circle" className="text-[18px]" />
              <span>Add Reading</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: CSV Uploads & Live Climate APIs (NASA POWER + FAO WaPOR) */}
      {activeTab === 'climate' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card A: Sensor CSV */}
          <div className="h-full rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-5 flex flex-col justify-between space-y-4">
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <MaterialIcon name="csv" className="text-[22px] text-teal-700" />
              <span>Sensor CSV</span>
            </div>

            <div className="text-sm italic font-medium text-slate-700">
              10 sensor columns · CSV format
            </div>

            <div className="space-y-2.5">
              <label className="flex items-center justify-center gap-2 w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 cursor-pointer transition-colors">
                <MaterialIcon name="upload_file" className="text-[18px]" />
                <span>Upload Sensor CSV</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleSensorCsvUpload}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={requestDownloadSampleSensorCsv}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#B6D5EA] bg-[#EDF6FC] text-slate-900 hover:bg-[#DCEEF9] transition-colors cursor-pointer"
              >
                <MaterialIcon name="download" className="text-[16px] text-sky-700" />
                <span>Download Sample CSV</span>
              </button>
            </div>
          </div>

          {/* Card B: NASA POWER Live API + CSV Fallback */}
          <div className="h-full rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-5 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <img
                  src="/assets/aistudio/image_afda5501.png"
                  alt=""
                  aria-hidden="true"
                  className="w-6 h-6 object-contain mix-blend-multiply saturate-[0.96] shrink-0 select-none"
                />
                <span>NASA POWER</span>
              </div>
              <span className="text-xs italic font-medium text-amber-700 capitalize">
                {nasaMeta.status}
              </span>
            </div>

            <div className="font-mono tabular-nums text-slate-800 space-y-1.5">
              <div className="text-xs font-medium text-slate-600">
                {site.latitude.toFixed(2)}° N, {site.longitude.toFixed(2)}° E
              </div>
              <div className="text-2xl font-semibold text-slate-950">
                {Math.round(latestNasaPeak).toLocaleString()} <span className="text-sm font-normal text-slate-600">W/m² peak</span>
              </div>
              <div className="text-xs italic font-sans font-medium text-slate-600">
                {nasaHourly.length} hourly records
              </div>
              {nasaMeta.status === 'error' && (
                <p className="text-xs font-sans font-medium text-rose-700 leading-snug">
                  {nasaMeta.detail}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={onRefreshNasa}
                disabled={nasaMeta.status === 'loading'}
                className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#EDF6FC] border border-[#B6D5EA] text-slate-900 hover:bg-[#DCEEF9] disabled:opacity-50 transition-colors"
              >
                <MaterialIcon
                  name="refresh"
                  className={`text-[18px] text-sky-700 ${nasaMeta.status === 'loading' ? 'animate-spin' : ''}`}
                />
                <span>{nasaMeta.status === 'loading' ? 'Syncing...' : 'Sync NASA POWER'}</span>
              </button>

              <label className="flex items-center justify-center gap-2 w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#B6D5EA] bg-[#EDF6FC] text-slate-800 hover:text-slate-950 hover:bg-[#DCEEF9] cursor-pointer transition-colors">
                <MaterialIcon name="upload_file" className="text-[16px] text-sky-700" />
                <span>Upload NASA CSV</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleNasaCsvUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Card C: FAO WaPOR Live API + Manual ET + CSV */}
          <div className="h-full rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-5 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <MaterialIcon name="water_drop" className="text-[21px] text-sky-700" />
                <span>FAO WaPOR</span>
              </div>
              <span className="text-xs italic font-medium text-sky-700 capitalize">
                {waporMeta.status}
              </span>
            </div>

            <div className="font-mono tabular-nums text-slate-800 space-y-1.5">
              <div className="text-2xl font-semibold text-slate-950">
                {latestWapor ? (
                  <>
                    {latestWapor.et0MmDay.toFixed(1)}{' '}
                    <span className="text-sm font-normal text-slate-600">mm/day</span>
                  </>
                ) : (
                  '—'
                )}
              </div>
              <div className="text-xs italic font-sans font-medium text-slate-600">
                {waporDaily.length} daily ET₀ records
              </div>
              {waporMeta.status === 'error' && (
                <p className="text-xs font-sans font-medium text-rose-700 leading-snug">
                  {waporMeta.detail}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={onRefreshWapor}
                disabled={waporMeta.status === 'loading'}
                className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#EDF6FC] border border-[#B6D5EA] text-slate-900 hover:bg-[#DCEEF9] disabled:opacity-50 transition-colors"
              >
                <MaterialIcon
                  name="refresh"
                  className={`text-[18px] text-sky-700 ${waporMeta.status === 'loading' ? 'animate-spin' : ''}`}
                />
                <span>{waporMeta.status === 'loading' ? 'Syncing...' : 'Sync FAO WaPOR'}</span>
              </button>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="15"
                  value={manualEtInput}
                  onChange={(e) => setManualEtInput(e.target.value)}
                  aria-label="Daily evapotranspiration in mm/day"
                  className="w-24 rounded-lg border border-[#B6D5EA] bg-white px-2.5 py-1.5 text-xs font-medium font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = manualEtInput.trim();
                    const val = Number(trimmed);
                    if (trimmed !== '' && Number.isFinite(val) && val >= 0 && val <= 20) {
                      onSetManualEt(val);
                      setUploadNotice(`ET₀ set to ${val.toFixed(1)} mm/day`);
                    } else {
                      setUploadNotice('Enter an ET₀ value between 0 and 20 mm/day.');
                    }
                  }}
                  className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#B6D5EA] bg-[#EDF6FC] text-slate-900 hover:bg-[#DCEEF9] transition-colors"
                >
                  Set ET₀ (mm/day)
                </button>
              </div>

              <label className="flex items-center justify-center gap-2 w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#B6D5EA] bg-[#EDF6FC] text-slate-800 hover:text-slate-950 hover:bg-[#DCEEF9] cursor-pointer transition-colors">
                <MaterialIcon name="upload_file" className="text-[16px] text-sky-700" />
                <span>Upload WaPOR CSV</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleWaporCsvUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      <DownloadConfirmModal
        request={pendingDownload}
        onCancel={() => setPendingDownload(null)}
      />
    </section>
  );
}

interface FormFieldProps {
  label: string;
  type: string;
  value: string;
  step?: string;
  placeholder?: string;
  onChange: (val: string) => void;
}

function FormField({ label, type, value, step, placeholder, onChange }: FormFieldProps) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-800 mb-1">{label}</span>
      <input
        type={type}
        step={step}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-[#B6D5EA] bg-white px-3 py-2 text-sm font-medium font-mono tabular-nums text-slate-900 placeholder:font-sans placeholder:italic placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-600"
      />
    </label>
  );
}
