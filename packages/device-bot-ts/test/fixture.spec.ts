import { expect, test } from '@device-bot/sdk/test';

// The mock uses Node's test fixture server from sdk.test.mjs.
import { element, serveMcp, structured, token } from './mcp-fixture.mjs';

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
      } else if (name === 'mobile_list_elements_on_screen') {
        const entries = [
          element('email-field', { elementType: 'textField', focused: true, value: typed }),
          element('sign-in-button', { bounds: { left: 50, top: 0, right: 70, bottom: 20 } }),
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
  const workspace = device.getByTestId('workspace-heading');
  await expect(workspace).toHaveCount(0);
  await expect(workspace).toBeHidden();
  await integration.step('Sign in', async () => {
    await input.fill('alex@orbit.demo', { verify: true });
    await expect(input).toHaveValue('alex@orbit.demo');
    await device.getByTestId('sign-in-button').click();
  });
  await expect(workspace).toHaveText('A fresh start, Alex.');
  await expect(workspace).toBeVisible();
  await expect(device.getByTestId('sign-in-progress')).not.toBeVisible();
});
