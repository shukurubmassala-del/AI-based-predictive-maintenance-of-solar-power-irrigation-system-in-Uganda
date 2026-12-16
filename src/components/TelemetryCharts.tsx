import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DailyWaterComparison, EvaluatedReading } from '../types/solar';
import { RiskScoreImgIcon, TintedSilhouetteIcon } from './DashboardIcon';
import { DownloadConfirmModal, type PendingDownloadRequest } from './DownloadConfirmModal';
import { MaterialIcon } from './MaterialIcon';

interface TelemetryChartsProps {
  readings: EvaluatedReading[];
  waterComparison: DailyWaterComparison[];
  irrigatedAreaHa: number;
}

interface FaultSpan {
  x1: string;
  x2: string;
  status: 'warning' | 'fault';
}

interface ChartLegendItem {
  label: string;
  color: string;
  dashed?: boolean;
}

type ChartKey = 'pv' | 'risk' | 'pump' | 'water';

function computeFaultSpans(readings: EvaluatedReading[]): FaultSpan[] {
  const spans: FaultSpan[] = [];
  let active: FaultSpan | null = null;

  for (let i = 0; i < readings.length; i++) {
    const r = readings[i];
    if (r.riskScore >= 0.6) {
      const spanStatus = r.status === 'fault' ? 'fault' : 'warning';
      if (!active) {
        active = { x1: r.timeLabel, x2: r.timeLabel, status: spanStatus };
      } else {
        active.x2 = r.timeLabel;
        if (spanStatus === 'fault') active.status = 'fault';
      }
    } else if (active) {
      spans.push(active);
      active = null;
    }
  }
  if (active) spans.push(active);
  return spans;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
) {
  const escapeCsv = (v: string | number | null | undefined) => {
    const raw = v === null || v === undefined ? '' : String(v);
    return `"${raw.replace(/"/g, '""')}"`;
  };
  const lines = [headers.map(escapeCsv).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsv).join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename);
}

function findChartSvg(container: HTMLDivElement | null): SVGSVGElement | null {
  if (!container) return null;
  const direct = container.querySelector('.recharts-wrapper > svg.recharts-surface');
  if (direct instanceof SVGSVGElement) return direct;
  const fallback = container.querySelector('svg.recharts-surface');
  return fallback instanceof SVGSVGElement ? fallback : null;
}

