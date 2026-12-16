import { useState } from 'react';
import type { AlertLogEntry, SmsLanguage, SmsProviderMode } from '../types/solar';
import { SMS_LANGUAGES } from '../utils/digitalTwin';
import { WarningStatusImgIcon } from './DashboardIcon';
import { DownloadConfirmModal, type PendingDownloadRequest } from './DownloadConfirmModal';
import { MaterialIcon } from './MaterialIcon';

interface AlertsSectionProps {
  alerts: AlertLogEntry[];
  smsMode: SmsProviderMode;
  smsLanguage: SmsLanguage;
  onChangeSmsLanguage: (language: SmsLanguage) => void;
}

export function AlertsSection({
  alerts,
  smsMode,
  smsLanguage,
  onChangeSmsLanguage,
}: AlertsSectionProps) {
  const [filterKind, setFilterKind] = useState<'all' | 'detected' | 'anticipated'>('all');
  const [pendingDownload, setPendingDownload] = useState<PendingDownloadRequest | null>(null);

  const filtered = alerts.filter((a) => {
    if (filterKind === 'all') return true;
    return a.detectionKind === filterKind;
  });

  function requestDownloadAlertsCsv() {
    if (alerts.length === 0) return;
    const filename = `solarpump_alerts_${new Date().toISOString().slice(0, 10)}.csv`;
    setPendingDownload({
      title: 'Alerts & Sent Messages Log',
      filename,
      formatLabel: 'CSV Table',
      detail: `${alerts.length} alert records`,
      onConfirm: () => downloadAlertsCsv(filename),
    });
  }

  function downloadAlertsCsv(filename: string) {
    const header = [
      'timestamp',
      'fault_type',
      'detection_kind',
      'risk_score',
      'recipient',
      'sms_text',
      'status',
      'detail',
    ];
    const escapeCsv = (v: string | number) => {
      const s = String(v).replace(/"/g, '""');
      return `"${s}"`;
    };
    const lines = [header.join(',')];
    for (const a of alerts) {
      lines.push(
        [
          escapeCsv(a.timestamp),
          escapeCsv(a.faultLabel),
          escapeCsv(a.detectionKind),
          escapeCsv(a.riskScore.toFixed(2)),
          escapeCsv(a.recipient),
          escapeCsv(a.smsText),
          escapeCsv(a.status),
          escapeCsv(a.detail),
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section
      id="alerts"
      aria-label="Alerts and SMS log"
      className="h-full flex flex-col gap-3.5 min-h-0"
    >
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base sm:text-lg font-semibold text-slate-900">
          <WarningStatusImgIcon className="w-6 h-6" />
          <span>Alerts &amp; Sent Messages</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative inline-flex items-center">
            <MaterialIcon
              name="translate"
              className="pointer-events-none absolute left-2.5 text-[15px] text-sky-700"
            />
            <select
              aria-label="Message language"
              value={smsLanguage}
              onChange={(e) => onChangeSmsLanguage(e.target.value as SmsLanguage)}
              className="appearance-none rounded-lg border border-[#BBD9EE] bg-[#F6FAFE] hover:bg-[#DCEEF9] pl-8 pr-7 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600 cursor-pointer transition-colors"
            >
              {SMS_LANGUAGES.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
            <MaterialIcon
              name="expand_more"
              className="pointer-events-none absolute right-1.5 text-[16px] text-sky-700"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-[#DCEEF9] rounded-lg border border-[#BBD9EE]">
            {(['all', 'detected', 'anticipated'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setFilterKind(kind)}
                className={`px-2.5 py-1 text-xs rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                  filterKind === kind
                    ? 'bg-sky-700 text-white font-semibold'
                    : 'font-medium text-slate-800 hover:text-slate-950'
                }`}
              >
                {kind}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={requestDownloadAlertsCsv}
            disabled={alerts.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#B6D5EA] bg-[#F6FAFE] text-slate-900 hover:bg-[#DCEEF9] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MaterialIcon name="download" className="text-[16px] text-sky-700" />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Main Alerts Table */}
        <div className="xl:col-span-8 h-full min-h-0 rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] flex flex-col overflow-hidden">
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#E2F0FA]">
                <tr className="border-b border-[#C1DCEF] text-xs font-semibold text-slate-800">
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Fault Type</th>
                  <th className="py-3 px-4">Detection</th>
                  <th className="py-3 px-4">SMS Message</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCEEF9] text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 px-4 text-center italic font-medium text-slate-600">
                      No alerts recorded
                    </td>
                  </tr>
                ) : (
                  filtered.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#EBF5FC] transition-colors">
                      <td className="py-3 px-4 font-medium font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {entry.timeLabel}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {entry.faultLabel}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            entry.detectionKind === 'anticipated'
                              ? 'italic text-amber-700'
                              : 'text-rose-700'
                          }
                        >
                          {entry.detectionKind === 'anticipated' ? 'Anticipated' : 'Detected'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-normal text-slate-800 max-w-md leading-relaxed">
                        {entry.smsText}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            entry.status === 'SENT'
                              ? 'text-emerald-700'
                              : entry.status === 'FAILED'
                                ? 'text-rose-700'
                                : 'text-amber-700'
                          }
                        >
                          {entry.status === 'LOGGED' ? 'Logged' : entry.status === 'SENT' ? 'Sent' : 'Failed'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Sent Messages Log */}
        <div className="xl:col-span-4 h-full min-h-0 rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-5 flex flex-col">
          <div className="shrink-0 flex items-center justify-between gap-2 pb-3 border-b border-[#D2E6F5]">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <span className="w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-sky-400/50">
                <img
                  src="/assets/aistudio/image_8a88d56c.png"
                  alt=""
                  aria-hidden="true"
                  className="w-full h-full object-cover saturate-[0.9] brightness-[0.98] select-none"
                />
              </span>
              <span>Sent Messages</span>
            </div>
            <span className="text-xs italic font-medium text-amber-700">
              {smsMode === 'demo' ? 'On-screen log' : smsMode === 'africastalking' ? "Africa's Talking" : 'Twilio'}
            </span>
          </div>

          <div className="mt-3 flex-1 min-h-0 space-y-3 overflow-y-auto pr-1">
            {alerts.length === 0 ? (
              <p className="text-xs italic font-medium text-slate-600 py-4">No messages yet</p>
            ) : (
              alerts.map((msg) => (
                <div
                  key={`sms-${msg.id}`}
                  className="rounded-lg border border-[#C8E0F0] bg-[#EDF6FC] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs font-medium font-mono tabular-nums text-slate-700">
                    <span>{msg.recipient}</span>
                    <span className="font-semibold text-amber-700">
                      {msg.status === 'LOGGED' ? 'Logged' : msg.status === 'SENT' ? 'Sent' : 'Failed'}
                    </span>
                  </div>
                  <p className="text-xs font-normal text-slate-900 leading-relaxed">
                    {msg.smsText}
                  </p>
                  <div className="flex items-center justify-between text-[11px] italic font-normal font-mono tabular-nums text-slate-600">
                    <span>{msg.smsText.length}/160 chars</span>
                    <span>{msg.timeLabel}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <DownloadConfirmModal
        request={pendingDownload}
        onCancel={() => setPendingDownload(null)}
      />
    </section>
  );
}
