import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectBrowserPlatform,
  isDevOrPreviewFrame,
  isRunningStandalone,
  shouldEnforceInstallGate,
} from './pwaInstall';

test('isRunningStandalone recognizes display-mode standalone, fullscreen, iOS standalone, and android-app referrer', () => {
  assert.equal(
    isRunningStandalone({
      matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
    }),
    true
  );
  assert.equal(
    isRunningStandalone({
      matchMedia: (q) => ({ matches: q === '(display-mode: fullscreen)' }),
    }),
    true
  );
  assert.equal(isRunningStandalone({ navigatorStandalone: true }), true);
  assert.equal(
    isRunningStandalone({ referrer: 'android-app://com.terracast.twa/' }),
    true
  );
  assert.equal(
    isRunningStandalone({
      matchMedia: () => ({ matches: false }),
      navigatorStandalone: false,
      referrer: 'https://example.github.io/terracast/',
    }),
    false
  );
});

test('isDevOrPreviewFrame allows iframes, localhost, 127.0.0.1, and ?dev=1 while blocking deployed web tabs', () => {
  assert.equal(isDevOrPreviewFrame({ isIframe: true, hostname: 'foo.github.io', search: '' }), true);
  assert.equal(isDevOrPreviewFrame({ isIframe: false, hostname: 'localhost', search: '' }), true);
  assert.equal(isDevOrPreviewFrame({ isIframe: false, hostname: '127.0.0.1', search: '' }), true);
  assert.equal(
    isDevOrPreviewFrame({ isIframe: false, hostname: 'example.github.io', search: '?dev=1' }),
    true
  );
  assert.equal(
    isDevOrPreviewFrame({ isIframe: false, hostname: 'example.github.io', search: '' }),
    false
  );
});

test('detectBrowserPlatform classifies Samsung Internet, iOS Safari, Android Chrome, and Desktop Chromium', () => {
  assert.equal(
    detectBrowserPlatform(
      'Mozilla/5.0 (Linux; Android 14; SM-S918U) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'
    ),
    'samsung_internet'
  );
  assert.equal(
    detectBrowserPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    ),
    'ios_safari'
  );
  assert.equal(
    detectBrowserPlatform(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'
    ),
    'android_chrome'
  );
  assert.equal(
    detectBrowserPlatform(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    ),
    'desktop_chromium'
  );
  assert.equal(
    detectBrowserPlatform('Mozilla/5.0 (X11; Linux x86_64; rv:124.0) Gecko/20100101 Firefox/124.0'),
    'other'
  );
});

test('shouldEnforceInstallGate only blocks when neither standalone nor dev/preview frame', () => {
  assert.equal(shouldEnforceInstallGate(false, false), true);
  assert.equal(shouldEnforceInstallGate(true, false), false);
  assert.equal(shouldEnforceInstallGate(false, true), false);
  assert.equal(shouldEnforceInstallGate(true, true), false);
});
