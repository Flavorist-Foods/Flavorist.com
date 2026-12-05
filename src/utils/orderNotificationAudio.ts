import type { OrderRecord } from '../types';

const CHIME_SAMPLE_RATE = 22050;
const CHIME_DURATION_SEC = 0.56;

let cachedChimeDataUri: string | null = null;
let sharedAudioEl: HTMLAudioElement | null = null;
let audioElUnlocked = false;
let audioElUnlocking = false;
let isChimePlaying = false;
let sharedAudioCtx: AudioContext | null = null;

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Generates a self-contained 16-bit mono PCM WAV data URI containing a crisp
 * two-tone order chime (880 Hz -> 1174.66 Hz) so sound works offline, in
 * Android WebView/TWA APKs, and on GitHub Pages without external audio files.
 */
export function buildOrderChimeWavDataUri(): string {
  if (cachedChimeDataUri) return cachedChimeDataUri;

  const numSamples = Math.floor(CHIME_SAMPLE_RATE * CHIME_DURATION_SEC);
  const dataByteLength = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, CHIME_SAMPLE_RATE, true);
  view.setUint32(28, CHIME_SAMPLE_RATE * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  const note1End = 0.22;
  const note2Start = 0.16;
  const note2End = 0.54;

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / CHIME_SAMPLE_RATE;
    let sample = 0;

    if (t <= note1End) {
      const env = Math.min(1, t / 0.015) * Math.max(0, 1 - (t / note1End) * 0.85);
      sample += Math.sin(2 * Math.PI * 880 * t) * 0.45 * env;
    }

    if (t >= note2Start && t <= note2End) {
      const localT = t - note2Start;
      const dur = note2End - note2Start;
      const env = Math.min(1, localT / 0.015) * Math.max(0, 1 - (localT / dur) * 0.9);
      sample += Math.sin(2 * Math.PI * 1174.66 * localT) * 0.5 * env;
    }

    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');

  cachedChimeDataUri = `data:audio/wav;base64,${base64}`;
  return cachedChimeDataUri;
}

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  sharedAudioCtx = new AudioCtx();
  return sharedAudioCtx;
}

function getSharedAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio(buildOrderChimeWavDataUri());
    sharedAudioEl.preload = 'auto';
  }
  return sharedAudioEl;
}

/**
 * Unlocks both HTML5 <audio> and Web Audio API on the admin's first tap/key
 * interaction so subsequent async Firestore order arrivals can play sound even
 * under strict Android Chrome / WebView autoplay policies.
 */
export function unlockOrderAudio(): void {
  if (typeof window === 'undefined') return;

  try {
    const ctx = getSharedAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      // Play a 1-sample silent buffer to unlock iOS/Android WebView audio hardware
      const silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = silentBuffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // Ignore AudioContext unlock errors
  }

  try {
    const audio = getSharedAudioElement();
    if (audio && !audioElUnlocked && !audioElUnlocking && !isChimePlaying) {
      audioElUnlocking = true;
      audio.muted = true;
      audio.volume = 0;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (!isChimePlaying) {
              audio.pause();
              audio.currentTime = 0;
            }
            audio.muted = false;
            audio.volume = 1;
            audioElUnlocked = true;
          })
          .catch(() => {
            audio.muted = false;
            audio.volume = 1;
          })
          .finally(() => {
            audioElUnlocking = false;
          });
      } else {
        audio.muted = false;
        audio.volume = 1;
        audioElUnlocked = true;
        audioElUnlocking = false;
      }
    }
  } catch {
    audioElUnlocking = false;
  }
}

async function playWebAudioChime(): Promise<boolean> {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') return false;

    const now = ctx.currentTime;
    const playNote = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.28, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration);
    };

    playNote(880, 0, 0.2);
    playNote(1174.66, 0.16, 0.34);
    return true;
  } catch {
    return false;
  }
}

export async function playOrderChime(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([250, 120, 250]);
    }
  } catch {
    // Ignore unsupported vibration API
  }

  const audio = getSharedAudioElement();
  if (audio) {
    try {
      isChimePlaying = true;
      audio.muted = false;
      audio.volume = 1;
      audio.currentTime = 0;
      await audio.play();
      audioElUnlocked = true;
      window.setTimeout(() => {
        isChimePlaying = false;
      }, 650);
      return;
    } catch {
      isChimePlaying = false;
      // Fall through to unlocked Web Audio oscillator chime
    }
  }

  await playWebAudioChime();
}

export interface OrderNotificationPayload {
  title: string;
  options: NotificationOptions & {
    renotify?: boolean;
    vibrate?: number[];
  };
}

export function buildOrderNotificationPayload(
  order: Pick<OrderRecord, 'id' | 'customerName' | 'total' | 'itemsSummary'>,
  silent: boolean
): OrderNotificationPayload {
  return {
    title: `New Flavorist Order #FLV-${order.id}`,
    options: {
      body: `${order.customerName} · Rs. ${order.total.toLocaleString()} (${order.itemsSummary})`,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: `flavorist-order-${order.id}`,
      renotify: true,
      silent,
      requireInteraction: true,
      vibrate: silent ? undefined : [300, 150, 300, 150, 300],
      data: { url: '#/admin', orderId: order.id },
    },
  };
}

/**
 * Displays a system/OS order notification via ServiceWorkerRegistration.showNotification
 * first (required on Android Chrome / TWA / APK for background + OS notification sound)
 * and falls back to window.Notification (for WebView bridges or desktop contexts).
 */
export async function showOrderSystemNotification(
  order: Pick<OrderRecord, 'id' | 'customerName' | 'total' | 'itemsSummary'>,
  silent: boolean
): Promise<void> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    window.Notification.permission !== 'granted'
  ) {
    return;
  }

  const { title, options } = buildOrderNotificationPayload(order, silent);

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return;
      }
    } catch {
      // Fall back to window.Notification below
    }
  }

  try {
    new window.Notification(title, options);
  } catch {
    // Ignore notification failure in unsupported environments
  }
}
