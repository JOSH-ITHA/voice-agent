import 'dotenv/config';
import Fastify from 'fastify';
import fastifyFormBody from '@fastify/formbody';
import fastifyWs from '@fastify/websocket';
import fastifyCors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import { randomUUID } from 'node:crypto';
import axios from 'axios';
import { loadConfig } from './config';
import { createLogger } from './logger';
import { CallSession, LANGUAGE_NAMES } from './types';
import { buildSystemPrompt } from './prompt';
import { END_CALL_TOOL_NAME, SAVE_CALLER_NAME_TOOL_NAME, TRANSFER_CALL_TOOL_NAME } from './tools';
import { GeminiLiveSession } from './gemini-client';
import { vobizToGemini, geminiToVobiz } from './audio-utils';

const config = loadConfig();
const log = createLogger('server');

// ── In-memory session storage ──
const liveSessions = new Map<string, CallSession>();
let activeCallCount = 0;

// ── Vobiz helpers ──
async function hangupVobizCall(callUuid: string): Promise<boolean> {
  if (!callUuid) return false;
  try {
    await axios.delete(
      `https://api.vobiz.ai/api/v1/Account/${config.vobizAuthId}/Call/${callUuid}/`,
      { headers: { 'X-Auth-ID': config.vobizAuthId, 'X-Auth-Token': config.vobizAuthToken }, timeout: 10000 }
    );
    return true;
  } catch (error: any) {
    if (error.response?.status === 404) return true;
    log.error({ callUuid, error: error.message }, 'Hangup failed');
    return false;
  }
}

async function transferVobizCall(callUuid: string, transferTo: string): Promise<boolean> {
  if (!callUuid) return false;
  try {
    await axios.post(
      `https://api.vobiz.ai/api/v1/Account/${config.vobizAuthId}/Call/${callUuid}/`,
      {
        legs: 'aleg',
        aleg_url: `${config.publicUrl}/transfer-xml?to=${encodeURIComponent(transferTo)}`,
        aleg_method: 'POST',
      },
      { headers: { 'X-Auth-ID': config.vobizAuthId, 'X-Auth-Token': config.vobizAuthToken }, timeout: 10000 }
    );
    return true;
  } catch (error: any) {
    log.error({ callUuid, error: error.message }, 'Transfer failed');
    return false;
  }
}

// ── Start call via Vobiz ──
async function startCall(phoneNumber: string, language: string = 'en') {
  if (activeCallCount >= config.maxConcurrentCalls) {
    return { error: 'Server at capacity', status: 429 };
  }

  const cleanNumber = phoneNumber.replace(/[\s\-\(\)]/g, '');
  if (!cleanNumber || cleanNumber.length < 10) {
    return { error: 'Invalid phone number', status: 400 };
  }
  if (!LANGUAGE_NAMES[language]) {
    return { error: `Unsupported language: ${language}`, status: 400 };
  }

  const callId = randomUUID();
  const session: CallSession = {
    callId,
    phoneNumber: cleanNumber,
    language,
    callerName: '',
    transcript: [],
    callStatus: 'initiated',
    systemPrompt: buildSystemPrompt(language),
    createdAt: new Date().toISOString(),
  };
  liveSessions.set(callId, session);

  const answerUrl = `${config.publicUrl}/answer?callId=${callId}`;

  try {
    const resp = await axios.post(
      `https://api.vobiz.ai/api/v1/Account/${config.vobizAuthId}/Call/`,
      {
        from: config.vobizFromNumber,
        to: cleanNumber,
        answer_url: answerUrl,
        answer_method: 'POST',
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'X-Auth-ID': config.vobizAuthId,
          'X-Auth-Token': config.vobizAuthToken,
        },
      }
    );

    session.vobizCallUuid = resp.data?.request_uuid || resp.data?.call_uuid;
    log.info({ callId, to: cleanNumber, language }, 'Call initiated via Vobiz');
    return { callId, language };
  } catch (error: any) {
    session.callStatus = 'failed';
    const errMsg = error.response?.data ? JSON.stringify(error.response.data) : error.message;
    log.error({ callId, error: errMsg }, 'Vobiz call failed');
    return { error: errMsg, status: 500 };
  }
}

