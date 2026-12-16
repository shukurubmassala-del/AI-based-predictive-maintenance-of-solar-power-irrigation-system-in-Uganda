import type { ReactNode } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { AlertLogEntry, EvaluatedReading, SiteSettings } from '../types/solar';
import {
  MotorTempImgIcon,
  NormalStatusImgIcon,
  RiskScoreImgIcon,
  TintedSilhouetteIcon,
  WarningStatusImgIcon,
} from './DashboardIcon';
import { DigitalTwinDiagram } from './DigitalTwinDiagram';

interface StatusHeroProps {
  latest: EvaluatedReading | undefined;
  lastSms: AlertLogEntry | undefined;
  site: SiteSettings;
  isSimulating: boolean;
  latestEt0MmDay?: number;
  isAlarmMuted: boolean;
  onToggleAlarmMute: () => void;
}

function formatNumberWithSign(value: number, decimals: number): string {
  const absFormatted = Math.abs(value).toFixed(decimals);
  return value < 0 ? `−${absFormatted}` : absFormatted;
}

function formatPhoneForDisplay(phone: string): string {
  const clean = phone.replace(/\s+/g, '');
  if (/^\+256\d{9}$/.test(clean)) {
    return `+256 ${clean.slice(4, 7)} ${clean.slice(7, 10)} ${clean.slice(10, 13)}`;
  }
  return phone;
}

