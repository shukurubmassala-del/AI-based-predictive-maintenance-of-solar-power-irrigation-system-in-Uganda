import { ArrowRight, MapPin, TrendingDown, TrendingUp } from 'lucide-react';
import type { EvaluatedReading, SiteSettings } from '../types/solar';
import {
  BoreholePumpImgIcon,
  NormalStatusImgIcon,
  RiskScoreImgIcon,
  TintedSilhouetteIcon,
  WarningStatusImgIcon,
} from './DashboardIcon';

interface DigitalTwinDiagramProps {
  latest: EvaluatedReading | undefined;
  site: SiteSettings;
  isSimulating: boolean;
  latestEt0MmDay?: number;
}

function formatCoordinates(lat: number, lon: number): string {
  const latHem = lat >= 0 ? 'N' : 'S';
  const lonHem = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}° ${latHem}, ${Math.abs(lon).toFixed(2)}° ${lonHem}`;
}

function formatSignedDelta(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(1)}`;
}

export function DigitalTwinDiagram({
  latest,
  site,
  isSimulating,
  latestEt0MmDay,
}: DigitalTwinDiagramProps) {
  const pvActive = (latest?.pvPowerW ?? 0) > 40;
  const pumpActive = (latest?.pumpPowerW ?? 0) > 120;
  const fault = latest?.faultType ?? 'normal';
  const status = latest?.status ?? 'normal';
  const riskScore = latest?.riskScore ?? 0;

  const isFault = status === 'fault';
  const solarFault = isFault && (fault === 'soiling' || fault === 'string');
  const inverterFault = isFault && (fault === 'inverter' || fault === 'sensor');
  const pumpFault = isFault && fault === 'dry_run';

  const solarStroke = solarFault ? '#FB7185' : '#FBBF24';
  const inverterStroke = inverterFault ? '#FB7185' : '#2DD4BF';
  const hydroStroke = pumpFault ? '#FB7185' : '#38BDF8';

  const tankFillPct = Math.max(4, Math.min(100, latest?.tankLevelPct ?? 55));

  const statusMeta = {
    normal: {
      label: 'Normal',
      textClass: 'text-emerald-400',
    },
    warning: {
      label: 'Warning',
      textClass: 'text-amber-400',
    },
    fault: {
      label: 'Fault',
      textClass: 'text-rose-400',
    },
  }[status];

  const hasDeficitTrend =
    latest?.deficitChange24hPct !== null && latest?.deficitChange24hPct !== undefined;
  const deficitValue = latest?.deficitChange24hPct ?? 0;
  const isDeficitRising = hasDeficitTrend && deficitValue > 1.5;
  const isDeficitFalling = hasDeficitTrend && deficitValue < -0.5;
  const deficitTrendText = hasDeficitTrend
    ? formatSignedDelta(deficitValue)
    : '—';

  const rawTime = latest?.timeLabel ?? '—';
  const timeWithoutEat = rawTime.replace(/\s*EAT$/i, '');

  return (
    <div className="flex flex-col gap-3">
      {/* Site Summary Bar */}
      <div className="rounded-2xl bg-[#141E30]/95 backdrop-blur-md border border-[#2A3B59] px-5 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-sm">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-[23px] font-bold tracking-tight text-white text-balance truncate">
            {site.siteName}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs font-semibold tracking-wide text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" strokeWidth={2.1} />
              <span>{formatCoordinates(site.latitude, site.longitude)}</span>
            </span>
            {isSimulating && (
              <>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="font-semibold text-amber-400 normal-case tracking-normal">
                  Live simulation active
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 sm:gap-6 shrink-0">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
              Status
            </div>
            <div className={`mt-1 flex items-center gap-1.5 text-base sm:text-[17px] font-bold tracking-tight ${statusMeta.textClass}`}>
              {status === 'normal' ? (
                <NormalStatusImgIcon className="w-[18px] h-[18px]" />
              ) : (
                <span className="w-5 h-5 rounded-md bg-[#EBF4FF] p-0.5 inline-flex items-center justify-center shrink-0">
                  <WarningStatusImgIcon className="w-full h-full" />
                </span>
              )}
              <span>{statusMeta.label}</span>
            </div>
          </div>

          <div className="h-9 w-px bg-[#4A6899] hidden sm:block" />

          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
              Risk Score
            </div>
            <div className="mt-1 flex items-center gap-1.5 font-mono tabular-nums text-base sm:text-[17px] font-bold tracking-tight text-amber-400">
              <span className="w-5 h-5 rounded-md bg-[#EBF4FF] p-0.5 inline-flex items-center justify-center shrink-0">
                <RiskScoreImgIcon className="w-full h-full" />
              </span>
              <span>{riskScore.toFixed(2)}</span>
            </div>
          </div>

          <div className="h-9 w-px bg-[#4A6899] hidden sm:block" />

          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
              Last Reading (EAT)
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums text-base sm:text-[17px] font-bold tracking-tight text-white">
              <span className="w-5 h-5 rounded-md bg-[#EBF4FF] p-0.5 inline-flex items-center justify-center self-center shrink-0">
                <TintedSilhouetteIcon
                  src="/assets/aistudio/image_f15d5324.png"
                  tintClass="bg-[#0A4F7A]"
                  className="w-full h-full"
                />
              </span>
              <span>{timeWithoutEat}</span>
              {latest && (
                <span className="text-xs font-bold font-sans tracking-wide text-cyan-300">
                  EAT
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 1: 4 Connected System Stage Cards with Animated Flow Arrows */}
      <div
        role="region"
        aria-label="Solar irrigation system stages"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_36px_minmax(0,1fr)_36px_minmax(0,1fr)_36px_minmax(0,1fr)] gap-3 lg:gap-1.5 items-stretch"
      >
        {/* 1. Solar Array */}
        <div
          className={`relative overflow-hidden rounded-2xl border backdrop-blur-md px-4 py-3.5 flex flex-col justify-between shadow-sm transition-colors ${
            solarFault
              ? 'border-rose-500/75 bg-[#25151C]/95'
              : 'border-[#2A3B59] bg-[#141E30]/95'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute inset-x-0 top-0 h-[2.5px] ${
              solarFault
                ? 'bg-gradient-to-r from-rose-500 via-rose-400 to-amber-400'
                : 'bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-400'
            }`}
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 overflow-hidden p-0.5 shadow-2xs">
                <img
                  src="/assets/aistudio/image_8b49072f.png"
                  alt=""
                  aria-hidden="true"
                  className="w-full h-full object-contain scale-[1.12] mix-blend-multiply select-none"
                />
              </span>
              <span className="font-display text-[13px] font-bold tracking-tight text-white truncate">
                Solar Array
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                solarFault
                  ? 'text-rose-400'
                  : pvActive
                    ? 'text-sky-400'
                    : 'text-slate-400'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  solarFault
                    ? 'bg-rose-400'
                    : pvActive
                      ? 'bg-sky-400'
                      : 'bg-slate-400'
                }`}
              />
              <span>{solarFault ? 'Check panels' : pvActive ? 'Producing' : 'Standby'}</span>
            </span>
          </div>

          <div className="mt-4">
            <div className="text-[11px] font-medium text-slate-400">
              Expected Output
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-[26px] sm:text-[28px] leading-none font-bold font-mono tabular-nums tracking-tight text-white">
                {latest ? Math.round(latest.expectedPvW).toLocaleString('en-US') : '—'}
              </span>
              <span className="text-[13px] font-bold font-sans text-amber-300">
                W
              </span>
            </div>
          </div>

          <div
            className={`mt-3.5 pt-2.5 border-t flex items-center justify-between text-xs ${
              solarFault ? 'border-rose-400/55' : 'border-[#4A6899]'
            }`}
          >
            <span className="font-medium text-slate-300">Array Size</span>
            <span className="font-mono tabular-nums font-semibold text-white">
              {site.arrayKwPeak.toFixed(1)}{' '}
              <span className="font-sans font-bold text-amber-300">kWp</span>
            </span>
          </div>
        </div>

        <FlowConnector stroke={solarStroke} active={pvActive} />

        {/* 2. Controller & Battery */}
        <div
          className={`relative overflow-hidden rounded-2xl border backdrop-blur-md px-4 py-3.5 flex flex-col justify-between shadow-sm transition-colors ${
            inverterFault
              ? 'border-rose-500/75 bg-[#25151C]/95'
              : 'border-[#2A3B59] bg-[#141E30]/95'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute inset-x-0 top-0 h-[2.5px] ${
              inverterFault
                ? 'bg-gradient-to-r from-rose-500 via-rose-400 to-amber-400'
                : 'bg-gradient-to-r from-teal-400 via-emerald-400 to-cyan-400'
            }`}
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 overflow-hidden p-1 shadow-2xs">
                <img
                  src="/assets/aistudio/image_b2a4fe6e.png"
                  alt=""
                  aria-hidden="true"
                  className="w-full h-full object-contain mix-blend-multiply saturate-[0.95] select-none"
                />
              </span>
              <span className="font-display text-[13px] font-bold tracking-tight text-white truncate">
                Controller &amp; Battery
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                inverterFault ? 'text-rose-400' : 'text-teal-400'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  inverterFault ? 'bg-rose-400' : 'bg-teal-400'
                }`}
              />
              <span>{inverterFault ? 'Check unit' : 'Active'}</span>
            </span>
          </div>

          <div className="mt-4">
            <div className="text-[11px] font-semibold text-slate-300">
              24-Hour Trend
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-1">
                <span
                  className={`text-[26px] sm:text-[28px] leading-none font-bold font-mono tabular-nums tracking-tight ${
                    isDeficitRising
                      ? 'text-amber-400'
                      : isDeficitFalling
                        ? 'text-emerald-400'
                        : 'text-white'
                  }`}
                >
                  {deficitTrendText}
                </span>
                {hasDeficitTrend && (
                  <span
                    className={`text-[13px] font-bold font-sans ${
                      isDeficitRising
                        ? 'text-amber-300'
                        : isDeficitFalling
                          ? 'text-emerald-300'
                          : 'text-teal-300'
                    }`}
                  >
                    %
                  </span>
                )}
              </div>

              {hasDeficitTrend && (
                <span
                  aria-label={
                    isDeficitRising
                      ? 'Deficit rising over 24 hours'
                      : isDeficitFalling
                        ? 'Deficit falling over 24 hours'
                        : 'Deficit steady over 24 hours'
                  }
                  className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 ring-1 ring-inset ${
                    isDeficitRising
                      ? 'bg-amber-400/15 text-amber-300 ring-amber-400/50'
                      : isDeficitFalling
                        ? 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/50'
                        : 'bg-sky-400/15 text-sky-300 ring-sky-400/40'
                  }`}
                >
                  {isDeficitRising ? (
                    <TrendingUp className="w-4 h-4" strokeWidth={2.5} />
                  ) : isDeficitFalling ? (
                    <TrendingDown className="w-4 h-4" strokeWidth={2.5} />
                  ) : (
                    <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                  )}
                </span>
              )}
            </div>
          </div>

          <div
            className={`mt-3.5 pt-2.5 border-t flex items-center justify-between gap-2 text-xs ${
              inverterFault ? 'border-rose-400/55' : 'border-[#4A6899]'
            }`}
          >
            <span className="font-medium text-slate-300 shrink-0">Battery Bank</span>
            <span className="font-mono tabular-nums font-semibold text-white text-right">
              {site.batteryKwh.toFixed(1)}{' '}
              <span className="font-sans font-bold text-teal-300">kWh</span> ·{' '}
              {Math.round(site.batteryVoltage)}{' '}
              <span className="font-sans font-bold text-teal-300">V</span>
            </span>
          </div>
        </div>

        <FlowConnector stroke={inverterStroke} active={pumpActive} />

        {/* 3. Borehole Pump */}
        <div
          className={`relative overflow-hidden rounded-2xl border backdrop-blur-md px-4 py-3.5 flex flex-col justify-between shadow-sm transition-colors ${
            pumpFault
              ? 'border-rose-500/75 bg-[#25151C]/95'
              : 'border-[#2A3B59] bg-[#141E30]/95'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute inset-x-0 top-0 h-[2.5px] ${
              pumpFault
                ? 'bg-gradient-to-r from-rose-500 via-rose-400 to-amber-400'
                : 'bg-gradient-to-r from-sky-400 via-blue-400 to-cyan-300'
            }`}
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 overflow-hidden p-0.5 shadow-2xs">
                <BoreholePumpImgIcon className="w-9 h-[31px]" />
              </span>
              <span className="font-display text-[13px] font-bold tracking-tight text-white truncate">
                Borehole Pump
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                pumpFault
                  ? 'text-rose-400'
                  : pumpActive
                    ? 'text-sky-400'
                    : 'text-slate-400'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  pumpFault
                    ? 'bg-rose-400'
                    : pumpActive
                      ? 'bg-sky-400'
                      : 'bg-slate-400'
                }`}
              />
              <span>{pumpFault ? 'Dry-run risk' : pumpActive ? 'Running' : 'Idle'}</span>
            </span>
          </div>

          <div className="mt-4">
            <div className="text-[11px] font-medium text-slate-400">
              Water Depth
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-[26px] sm:text-[28px] leading-none font-bold font-mono tabular-nums tracking-tight text-white">
                {latest ? latest.boreholeLevelM.toFixed(1) : '—'}
              </span>
              <span className="text-[13px] font-bold font-sans text-sky-300">
                m
              </span>
            </div>
          </div>

          <div
            className={`mt-3.5 pt-2.5 border-t flex items-center justify-between text-xs ${
              pumpFault ? 'border-rose-400/55' : 'border-[#4A6899]'
            }`}
          >
            <span className="font-medium text-slate-300">Pump Rating</span>
            <span className="font-mono tabular-nums font-semibold text-white">
              {site.pumpPowerKw.toFixed(1)}{' '}
              <span className="font-sans font-bold text-sky-300">kW</span>
            </span>
          </div>
        </div>

        <FlowConnector stroke={hydroStroke} active={pumpActive} />

        {/* 4. Tank & Crop */}
        <div className="relative overflow-hidden rounded-2xl border border-[#2A3B59] bg-[#141E30]/95 backdrop-blur-md px-4 py-3.5 flex flex-col justify-between shadow-sm">
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-blue-400 via-cyan-400 to-teal-400"
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 overflow-hidden p-1 shadow-2xs">
                <img
                  src="/assets/aistudio/image_bbd72733.png"
                  alt=""
                  aria-hidden="true"
                  className="w-full h-full object-contain saturate-[1.15] contrast-[1.06] select-none"
                />
              </span>
              <span className="font-display text-[13px] font-bold tracking-tight text-white truncate">
                Tank &amp; Crop
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 shrink-0">
              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-sky-400" />
              <span>Irrigated field</span>
            </span>
          </div>

          <div className="mt-4">
            <div className="text-[11px] font-medium text-slate-400">
              Tank Level
            </div>
            <div
              className="mt-1.5 mb-2 w-full h-1.5 rounded-full bg-[#24324B] border border-[#314466] overflow-hidden"
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-400 transition-all duration-300"
                style={{ width: `${tankFillPct}%` }}
              />
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-[26px] sm:text-[28px] leading-none font-bold font-mono tabular-nums tracking-tight text-white">
                {latest ? Math.round(latest.tankLevelPct) : '—'}
              </span>
              <span className="text-[13px] font-bold font-sans text-cyan-300">
                %
              </span>
            </div>
          </div>

          <div className="mt-3.5 pt-2.5 border-t border-[#4A6899] flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Crop Water Need</span>
            <span className="font-mono tabular-nums font-semibold text-white">
              {latestEt0MmDay !== undefined ? (
                <>
                  {latestEt0MmDay.toFixed(1)}{' '}
                  <span className="font-sans font-bold text-cyan-300">mm/day</span>
                </>
              ) : (
                '—'
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface FlowConnectorProps {
  stroke: string;
  active: boolean;
}

function FlowConnector({ stroke, active }: FlowConnectorProps) {
  return (
    <div className="hidden lg:flex items-center justify-center" aria-hidden="true">
      <svg viewBox="0 0 36 24" className="w-9 h-6 overflow-visible drop-shadow-xs">
        <rect
          x="1"
          y="3"
          width="34"
          height="18"
          rx="9"
          fill="rgba(20, 30, 48, 0.92)"
          stroke="rgba(56, 78, 114, 0.78)"
          strokeWidth="1"
        />
        <line
          x1="6"
          y1="12"
          x2="29"
          y2="12"
          stroke={stroke}
          strokeOpacity={active ? '0.28' : '0.18'}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M 8 7.5 L 12.5 12 L 8 16.5"
          fill="none"
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-flow-chevron-1"
        />
        <path
          d="M 15.5 7.5 L 20 12 L 15.5 16.5"
          fill="none"
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-flow-chevron-2"
        />
        <path
          d="M 23 7.5 L 27.5 12 L 23 16.5"
          fill="none"
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-flow-chevron-3"
        />
      </svg>
    </div>
  );
}
