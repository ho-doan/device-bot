import { expect, test } from '@device-bot/sdk/test';

// The mock uses Node's test fixture server from sdk.test.mjs.
import { element, serveMcp, structured, token } from './mcp-fixture.mjs';

const integration = test.extend<{ server: Awaited<ReturnType<typeof serveMcp>> }>({
  server: async ({}, use) => {
    let sent = false;
    let typed = '';
    let messageReads = 0;
    let toastReads = 0;
    const server = await serveMcp((name, args) => {
      if (name === 'mobile_type_keys') {
        typed = args.text;
      } else if (name === 'mobile_click_on_screen_at_coordinates' && args.x === 60) {
        sent = true;
      } else if (name === 'mobile_list_elements_on_screen') {
        const entries = [
          element('chat-message-input', { elementType: 'textField', focused: true, value: typed }),
          element('chat-message-send', { bounds: { left: 50, top: 0, right: 70, bottom: 20 } }),
        ];
        if (sent && ++messageReads >= 2) entries.push(element('chat-message-new', { text: typed }));
        if (sent && ++toastReads < 5) entries.push(element('sending', { text: 'Sending' }));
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

integration('writes and verifies a chat message through the Playwright fixture', async ({ device }) => {
  const input = device.locator({ testId: 'chat-message-input', role: 'textbox' });
  const message = device.getByTestId('chat-message-new');
  await expect(message).toHaveCount(0);
  await expect(message).toBeHidden();
  await integration.step('send message', async () => {
    await input.fill('テスト');
    await expect(input).toHaveValue('テスト');
    await device.getByTestId('chat-message-send').click();
  });
  await expect(message).toHaveText(/^テスト$/);
  await expect(message).toBeVisible();
  await expect(device.getByTestId('sending')).not.toBeVisible();
});
