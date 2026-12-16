import { useEffect, useMemo, useState } from 'react';
import type { SiteSettings, SmsLanguage, SmsProviderMode, SmsProviderSettings } from '../types/solar';
import { SMS_LANGUAGES, buildSmsMessage } from '../utils/digitalTwin';
import { MaterialIcon } from './MaterialIcon';

interface SettingsPanelProps {
  site: SiteSettings;
  smsSettings: SmsProviderSettings;
  onSaveSettings: (nextSite: SiteSettings, nextSms: SmsProviderSettings) => void;
  onSendTestSms: (
    overrideSite?: SiteSettings,
    overrideSms?: SmsProviderSettings
  ) => Promise<{ ok: boolean; detail: string }>;
  onSyncClimate?: (lat: number, lon: number) => void;
  isSyncingClimate?: boolean;
}

export function SettingsPanel({
  site,
  smsSettings,
  onSaveSettings,
  onSendTestSms,
  onSyncClimate,
  isSyncingClimate = false,
}: SettingsPanelProps) {
  const [draftSite, setDraftSite] = useState<SiteSettings>(site);
  const [draftSms, setDraftSms] = useState<SmsProviderSettings>(smsSettings);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const [sendingTest, setSendingTest] = useState(false);

  useEffect(() => {
    setDraftSite(site);
  }, [site]);

  useEffect(() => {
    setDraftSms(smsSettings);
  }, [smsSettings]);

  const phoneValid =
    /^\+256\d{9}$/.test(draftSite.clientPhone.trim()) ||
    /^\+[1-9]\d{6,14}$/.test(draftSite.clientPhone.trim());

  const siteNamesValid =
    draftSite.siteName.trim().length > 0 && draftSite.clientName.trim().length > 0;

  const canSave = phoneValid && siteNamesValid;

  const hasChanges = useMemo(() => {
    return (
      JSON.stringify(draftSite) !== JSON.stringify(site) ||
      JSON.stringify(draftSms) !== JSON.stringify(smsSettings)
    );
  }, [draftSite, site, draftSms, smsSettings]);

  function updateDraftSite(next: SiteSettings) {
    setSaveNotice(null);
    setDraftSite(next);
  }

  function updateDraftSms(next: SmsProviderSettings) {
    setSaveNotice(null);
    setDraftSms(next);
  }

  function handleSaveClick() {
    if (!canSave) return;
    const normalizedSite: SiteSettings = {
      ...draftSite,
      siteName: draftSite.siteName.trim(),
      clientName: draftSite.clientName.trim(),
      clientPhone: draftSite.clientPhone.trim(),
    };
    setDraftSite(normalizedSite);
    onSaveSettings(normalizedSite, draftSms);
    setSaveNotice('Information saved');
  }

  function handleDiscardClick() {
    setDraftSite(site);
    setDraftSms(smsSettings);
    setSaveNotice(null);
  }

  async function handleTestClick() {
    setSendingTest(true);
    setTestResult(null);
    const normalizedSite: SiteSettings = {
      ...draftSite,
      siteName: draftSite.siteName.trim() || site.siteName,
      clientName: draftSite.clientName.trim() || site.clientName,
      clientPhone: draftSite.clientPhone.trim(),
    };
    const res = await onSendTestSms(normalizedSite, draftSms);
    setTestResult(res);
    setSendingTest(false);
  }

  return (
    <section
      id="settings"
      aria-label="Site and SMS settings"
      className="h-full flex flex-col gap-3.5 min-h-0"
    >
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base sm:text-lg font-semibold text-slate-900">
          <MaterialIcon name="settings" className="text-[20px] text-sky-700" />
          <span>Settings</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2.5">
          {saveNotice && !hasChanges && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <MaterialIcon name="check_circle" className="text-[16px]" />
              <span>{saveNotice}</span>
            </span>
          )}
          {hasChanges && (
            <span className="text-xs font-medium text-amber-800">
              Unsaved changes
            </span>
          )}
          {hasChanges && (
            <button
              type="button"
              onClick={handleDiscardClick}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#B6D5EA] bg-[#EDF6FC] text-slate-800 hover:bg-[#DCEEF9] transition-colors whitespace-nowrap shrink-0"
            >
              Discard
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveClick}
            disabled={!canSave}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              hasChanges
                ? 'bg-sky-700 text-white hover:bg-sky-800 shadow-xs'
                : 'bg-sky-700/90 text-white hover:bg-sky-800'
            }`}
          >
            <MaterialIcon name="save" className="text-[16px]" />
            <span>Save Information</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Site Settings Card */}
        <div className="h-full rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-5 flex flex-col justify-between gap-4 overflow-y-auto">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D2E6F5]">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <MaterialIcon name="location_on" className="text-[18px] text-sky-700" />
              <span>Site Profile</span>
            </div>
            {onSyncClimate && (
              <button
                type="button"
                onClick={() => onSyncClimate(draftSite.latitude, draftSite.longitude)}
                disabled={isSyncingClimate}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border border-[#B6D5EA] bg-[#EDF6FC] text-slate-900 hover:bg-[#DCEEF9] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <MaterialIcon
                  name="refresh"
                  className={`text-[15px] text-sky-700 ${isSyncingClimate ? 'animate-spin' : ''}`}
                />
                <span>{isSyncingClimate ? 'Syncing...' : 'Sync Weather & WaPOR'}</span>
              </button>
            )}
          </div>

          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3.5 content-center">
            <div>
              <InputRow
                label="Site Name"
                value={draftSite.siteName}
                onChange={(v) => updateDraftSite({ ...draftSite, siteName: v })}
              />
              {draftSite.siteName.trim().length === 0 && (
                <p className="mt-1 text-xs font-medium text-rose-700">Site name is required</p>
              )}
            </div>
            <div>
              <InputRow
                label="Client Name"
                value={draftSite.clientName}
                onChange={(v) => updateDraftSite({ ...draftSite, clientName: v })}
              />
              {draftSite.clientName.trim().length === 0 && (
                <p className="mt-1 text-xs font-medium text-rose-700">Client name is required</p>
              )}
            </div>
            <div>
              <InputRow
                label="Phone (+256...)"
                value={draftSite.clientPhone}
                onChange={(v) => updateDraftSite({ ...draftSite, clientPhone: v })}
                mono
              />
              {!phoneValid && (
                <p className="mt-1 text-xs italic font-medium text-rose-700">Use +2567XXXXXXXX format</p>
              )}
            </div>
            <NumericInputRow
              label="Solar Array (kWp)"
              step="0.1"
              min={0.1}
              value={draftSite.arrayKwPeak}
              onCommit={(n) => updateDraftSite({ ...draftSite, arrayKwPeak: Math.max(0.1, n) })}
            />
            <NumericInputRow
              label="Latitude (°)"
              step="0.01"
              min={-90}
              max={90}
              value={draftSite.latitude}
              onCommit={(n) => updateDraftSite({ ...draftSite, latitude: Math.max(-90, Math.min(90, n)) })}
            />
            <NumericInputRow
              label="Longitude (°)"
              step="0.01"
              min={-180}
              max={180}
              value={draftSite.longitude}
              onCommit={(n) => updateDraftSite({ ...draftSite, longitude: Math.max(-180, Math.min(180, n)) })}
            />
            <NumericInputRow
              label="Battery Capacity (kWh)"
              step="0.5"
              min={0.5}
              value={draftSite.batteryKwh}
              onCommit={(n) => updateDraftSite({ ...draftSite, batteryKwh: Math.max(0.5, n) })}
            />
            <NumericInputRow
              label="Battery Voltage (V)"
              step="12"
              min={12}
              value={draftSite.batteryVoltage}
              onCommit={(n) => updateDraftSite({ ...draftSite, batteryVoltage: Math.max(12, n) })}
            />
            <NumericInputRow
              label="Pump Rating (kW)"
              step="0.1"
              min={0.1}
              value={draftSite.pumpPowerKw}
              onCommit={(n) => updateDraftSite({ ...draftSite, pumpPowerKw: Math.max(0.1, n) })}
            />
            <NumericInputRow
              label="Irrigated Area (ha)"
              step="0.05"
              min={0.05}
              value={draftSite.irrigatedAreaHa}
              onCommit={(n) => updateDraftSite({ ...draftSite, irrigatedAreaHa: Math.max(0.05, n) })}
            />
          </div>
        </div>

        {/* SMS Provider Connection Card */}
        <div className="h-full rounded-xl border border-[#C1DCEF] bg-[#F6FAFE] p-5 flex flex-col justify-between gap-4 overflow-y-auto">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D2E6F5]">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <span className="w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-sky-400/50">
                  <img
                    src="/assets/aistudio/image_8a88d56c.png"
                    alt=""
                    aria-hidden="true"
                    className="w-full h-full object-cover saturate-[0.9] brightness-[0.98] select-none"
                  />
                </span>
                <span>SMS Gateway</span>
              </div>
              <span className="text-xs italic font-medium text-slate-600">Session only</span>
            </div>

            <div>
              <div className="relative flex items-center">
                <MaterialIcon
                  name="translate"
                  className="pointer-events-none absolute left-3 text-[17px] text-sky-700"
                />
                <select
                  aria-label="Message language"
                  value={draftSms.smsLanguage}
                  onChange={(e) =>
                    updateDraftSms({
                      ...draftSms,
                      smsLanguage: e.target.value as SmsLanguage,
                    })
                  }
                  className="w-full appearance-none rounded-lg border border-[#B6D5EA] bg-white pl-9 pr-9 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600 cursor-pointer"
                >
                  {SMS_LANGUAGES.map((lang) => (
                    <option key={lang.id} value={lang.id}>
                      {lang.label}
                    </option>
                  ))}
                </select>
                <MaterialIcon
                  name="expand_more"
                  className="pointer-events-none absolute right-2.5 text-[18px] text-sky-700"
                />
              </div>
              <p className="mt-1.5 text-[11px] italic text-slate-600 truncate">
                {buildSmsMessage(draftSite.siteName || site.siteName, new Date().toISOString(), 'soiling', draftSms.smsLanguage)}
              </p>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-800 mb-2">Provider</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'demo', label: 'On-Screen Log' },
                    { id: 'africastalking', label: "Africa's Talking" },
                    { id: 'twilio', label: 'Twilio' },
                  ] as Array<{ id: SmsProviderMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateDraftSms({ ...draftSms, mode: opt.id })}
                    className={`px-3 py-2.5 text-xs rounded-lg border transition-colors ${
                      draftSms.mode === opt.id
                        ? 'border-sky-700 bg-sky-700 text-white font-semibold'
                        : 'border-[#B6D5EA] bg-[#EDF6FC] text-slate-800 font-medium hover:text-slate-950 hover:bg-[#DCEEF9]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {draftSms.mode === 'demo' && (
              <div className="rounded-lg border border-[#C8E0F0] bg-[#EDF6FC] p-3.5 text-xs italic font-medium text-amber-900">
                On-screen log — alerts are recorded on screen without sending SMS.
              </div>
            )}

            {draftSms.mode === 'africastalking' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <InputRow
                  label="AT Username"
                  value={draftSms.atUsername}
                  onChange={(v) => updateDraftSms({ ...draftSms, atUsername: v })}
                  mono
                />
                <InputRow
                  label="AT Sender ID"
                  value={draftSms.atSenderId}
                  onChange={(v) => updateDraftSms({ ...draftSms, atSenderId: v })}
                  mono
                />
                <div className="sm:col-span-2">
                  <InputRow
                    label="AT API Key"
                    type="password"
                    value={draftSms.atApiKey}
                    onChange={(v) => updateDraftSms({ ...draftSms, atApiKey: v })}
                    mono
                  />
                </div>
              </div>
            )}

            {draftSms.mode === 'twilio' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <InputRow
                  label="Account SID"
                  value={draftSms.twilioAccountSid}
                  onChange={(v) => updateDraftSms({ ...draftSms, twilioAccountSid: v })}
                  mono
                />
                <InputRow
                  label="From Number"
                  value={draftSms.twilioFromNumber}
                  onChange={(v) => updateDraftSms({ ...draftSms, twilioFromNumber: v })}
                  mono
                />
                <div className="sm:col-span-2">
                  <InputRow
                    label="Auth Token"
                    type="password"
                    value={draftSms.twilioAuthToken}
                    onChange={(v) => updateDraftSms({ ...draftSms, twilioAuthToken: v })}
                    mono
                  />
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#D2E6F5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs font-medium text-slate-700">
              {testResult ? (
                <span className={testResult.ok ? 'text-emerald-700 flex items-center gap-1' : 'text-rose-700'}>
                  {testResult.ok && <MaterialIcon name="check_circle" className="text-[15px]" />}
                  {testResult.detail}
                </span>
              ) : (
                <span className="font-mono tabular-nums">{draftSite.clientName} · {draftSite.clientPhone}</span>
              )}
            </div>

            <button
              type="button"
              onClick={handleTestClick}
              disabled={sendingTest || !phoneValid}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <MaterialIcon name="send" className="text-[16px]" />
              <span>{sendingTest ? 'Sending...' : 'Send Test SMS'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

interface InputRowProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  step?: string;
  mono?: boolean;
}

function InputRow({ label, value, onChange, type = 'text', step, mono }: InputRowProps) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-800 mb-1">{label}</span>
      <input
        type={type}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-lg border border-[#B6D5EA] bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600 ${
          mono ? 'font-mono tabular-nums' : ''
        }`}
      />
    </label>
  );
}

interface NumericInputRowProps {
  label: string;
  value: number;
  step?: string;
  min?: number;
  max?: number;
  onCommit: (val: number) => void;
}

function NumericInputRow({ label, value, step, min, max, onCommit }: NumericInputRowProps) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft((prev) => {
      const parsed = Number(prev);
      return Number.isFinite(parsed) && parsed === value ? prev : String(value);
    });
  }, [value]);

  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-800 mb-1">{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={draft}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next.trim() !== '' && next.trim() !== '-') {
            const n = Number(next);
            if (Number.isFinite(n)) {
              onCommit(n);
            }
          }
        }}
        onBlur={() => {
          const n = Number(draft);
          if (draft.trim() === '' || !Number.isFinite(n)) {
            setDraft(String(value));
          } else {
            setDraft(String(value));
          }
        }}
        className="w-full rounded-lg border border-[#B6D5EA] bg-white px-3 py-2 text-sm font-medium font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
      />
    </label>
  );
}
