import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildOrderChimeWavDataUri,
  buildOrderNotificationPayload,
  showOrderSystemNotification,
} from './orderNotificationAudio';

test('buildOrderChimeWavDataUri produces a valid 16-bit PCM WAV data URI with audible chime samples', () => {
  const uri = buildOrderChimeWavDataUri();
  assert.ok(uri.startsWith('data:audio/wav;base64,'));

  const buf = Buffer.from(uri.slice('data:audio/wav;base64,'.length), 'base64');
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WAVE');
  assert.equal(buf.toString('ascii', 12, 16), 'fmt ');
  assert.equal(buf.toString('ascii', 36, 40), 'data');
  assert.equal(buf.readUInt16LE(20), 1); // PCM format
  assert.equal(buf.readUInt16LE(22), 1); // mono
  assert.equal(buf.readUInt32LE(24), 22050); // sample rate
  assert.equal(buf.readUInt16LE(34), 16); // bits per sample

  let maxAbsSample = 0;
  for (let offset = 44; offset + 1 < buf.length; offset += 2) {
    const val = Math.abs(buf.readInt16LE(offset));
    if (val > maxAbsSample) maxAbsSample = val;
  }
  assert.ok(maxAbsSample > 5000, `Expected audible PCM chime amplitude, got ${maxAbsSample}`);
});

test('buildOrderNotificationPayload configures non-silent Android sound, renotify, vibrate, and relative icons', () => {
  const unmuted = buildOrderNotificationPayload(
    {
      id: '9021',
      customerName: 'Ayesha Khan',
      total: 1450,
      itemsSummary: '1x Chicken Tikka (Large)',
    },
    false
  );

  assert.equal(unmuted.title, 'New Flavorist Order #FLV-9021');
  assert.equal(unmuted.options.silent, false);
  assert.equal(unmuted.options.renotify, true);
  assert.equal(unmuted.options.requireInteraction, true);
  assert.equal(unmuted.options.tag, 'flavorist-order-9021');
  assert.equal(unmuted.options.icon, 'icons/icon-192.png');
  assert.equal(unmuted.options.badge, 'icons/icon-192.png');
  assert.deepEqual(unmuted.options.vibrate, [300, 150, 300, 150, 300]);

  const muted = buildOrderNotificationPayload(
    {
      id: '9022',
      customerName: 'Bilal',
      total: 370,
      itemsSummary: '1x Zinger Burger',
    },
    true
  );
  assert.equal(muted.options.silent, true);
  assert.equal(muted.options.vibrate, undefined);
});

test('showOrderSystemNotification uses ServiceWorker showNotification first and falls back to window.Notification', async () => {
  const origWindow = globalThis.window;
  const origNavigator = globalThis.navigator;

  const order = {
    id: '4242',
    customerName: 'Sara',
    total: 850,
    itemsSummary: '2x Chicken Shawarma',
  };

  try {
    let swCalls: Array<{ title: string; options: unknown }> = [];
    let winCalls: Array<{ title: string; options: unknown }> = [];

    class MockNotification {
      static permission = 'granted';
      constructor(title: string, options?: NotificationOptions) {
        winCalls.push({ title, options });
      }
    }

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { Notification: MockNotification },
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        serviceWorker: {
          getRegistration: async () => ({
            showNotification: async (title: string, options: NotificationOptions) => {
              swCalls.push({ title, options });
            },
          }),
        },
      },
    });

    await showOrderSystemNotification(order, false);
    assert.equal(swCalls.length, 1);
    assert.equal(winCalls.length, 0);
    assert.equal((swCalls[0].options as { silent?: boolean }).silent, false);

    // Fallback when ServiceWorker showNotification throws (e.g. WebView shell)
    swCalls = [];
    winCalls = [];
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        serviceWorker: {
          getRegistration: async () => ({
            showNotification: async () => {
              throw new Error('SW unsupported');
            },
          }),
        },
      },
    });

    await showOrderSystemNotification(order, false);
    assert.equal(winCalls.length, 1);
    assert.equal(winCalls[0].title, 'New Flavorist Order #FLV-4242');
  } finally {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: origNavigator });
  }
});

test('service-worker.js configures non-silent push notifications and notificationclick handling', () => {
  const swSource = fs.readFileSync(path.join(process.cwd(), 'service-worker.js'), 'utf8');
  assert.match(swSource, /addEventListener\('push'/);
  assert.match(swSource, /silent:\s*false/);
  assert.match(swSource, /renotify:\s*true/);
  assert.match(swSource, /addEventListener\('notificationclick'/);
});
