import { expect, test } from '@device-bot/sdk/test';
import type { Device, Locator } from '@device-bot/sdk';

const orbitAppId = 'com.example.flutter_app';
const workspaceTitle = 'A fresh start, Alex.';

function label(device: Device, text: string) {
  if (device.id.startsWith('chrome:')) return device.getByText(text, { exact: true }).first();
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return device.getByText(new RegExp(`^${escaped}$`, 'm')).first();
}

async function scrollOrbit(device: Device, direction: 'up' | 'down') {
  const elements = await device.elements({ filter: 'orbit-viewport' });
  const viewport = elements.find(element => element.resourceId === 'orbit-viewport');
  if (!viewport) throw new Error('Orbit scroll viewport is unavailable');
  const { left, right, top, bottom } = viewport.bounds;
  const x = (left + right) / 2;
  const upper = top + (bottom - top) * 0.2;
  const lower = top + (bottom - top) * 0.8;
  if (device.id.startsWith('chrome:')) {
    await device.scroll({ x, y: (top + bottom) / 2 }, { x: 0, y: direction === 'down' ? 650 : -650 });
  } else {
    await device.swipe(
      { x, y: direction === 'down' ? lower : upper },
      { x, y: direction === 'down' ? upper : lower },
      { durationMs: 400 },
    );
  }
}

async function revealOnAndroid(device: Device, locator: Locator, direction: 'up' | 'down' = 'down') {
  if (device.id.startsWith('chrome:')) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await locator.isVisible()) return;
    await scrollOrbit(device, direction);
  }
}

test.beforeEach(async ({ device }, testInfo) => {
  if (testInfo.project.name === 'android') {
    await device.terminateApp(orbitAppId);
    await device.launchApp(orbitAppId);
  }
  await expect(label(device, 'Welcome back.')).toBeVisible({ timeout: 35_000 });
});

test('IT-01 opens the demo workspace', async ({ device }, testInfo) => {
  const demo = device.getByTestId('demo-button');
  await revealOnAndroid(device, demo);
  await demo.click();
  await expect(label(device, workspaceTitle)).toBeVisible();
  const count = label(device, '1/3');
  await revealOnAndroid(device, count);
  await expect(count).toBeVisible();
  await testInfo.attach('workspace', { body: await device.screenshot(), contentType: 'image/png' });
});

test('IT-02 validates the login form and accepts corrected credentials', async ({ device }, testInfo) => {
  const email = device.locator({ testId: 'email-field', role: 'textbox' });
  const password = device.locator({ testId: 'password-field', role: 'textbox' });
  const submit = device.getByTestId('sign-in-button');
  const invalidEmail = label(device, 'Enter a valid email address.');
  const emptyPassword = label(device, 'Enter your password.');
  const submitCredentials = () => testInfo.project.name === 'android'
    ? device.pressImeAction('done')
    : submit.click();

  await test.step('Check validation for empty fields', async () => {
    await revealOnAndroid(device, submit);
    await submit.click();
    await expect(invalidEmail).toBeVisible();
    await expect(emptyPassword).toBeVisible();
  });

  await test.step('Enter an invalid email', async () => {
    await revealOnAndroid(device, email, 'up');
    await email.fill('not-an-email');
    await revealOnAndroid(device, password);
    await password.fill('Orbit123!');
    await submitCredentials();
    await expect(invalidEmail).toBeVisible();
    await expect(emptyPassword).toBeHidden();
  });

  await test.step('Sign in with the demo account', async () => {
    await revealOnAndroid(device, email, 'up');
    await email.fill('alex@orbit.demo');
    if (testInfo.project.name === 'android') {
      await revealOnAndroid(device, password);
      await password.click();
    }
    await submitCredentials();
    await expect(label(device, workspaceTitle)).toBeVisible();
  });
});

test('IT-08 updates the checklist count', async ({ device }, testInfo) => {
  const demo = device.getByTestId('demo-button');
  await revealOnAndroid(device, demo);
  await demo.click();
  const initialCount = label(device, '1/3');
  await revealOnAndroid(device, initialCount);
  await expect(initialCount).toBeVisible();
  await scrollOrbit(device, 'down');
  for (const [task, checked] of [[1, false], [2, true], [3, true], [1, true]] as const) {
    const checkbox = device.getByTestId(`task-${task}-checkbox`);
    await revealOnAndroid(device, checkbox, task === 1 ? 'up' : 'down');
    await checkbox.click();
    await checkbox.waitForMatch(
      ([element]) => element?.checked === checked,
      checked ? 'to be checked' : 'to be unchecked',
    );
  }
  const completedCount = label(device, '3/3');
  await scrollOrbit(device, 'up');
  await revealOnAndroid(device, completedCount, 'up');
  await expect(completedCount).toBeVisible();
  await testInfo.attach('checklist', { body: await device.screenshot(), contentType: 'image/png' });
});
