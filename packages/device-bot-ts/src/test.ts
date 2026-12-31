import { expect as baseExpect, test as base } from '@playwright/test';

import { DeviceBot } from './index.js';
import type { ConnectOptions, Device, DeviceOptions, TimeoutOptions, UIElement } from './index.js';
import { Locator, LocatorTimeoutError, hasVisibleBounds } from './locator.js';

export interface DeviceBotTestOptions {
  deviceBotOptions: ConnectOptions & DeviceOptions & {
    /** A native device ID or existing Chrome page ID. Defaults to DEVICE_BOT_DEVICE_ID. */
    deviceId?: string;
    /** When set, starts a Chrome page in the test's session and navigates to this URL. */
    chromeUrl?: string;
    /** Record the device during the test and attach an MP4 to the report. Defaults to 'off'. */
    video?: 'off' | 'on' | 'retain-on-failure';
  };
}

export const test = base.extend<DeviceBotTestOptions & { deviceBot: DeviceBot; device: Device }>({
  deviceBotOptions: [{}, { option: true }],
  deviceBot: async ({ deviceBotOptions }, use) => {
    const bot = await DeviceBot.connect(deviceBotOptions);
    try {
      await use(bot);
    } finally {
      await bot.close();
    }
  },
  device: async ({ deviceBot, deviceBotOptions }, use, testInfo) => {
    const { video = 'off' } = deviceBotOptions;
    let device: Device;
    if (deviceBotOptions.chromeUrl) {
      device = await deviceBot.openChrome(deviceBotOptions.chromeUrl, deviceBotOptions);
    } else {
      const id = deviceBotOptions.deviceId ?? process.env.DEVICE_BOT_DEVICE_ID;
      if (!id) throw new Error('Set deviceBotOptions.deviceId, deviceBotOptions.chromeUrl, or DEVICE_BOT_DEVICE_ID');
      device = deviceBot.device(id, deviceBotOptions);
    }
    if (video === 'off') {
      await use(device);
      return;
    }
    await device.startScreenRecording();
    try {
      await use(device);
    } finally {
      const { recordingId } = await device.stopScreenRecording();
      if (video === 'on' || testInfo.status !== testInfo.expectedStatus) {
        const path = testInfo.outputPath('device-video.mp4');
        await deviceBot.downloadScreenRecording(recordingId, path);
        await testInfo.attach('device-video', { path, contentType: 'video/mp4' });
      }
    }
  },
});

export { defineConfig } from '@playwright/test';

async function check(
  locator: Locator,
  matches: (elements: UIElement[]) => boolean,
  description: string,
  isNot: boolean,
  timeout: number,
) {
  if (!(locator instanceof Locator)) throw new TypeError('This assertion requires a Device Bot Locator');
  const expectation = `${isNot ? 'not ' : ''}${description}`;
  let passed = true;
  let detail = '';
  try {
    await locator.waitForMatch(elements => matches(elements) !== isNot, expectation, timeout);
  } catch (error) {
    if (!(error instanceof LocatorTimeoutError)) throw error;
    passed = false;
    detail = `\n${error.message}`;
  }
  return {
    pass: isNot ? !passed : passed,
    message: () => `Expected ${locator} ${expectation}${detail}`,
  };
}

function matchesText(actual: string | null | undefined, expected: string | RegExp): boolean {
  if (actual == null) return false;
  return expected instanceof RegExp ? new RegExp(expected).test(actual) : actual === expected;
}

function single(elements: UIElement[]): UIElement | undefined {
  if (elements.length > 1) {
    throw new Error(`Locator matched ${elements.length} elements. Narrow the locator or use nth().`);
  }
  return elements[0];
}

function checkState(
  locator: Locator,
  state: 'enabled' | 'focused' | 'checked',
  expected: boolean,
  description: string,
  isNot: boolean,
  timeout: number,
) {
  return check(locator, elements => {
    const actual = single(elements)?.[state];
    return typeof actual === 'boolean' ? actual === expected : isNot;
  }, description, isNot, timeout);
}

export const expect = baseExpect.extend({
  async toBeVisible(locator: Locator, options?: TimeoutOptions) {
    return check(locator, elements => {
      const element = single(elements);
      return element !== undefined && hasVisibleBounds(element);
    }, 'to be visible', this.isNot, options?.timeout ?? this.timeout);
  },
  async toBeHidden(locator: Locator, options?: TimeoutOptions) {
    return check(locator, elements => {
      const element = single(elements);
      return element === undefined || !hasVisibleBounds(element);
    }, 'to be hidden', this.isNot, options?.timeout ?? this.timeout);
  },
  async toBeEnabled(locator: Locator, options?: TimeoutOptions) {
    return checkState(locator, 'enabled', true, 'to be enabled', this.isNot, options?.timeout ?? this.timeout);
  },
  async toBeDisabled(locator: Locator, options?: TimeoutOptions) {
    return checkState(locator, 'enabled', false, 'to be disabled', this.isNot, options?.timeout ?? this.timeout);
  },
  async toBeFocused(locator: Locator, options?: TimeoutOptions) {
    return checkState(locator, 'focused', true, 'to be focused', this.isNot, options?.timeout ?? this.timeout);
  },
  async toBeChecked(locator: Locator, options?: TimeoutOptions) {
    return checkState(locator, 'checked', true, 'to be checked', this.isNot, options?.timeout ?? this.timeout);
  },
  async toHaveCount(locator: Locator, count: number, options?: TimeoutOptions) {
    if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Expected count must be a non-negative integer');
    return check(locator, elements => elements.length === count,
      `to have count ${count}`, this.isNot, options?.timeout ?? this.timeout);
  },
  async toHaveText(locator: Locator, text: string | RegExp, options?: TimeoutOptions) {
    return check(locator, elements => matchesText(single(elements)?.text, text),
      `to have text ${String(text)}`, this.isNot, options?.timeout ?? this.timeout);
  },
  async toHaveValue(locator: Locator, value: string | RegExp, options?: TimeoutOptions) {
    return check(locator, elements => {
      const element = single(elements);
      // A driver may omit the value, for example for a protected editor.
      return element?.value === undefined ? this.isNot : matchesText(element.value, value);
    }, 'to have the expected editor value', this.isNot, options?.timeout ?? this.timeout);
  },
});
