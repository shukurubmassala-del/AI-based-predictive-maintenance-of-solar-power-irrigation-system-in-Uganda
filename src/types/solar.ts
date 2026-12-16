export type SystemStatus = 'normal' | 'warning' | 'fault';

export type FaultType =
  | 'normal'
  | 'soiling'
  | 'string'
  | 'inverter'
  | 'dry_run'
  | 'sensor';

export type DetectionKind = 'none' | 'detected' | 'anticipated';

export type SimulationScenario =
  | 'normal'
  | 'soiling'
  | 'string'
  | 'inverter'
  | 'dry_run'
  | 'sensor';

export type SmsProviderMode = 'demo' | 'africastalking' | 'twilio';

export type SmsLanguage = 'en' | 'lg' | 'sw';

export interface SiteSettings {
  siteName: string;
  latitude: number;
  longitude: number;
  arrayKwPeak: number;
  batteryKwh: number;
  batteryVoltage: number;
  pumpPowerKw: number;
  irrigatedAreaHa: number;
  cropFactorKc: number;
  clientName: string;
  clientPhone: string;
}

export interface SmsProviderSettings {
  mode: SmsProviderMode;
  smsLanguage: SmsLanguage;
  atUsername: string;
  atApiKey: string;
  atSenderId: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioFromNumber: string;
}

export interface SensorReading {
  id: string;
  timestamp: string; // ISO string or YYYY-MM-DDTHH:mm
  pvPowerW: number;
  panelTempC: number;
  pumpPowerW: number;
  flowLpm: number;
  motorTempC: number;
  vibrationMmS: number;
  boreholeLevelM: number;
  tankLevelPct: number;
  batterySocPct: number;
  irradianceOverrideWm2?: number;
}

export interface NasaHourlyPoint {
  key: string;
  date: string;
  hour: number;
  hourLabel: string;
  timestampIso: string;
  irradianceWm2: number;
  tempC: number;
  humidityPct: number;
  windSpeedMs: number;
  isValid: boolean;
}

export interface WaporDailyPoint {
  date: string;
  et0MmDay: number;
  source: 'wapor-api' | 'wapor-csv' | 'manual';
  code?: string;
}

export interface EvaluatedReading extends SensorReading {
  timeLabel: string;
  irradianceWm2: number;
  ambientTempC: number;
  expectedPvW: number;
  pvDeficitPct: number | null;
  rolling1hDeficitPct: number | null;
  deficitChange24hPct: number | null;
  riskScore: number;
  status: SystemStatus;
  faultType: FaultType;
  faultLabel: string;
  detectionKind: DetectionKind;
  faultReason: string;
}

export type SmsDeliveryStatus = 'LOGGED' | 'SENT' | 'MERGED' | 'FAILED';

export interface AlertLogEntry {
  id: string;
  timestamp: string;
  timeLabel: string;
  faultType: FaultType;
  faultLabel: string;
  detectionKind: DetectionKind;
  riskScore: number;
  smsText: string;
  recipient: string;
  status: SmsDeliveryStatus;
  detail: string;
}

export interface DailyWaterComparison {
  date: string;
  shortDate: string;
  waterPumpedLiters: number;
  cropWaterNeedLiters: number;
  et0MmDay: number;
  etSource: 'wapor-api' | 'wapor-csv' | 'manual';
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteName: 'Wakiso North Irrigation',
  latitude: 0.5,
  longitude: 32.54,
  arrayKwPeak: 5.0,
  batteryKwh: 10.0,
  batteryVoltage: 48,
  pumpPowerKw: 1.8,
  irrigatedAreaHa: 0.35,
  cropFactorKc: 1.0,
  clientName: 'Samuel Kato',
  clientPhone: '+256772123456',
};

export const DEFAULT_SMS_SETTINGS: SmsProviderSettings = {
  mode: 'demo',
  smsLanguage: 'en',
  atUsername: '',
  atApiKey: '',
  atSenderId: '',
  twilioAccountSid: '',
  twilioAuthToken: '',
  twilioFromNumber: '',
};
