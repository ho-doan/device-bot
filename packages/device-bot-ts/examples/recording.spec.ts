import { open } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

import { expect, test } from '@device-bot/sdk/test';

test('records the device screen and downloads an MP4', async ({ deviceBot, deviceBotOptions }, testInfo) => {
  const { deviceId, chromeUrl } = deviceBotOptions;
  const device = deviceId ? deviceBot.device(deviceId) : await deviceBot.openChrome(chromeUrl);
  const path = testInfo.outputPath('device-video.mp4');

  await test.step('Record and download the video', async () => {
    await device.startScreenRecording();
    try {
      // Give the recorder time to capture frames on an otherwise idle target.
      await delay(2000);
    } finally {
      const { recordingId } = await device.stopScreenRecording();
      await deviceBot.downloadScreenRecording(recordingId, path);
    }
  });

  const file = await open(path);
  try {
    const header = Buffer.alloc(8);
    const { bytesRead } = await file.read(header);
    expect(bytesRead).toBe(header.length);
    expect(header.toString('ascii', 4)).toBe('ftyp');
    expect((await file.stat()).size).toBeGreaterThan(header.readUInt32BE(0));
  } finally {
    await file.close();
  }
  await testInfo.attach('device-video', { path, contentType: 'video/mp4' });
});
