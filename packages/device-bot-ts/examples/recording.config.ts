import { defineConfig, type DeviceBotTestOptions } from '@device-bot/sdk/test';

const targets: Record<string, { deviceId?: string; idVariable?: string; chromeUrl?: string }> = {
  android: { idVariable: 'DEVICE_BOT_DEVICE_ID' },
  'ios-sim': { idVariable: 'ORBIT_IOS_SIMULATOR_ID' },
  'ios-real': { idVariable: 'DEVICE_BOT_IOS_DEVICE' },
  macos: { deviceId: 'macos-host' },
  windows: { deviceId: 'windows-host' },
  chrome: { chromeUrl: process.env.ORBIT_WEB_URL },
};

const requested = new Set((process.env.DEVICE_BOT_RECORDING_TARGETS ?? 'chrome').split(',').map(name => name.trim()));

export default defineConfig<DeviceBotTestOptions>({
  testDir: '.',
  testMatch: 'recording.spec.ts',
  timeout: 120_000,
  workers: 1,
  projects: Array.from(requested, name => {
    if (!Object.hasOwn(targets, name)) {
      throw new Error(`Set DEVICE_BOT_RECORDING_TARGETS to one or more of: ${Object.keys(targets).join(', ')}`);
    }
    const target = targets[name];
    let deviceId = target.deviceId;
    if (target.idVariable) {
      deviceId = process.env[target.idVariable]?.trim();
      if (!deviceId) throw new Error(`Set ${target.idVariable} for the ${name} recording target`);
    }
    return { name, use: { deviceBotOptions: { deviceId, chromeUrl: target.chromeUrl } } };
  }),
});
