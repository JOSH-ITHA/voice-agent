export type SupportedLanguage =
  | 'en' | 'hi' | 'bn' | 'ta' | 'te' | 'mr' | 'gu' | 'kn' | 'ml' | 'pa'
  | 'es' | 'fr' | 'de' | 'ja' | 'ko' | 'zh' | 'ar' | 'pt' | 'ru' | 'it';

export const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', hi: 'Hindi', bn: 'Bengali', ta: 'Tamil', te: 'Telugu',
  mr: 'Marathi', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', pa: 'Punjabi',
  es: 'Spanish', fr: 'French', de: 'German', ja: 'Japanese', ko: 'Korean',
  zh: 'Chinese', ar: 'Arabic', pt: 'Portuguese', ru: 'Russian', it: 'Italian',
};

export interface TranscriptEntry {
  speaker: 'AI' | 'USER';
  text: string;
  timestamp: string;
}

export type CallStatus = 'initiated' | 'ringing' | 'connected' | 'completed' | 'failed' | 'not_connected';

export interface CallSession {
  callId: string;
  phoneNumber: string;
  language: string;
  callerName: string;
  transcript: TranscriptEntry[];
  callStatus: CallStatus;
  callStartTime?: Date;
  callEndTime?: Date;
  vobizCallUuid?: string;
  systemPrompt: string;
  createdAt: string;
}