// ── Fastify server setup ──
const fastify = Fastify({ logger: { level: config.logLevel }, trustProxy: true });
fastify.register(fastifyFormBody);
fastify.register(fastifyWs);
fastify.register(fastifyCors, { origin: true, methods: ['GET', 'POST', 'DELETE', 'OPTIONS'] });
fastify.register(fastifyRateLimit, {
  max: config.rateLimitMax,
  timeWindow: config.rateLimitWindowMs,
  keyGenerator: (r) => r.ip,
});

// ── Routes ──
fastify.get('/health', async (_, reply) => {
  reply.send({ status: 'healthy', engine: 'gemini-live', activeCalls: activeCallCount });
});

fastify.get('/', async (_, reply) => {
  reply.send({ message: 'Voice Agent Demo API is running!', engine: 'gemini-flash-live' });
});

// Main endpoint: initiate a call
fastify.post('/api/call', async (request, reply) => {
  const body = request.body as any;
  if (!body?.phone_number) {
    return reply.status(400).send({ status: 'error', message: 'phone_number is required' });
  }

  const result = await startCall(body.phone_number, body?.language || 'en');
  if ('error' in result) {
    return reply.status((result as any).status).send({ status: 'error', message: (result as any).error });
  }

  return reply.send({
    status: 'success',
    call_id: (result as any).callId,
    language: (result as any).language,
    language_name: LANGUAGE_NAMES[(result as any).language] || 'English',
  });
});

// Get session details
fastify.get('/api/session/:callId', async (request, reply) => {
  const { callId } = request.params as { callId: string };
  const session = liveSessions.get(callId);
  if (!session) return reply.status(404).send({ status: 'error', message: 'Session not found' });

  const durationSeconds = session.callStartTime && session.callEndTime
    ? Math.round((session.callEndTime.getTime() - session.callStartTime.getTime()) / 1000)
    : session.callStartTime ? Math.round((Date.now() - session.callStartTime.getTime()) / 1000) : 0;

  return reply.send({
    call_id: session.callId,
    phone_number: session.phoneNumber,
    language: session.language,
    caller_name: session.callerName,
    call_status: session.callStatus,
    duration_seconds: durationSeconds,
    transcript: session.transcript,
    created_at: session.createdAt,
  });
});

// List all sessions
fastify.get('/api/sessions', async (_, reply) => {
  const sessions = Array.from(liveSessions.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(s => ({
      call_id: s.callId,
      phone_number: s.phoneNumber,
      language: s.language,
      caller_name: s.callerName,
      call_status: s.callStatus,
      created_at: s.createdAt,
    }));
  reply.send({ sessions });
});

// Languages
fastify.get('/api/languages', async (_, reply) => {
  reply.send({
    languages: Object.entries(LANGUAGE_NAMES).map(([code, name]) => ({ code, name })),
  });
});

// ── Vobiz answer URL — returns XML to connect WebSocket stream ──
fastify.all('/answer', async (request, reply) => {
  const callId = (request.query as any).callId;
  const wsHost = config.publicUrl.replace('https://', '').replace('http://', '');

  reply.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Stream bidirectional="true" contentType="audio/x-mulaw;rate=8000" keepCallAlive="true">
        wss://${wsHost}/media-stream?callId=${callId}
    </Stream>
</Response>`);
});

// Transfer XML endpoint
fastify.all('/transfer-xml', async (request, reply) => {
  const to = (request.query as any).to || config.transferToNumber;
  reply.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Dial callerId="${config.vobizFromNumber}">
        <Number>${to}</Number>
    </Dial>
</Response>`);
});