function buildStandaloneSvgMarkup(
  svgEl: SVGSVGElement,
  title: string,
  legendItems: ChartLegendItem[]
): { markup: string; width: number; height: number } {
  const rect = svgEl.getBoundingClientRect();
  const chartW = Math.max(360, Math.round(rect.width || Number(svgEl.getAttribute('width')) || 640));
  const chartH = Math.max(180, Math.round(rect.height || Number(svgEl.getAttribute('height')) || 280));
  const headerH = 40;
  const footerH = 34;
  const totalW = chartW;
  const totalH = headerH + chartH + footerH;

  const cloned = svgEl.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('x', '0');
  cloned.setAttribute('y', String(headerH));
  cloned.setAttribute('width', String(chartW));
  cloned.setAttribute('height', String(chartH));
  if (!cloned.getAttribute('viewBox')) {
    cloned.setAttribute('viewBox', `0 0 ${chartW} ${chartH}`);
  }
  // Remove any external images inside cloned SVG to guarantee clean serialization
  cloned.querySelectorAll('image').forEach((node) => node.remove());

  const serializer = new XMLSerializer();
  const innerSvg = serializer.serializeToString(cloned);

  // Build centered legend row
  const itemSpacing = 170;
  const legendTotalW = legendItems.length * itemSpacing;
  const startX = Math.max(20, Math.round((totalW - legendTotalW) / 2));
  const legendY = headerH + chartH + 20;
  const legendSvg = legendItems
    .map((item, idx) => {
      const x = startX + idx * itemSpacing;
      const swatch = item.dashed
        ? `<line x1="${x}" y1="${legendY - 4}" x2="${x + 18}" y2="${legendY - 4}" stroke="${item.color}" stroke-width="2.5" stroke-dasharray="4 3" />`
        : `<rect x="${x}" y="${legendY - 9}" width="14" height="10" rx="2" fill="${item.color}" />`;
      return `${swatch}<text x="${x + 22}" y="${legendY}" font-size="12" font-weight="600" fill="#1E293B">${escapeXml(item.label)}</text>`;
    })
    .join('');

  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" style="font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
  <rect x="0.5" y="0.5" width="${totalW - 1}" height="${totalH - 1}" rx="12" fill="#F6FAFE" stroke="#C1DCEF" stroke-width="1" />
  <text x="18" y="26" font-size="14" font-weight="700" fill="#0F172A">${escapeXml(title)}</text>
  ${innerSvg}
  ${legendSvg}
</svg>`;

  return { markup, width: totalW, height: totalH };
}

async function exportChartAsPng(
  svgEl: SVGSVGElement,
  title: string,
  legendItems: ChartLegendItem[],
  filename: string
): Promise<boolean> {
  const { markup, width, height } = buildStandaloneSvgMarkup(svgEl, title, legendItems);
  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;

  return new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(false);
        return;
      }
      ctx.fillStyle = '#F6FAFE';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((blob) => {
        if (!blob) {
          resolve(false);
          return;
        }
        triggerBlobDownload(blob, filename);
        resolve(true);
      }, 'image/png');
    };
    img.onerror = () => resolve(false);
    img.src = svgDataUrl;
  });
}

function statusPillClasses(status: EvaluatedReading['status']): string {
  if (status === 'fault') {
    return 'bg-rose-100 text-rose-800 border-rose-300';
  }
  if (status === 'warning') {
    return 'bg-amber-100 text-amber-800 border-amber-300';
  }
  return 'bg-emerald-100 text-emerald-800 border-emerald-300';
}

export function TelemetryCharts({
  readings,
  waterComparison,
  irrigatedAreaHa,
}: TelemetryChartsProps) {
  const [showReadings, setShowReadings] = useState(false);
  const [selectedReadingId, setSelectedReadingId] = useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [pendingDownload, setPendingDownload] = useState<PendingDownloadRequest | null>(null);

  const chart1Ref = useRef<HTMLDivElement>(null);
  const chart2Ref = useRef<HTMLDivElement>(null);
  const chart3Ref = useRef<HTMLDivElement>(null);
  const chart4Ref = useRef<HTMLDivElement>(null);

  const recent = readings.slice(-60);
  const faultSpans = computeFaultSpans(recent);
  const newestFirstReadings = useMemo(() => [...readings].reverse(), [readings]);

  // Close Readings overlay with Escape key (only when confirmation modal is not open)
  useEffect(() => {
    if (!showReadings || pendingDownload) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setShowReadings(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showReadings, pendingDownload]);

  useEffect(() => {
    if (!downloadNotice) return;
    const id = window.setTimeout(() => setDownloadNotice(null), 3500);
    return () => window.clearTimeout(id);
  }, [downloadNotice]);

  const dateStamp = new Date().toISOString().slice(0, 10);

  function getChartMeta(key: ChartKey): {
    title: string;
    fileBase: string;
    container: HTMLDivElement | null;
    legend: ChartLegendItem[];
    hasData: boolean;
  } {
    switch (key) {
      case 'pv':
        return {
          title: '1. Actual vs Expected PV Power (W)',
          fileBase: `solarpump_pv_power_${dateStamp}`,
          container: chart1Ref.current,
          legend: [
            { label: 'Expected (W)', color: '#D97706', dashed: true },
            { label: 'Actual (W)', color: '#0F766E' },
          ],
          hasData: recent.length > 0,
        };
      case 'risk':
        return {
          title: '2. Fault Risk Score (0.60 alarm)',
          fileBase: `solarpump_risk_score_${dateStamp}`,
          container: chart2Ref.current,
          legend: [
            { label: 'Risk score', color: '#D97706' },
            { label: '0.60 alarm', color: '#DC2626', dashed: true },
          ],
          hasData: recent.length > 0,
        };
      case 'pump':
        return {
          title: '3. Pump Flow (L/min) & Battery Charge (%)',
          fileBase: `solarpump_flow_battery_${dateStamp}`,
          container: chart3Ref.current,
          legend: [
            { label: 'Flow (L/min)', color: '#0284C7' },
            { label: 'Battery (%)', color: '#059669' },
          ],
          hasData: recent.length > 0,
        };
      case 'water':
        return {
          title: `4. Water Pumped vs Crop Need (${irrigatedAreaHa} ha)`,
          fileBase: `solarpump_water_crop_${dateStamp}`,
          container: chart4Ref.current,
          legend: [
            { label: 'Pumped (L)', color: '#0284C7' },
            { label: 'Crop need (L)', color: '#D97706' },
          ],
          hasData: waterComparison.length > 0,
        };
    }
  }

  async function handleDownloadChart(key: ChartKey, format: 'png' | 'svg' | 'csv') {
    const meta = getChartMeta(key);
    if (!meta.hasData) return;

    if (format === 'csv') {
      if (key === 'pv') {
        downloadCsvFile(
          `${meta.fileBase}.csv`,
          ['timestamp', 'time_label', 'irradiance_wm2', 'expected_pv_w', 'actual_pv_w', 'deficit_1h_pct', 'status'],
          recent.map((r) => [
            r.timestamp,
            r.timeLabel,
            Math.round(r.irradianceWm2),
            Math.round(r.expectedPvW),
            Math.round(r.pvPowerW),
            r.rolling1hDeficitPct !== null ? r.rolling1hDeficitPct.toFixed(1) : '',
            r.status,
          ])
        );
      } else if (key === 'risk') {
        downloadCsvFile(
          `${meta.fileBase}.csv`,
          ['timestamp', 'time_label', 'risk_score', 'alarm_threshold', 'status', 'fault_label', 'detection_kind'],
          recent.map((r) => [
            r.timestamp,
            r.timeLabel,
            r.riskScore.toFixed(2),
            '0.60',
            r.status,
            r.faultLabel,
            r.detectionKind,
          ])
        );
      } else if (key === 'pump') {
        downloadCsvFile(
          `${meta.fileBase}.csv`,
          ['timestamp', 'time_label', 'pump_power_w', 'flow_lpm', 'vibration_mms', 'motor_temp_c', 'battery_soc_pct', 'tank_level_pct'],
          recent.map((r) => [
            r.timestamp,
            r.timeLabel,
            Math.round(r.pumpPowerW),
            r.flowLpm.toFixed(1),
            r.vibrationMmS.toFixed(2),
            r.motorTempC.toFixed(1),
            Math.round(r.batterySocPct),
            Math.round(r.tankLevelPct),
          ])
        );
      } else {
        downloadCsvFile(
          `${meta.fileBase}.csv`,
          ['date', 'water_pumped_liters', 'crop_water_need_liters', 'et0_mm_day', 'et_source'],
          waterComparison.map((w) => [
            w.date,
            Math.round(w.waterPumpedLiters),
            Math.round(w.cropWaterNeedLiters),
            w.et0MmDay.toFixed(2),
            w.etSource,
          ])
        );
      }
      setDownloadNotice(`Downloaded ${meta.fileBase}.csv`);
      return;
    }

    const svgEl = findChartSvg(meta.container);
    if (!svgEl) return;

    if (format === 'svg') {
      const { markup } = buildStandaloneSvgMarkup(svgEl, meta.title, meta.legend);
      const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
      triggerBlobDownload(blob, `${meta.fileBase}.svg`);
      setDownloadNotice(`Downloaded ${meta.fileBase}.svg`);
      return;
    }

    const ok = await exportChartAsPng(svgEl, meta.title, meta.legend, `${meta.fileBase}.png`);
    if (ok) {
      setDownloadNotice(`Downloaded ${meta.fileBase}.png`);
    }
  }

  function handleDownloadReadingsTable(scope: 'all' | 'recent') {
    const source = scope === 'all' ? readings : recent;
    if (source.length === 0) return;
    const filename =
      scope === 'all'
        ? `solarpump_all_readings_${dateStamp}.csv`
        : `solarpump_recent_readings_${dateStamp}.csv`;

    downloadCsvFile(
      filename,
      [
        'timestamp',
        'time_label',
        'pv_power_w',
        'expected_pv_w',
        'panel_temp_c',
        'irradiance_wm2',
        'ambient_temp_c',
        'pv_deficit_pct',
        'rolling_1h_deficit_pct',
        'deficit_change_24h_pct',
        'pump_power_w',
        'flow_lpm',
        'motor_temp_c',
        'vibration_mms',
        'borehole_level_m',
        'tank_level_pct',
        'battery_soc_pct',
        'risk_score',
        'status',
        'fault_type',
        'fault_label',
        'detection_kind',
        'fault_reason',
      ],
      source.map((r) => [
        r.timestamp,
        r.timeLabel,
        Math.round(r.pvPowerW),
        Math.round(r.expectedPvW),
        r.panelTempC.toFixed(1),
        Math.round(r.irradianceWm2),
        r.ambientTempC.toFixed(1),
        r.pvDeficitPct !== null ? r.pvDeficitPct.toFixed(1) : '',
        r.rolling1hDeficitPct !== null ? r.rolling1hDeficitPct.toFixed(1) : '',
        r.deficitChange24hPct !== null ? r.deficitChange24hPct.toFixed(1) : '',
        Math.round(r.pumpPowerW),
        r.flowLpm.toFixed(1),
        r.motorTempC.toFixed(1),
        r.vibrationMmS.toFixed(2),
        r.boreholeLevelM.toFixed(1),
        Math.round(r.tankLevelPct),
        Math.round(r.batterySocPct),
        r.riskScore.toFixed(2),
        r.status,
        r.faultType,
        r.faultLabel,
        r.detectionKind,
        r.faultReason,
      ])
    );
    setDownloadNotice(`Downloaded ${filename}`);
  }

  function handleDownloadWaterTable() {
    if (waterComparison.length === 0) return;
    const filename = `solarpump_water_vs_crop_${dateStamp}.csv`;
    downloadCsvFile(
      filename,
      ['date', 'short_date', 'water_pumped_liters', 'crop_water_need_liters', 'et0_mm_day', 'et_source'],
      waterComparison.map((w) => [
        w.date,
        w.shortDate,
        Math.round(w.waterPumpedLiters),
        Math.round(w.cropWaterNeedLiters),
        w.et0MmDay.toFixed(2),
        w.etSource,
      ])
    );
    setDownloadNotice(`Downloaded ${filename}`);
  }

  function requestChartDownload(key: ChartKey, format: 'png' | 'svg' | 'csv') {
    const meta = getChartMeta(key);
    if (!meta.hasData) return;
    const formatNames: Record<'png' | 'svg' | 'csv', string> = {
      png: 'PNG Image',
      svg: 'SVG Vector',
      csv: 'CSV Table',
    };
    setPendingDownload({
      title: meta.title,
      filename: `${meta.fileBase}.${format}`,
      formatLabel: formatNames[format],
      detail:
        key === 'water'
          ? `${waterComparison.length} daily comparison rows`
          : `${recent.length} charted telemetry readings`,
      onConfirm: () => handleDownloadChart(key, format),
    });
  }

  function requestReadingsTableDownload(scope: 'all' | 'recent') {
    const source = scope === 'all' ? readings : recent;
    if (source.length === 0) return;
    const filename =
      scope === 'all'
        ? `solarpump_all_readings_${dateStamp}.csv`
        : `solarpump_recent_readings_${dateStamp}.csv`;
    setPendingDownload({
      title: scope === 'all' ? 'All Evaluated Readings Table' : 'Recent 60 Charted Readings Table',
      filename,
      formatLabel: 'CSV Table',
      detail: `${source.length} sensor reading rows`,
      onConfirm: () => handleDownloadReadingsTable(scope),
    });
  }

  function requestWaterTableDownload() {
    if (waterComparison.length === 0) return;
    const filename = `solarpump_water_vs_crop_${dateStamp}.csv`;
    setPendingDownload({
      title: 'Water Pumped vs Crop Need Table',
      filename,
      formatLabel: 'CSV Table',
      detail: `${waterComparison.length} daily rows (${irrigatedAreaHa} ha)`,
      onConfirm: handleDownloadWaterTable,
    });
  }

  return (
    <section
      id="telemetry"
      aria-label="Telemetry charts"
      className={`relative h-full flex flex-col gap-3 ${
        showReadings ? 'min-h-[540px] lg:min-h-0 overflow-hidden' : 'min-h-0'
      }`}
    >
      <div className="shrink-0 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base sm:text-lg font-semibold text-slate-900">
          <MaterialIcon name="monitoring" className="text-[20px] text-sky-700" />
          <span>Telemetry Charts</span>
        </h2>

        <button
          type="button"
          onClick={() => setShowReadings(true)}
          aria-expanded={showReadings}
          aria-controls="telemetry-readings-panel"
          title="Open readings list and download telemetry charts or tables"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#B6D5EA] bg-[#F6FAFE] text-slate-900 hover:bg-[#DCEEF9] hover:border-sky-500 transition-colors cursor-pointer shrink-0 shadow-2xs"
        >
          <MaterialIcon name="table_rows" className="text-[16px] text-sky-700" />
          <span className="font-mono tabular-nums">{recent.length} readings</span>
          <MaterialIcon name="chevron_right" className="text-[15px] text-slate-600" />
        </button>
      </div>

      {/* 4 Telemetry Charts Grid — kept mounted so SVG refs remain ready for export */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 lg:grid-rows-2 gap-3.5">
        {/* Chart 1: Actual vs Expected PV Power */}
        <div className="rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-4 flex flex-col min-h-[220px] lg:min-h-0">
          <h3 className="shrink-0 flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 mb-2">
            <img
              src="/assets/aistudio/image_69e1746d.png"
              alt=""
              aria-hidden="true"
              className="w-5 h-5 object-contain mix-blend-multiply saturate-[0.95] shrink-0 select-none"
            />
            <span>1. Actual vs Expected PV Power (W)</span>
          </h3>

          <div ref={chart1Ref} className="flex-1 min-h-0 w-full">
            {recent.length === 0 ? (
              <EmptyChart message="No readings available" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={recent} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#D4E7F5" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }} minTickGap={24} />
                  <YAxis tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }} unit=" W" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#F7FBFF',
                      border: '1px solid #B8D8EE',
                      borderRadius: '8px',
                      color: '#0F172A',
                      fontSize: '12px',
                      fontWeight: 500,
                    }}
                    formatter={(val: unknown, name: unknown) => [
                      `${Math.round(Number(val ?? 0)).toLocaleString()} W`,
                      String(name),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#1E293B', fontWeight: 500 }} />
                  {faultSpans.map((span, idx) => (
                    <ReferenceArea
                      key={`${span.x1}-${idx}`}
                      x1={span.x1}
                      x2={span.x2}
                      fill={span.status === 'fault' ? '#EF4444' : '#F59E0B'}
                      fillOpacity={0.18}
                      strokeOpacity={0}
                    />
                  ))}
                  <Area
                    type="monotone"
                    dataKey="expectedPvW"
                    name="Expected (W)"
                    stroke="#D97706"
                    strokeDasharray="5 4"
                    fill="#F59E0B"
                    fillOpacity={0.18}
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="pvPowerW"
                    name="Actual (W)"
                    stroke="#0F766E"
                    strokeWidth={2.5}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 2: Risk Score Over Time */}
        <div className="rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-4 flex flex-col min-h-[220px] lg:min-h-0">
          <h3 className="shrink-0 flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 mb-2">
            <RiskScoreImgIcon className="w-5 h-5" />
            <span>
              2. Fault Risk Score <span className="italic font-normal text-slate-600">(0.60 alarm)</span>
            </span>
          </h3>

          <div ref={chart2Ref} className="flex-1 min-h-0 w-full">
            {recent.length === 0 ? (
              <EmptyChart message="No readings available" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={recent} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#D4E7F5" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }} minTickGap={24} />
                  <YAxis domain={[0, 1]} ticks={[0, 0.2, 0.4, 0.6, 0.8, 1]} tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#F7FBFF',
                      border: '1px solid #B8D8EE',
                      borderRadius: '8px',
                      color: '#0F172A',
                      fontSize: '12px',
                      fontWeight: 500,
                    }}
                    formatter={(val: unknown) => [Number(val ?? 0).toFixed(2), 'Risk score']}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#1E293B', fontWeight: 500 }} />
                  <ReferenceLine
                    y={0.6}
                    stroke="#DC2626"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    label={{
                      value: '0.60 alarm',
                      position: 'insideTopRight',
                      fill: '#DC2626',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="riskScore"
                    name="Risk score"
                    stroke="#D97706"
                    strokeWidth={2.5}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 3: Pump Flow & Battery Charge */}
        <div className="rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-4 flex flex-col min-h-[220px] lg:min-h-0">
          <h3 className="shrink-0 flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 mb-2">
            <TintedSilhouetteIcon
              src="/assets/aistudio/image_644bb735.png"
              tintClass="bg-[#0369A1]"
              className="w-5 h-5"
            />
            <span>3. Pump Flow (L/min) &amp; Battery Charge (%)</span>
          </h3>

          <div ref={chart3Ref} className="flex-1 min-h-0 w-full">
            {recent.length === 0 ? (
              <EmptyChart message="No readings available" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={recent} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#D4E7F5" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }} minTickGap={24} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#0369A1', fontWeight: 500 }} unit=" L" />
                  <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11, fill: '#047857', fontWeight: 500 }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#F7FBFF',
                      border: '1px solid #B8D8EE',
                      borderRadius: '8px',
                      color: '#0F172A',
                      fontSize: '12px',
                      fontWeight: 500,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#1E293B', fontWeight: 500 }} />
                  <Line yAxisId="left" type="monotone" dataKey="flowLpm" name="Flow (L/min)" stroke="#0284C7" strokeWidth={2.5} dot={false} />
                  <Line yAxisId="right" type="monotone" dataKey="batterySocPct" name="Battery (%)" stroke="#059669" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 4: Daily Water Pumped vs Crop Need */}
        <div className="rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-4 flex flex-col min-h-[220px] lg:min-h-0">
          <h3 className="shrink-0 flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 mb-2">
            <img
              src="/assets/aistudio/image_bbd72733.png"
              alt=""
              aria-hidden="true"
              className="w-5 h-5 object-contain saturate-[1.15] contrast-[1.06] shrink-0 select-none"
            />
            <span>
              4. Water Pumped vs Crop Need <span className="italic font-normal text-slate-600">({irrigatedAreaHa} ha)</span>
            </span>
          </h3>

          <div ref={chart4Ref} className="flex-1 min-h-0 w-full">
            {waterComparison.length === 0 ? (
              <EmptyChart message="No daily data available" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={waterComparison} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#D4E7F5" />
                  <XAxis dataKey="shortDate" tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }} />
                  <YAxis tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#F7FBFF',
                      border: '1px solid #B8D8EE',
                      borderRadius: '8px',
                      color: '#0F172A',
                      fontSize: '12px',
                      fontWeight: 500,
                    }}
                    formatter={(val: unknown, name: unknown) => [
                      `${Number(val ?? 0).toLocaleString()} L`,
                      String(name),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#1E293B', fontWeight: 500 }} />
                  <Bar dataKey="waterPumpedLiters" name="Pumped (L)" fill="#0284C7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="cropWaterNeedLiters" name="Crop need (L)" fill="#D97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Readings List & Telemetry Downloads Overlay — visible ONLY after clicking the readings button */}
      {showReadings && (
        <div
          id="telemetry-readings-panel"
          role="region"
          aria-label="Readings list and telemetry downloads"
          className="absolute inset-0 z-20 rounded-xl border border-[#B6D5EA] bg-[#EDF6FC] p-3.5 sm:p-4 flex flex-col gap-3 shadow-md overflow-hidden"
        >
          {/* Top Bar */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#CDE3F3]">
            <div className="flex items-center gap-2 min-w-0">
              <MaterialIcon name="table_rows" className="text-[20px] text-sky-700 shrink-0" />
              <h3 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                Readings List &amp; Telemetry Downloads
              </h3>
            </div>

            <div className="flex items-center gap-2">
              {downloadNotice && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <MaterialIcon name="check_circle" className="text-[14px]" />
                  <span>{downloadNotice}</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => setShowReadings(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#B6D5EA] bg-[#F6FAFE] text-slate-900 hover:bg-[#DCEEF9] transition-colors cursor-pointer"
              >
                <MaterialIcon name="arrow_back" className="text-[15px] text-sky-700" />
                <span>Back to Charts</span>
              </button>
            </div>
          </div>

          {/* Telemetry Downloads: Charts (PNG / SVG / CSV) & Tables (CSV) */}
          <div className="shrink-0 rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-3 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <MaterialIcon name="download" className="text-[16px] text-sky-700" />
                <span>Download Telemetry Outputs (Charts &amp; Tables)</span>
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={readings.length === 0}
                  onClick={() => requestReadingsTableDownload('all')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <MaterialIcon name="table_view" className="text-[14px]" />
                  <span>All Readings Table (CSV)</span>
                </button>
                <button
                  type="button"
                  disabled={recent.length === 0}
                  onClick={() => requestReadingsTableDownload('recent')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-[#B6D5EA] bg-[#EDF6FC] text-slate-900 hover:bg-[#DCEEF9] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <MaterialIcon name="download" className="text-[14px] text-sky-700" />
                  <span>Charted 60 Table (CSV)</span>
                </button>
                <button
                  type="button"
                  disabled={waterComparison.length === 0}
                  onClick={requestWaterTableDownload}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-[#B6D5EA] bg-[#EDF6FC] text-slate-900 hover:bg-[#DCEEF9] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <MaterialIcon name="water_drop" className="text-[14px] text-sky-700" />
                  <span>Water vs Crop Table (CSV)</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {(
                [
                  { key: 'pv' as const, label: '1. PV Power Chart', disabled: recent.length === 0 },
                  { key: 'risk' as const, label: '2. Risk Score Chart', disabled: recent.length === 0 },
                  { key: 'pump' as const, label: '3. Flow & Battery Chart', disabled: recent.length === 0 },
                  { key: 'water' as const, label: '4. Water vs Crop Chart', disabled: waterComparison.length === 0 },
                ] as const
              ).map((chart) => (
                <div
                  key={chart.key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#D4E7F5] bg-[#EDF6FC] px-2.5 py-1.5"
                >
                  <span className="text-[11px] font-semibold text-slate-800 truncate">{chart.label}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={chart.disabled}
                      onClick={() => requestChartDownload(chart.key, 'png')}
                      title={`Download ${chart.label} as PNG image`}
                      className="px-1.5 py-0.5 text-[10px] font-bold rounded border border-[#B6D5EA] bg-[#F6FAFE] text-sky-800 hover:bg-sky-700 hover:text-white hover:border-sky-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      PNG
                    </button>
                    <button
                      type="button"
                      disabled={chart.disabled}
                      onClick={() => requestChartDownload(chart.key, 'svg')}
                      title={`Download ${chart.label} as SVG vector`}
                      className="px-1.5 py-0.5 text-[10px] font-bold rounded border border-[#B6D5EA] bg-[#F6FAFE] text-sky-800 hover:bg-sky-700 hover:text-white hover:border-sky-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      SVG
                    </button>
                    <button
                      type="button"
                      disabled={chart.disabled}
                      onClick={() => requestChartDownload(chart.key, 'csv')}
                      title={`Download ${chart.label} data as CSV`}
                      className="px-1.5 py-0.5 text-[10px] font-bold rounded border border-[#B6D5EA] bg-[#F6FAFE] text-slate-700 hover:bg-sky-700 hover:text-white hover:border-sky-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      CSV
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Clickable Readings Table */}
          <div className="flex-1 min-h-0 rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] overflow-auto">
            {newestFirstReadings.length === 0 ? (
              <div className="h-full flex items-center justify-center p-6 text-sm italic text-slate-700">
                No sensor readings recorded yet.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[#E3F1FB] border-b border-[#C1DCEF] text-[11px] font-semibold text-slate-800">
                  <tr>
                    <th className="py-2 px-2.5 whitespace-nowrap">Time</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">PV (W)</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">Exp. (W)</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">1h Loss</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">Irrad (W/m²)</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">Flow (L/m)</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">Vib (mm/s)</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">Motor (°C)</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">Tank</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">Battery</th>
                    <th className="py-2 px-2 whitespace-nowrap text-right">Risk</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCEEF9] font-mono tabular-nums text-slate-800">
                  {newestFirstReadings.map((r) => {
                    const isSelected = selectedReadingId === r.id;
                    return (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedReadingId(r.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#D7ECFA]' : 'hover:bg-[#EDF6FC]'
                        }`}
                      >
                        <td className="py-1.5 px-2.5 whitespace-nowrap font-semibold text-slate-900">
                          {r.timeLabel}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right">
                          {Math.round(r.pvPowerW)}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right text-slate-600">
                          {Math.round(r.expectedPvW)}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right">
                          {r.rolling1hDeficitPct !== null ? `${r.rolling1hDeficitPct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right">
                          {Math.round(r.irradianceWm2)}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right">
                          {r.flowLpm.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right">
                          {r.vibrationMmS.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right">
                          {r.motorTempC.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right">
                          {Math.round(r.tankLevelPct)}%
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right">
                          {Math.round(r.batterySocPct)}%
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap text-right font-semibold">
                          {r.riskScore.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap font-sans">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded border ${statusPillClasses(
                              r.status
                            )}`}
                          >
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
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

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="h-full w-full flex items-center justify-center rounded-lg border border-dashed border-[#C1DCEF] bg-[#EDF6FC] px-4 text-center text-sm italic font-medium text-slate-700">
      {message}
    </div>
  );
}
