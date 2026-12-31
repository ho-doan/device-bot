import { defineConfig, type DeviceBotTestOptions } from '@device-bot/sdk/test';

const webUrl = process.env.ORBIT_WEB_URL;
const deviceId = process.env.DEVICE_BOT_DEVICE_ID;
const simulatorId = process.env.ORBIT_IOS_SIMULATOR_ID;
const macPid = process.env.ORBIT_MACOS_PID;
const windowsAppPath = process.env.ORBIT_WINDOWS_APP_PATH;
const chromeUrl = webUrl ? new URL('#/login', webUrl).href : undefined;
const requestedVideo = process.env.ORBIT_VIDEO ?? 'off';
if (requestedVideo !== 'off' && requestedVideo !== 'on' && requestedVideo !== 'retain-on-failure') {
  throw new Error('ORBIT_VIDEO must be off, on, or retain-on-failure');
}
const video: DeviceBotTestOptions['deviceBotOptions']['video'] = requestedVideo;

export default defineConfig<DeviceBotTestOptions>({
  testDir: '.',
  testMatch: 'orbit.spec.ts',
  timeout: 160_000,
  expect: { timeout: 15_000 },
  workers: 1,
  projects: [
    ...(deviceId ? [{ name: 'android', use: { deviceBotOptions: { deviceId, source: 'native' as const, video } } }] : []),
    ...(simulatorId ? [{
      name: 'ios-sim',
      timeout: 240_000,
      expect: { timeout: 40_000 },
      use: { deviceBotOptions: { deviceId: simulatorId, source: 'native' as const, actionTimeout: 30_000, video } },
    }] : []),
    ...(macPid ? [{
      name: 'macos',
      use: { deviceBotOptions: { deviceId: 'macos-host', source: 'flutter' as const, video } },
    }] : []),
    ...(windowsAppPath ? [{
      name: 'windows',
      use: { deviceBotOptions: { deviceId: 'windows-host', source: 'flutter' as const, video } },
    }] : []),
    ...(chromeUrl ? [{ name: 'web', use: { deviceBotOptions: { chromeUrl, source: 'native' as const, video } } }] : []),
  ],
});
