import { defineConfig, type DeviceBotTestOptions } from '@device-bot/sdk/test';

const webUrl = process.env.ORBIT_WEB_URL;
const deviceId = process.env.DEVICE_BOT_DEVICE_ID;
const chromeUrl = webUrl ? new URL('#/login', webUrl).href : undefined;

export default defineConfig<DeviceBotTestOptions>({
  testDir: '.',
  testMatch: 'orbit.spec.ts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  projects: [
    ...(deviceId ? [{ name: 'android', use: { deviceBotOptions: { deviceId, source: 'native' as const } } }] : []),
    ...(chromeUrl ? [{ name: 'web', use: { deviceBotOptions: { chromeUrl, source: 'native' as const } } }] : []),
  ],
});
