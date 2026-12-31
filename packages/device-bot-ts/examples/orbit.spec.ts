import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { open, readFile } from 'node:fs/promises';
import { win32 } from 'node:path';
import { expect, test } from '@device-bot/sdk/test';
import { DeviceBotToolError, LocatorTimeoutError } from '@device-bot/sdk';
import type { Bounds, Device, Locator } from '@device-bot/sdk';

const orbitAppIds = { android: 'com.example.flutter_app', 'ios-sim': 'com.example.flutter-myapp' };
type TestInfo = ReturnType<typeof test.info>;
const windowsFixtures = new WeakMap<TestInfo, { appPath: string; statePath: string }>();

function isMac(device: Device) {
  return device.id === 'macos-host';
}

function isDesktop(device: Device) {
  return isMac(device) || device.id === 'windows-host';
}

function isSimulator(device: Device) {
  return device.id === process.env.ORBIT_IOS_SIMULATOR_ID;
}

function usesIme(device: Device) {
  return !isDesktop(device) && !isWeb(device);
}

async function windowsFixture(action: 'start' | 'stop', appPath: string, statePath: string) {
  const logPath = win32.join(win32.dirname(statePath), `windows-fixture-${action}.log`);
  const log = await open(logPath, 'w');
  try {
    // The detached Flutter app inherits these handles and outlives the helper.
    const child = spawn(process.env.WINDOWS_DEVICE_BOT_BIN || 'device-bot', [
      'project', 'windows-fixture', action, appPath, statePath,
    ], { windowsHide: true, stdio: ['ignore', log.fd, log.fd] });
    const [code, signal] = await once(child, 'exit');
    if (code !== 0) {
      const detail = (await readFile(logPath, 'utf8')).trim();
      throw new Error(`Windows fixture ${action} failed (${code ?? signal}): ${detail || logPath}`);
    }
  } finally {
    await log.close();
  }
}

async function activateWindowsOrbit(device: Device, testInfo: TestInfo) {
  const appPath = process.env.ORBIT_WINDOWS_APP_PATH;
  if (!appPath || !win32.isAbsolute(appPath)) {
    throw new Error('Set ORBIT_WINDOWS_APP_PATH to the absolute path of the Windows Orbit executable');
  }
  const statePath = testInfo.outputPath('windows-fixture.json');
  await windowsFixture('start', appPath, statePath);
  windowsFixtures.set(testInfo, { appPath, statePath });

  const { processId } = JSON.parse(await readFile(statePath, 'utf8')) as { processId: number };
  const window = await device.waitForWindow({ processId, title: 'flutter_app' });
  await device.activateApp(window);
}

async function activateMacOrbit(device: Device, { waitForWindow = false } = {}) {
  const processId = Number(process.env.ORBIT_MACOS_PID);
  if (!Number.isInteger(processId) || processId <= 0) {
    throw new Error('Set ORBIT_MACOS_PID to the running Orbit fixture PID');
  }
  if (waitForWindow) await device.waitForWindow({ processId });
  await device.activateApp({ processId });
}
const workspaceTitle = 'A fresh start, Alex.';
const desktopViewports = new WeakMap<Device, Bounds>();

function label(device: Device, text: string) {
  if (isWeb(device) || isSimulator(device)) return device.getByText(text, { exact: true }).first();
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return device.getByText(new RegExp(`^${escaped}$`, 'm')).first();
}

async function orbitViewport(device: Device): Promise<Bounds | undefined> {
  const elements = await device.elements(isSimulator(device) ? { maxResults: 100 } : { filter: 'orbit-viewport' });
  const viewport = elements.filter(element =>
    isSimulator(device) ? /scrollview/i.test(element.className) : element.resourceId === 'orbit-viewport',
  ).reduce<(typeof elements)[number] | undefined>((largest, candidate) => {
    const area = (bounds: typeof candidate.bounds) => (bounds.right - bounds.left) * (bounds.bottom - bounds.top);
    return !largest || area(candidate.bounds) > area(largest.bounds) ? candidate : largest;
  }, undefined);
  if (isDesktop(device) && viewport) desktopViewports.set(device, viewport.bounds);
  return viewport?.bounds ?? desktopViewports.get(device);
}

