import { readFile } from 'node:fs/promises';

import { expect, test } from '@device-bot/sdk/test';

// The mock uses Node's test fixture server from sdk.test.mjs.
import { element, serveMcp, structured, token } from './mcp-fixture.mjs';

const videoBytes = Buffer.from('test video bytes');

const integration = test.extend<{ server: Awaited<ReturnType<typeof serveMcp>> }>({
  server: async ({}, use) => {
    let submitted = false;
    let typed = '';
    let workspaceReads = 0;
    let progressReads = 0;
    const server = await serveMcp((name, args) => {
      if (name === 'mobile_type_keys') {
        typed = args.text;
      } else if (name === 'mobile_click_on_screen_at_coordinates' && args.x === 60) {
        submitted = true;
      } else if (name === 'mobile_stop_screen_recording') {
        return structured({ recordingId: 'test-video' });
      } else if (name === 'mobile_read_screen_recording_chunk') {
        return structured({ offset: 0, size: videoBytes.length, data: videoBytes.toString('base64') });
      } else if (name === 'mobile_list_elements_on_screen') {
        const entries = [
          element('email-field', { elementType: 'textField', focused: true, value: typed }),
          element('sign-in-button', { enabled: !submitted, bounds: { left: 50, top: 0, right: 70, bottom: 20 } }),
          element('remember-email', { elementType: 'checkBox', checked: submitted }),
        ];
        if (submitted && ++workspaceReads >= 2) {
          entries.push(element('workspace-heading', { text: 'A fresh start, Alex.' }));
        }
        if (submitted && ++progressReads < 5) entries.push(element('sign-in-progress', { text: 'Please wait' }));
        return structured({ elements: entries.filter(entry =>
          (!args.filter || entry.resourceId === args.filter || entry.text.includes(args.filter)) &&
          (!args.elementType || entry.elementType === args.elementType),
        ) });
      }
    });
    try {
      await use(server);
      expect(server.sessions.size).toBe(0);
    } finally {
      await server.close();
    }
  },
  deviceBotOptions: async ({ server }, use) => {
    await use({ url: server.url, token, deviceId: 'emulator-test' });
  },
});

integration('signs in to the demo workspace through the test fixture', async ({ device }) => {
  const input = device.locator({ testId: 'email-field', role: 'textbox' });
  const submit = device.getByTestId('sign-in-button');
  const remember = device.getByTestId('remember-email');
  const workspace = device.getByTestId('workspace-heading');
  await expect(workspace).toHaveCount(0);
  await expect(workspace).toBeHidden();
  await expect(submit).toBeEnabled();
  await expect(remember).not.toBeChecked();
  await integration.step('Sign in', async () => {
    await input.fill('alex@orbit.demo', { verify: true });
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('alex@orbit.demo');
    await submit.click();
  });
  await expect(submit).toBeDisabled();
  await expect(remember).toBeChecked();
  await expect(workspace).toHaveText('A fresh start, Alex.');
  await expect(workspace).toBeVisible();
  await expect(device.getByTestId('sign-in-progress')).not.toBeVisible();
});

integration('requires an observed state for positive and negated assertions', async ({ device }) => {
  const button = device.getByTestId('sign-in-button');
  const missing = device.getByTestId('missing');
  await expect(expect(button).not.toBeChecked({ timeout: 100 })).rejects.toThrow('not to be checked');
  await expect(expect(button).toBeFocused({ timeout: 100 })).rejects.toThrow('to be focused');
  await expect(expect(missing).toBeDisabled({ timeout: 100 })).rejects.toThrow('to be disabled');
});

for (const video of ['on', 'retain-on-failure'] as const) {
  const withVideo = integration.extend({
    deviceBotOptions: async ({ server }, use, testInfo) => {
      await use({ url: server.url, token, deviceId: 'emulator-test', video });
      expect(server.calls.map(call => call.name)).toEqual([
        'mobile_start_screen_recording', 'mobile_click_on_screen_at_coordinates', 'mobile_stop_screen_recording',
        ...(video === 'on' ? ['mobile_read_screen_recording_chunk'] : []),
      ]);
      if (video === 'on') {
        const [attachment] = testInfo.attachments;
        expect(attachment).toMatchObject({ name: 'device-video', contentType: 'video/mp4' });
        expect(await readFile(attachment.path!)).toEqual(videoBytes);
      } else {
        expect(testInfo.attachments).toEqual([]);
      }
    },
  });

  withVideo(`finalizes device video in ${video} mode`, async ({ device }) => {
    await device.tap({ x: 20, y: 20 });
  });
}