export function StatusHero({
  latest,
  lastSms,
  site,
  isSimulating,
  latestEt0MmDay,
  isAlarmMuted,
  onToggleAlarmMute,
}: StatusHeroProps) {
  const status = latest?.status ?? 'normal';
  const riskScore = latest?.riskScore ?? 0;

  const statusConfig = {
    normal: {
      label: 'Normal',
      headline: 'Normal Operation',
      cardClass: 'border-emerald-400/55 bg-[#122229]/95',
      badgeText: 'text-emerald-400',
      dividerClass: 'border-emerald-400/35',
      iconWrap: 'bg-[#EBF4FF] ring-1 ring-inset ring-emerald-300/40',
    },
    warning: {
      label: 'Warning',
      headline: latest?.faultLabel ?? 'Early Warning',
      cardClass: 'border-amber-400/80 bg-[#211C13]/95 animate-warning-blink',
      badgeText: 'text-amber-400',
      dividerClass: 'border-amber-400/40',
      iconWrap: 'bg-[#EBF4FF] ring-1 ring-inset ring-amber-300/50',
    },
    fault: {
      label: 'Fault',
      headline: latest?.faultLabel ?? 'Fault Detected',
      cardClass: 'border-rose-500/75 bg-[#25151C]/95',
      badgeText: 'text-rose-400',
      dividerClass: 'border-rose-400/45',
      iconWrap: 'bg-[#EBF4FF] ring-1 ring-inset ring-rose-400/60',
    },
  }[status];

  const deficit1h = latest?.rolling1hDeficitPct;
  const isDeficitElevated = deficit1h !== null && deficit1h !== undefined && deficit1h >= 8;
  const isVibrationAlert = (latest?.vibrationMmS ?? 0) > 4;
  const isMotorTempAlert = (latest?.motorTempC ?? 0) > 85;
  const riskPct = Math.min(100, Math.max(0, Math.round(riskScore * 100)));
  const thumbLeftPct = Math.min(97, Math.max(3, riskPct));

  return (
    <section
      aria-label="Main dashboard"
      className="rounded-2xl lg:rounded-[22px] border border-white/45 bg-white/14 backdrop-blur-md p-3.5 sm:p-4 space-y-3 shadow-xl"
    >
      <DigitalTwinDiagram
        latest={latest}
        site={site}
        isSimulating={isSimulating}
        latestEt0MmDay={latestEt0MmDay}
      />

      {/* Row 2: Status, Risk Score, Last SMS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Status Card */}
        <div
          className={`lg:col-span-4 rounded-2xl border backdrop-blur-md px-5 py-4 flex flex-col justify-between min-h-[144px] shadow-sm ${statusConfig.cardClass}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span
                className={`w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0 p-1 ${statusConfig.iconWrap}`}
              >
                {status === 'normal' ? (
                  <NormalStatusImgIcon className="w-6 h-6" />
                ) : (
                  <WarningStatusImgIcon className="w-6 h-6" />
                )}
              </span>
              <span className={`font-display text-[13px] font-bold tracking-tight ${statusConfig.badgeText}`}>
                {statusConfig.label}
              </span>
            </div>

            {(status === 'warning' || status === 'fault') && (
              <button
                type="button"
                onClick={onToggleAlarmMute}
                aria-pressed={isAlarmMuted}
                aria-label={isAlarmMuted ? 'Unmute fault alarm' : 'Mute fault alarm'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isAlarmMuted
                    ? 'border-slate-500/70 bg-[#1B263B]/90 text-slate-200 hover:bg-[#24324D]'
                    : status === 'fault'
                      ? 'border-rose-400/70 bg-[#2E1620]/90 text-rose-200 hover:bg-[#3B1B29]'
                      : 'border-amber-400/65 bg-[#231E14]/90 text-amber-300 hover:bg-[#302819]'
                }`}
              >
                {isAlarmMuted ? (
                  <VolumeX className="w-3.5 h-3.5" strokeWidth={2.1} />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" strokeWidth={2.1} />
                )}
                <span>{isAlarmMuted ? 'Muted' : 'Mute'}</span>
              </button>
            )}
          </div>

          <h2 className="mt-3 font-display text-xl sm:text-[22px] font-bold tracking-tight text-white text-balance">
            {statusConfig.headline}
          </h2>

          <p className={`mt-2.5 pt-2.5 border-t ${statusConfig.dividerClass} text-xs font-semibold ${statusConfig.badgeText}`}>
            {latest?.detectionKind === 'anticipated'
              ? 'Likely within 24 hours'
              : latest?.detectionKind === 'detected'
                ? 'Immediate check needed'
                : 'All systems normal'}
          </p>
        </div>

        {/* Risk Score Card */}
        <div className="lg:col-span-4 rounded-2xl border border-[#2A3B59] bg-[#141E30]/95 backdrop-blur-md px-5 py-4 flex flex-col justify-between min-h-[144px] shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 p-1 shadow-2xs">
                <RiskScoreImgIcon className="w-6 h-6" />
              </span>
              <span className="font-display text-[13px] font-bold tracking-tight text-white">
                Risk Score
              </span>
            </div>
            <span
              className={`text-3xl sm:text-[32px] leading-none font-bold font-mono tabular-nums tracking-tight ${
                status === 'fault'
                  ? 'text-rose-400'
                  : riskScore >= 0.45
                    ? 'text-amber-400'
                    : 'text-white'
              }`}
            >
              {riskScore.toFixed(2)}
            </span>
          </div>

          <div className="mt-4">
            <div className="relative h-2 w-full rounded-full bg-[#24324B] border border-[#314466]">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,#38BDF8_0%,#2DD4BF_38%,#FBBF24_72%,#F87171_100%)] transition-all duration-300"
                style={{ width: `${Math.max(4, riskPct)}%` }}
              />
              <div
                aria-hidden="true"
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1.5 h-3.5 rounded-full bg-white ring-2 ring-[#141E30] shadow-xs transition-all duration-300"
                style={{ left: `${thumbLeftPct}%` }}
              />
            </div>

            <div className="mt-3 pt-2.5 border-t border-[#4A6899] flex items-center justify-between text-xs">
              <span className={riskScore >= 0.6 ? 'font-semibold text-rose-400' : 'font-medium text-slate-300'}>
                {riskScore >= 0.6 ? 'Alarm active' : 'Below threshold'}
              </span>
              <span className="text-slate-300 font-medium">
                Alarm at <span className="font-mono tabular-nums font-bold text-white">0.60</span>
              </span>
            </div>
          </div>
        </div>

        {/* Last SMS Card */}
        <div className="lg:col-span-4 rounded-2xl border border-[#2A3B59] bg-[#141E30]/95 backdrop-blur-md px-5 py-4 flex flex-col justify-between min-h-[144px] shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 p-1 shadow-2xs">
                <span className="w-full h-full rounded-md inline-flex items-center justify-center overflow-hidden ring-1 ring-sky-400/40">
                  <img
                    src="/assets/aistudio/image_8a88d56c.png"
                    alt=""
                    aria-hidden="true"
                    className="w-full h-full object-cover saturate-[0.9] brightness-[0.98] select-none"
                  />
                </span>
              </span>
              <span className="font-display text-[13px] font-bold tracking-tight text-white">
                Last SMS
              </span>
            </div>
            {lastSms && (
              <span
                className={`text-xs font-semibold ${
                  lastSms.status === 'SENT'
                    ? 'text-emerald-400'
                    : lastSms.status === 'FAILED'
                      ? 'text-rose-400'
                      : 'text-cyan-400'
                }`}
              >
                {lastSms.status === 'LOGGED' ? 'Logged' : lastSms.status === 'SENT' ? 'Sent' : 'Failed'}
              </span>
            )}
          </div>

          <div className="mt-2.5 rounded-xl border border-[#436191] bg-[#19263D]/95 px-3 py-2">
            {lastSms ? (
              <>
                <div className="text-[11px] font-semibold text-cyan-400 truncate">
                  {lastSms.timeLabel} · {site.siteName}
                </div>
                <p className="mt-0.5 text-xs font-medium text-slate-100 leading-snug line-clamp-2">
                  {lastSms.smsText}
                </p>
              </>
            ) : (
              <p className="text-xs font-medium text-slate-400 py-1">
                No alert SMS sent yet
              </p>
            )}
          </div>

          <div className="mt-2.5 pt-2.5 border-t border-[#4A6899] flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Recipient</span>
            <span className="font-mono tabular-nums font-semibold text-white">
              {formatPhoneForDisplay(lastSms ? lastSms.recipient : site.clientPhone)}
            </span>
          </div>
        </div>
      </div>

      {/* Row 3: 7 Lower KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3">
        <MetricCell
          label="Solar Power"
          value={latest ? Math.round(latest.pvPowerW).toLocaleString('en-US') : '—'}
          unit="W"
          unitColorClass="text-amber-300"
          icon={
            <span className="w-8 h-8 rounded-lg bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 p-1">
              <img
                src="/assets/aistudio/image_69e1746d.png"
                alt=""
                aria-hidden="true"
                className="w-full h-full object-contain mix-blend-multiply saturate-[0.95] select-none"
              />
            </span>
          }
        />
        <MetricCell
          label="1-Hour Deficit"
          value={
            deficit1h !== null && deficit1h !== undefined
              ? formatNumberWithSign(deficit1h, 1)
              : '—'
          }
          unit="%"
          unitColorClass={isDeficitElevated ? 'text-rose-300' : 'text-teal-300'}
          highlightTone={
            deficit1h !== null && deficit1h !== undefined && deficit1h >= 15
              ? 'danger'
              : isDeficitElevated
                ? 'warn'
                : undefined
          }
          icon={
            <span className="w-8 h-8 rounded-lg bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 p-1">
              <img
                src="/assets/aistudio/image_6e98aa33.png"
                alt=""
                aria-hidden="true"
                className="w-full h-full object-contain mix-blend-multiply saturate-[0.92] select-none"
              />
            </span>
          }
        />
        <MetricCell
          label="Irradiance"
          value={latest ? Math.round(latest.irradianceWm2).toLocaleString('en-US') : '—'}
          unit="W/m²"
          unitColorClass="text-amber-300"
          icon={
            <span className="w-8 h-8 rounded-lg bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 p-1">
              <img
                src="/assets/aistudio/image_afda5501.png"
                alt=""
                aria-hidden="true"
                className="w-full h-full object-contain mix-blend-multiply saturate-[0.96] select-none"
              />
            </span>
          }
        />
        <MetricCell
          label="Pump Flow"
          value={latest ? latest.flowLpm.toFixed(1) : '—'}
          unit="L/min"
          unitColorClass="text-sky-300"
          icon={
            <span className="w-8 h-8 rounded-lg bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 p-1">
              <TintedSilhouetteIcon
                src="/assets/aistudio/image_644bb735.png"
                tintClass="bg-[#0B6B82]"
                className="w-full h-full"
              />
            </span>
          }
        />
        <MetricCell
          label="Pump Vibration"
          value={latest ? latest.vibrationMmS.toFixed(1) : '—'}
          unit="mm/s"
          unitColorClass="text-teal-300"
          icon={
            <span
              className={`w-8 h-8 rounded-lg bg-[#EAF3FF] ring-1 ring-inset inline-flex items-center justify-center shrink-0 p-1 ${
                isVibrationAlert ? 'ring-rose-300/70' : 'ring-sky-200/35'
              }`}
            >
              <TintedSilhouetteIcon
                src="/assets/aistudio/image_f7cbcab9.png"
                tintClass={isVibrationAlert ? 'bg-[#BE123C]' : 'bg-[#0F6E58]'}
                className="w-full h-full"
              />
            </span>
          }
          isAlert={isVibrationAlert}
        />
        <MetricCell
          label="Motor Temp"
          value={latest ? formatNumberWithSign(latest.motorTempC, 1) : '—'}
          unit="°C"
          unitColorClass="text-sky-300"
          icon={<MotorTempImgIcon className="w-8 h-8" isAlert={isMotorTempAlert} />}
          isAlert={isMotorTempAlert}
        />
        <MetricCell
          label="Battery"
          value={latest ? `${Math.round(latest.batterySocPct)}` : '—'}
          unit="%"
          unitColorClass="text-emerald-300"
          icon={
            <span className="w-8 h-8 rounded-lg bg-[#EAF3FF] ring-1 ring-inset ring-sky-200/35 inline-flex items-center justify-center shrink-0 p-1">
              <img
                src="/assets/aistudio/image_c32e12ac.png"
                alt=""
                aria-hidden="true"
                className="w-full h-full object-contain mix-blend-multiply saturate-[0.95] select-none"
              />
            </span>
          }
        />
      </div>
    </section>
  );
}

interface MetricCellProps {
  label: string;
  value: string;
  unit: string;
  unitColorClass?: string;
  icon: ReactNode;
  isAlert?: boolean;
  highlightTone?: 'warn' | 'danger';
}

function MetricCell({
  label,
  value,
  unit,
  unitColorClass = 'text-cyan-300',
  icon,
  isAlert = false,
  highlightTone,
}: MetricCellProps) {
  const valueColorClass = isAlert || highlightTone === 'danger'
    ? 'text-rose-400'
    : highlightTone === 'warn'
      ? 'text-rose-400'
      : 'text-white';

  return (
    <div
      className={`rounded-2xl border backdrop-blur-md px-3.5 py-3 shadow-sm flex flex-col justify-between min-h-[100px] lg:min-h-[106px] gap-3 ${
        isAlert
          ? 'border-rose-500/75 bg-[#25151C]/95'
          : 'border-[#2A3B59] bg-[#141E30]/95'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {icon}
        <span
          className={`text-xs font-semibold leading-tight tracking-tight ${
            isAlert ? 'text-rose-200' : 'text-slate-200'
          }`}
        >
          {label}
        </span>
      </div>
      <div
        className={`pt-2.5 border-t flex items-baseline gap-1.5 pl-0.5 ${
          isAlert ? 'border-rose-400/45' : 'border-[#4A6899]'
        }`}
      >
        <span
          className={`text-2xl sm:text-[26px] leading-none font-bold font-mono tabular-nums tracking-tight ${valueColorClass}`}
        >
          {value}
        </span>
        <span
          className={`text-[13px] font-bold font-sans ${
            isAlert ? 'text-rose-300' : unitColorClass
          }`}
        >
          {unit}
        </span>
      </div>
    </div>
  );
}