async function scrollOrbit(device: Device, direction: 'up' | 'down') {
  if (isMac(device)) await activateMacOrbit(device);
  let bounds = await orbitViewport(device);
  if (!bounds) {
    if (!isWeb(device)) throw new Error('Orbit scroll viewport is unavailable');
    const { width, height } = await device.viewport();
    bounds = { left: 0, top: 0, right: width, bottom: height };
  }
  const distance = (bounds.bottom - bounds.top) * 0.4;
  await device.scrollWithin(bounds, { x: 0, y: direction === 'down' ? distance : -distance });
}

async function reveal(device: Device, locator: Locator, direction: 'up' | 'down' = 'down') {
  if (isWeb(device)) {
    const viewport = await device.viewport();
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
  for (let attempt = 0; attempt < (isSimulator(device) ? 5 : 3); attempt++) {
    if (isSimulator(device)) {
      const box = await locator.boundingBox();
      const viewport = await orbitViewport(device);
      if (box && viewport) {
        const middle = box.y + box.height / 2;
        if (middle > viewport.top + 12 && middle < viewport.bottom - 12) return;
        await scrollOrbit(device, middle <= viewport.top + 12 ? 'up' : 'down');
        continue;
      }
    }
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

const formSubmitIds = { login: 'sign-in-button', reset: 'password-reset-button' } as const;
type Form = keyof typeof formSubmitIds;

function formSubmit(device: Device, form: Form) {
  // The Flutter bridge projects the shared ValueKey on this Orbit widget.
  return device.getByTestId(device.source === 'flutter' ? 'submit-button' : formSubmitIds[form]);
}

function isWeb(device: Device) {
  return device.id.startsWith('chrome:');
}

async function clickOrbit(device: Device, locator: Locator, direction: 'up' | 'down' = 'down') {
  await reveal(device, locator, direction);
  await locator.click();
}

async function focusMacEditor(locator: Locator) {
  await locator.longPress({ durationMs: 1 });
  let previous = false;
  let readable = false;
  await locator.waitForMatch(([field]) => {
    const focused = field?.focused === true;
    const stable = focused && previous;
    previous = focused;
    readable = field?.value !== undefined;
    return stable;
  }, 'to keep keyboard focus across consecutive snapshots');
  return readable;
}

async function fillOrbit(
  device: Device, locator: Locator, text: string,
  direction: 'up' | 'down' = 'down', verifyClear = false,
) {
  if (isMac(device)) await activateMacOrbit(device);
  await reveal(device, locator, direction);
  if (!isMac(device)) {
    await locator.fill(text);
    return;
  }
  // A short physical pointer press focuses the real Flutter editor before
  // macos-host sends Select All, Delete, and the new text through System Events.
  const verify = await focusMacEditor(locator) || verifyClear;
  for (let attempt = 0; attempt < 3; attempt++) {
    await device.clearText();
    await focusMacEditor(locator);
    if (!verify) break;
    try {
      await locator.waitForMatch(([field]) => field?.value === '', 'to be empty after OS clear', 800);
      break;
    } catch (error) {
      if (!(error instanceof LocatorTimeoutError) || attempt === 2) throw error;
    }
  }
  await device.typeText(text);
}

async function openDemo(device: Device) {
  await clickOrbit(device, device.getByTestId('demo-button'));
}

function navigationTab(device: Device, name: 'Account' | 'Overview') {
  if (isSimulator(device)) {
    return device.getByRole('button', { name: new RegExp(`^${name}(?:\\s+Tab \\d+ of \\d+)?$`) });
  }
  return label(device, isWeb(device) ? `${name} Tab ${name === 'Account' ? 2 : 1} of 2` : name);
}

async function expectAccount(device: Device) {
  await expect(label(device, 'Alex Lane')).toBeVisible();
  await expect(label(device, demoEmail)).toBeVisible();
}

async function openProfile(device: Device, direction: 'up' | 'down' = 'down') {
  if (isSimulator(device)) await expect(label(device, workspaceTitle)).toBeVisible();
  const profile = device.getByTestId('view-profile-button');
  await reveal(device, profile, direction);
  await waitForStableBounds(profile);
  await profile.click();
  await expectAccount(device);
}

async function waitForStableBounds(locator: Locator) {
  let previous: string | undefined;
  await locator.waitForMatch(([element]) => {
    const next = element?.enabled ? JSON.stringify(element.bounds) : undefined;
    const stable = next !== undefined && next === previous;
    previous = next;
    return stable;
  }, 'to settle after scrolling');
}

async function submitForm(
  device: Device,
  form: Form,
  { focusPassword = false, disabledWhilePending = [] }: { focusPassword?: boolean; disabledWhilePending?: Locator[] } = {},
) {
  if (usesIme(device)) {
    if (form === 'login' && (focusPassword || isSimulator(device))) {
      await clickOrbit(device, editor(device, 'password-field'));
    }
    await pressImeOrTap(device, 'done', formSubmitIds[form]);
    return;
  }
  await clickOrbit(device, formSubmit(device, form));
  if (isWeb(device)) {
    for (const field of disabledWhilePending) await expect(field).toBeDisabled({ timeout: 1_500 });
  }
}

async function pressImeOrTap(device: Device, action: 'next' | 'done', testId: string) {
  try {
    await device.pressImeAction(action);
  } catch (error) {
    if (!(error instanceof DeviceBotToolError) || error.tool !== 'mobile_press_ime_action' ||
        !error.detail.endsWith(`IME action ${action} is not available on the keyboard`)) throw error;
    test.info().annotations.push({
      type: 'ios-ime-fallback',
      description: `XCTest did not expose ${action}. Used ${testId} instead.`,
    });
    await device.callTool('mobile_execute_ui_actions', { actions: [{ type: 'tap_element', filter: testId }] });
  }
}

async function advanceToPassword(device: Device, password: Locator) {
  if (!usesIme(device)) return;
  await pressImeOrTap(device, 'next', 'password-field');
  await expect(password).toBeFocused({ timeout: device.actionTimeout });
}

async function fillAndCheckEmail(device: Device, email: Locator, value: string) {
  await fillOrbit(device, email, value, 'up');
  if (device.source === 'flutter') await expect(email).toHaveValue(value);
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
  const expected = device.locator({
    testId: 'password-toggle-button', name: visible ? 'Hide password' : 'Show password',
  });
  if (isMac(device)) {
    await reveal(device, toggle, 'up');
    await toggle.longPress({ durationMs: 1 });
    await reveal(device, expected, 'up');
  } else {
    await clickOrbit(device, toggle);
  }
  await expect(expected).toBeVisible();
}

async function replaceRejectedPassword(device: Device, email: Locator, password: Locator) {
  if (isMac(device)) {
    // Changing the secure state first can leave Command-A targeting the previous editor.
    await fillOrbit(device, password, demoPassword, 'down', true);
    await reveal(device, password, 'up');
    await expect(password).toHaveValue(demoPassword);
    await reveal(device, email, 'up');
    await email.longPress({ durationMs: 1 });
  } else if (isWeb(device)) {
    await reveal(device, password);
    await password.fill(demoPassword, { verify: true });
  } else {
    await changePasswordVisibility(device, false);
    await fillOrbit(device, password, demoPassword);
    return;
  }
  await changePasswordVisibility(device, false);
}

async function expectWorkspaceAfterRetry(device: Device) {
  const workspace = label(device, workspaceTitle);
  if (isMac(device)) {
    await expect(device.getByTestId('account-avatar-button')).toBeVisible();
    await reveal(device, workspace, 'up');
  }
  await expect(workspace).toBeVisible();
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

async function openAccountLogin(device: Device) {
  if (isWeb(device)) {
    await openWebRoute(device, '/account');
  } else {
    await openDemo(device);
    await openProfile(device);
    await signOut(device);
  }
}

async function checkDirectRoutes(device: Device) {
  if (!isWeb(device)) return;
  await openWebRoute(device, '/home');
  await expect(label(device, workspaceTitle)).toBeHidden();
  await openWebRoute(device, '/account');
  await expect(label(device, 'Alex Lane')).toBeHidden();
}

async function tapChecklistItem(device: Device, checkbox: Locator, testId: string) {
  await waitForStableBounds(checkbox);
  if (!isSimulator(device)) {
    await checkbox.click();
    return;
  }
  try {
    await device.callTool('mobile_execute_ui_actions', { actions: [{ type: 'tap_element', filter: testId }] });
  } catch (error) {
    if (!(error instanceof DeviceBotToolError) || !error.detail.endsWith('tap_element_failed')) throw error;
    const viewport = await orbitViewport(device);
    if (!viewport) throw error;
    await checkbox.click({ within: viewport });
  }
}

async function expectCompletedChecklist(device: Device) {
  if (isWeb(device)) await expect(device.getByText('3 of 3 tasks complete').first()).toBeVisible();
  const completedCount = label(device, '3/3');
  await scrollOrbit(device, 'up');
  await reveal(device, completedCount, 'up');
  await expect(completedCount).toBeVisible();
}

test.beforeEach(async ({ device }, testInfo) => {
  if (testInfo.project.name === 'windows') {
    await activateWindowsOrbit(device, testInfo);
  } else if (testInfo.project.name === 'android' || testInfo.project.name === 'ios-sim') {
    const appId = orbitAppIds[testInfo.project.name];
    if (isSimulator(device)) await device.launchApp(appId);
    await device.terminateApp(appId);
    await device.launchApp(appId);
    if (isSimulator(device)) await device.elements({ maxResults: 1 });
  } else if (isMac(device)) {
    await activateMacOrbit(device, { waitForWindow: true });
    // The registered window stays open across cases. Reset from Overview so
    // the login route returns to Home after the next sign-in.
    const avatar = device.getByTestId('account-avatar-button');
    if (!await avatar.isVisible()) {
      const back = device.getByTestId('back-to-sign-in-button');
      if (await back.isVisible()) await backToLogin(device);
      await openDemo(device);
      await expect(avatar).toBeVisible();
    }
    await navigationTab(device, 'Overview').click();
    const workspace = label(device, workspaceTitle);
    await reveal(device, workspace, 'up');
    await expect(workspace).toBeVisible();
    await clickOrbit(device, device.getByTestId('rail-sign-out-button'));
  }
  await expect(label(device, 'Welcome back.')).toBeVisible({ timeout: 35_000 });
});

test.afterEach(async ({}, testInfo) => {
  const fixture = windowsFixtures.get(testInfo);
  if (fixture) await windowsFixture('stop', fixture.appPath, fixture.statePath);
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

test('IT-02 validates the login form and accepts corrected credentials', async ({ device }) => {
  const email = editor(device, 'email-field');
  const password = editor(device, 'password-field');
  const submit = formSubmit(device, 'login');
  const invalidEmail = label(device, 'Enter a valid email address.');
  const emptyPassword = label(device, 'Enter your password.');

  await test.step('Check validation for empty fields', async () => {
    await reveal(device, submit);
    await submit.click();
    await expect(invalidEmail).toBeVisible();
    await expect(emptyPassword).toBeVisible();
    await expect(label(device, 'Check the highlighted fields to continue.')).toBeVisible();
  });

  await test.step('Enter an invalid email', async () => {
    await fillAndCheckEmail(device, email, 'not-an-email');
    await fillOrbit(device, password, demoPassword);
    await submitForm(device, 'login');
    await expect(invalidEmail).toBeVisible();
    await expect(emptyPassword).toBeHidden();
  });

  await test.step('Sign in with the demo account', async () => {
    await fillAndCheckEmail(device, email, demoEmail);
    await submitForm(device, 'login', { focusPassword: true });
    await expect(label(device, workspaceTitle)).toBeVisible();
  });
});

test('IT-03 preserves the password when toggling visibility', async ({ device }) => {
  const email = editor(device, 'email-field');
  const password = editor(device, 'password-field');
  await expect(device.locator({ testId: 'password-toggle-button', name: 'Show password' })).toBeVisible();
  await fillOrbit(device, email, demoEmail);
  await advanceToPassword(device, password);
  await fillOrbit(device, password, demoPassword);
  await expect(password).toBeFocused({ timeout: device.actionTimeout });

  for (let attempt = 0; attempt < 2; attempt++) {
    await changePasswordVisibility(device, true);
    await expect(password).toHaveValue(demoPassword);
    await changePasswordVisibility(device, false);
  }

  await submitForm(device, 'login', { focusPassword: true });
  await expect(label(device, workspaceTitle)).toBeVisible();
});

test('IT-04 rejects wrong credentials, preserves the form and accepts retry', async ({ device }) => {
  const email = editor(device, 'email-field');
  const password = editor(device, 'password-field');
  await fillOrbit(device, email, demoEmail);
  await fillOrbit(device, password, 'incorrect');
  await submitForm(device, 'login', { disabledWhilePending: [formSubmit(device, 'login'), email, password] });
  await expect(label(device, rejection)).toBeVisible();
  await reveal(device, email);
  await expect(email).toHaveValue(demoEmail);
  await changePasswordVisibility(device, true);
  await expect(password).toHaveValue('incorrect');
  await replaceRejectedPassword(device, email, password);
  await submitForm(device, 'login');
  await expectWorkspaceAfterRetry(device);
});

test('IT-05 rejects password case and whitespace changes and normalizes email', async ({ device }) => {
  const email = editor(device, 'email-field');
  const password = editor(device, 'password-field');
  await fillOrbit(device, email, demoEmail);
  for (const wrongPassword of ['orbit123!', ' Orbit123! ', 'Orbit123! ']) {
    await fillOrbit(device, password, wrongPassword);
    await submitForm(device, 'login', { disabledWhilePending: [formSubmit(device, 'login')] });
    await expect(label(device, rejection)).toBeVisible();
  }
  await fillOrbit(device, email, '  ALEX@ORBIT.DEMO  ', 'up');
  await fillOrbit(device, password, demoPassword);
  await submitForm(device, 'login');
  await expect(label(device, workspaceTitle)).toBeVisible();
});

test('IT-06 validates password reset and keeps demo credentials valid', async ({ device }) => {
  const reset = formSubmit(device, 'reset');
  const email = editor(device, 'email-field');
  await openReset(device);
  await expect(device.getByTestId('password-toggle-button')).toHaveCount(0);
  await expect(device.getByRole('textbox')).toHaveCount(1);
  await clickOrbit(device, reset);
  await expect(label(device, 'Enter a valid email address.')).toBeVisible();
  await fillOrbit(device, email, 'someone@example.org');
  await submitForm(device, 'reset', { disabledWhilePending: [email, device.getByTestId('back-to-sign-in-button')] });
  await expect(label(device, 'You’re all set.')).toBeVisible();
  await expect(label(device, 'Reset request simulated. This demo does not send email or change your password.')).toBeVisible();
  await backToLogin(device);
  await fillOrbit(device, email, demoEmail);
  await fillOrbit(device, editor(device, 'password-field'), demoPassword);
  await submitForm(device, 'login');
  await expect(label(device, workspaceTitle)).toBeVisible();
});

test('IT-07 keeps the Account destination through reset cancellation and completion', async ({ device }) => {
  await openAccountLogin(device);
  await openReset(device);
  await backToLogin(device);
  await openReset(device);
  await fillOrbit(device, editor(device, 'email-field'), demoEmail);
  await submitForm(device, 'reset');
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
    const testId = `task-${task}-checkbox`;
    const checkbox = device.getByTestId(testId);
    await reveal(device, checkbox, task === 1 && checked ? 'up' : 'down');
    if (task === 1 && !checked) await expect(checkbox).toBeChecked({ timeout: device.actionTimeout });
    await test.step(`Set task ${task} to ${checked ? 'checked' : 'unchecked'}`,
      () => tapChecklistItem(device, checkbox, testId),
    );
    const state = checked ? expect(checkbox) : expect(checkbox).not;
    await state.toBeChecked({ timeout: device.actionTimeout });
    if (!checked) {
      const emptyCount = label(device, '0/3');
      if (!await emptyCount.isVisible()) await reveal(device, emptyCount, 'up');
      await expect(emptyCount).toBeVisible();
    }
  }
  await expectCompletedChecklist(device);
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
  await checkDirectRoutes(device);
  await testInfo.attach('signed-out', { body: await device.screenshot(), contentType: 'image/png' });
});
