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
  if (!viewport) {
    if (!isWeb(device)) throw new Error('Orbit scroll viewport is unavailable');
    const { structuredContent: window } = await device.callTool<{ width: number; height: number }>(
      'mobile_get_viewport',
    );
    if (!window) throw new Error('Chrome viewport is unavailable');
    await device.scroll({ x: window.width / 2, y: window.height / 2 }, {
      x: 0, y: direction === 'down' ? 650 : -650,
    });
    return;
  }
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

async function reveal(device: Device, locator: Locator, direction: 'up' | 'down' = 'down') {
  if (isWeb(device)) {
    const { structuredContent: viewport } = await device.callTool<{ width: number; height: number }>(
      'mobile_get_viewport',
    );
    if (!viewport) throw new Error('Chrome viewport is unavailable');
    for (let attempt = 0; attempt < 3; attempt++) {
      const bounds = await locator.boundingBox();
      if (!bounds) {
        await scrollOrbit(device, direction);
        continue;
      }
      const y = bounds.y + bounds.height / 2;
      if (y >= 0 && y < viewport.height) return;
      await device.scroll({ x: viewport.width / 2, y: viewport.height / 2 }, {
        x: 0, y: Math.round(y - viewport.height / 2),
      });
    }
    return;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await locator.isVisible()) return;
    await scrollOrbit(device, direction);
  }
}

const demoEmail = 'alex@orbit.demo';
const demoPassword = 'Orbit123!';
const rejection = 'Email or password is incorrect. Try the demo account below.';

function editor(device: Device, testId: string) {
  return device.locator({ testId, role: 'textbox' });
}

function isWeb(device: Device) {
  return device.id.startsWith('chrome:');
}

async function clickOrbit(device: Device, locator: Locator, direction: 'up' | 'down' = 'down') {
  await reveal(device, locator, direction);
  await locator.click();
}

async function fillOrbit(device: Device, locator: Locator, text: string, direction: 'up' | 'down' = 'down') {
  await reveal(device, locator, direction);
  await locator.fill(text);
}

async function openDemo(device: Device) {
  await clickOrbit(device, device.getByTestId('demo-button'));
}

function navigationTab(device: Device, name: 'Account' | 'Overview') {
  return label(device, isWeb(device) ? `${name} Tab ${name === 'Account' ? 2 : 1} of 2` : name);
}

async function expectAccount(device: Device) {
  await expect(label(device, 'Alex Lane')).toBeVisible();
  await expect(label(device, demoEmail)).toBeVisible();
}

async function openProfile(device: Device, direction: 'up' | 'down' = 'down') {
  const profile = device.getByTestId('view-profile-button');
  await reveal(device, profile, direction);
  let previous: string | undefined;
  await profile.waitForMatch(([element]) => {
    const next = element?.enabled ? JSON.stringify(element.bounds) : undefined;
    const stable = next !== undefined && next === previous;
    previous = next;
    return stable;
  }, 'to settle after scrolling');
  await profile.click();
  await expectAccount(device);
}

async function submitLogin(device: Device, focusPassword = false) {
  if (isWeb(device)) {
    await clickOrbit(device, device.getByTestId('sign-in-button'));
  } else {
    if (focusPassword) await clickOrbit(device, editor(device, 'password-field'));
    await device.pressImeAction('done');
  }
}

async function expectDisabled(locator: Locator) {
  await locator.waitForMatch(([element]) => element?.enabled === false, 'to be disabled', 1_500);
}

async function openReset(device: Device) {
  await clickOrbit(device, device.getByTestId('forgot-password-button'));
  await expect(label(device, 'Forgot your password?')).toBeVisible();
}

async function backToLogin(device: Device) {
  await clickOrbit(device, device.getByTestId('back-to-sign-in-button'));
  await expect(label(device, 'Welcome back.')).toBeVisible();
}

async function changePasswordVisibility(device: Device, visible: boolean) {
  const toggle = device.getByTestId('password-toggle-button');
  await clickOrbit(device, toggle);
  await expect(device.locator({
    testId: 'password-toggle-button', name: visible ? 'Hide password' : 'Show password',
  })).toBeVisible();
}

async function signOut(device: Device) {
  await clickOrbit(device, device.getByTestId('sign-out-button'));
  await expect(label(device, 'Welcome back.')).toBeVisible();
  await expect(label(device, 'Alex Lane')).toBeHidden();
  await expect(label(device, workspaceTitle)).toBeHidden();
}

async function openWebRoute(device: Device, route: string) {
  const base = process.env.ORBIT_WEB_URL;
  if (!base) throw new Error('ORBIT_WEB_URL is required for a protected route test');
  await device.goto(new URL(`#${route}`, base).href);
  await expect(label(device, 'Welcome back.')).toBeVisible();
}

