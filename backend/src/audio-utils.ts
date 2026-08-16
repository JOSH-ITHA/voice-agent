/**
 * Audio conversion utilities for bridging Vobiz (8kHz mu-law) and Gemini Live API (24kHz PCM).
 *
 * Vobiz sends/receives: 8kHz mu-law encoded audio
 * Gemini expects input:  PCM (Gemini resamples internally)
 * Gemini outputs:        24kHz 16-bit PCM (little-endian)
 */

import { mulaw } from 'alawmulaw';

/**
 * Convert Vobiz mu-law 8kHz audio to PCM for Gemini input.
 * Sends 8kHz PCM directly — Gemini resamples internally.
 */
export function vobizToGemini(mulawBase64: string): string {
  const mulawBytes = Buffer.from(mulawBase64, 'base64');
  const pcm8k = mulaw.decode(mulawBytes);

  const buffer = Buffer.alloc(pcm8k.length * 2);
  for (let i = 0; i < pcm8k.length; i++) {
    buffer.writeInt16LE(pcm8k[i], i * 2);
  }
  return buffer.toString('base64');
}

/**
 * Convert Gemini 24kHz PCM output to Vobiz 8kHz mu-law.
 */
export function geminiToVobiz(pcm24kBase64: string): string {
  const buffer = Buffer.from(pcm24kBase64, 'base64');
  const pcm24k = new Int16Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 2);

  // Downsample from 24kHz to 8kHz
  const pcm8k = downsample(pcm24k, 24000, 8000);

  // Encode to mu-law
  const mulawSamples = mulaw.encode(pcm8k);
  return Buffer.from(mulawSamples).toString('base64');
}

/**
 * Downsample PCM audio by picking nearest samples.
 */
function downsample(samples: Int16Array, fromRate: number, toRate: number): Int16Array {
  const ratio = fromRate / toRate;
  const outputLength = Math.floor(samples.length / ratio);
  const output = new Int16Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = Math.min(Math.floor(i * ratio), samples.length - 1);
    output[i] = samples[srcIndex];
  }

  return output;
}
