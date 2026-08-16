export interface AppConfig {
  port: number;
  host: string;
  publicUrl: string;
  nodeEnv: string;
  logLevel: string;

  rateLimitMax: number;
  rateLimitWindowMs: number;

  geminiApiKey: string;

  vobizAuthId: string;
  vobizAuthToken: string;
  vobizFromNumber: string;

  maxConcurrentCalls: number;
  demoCallMaxSeconds: number;
  transferToNumber: string;
}

function requiredEnv(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env: ${key}`);
  return val;
}

export function loadConfig(): AppConfig {
  return {
    port: parseInt(process.env.PORT || '3001', 10),
    host: process.env.HOST || '0.0.0.0',
    publicUrl: requiredEnv('PUBLIC_URL'),
    nodeEnv: process.env.NODE_ENV || 'development',
    logLevel: process.env.LOG_LEVEL || 'info',

    rateLimitMax: parseInt(process.env.RATE_LIMIT_MAX || '100', 10),
    rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10),

    geminiApiKey: requiredEnv('GEMINI_API_KEY'),

    vobizAuthId: requiredEnv('VOBIZ_AUTH_ID'),
    vobizAuthToken: requiredEnv('VOBIZ_AUTH_TOKEN'),
    vobizFromNumber: requiredEnv('VOBIZ_FROM_NUMBER'),

    maxConcurrentCalls: parseInt(process.env.MAX_CONCURRENT_CALLS || '50', 10),
    demoCallMaxSeconds: parseInt(process.env.DEMO_CALL_MAX_SECONDS || '300', 10),
    transferToNumber: process.env.TRANSFER_TO_NUMBER || '+917842348377',
  };
}