test.beforeEach(async ({ device }, testInfo) => {
  if (testInfo.project.name === 'android') {
    await device.terminateApp(orbitAppId);
    await device.launchApp(orbitAppId);
  }
  await expect(label(device, 'Welcome back.')).toBeVisible({ timeout: 35_000 });
});

test('IT-01 opens the demo workspace', async ({ device }, testInfo) => {
  await openDemo(device);
  await expect(label(device, workspaceTitle)).toBeVisible();
  const count = label(device, '1/3');
  await reveal(device, count);
  await expect(count).toBeVisible();
  await expect(navigationTab(device, 'Overview')).toBeVisible();
  await expect(navigationTab(device, 'Account')).toBeVisible();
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
    await reveal(device, submit);
    await submit.click();
    await expect(invalidEmail).toBeVisible();
    await expect(emptyPassword).toBeVisible();
    await expect(label(device, 'Check the highlighted fields to continue.')).toBeVisible();
  });

  await test.step('Enter an invalid email', async () => {
    await reveal(device, email, 'up');
    await email.fill('not-an-email');
    await reveal(device, password);
    await password.fill('Orbit123!');
    await submitCredentials();
    await expect(invalidEmail).toBeVisible();
    await expect(emptyPassword).toBeHidden();
  });

  await test.step('Sign in with the demo account', async () => {
    await reveal(device, email, 'up');
    await email.fill('alex@orbit.demo');
    if (testInfo.project.name === 'android') {
      await reveal(device, password);
      await password.click();
    }
    await submitCredentials();
    await expect(label(device, workspaceTitle)).toBeVisible();
  });
});

test('IT-03 preserves the password when toggling visibility', async ({ device }) => {
  const email = editor(device, 'email-field');
  const password = editor(device, 'password-field');
  await expect(device.locator({ testId: 'password-toggle-button', name: 'Show password' })).toBeVisible();
  await fillOrbit(device, email, demoEmail);
  if (!isWeb(device)) {
    await device.pressImeAction('next');
    await password.waitForMatch(([field]) => field?.focused === true, 'to be focused');
  }
  await fillOrbit(device, password, demoPassword);
  await password.waitForMatch(([field]) => field?.focused === true, 'to be focused');

  for (let attempt = 0; attempt < 2; attempt++) {
    await changePasswordVisibility(device, true);
    await expect(password).toHaveValue(demoPassword);
    await changePasswordVisibility(device, false);
  }

  await submitLogin(device, true);
  await expect(label(device, workspaceTitle)).toBeVisible();
});

test('IT-04 rejects wrong credentials, preserves the form and accepts retry', async ({ device }) => {
  const email = editor(device, 'email-field');
  const password = editor(device, 'password-field');
  await fillOrbit(device, email, demoEmail);
  await fillOrbit(device, password, 'incorrect');
  await submitLogin(device);
  if (isWeb(device)) {
    await expectDisabled(device.getByTestId('sign-in-button'));
    await expectDisabled(email);
    await expectDisabled(password);
  }
  await expect(label(device, rejection)).toBeVisible();
  await reveal(device, email);
  await expect(email).toHaveValue(demoEmail);
  await changePasswordVisibility(device, true);
  await expect(password).toHaveValue('incorrect');
  if (isWeb(device)) {
    await fillOrbit(device, password, demoPassword);
    await changePasswordVisibility(device, false);
    await submitLogin(device);
  } else {
    await changePasswordVisibility(device, false);
    await fillOrbit(device, password, demoPassword);
    await submitLogin(device);
  }
  await expect(label(device, workspaceTitle)).toBeVisible();
});

test('IT-05 rejects password case and whitespace changes and normalizes email', async ({ device }) => {
  const email = editor(device, 'email-field');
  const password = editor(device, 'password-field');
  await fillOrbit(device, email, demoEmail);
  for (const wrongPassword of ['orbit123!', ' Orbit123! ', 'Orbit123! ']) {
    await fillOrbit(device, password, wrongPassword);
    await submitLogin(device);
    if (isWeb(device)) await expectDisabled(device.getByTestId('sign-in-button'));
    await expect(label(device, rejection)).toBeVisible();
  }
  await fillOrbit(device, email, '  ALEX@ORBIT.DEMO  ', 'up');
  await fillOrbit(device, password, demoPassword);
  await submitLogin(device);
  await expect(label(device, workspaceTitle)).toBeVisible();
});

