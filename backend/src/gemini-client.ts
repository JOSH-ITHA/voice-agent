import { GoogleGenAI, Modality, Session } from '@google/genai';
import { createLogger } from './logger';
import { functionDeclarations, processToolCall } from './tools';

const log = createLogger('gemini-client');

export interface GeminiSessionCallbacks {
  onAudioOutput: (base64Audio: string) => void;
  onTextOutput: (text: string, role: 'AI' | 'USER') => void;
  onToolCall: (toolName: string, args: Record<string, any>) => void;
  onInterrupted: () => void;
  onError: (error: any) => void;
  onTurnComplete: () => void;
}

export class GeminiLiveSession {
  private session: Session | null = null;
  private ai: GoogleGenAI;
  private isActive = false;
  private callbacks: GeminiSessionCallbacks;
  private systemPrompt: string;
  private language: string;
  private voiceName: string;

  constructor(
    apiKey: string,
    systemPrompt: string,
    language: string,
    callbacks: GeminiSessionCallbacks,
    voiceName: string = 'Kore',
  ) {
    this.ai = new GoogleGenAI({ apiKey });
    this.systemPrompt = systemPrompt;
    this.language = language;
    this.callbacks = callbacks;
    this.voiceName = voiceName;
  }

  async connect(): Promise<void> {
    const model = 'gemini-3.1-flash-live-preview';

    const config: any = {
      responseModalities: [Modality.AUDIO],
      systemInstruction: this.systemPrompt,
      tools: [{ functionDeclarations }],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: this.voiceName } },
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: {
        automaticActivityDetection: {
          disabled: false,
          prefixPaddingMs: 20,
          silenceDurationMs: 300,
        },
      },
    };

    log.info({ model, language: this.language }, 'Connecting to Gemini Live API');

    try {
      this.session = await this.ai.live.connect({
        model,
        config,
        callbacks: {
          onopen: () => {
            log.info('Gemini Live session opened');
            this.isActive = true;
          },
          onmessage: (message: any) => {
            this.handleMessage(message);
          },
          onerror: (e: any) => {
            log.error({ error: e?.message || e }, 'Gemini Live session error');
            this.callbacks.onError(e);
          },
          onclose: (e: any) => {
            log.warn({ reason: e?.reason, code: e?.code }, 'Gemini Live session closed');
            this.isActive = false;
          },
        },
      });

      log.info('Gemini Live session connected successfully');
    } catch (err: any) {
      log.error({ error: err?.message, status: err?.status }, 'Failed to connect to Gemini Live API');
      throw err;
    }
  }

  private handleMessage(message: any): void {
    try {
      // Handle tool calls
      if (message.toolCall) {
        for (const fc of message.toolCall.functionCalls || []) {
          log.info({ toolName: fc.name, args: fc.args }, 'Tool call received');
          this.callbacks.onToolCall(fc.name, fc.args || {});

          // Process tool and send response back to Gemini
          const result = processToolCall(fc.name, fc.args || {});
          if (this.session) {
            this.session.sendToolResponse({
              functionResponses: [{
                id: fc.id,
                name: fc.name,
                response: { result },
              }],
            });
          }
        }
        return;
      }

      // Handle server content
      const content = message.serverContent;
      if (!content) return;

      // Handle interruption
      if (content.interrupted) {
        this.callbacks.onInterrupted();
        return;
      }

      // Handle input transcription (user speech)
      if (content.inputTranscription?.text) {
        this.callbacks.onTextOutput(content.inputTranscription.text, 'USER');
      }

      // Handle output transcription (AI speech)
      if (content.outputTranscription?.text) {
        this.callbacks.onTextOutput(content.outputTranscription.text, 'AI');
      }

      // Handle audio output from model turn
      if (content.modelTurn?.parts) {
        for (const part of content.modelTurn.parts) {
          if (part.inlineData?.data) {
            this.callbacks.onAudioOutput(part.inlineData.data);
          }
        }
      }

      // Handle turn complete
      if (content.turnComplete) {
        this.callbacks.onTurnComplete();
      }
    } catch (err) {
      log.error({ error: err }, 'Error handling Gemini message');
    }
  }

  /**
   * Send initial text to make Gemini start talking immediately.
   */
  sendInitialGreeting(): void {
    if (!this.session || !this.isActive) return;
    try {
      this.session.sendRealtimeInput({
        text: 'The caller just picked up. Greet them briefly and introduce yourself.',
      });
      log.info('Sent greeting trigger to Gemini');
    } catch (err) {
      log.error({ error: err }, 'Failed to send greeting');
    }
  }

  /**
   * Send audio to Gemini. Expects raw 16-bit PCM, base64 encoded.
   */
  sendAudio(base64Pcm: string): void {
    if (!this.session || !this.isActive) return;
    this.session.sendRealtimeInput({
      audio: {
        data: base64Pcm,
        mimeType: 'audio/pcm;rate=8000',
      },
    });
  }

  async close(): Promise<void> {
    if (!this.isActive) return;
    this.isActive = false;
    try {
      this.session?.close();
    } catch (err) {
      log.error({ error: err }, 'Error closing Gemini session');
    }
    this.session = null;
  }

  get active(): boolean {
    return this.isActive;
  }
}