// ── WebSocket media-stream handler ──
fastify.register(async (fastify) => {
  fastify.get('/media-stream', { websocket: true }, (connection, req) => {
    const wsLog = createLogger('websocket');
    activeCallCount++;

    const queryCallId = new URL(req.url, 'http://localhost').searchParams.get('callId');
    let streamId = '';
    let callSession: CallSession | undefined;
    let geminiSession: GeminiLiveSession | null = null;
    let isHangingUp = false;
    let callTimer: NodeJS.Timeout | null = null;
    let currentInputText = '';
    let currentOutputText = '';

    function flushTranscript() {
      if (!callSession) return;
      if (currentInputText.trim()) {
        callSession.transcript.push({ speaker: 'USER', text: currentInputText.trim(), timestamp: new Date().toISOString() });
        currentInputText = '';
      }
      if (currentOutputText.trim()) {
        callSession.transcript.push({ speaker: 'AI', text: currentOutputText.trim(), timestamp: new Date().toISOString() });
        currentOutputText = '';
      }
    }

    async function doHangup() {
      if (isHangingUp) return;
      isHangingUp = true;
      flushTranscript();
      setTimeout(async () => {
        try { if (callSession?.vobizCallUuid) await hangupVobizCall(callSession.vobizCallUuid); } catch (_) {}
        try { geminiSession?.close(); } catch (_) {}
        try { connection.close(); } catch (_) {}
      }, 8000);
    }

    connection.on('message', async (message: any) => {
      try {
        const data = JSON.parse(message);

        switch (data.event) {
          case 'start': {
            streamId = data.start?.streamId || '';
            if (queryCallId) callSession = liveSessions.get(queryCallId);

            if (callSession) {
              callSession.callStartTime = new Date();
              callSession.callStatus = 'connected';
            }

            const systemPrompt = callSession?.systemPrompt || 'You are a friendly AI assistant.';
            const language = callSession?.language || 'en';

            // Connect to Gemini Live
            geminiSession = new GeminiLiveSession(config.geminiApiKey, systemPrompt, language, {
              onAudioOutput: (base64Audio: string) => {
                try {
                  connection.send(JSON.stringify({
                    event: 'playAudio',
                    media: { contentType: 'audio/x-mulaw', sampleRate: 8000, payload: geminiToVobiz(base64Audio) },
                  }));
                } catch (_) {}
              },
              onTextOutput: (text, role) => {
                if (role === 'USER') currentInputText += text;
                else currentOutputText += text;
              },
              onToolCall: (toolName, args) => {
                wsLog.info({ toolName, callId: queryCallId }, 'Tool call');
                if (toolName === SAVE_CALLER_NAME_TOOL_NAME) {
                  const name = args.callerName?.trim();
                  if (name && callSession) callSession.callerName = name;
                }
                if (toolName === END_CALL_TOOL_NAME) doHangup();
                if (toolName === TRANSFER_CALL_TOOL_NAME) {
                  setTimeout(async () => {
                    try { geminiSession?.close(); } catch (_) {}
                    if (callSession?.vobizCallUuid) {
                      await transferVobizCall(callSession.vobizCallUuid, config.transferToNumber);
                    }
                  }, 3000);
                }
              },
              onInterrupted: () => {
                if (streamId) connection.send(JSON.stringify({ event: 'clearAudio', streamId }));
              },
              onError: (err) => wsLog.error({ error: err }, 'Gemini error'),
              onTurnComplete: () => flushTranscript(),
            });

            await geminiSession.connect();
            geminiSession.sendInitialGreeting();
            wsLog.info({ callId: queryCallId, language }, 'Gemini connected, greeting sent');

            // Hold audio for 3 seconds so Gemini can finish its greeting
            let holdAudio = true;
            setTimeout(() => { holdAudio = false; }, 3000);
            (geminiSession as any)._holdAudio = () => holdAudio;

            callTimer = setTimeout(() => doHangup(), config.demoCallMaxSeconds * 1000);
            break;
          }

          case 'media': {
            if (!geminiSession?.active || !streamId) break;
            if ((geminiSession as any)._holdAudio?.()) break;
            try { geminiSession.sendAudio(vobizToGemini(data.media.payload)); } catch (_) {}
            break;
          }
        }
      } catch (error) {
        wsLog.error({ error }, 'WebSocket message error');
        connection.close();
      }
    });

    connection.on('close', async () => {
      activeCallCount = Math.max(0, activeCallCount - 1);
      if (callTimer) clearTimeout(callTimer);
      flushTranscript();
      if (callSession) {
        callSession.callEndTime = new Date();
        callSession.callStatus = callSession.callStartTime ? 'completed' : 'not_connected';
      }
      try { geminiSession?.close(); } catch (_) {}
    });
  });
});

// ── Graceful shutdown ──
let isShuttingDown = false;
async function gracefulShutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  log.info({ signal }, 'Shutting down');
  try { await fastify.close(); } catch (_) {}
  process.exit(0);
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('uncaughtException', (e) => { log.fatal({ error: e.message }, 'Uncaught exception'); process.exit(1); });

// ── Start ──
fastify.listen({ port: config.port, host: config.host }, (err) => {
  if (err) { log.fatal({ error: err }, 'Failed to start'); process.exit(1); }
  log.info({ port: config.port, publicUrl: config.publicUrl, engine: 'Gemini Flash Live' }, 'Voice Agent Demo API started');
});