test('IT-06 validates password reset and keeps demo credentials valid', async ({ device }) => {
  const reset = device.getByTestId('password-reset-button');
  const email = editor(device, 'email-field');
  await openReset(device);
  await expect(device.getByTestId('password-toggle-button')).toHaveCount(0);
  await expect(device.getByRole('textbox')).toHaveCount(1);
  await clickOrbit(device, reset);
  await expect(label(device, 'Enter a valid email address.')).toBeVisible();
  await fillOrbit(device, email, 'someone@example.org');
  if (isWeb(device)) {
    await clickOrbit(device, reset);
    await expectDisabled(email);
    await expectDisabled(device.getByTestId('back-to-sign-in-button'));
  } else {
    await device.pressImeAction('done');
  }
  await expect(label(device, 'You’re all set.')).toBeVisible();
  await expect(label(device, 'Reset request simulated. This demo does not send email or change your password.')).toBeVisible();
  await backToLogin(device);
  await fillOrbit(device, email, demoEmail);
  await fillOrbit(device, editor(device, 'password-field'), demoPassword);
  await submitLogin(device);
  await expect(label(device, workspaceTitle)).toBeVisible();
});

test('IT-07 keeps the Account destination through reset cancellation and completion', async ({ device }) => {
  if (isWeb(device)) {
    await openWebRoute(device, '/account');
  } else {
    await openDemo(device);
    await openProfile(device);
    await signOut(device);
  }
  await openReset(device);
  await backToLogin(device);
  await openReset(device);
  await fillOrbit(device, editor(device, 'email-field'), demoEmail);
  if (isWeb(device)) await clickOrbit(device, device.getByTestId('password-reset-button'));
  else await device.pressImeAction('done');
  await expect(label(device, 'You’re all set.')).toBeVisible();
  await backToLogin(device);
  await openDemo(device);
  await expectAccount(device);
});

test('IT-08 updates the checklist and opens Account from three controls', async ({ device }, testInfo) => {
  await openDemo(device);
  await expect(label(device, workspaceTitle)).toBeVisible();
  const initialCount = label(device, '1/3');
  await reveal(device, initialCount);
  await expect(initialCount).toBeVisible();
  await scrollOrbit(device, 'down');
  for (const [task, checked] of [[1, false], [2, true], [3, true], [1, true]] as const) {
    const checkbox = device.getByTestId(`task-${task}-checkbox`);
    await reveal(device, checkbox, task === 1 ? 'up' : 'down');
    if (task === 1 && !checked) {
      await checkbox.waitForMatch(([element]) => element?.checked === true, 'to be initially checked');
    }
    await checkbox.click();
    await checkbox.waitForMatch(
      ([element]) => element?.checked === checked,
      checked ? 'to be checked' : 'to be unchecked',
    );
    if (!checked) {
      const emptyCount = label(device, '0/3');
      if (!await emptyCount.isVisible()) await reveal(device, emptyCount, 'up');
      await expect(emptyCount).toBeVisible();
    }
  }
  if (isWeb(device)) await expect(device.getByText('3 of 3 tasks complete').first()).toBeVisible();
  const completedCount = label(device, '3/3');
  await scrollOrbit(device, 'up');
  await reveal(device, completedCount, 'up');
  await expect(completedCount).toBeVisible();
  for (const stat of ['20 min', 'Today']) {
    const target = label(device, stat);
    await reveal(device, target);
    await expect(target).toBeVisible();
  }
  await testInfo.attach('checklist', { body: await device.screenshot(), contentType: 'image/png' });
  await navigationTab(device, 'Account').click();
  await expectAccount(device);
  await navigationTab(device, 'Overview').click();
  await expect(label(device, workspaceTitle)).toBeVisible();
  await reveal(device, initialCount);
  await expect(initialCount).toBeVisible();
  await openProfile(device, 'up');
  await navigationTab(device, 'Overview').click();
  await expect(label(device, workspaceTitle)).toBeVisible();
  await reveal(device, initialCount);
  await expect(initialCount).toBeVisible();
  await device.getByTestId('account-avatar-button').click();
  await expectAccount(device);
});

test('IT-09 signs out, returns to Account after login and protects direct routes', async ({ device }, testInfo) => {
  await openDemo(device);
  await expect(label(device, workspaceTitle)).toBeVisible();
  await openProfile(device);
  await signOut(device);
  await openDemo(device);
  await expectAccount(device);
  await signOut(device);
  if (isWeb(device)) {
    await openWebRoute(device, '/home');
    await expect(label(device, workspaceTitle)).toBeHidden();
    await openWebRoute(device, '/account');
    await expect(label(device, 'Alex Lane')).toBeHidden();
  }
  await testInfo.attach('signed-out', { body: await device.screenshot(), contentType: 'image/png' });
});
