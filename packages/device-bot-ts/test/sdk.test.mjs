import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { DeviceBot, LocatorTimeoutError } from '@device-bot/sdk';
import { element, serveMcp, structured, token } from './mcp-fixture.mjs';

async function connect(t, runTool) {
  const fixture = await serveMcp(runTool);
  const bot = await DeviceBot.connect({ url: fixture.url + '/', token });
  t.after(async () => {
    try {
      await bot.close();
    } finally {
      await fixture.close();
    }
  });
  return { bot, ...fixture };
}

test('finalizes a recording and downloads it in chunks to the SDK host', async t => {
  const video = Buffer.concat([Buffer.alloc(64 * 1024, 7), Buffer.from([8, 9, 10])]);
  const directory = await mkdtemp(join(tmpdir(), 'device-bot-video-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const { bot, calls } = await connect(t, (name, args) => {
    if (name === 'mobile_stop_screen_recording') return structured({ recordingId: 'finalized' });
    if (name === 'mobile_read_screen_recording_chunk') {
      const { offset } = args;
      return structured({ offset, size: video.length, data: video.subarray(offset, offset + 64 * 1024).toString('base64') });
    }
  });
  const device = bot.device('emulator-5556');
  await device.startScreenRecording();
  const { recordingId } = await device.stopScreenRecording();
  const path = join(directory, 'artifacts', 'video.mp4');
  await bot.downloadScreenRecording(recordingId, path);
  assert.deepEqual(await readFile(path), video);
  assert.deepEqual(calls, [
    { name: 'mobile_start_screen_recording', arguments: { deviceId: device.id } },
    { name: 'mobile_stop_screen_recording', arguments: { deviceId: device.id } },
    { name: 'mobile_read_screen_recording_chunk', arguments: { recordingId: 'finalized', offset: 0 } },
    { name: 'mobile_read_screen_recording_chunk', arguments: { recordingId: 'finalized', offset: 64 * 1024 } },
  ]);
});

test('cleans up an invalid transfer and preserves an existing recording', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'device-bot-video-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'video.mp4');
  await writeFile(path, 'previous recording');
  const { bot } = await connect(t, (name, { offset }) => {
    if (name === 'mobile_read_screen_recording_chunk') {
      return structured({ offset, size: 2, data: offset === 0 ? 'YQ==' : 'Yg==?' });
    }
  });
  await assert.rejects(bot.downloadScreenRecording('invalid', path), /invalid recording data/);
  assert.equal(await readFile(path, 'utf8'), 'previous recording');
  assert.deepEqual(await readdir(directory), ['video.mp4']);
});

test('selects a Chrome page in its MCP session and releases it', async t => {
  const page = { id: 'chrome:session-page', name: 'Chrome', platform: 'chrome', state: 'available' };
  const { bot, calls, events, sessions } = await connect(t, name => {
    if (name === 'mobile_list_available_devices') return structured({ devices: [page] });
  });
  const chrome = await bot.openChrome('http://127.0.0.1:8776');
  assert.equal(chrome.id, page.id);
  assert.deepEqual(calls, [
    { name: 'mobile_boot_device', arguments: { deviceId: 'chrome:browser' } },
    { name: 'mobile_list_available_devices', arguments: {} },
    { name: 'mobile_open_url', arguments: { deviceId: page.id, url: 'http://127.0.0.1:8776' } },
  ]);
  await Promise.all([bot.close(), bot.close()]);
  assert.deepEqual(events, ['initialize', 'initialized', 'delete']);
  assert.equal(sessions.size, 0);
  await assert.rejects(bot.devices(), /session is closed/);
});

test('reads readiness, desktop targets, and browser dimensions through typed methods', async t => {
  const deviceId = 'windows-host';
  const window = { processId: 32, windowId: '600', title: 'Orbit', focused: true };
  const running = { processId: 32, name: 'flutter_app' };
  const available = { status: 'available', reason: 'Interactive desktop' };
  const report = {
    hostOs: 'windows', deviceId,
    capabilities: {
      discovery: available, launch: available, screenshot: available, elements: available,
      screenRecording: { status: 'unknown', reason: 'Recording depends on the environment' },
      observation: { status: 'unsupported', reason: 'Browser only' },
      input: { status: 'blocked', reason: 'The desktop is locked' },
    },
  };
  const viewport = { width: 640, height: 480, contentWidth: 640, contentHeight: 960 };
  const { bot, calls } = await connect(t, name => {
    if (name === 'mobile_get_capabilities') return structured(report);
    if (name === 'mobile_list_running_apps') return structured({ apps: [running] });
    if (name === 'mobile_list_windows') return structured({ windows: [window] });
    if (name === 'mobile_get_viewport') return structured(viewport);
  });
  const desktop = bot.device(deviceId);
  assert.deepEqual(await desktop.capabilities(), report);
  assert.deepEqual(await desktop.listRunningApps(), [running]);
  const [selected] = await desktop.listWindows(running.processId);
  assert.deepEqual(selected, window);
  await desktop.activateApp(selected);
  assert.deepEqual(await bot.device('chrome:page').viewport(), viewport);
  assert.deepEqual(calls, [
    { name: 'mobile_get_capabilities', arguments: { deviceId } },
    { name: 'mobile_list_running_apps', arguments: { deviceId } },
    { name: 'mobile_list_windows', arguments: { deviceId, processId: 32 } },
    { name: 'mobile_activate_app', arguments: { deviceId, processId: 32, windowId: '600' } },
    { name: 'mobile_get_viewport', arguments: { deviceId: 'chrome:page' } },
  ]);
});

test('waits for a desktop window and rejects ambiguous matches', async t => {
  const window = { processId: 32, windowId: '600', title: 'Orbit', focused: false };
  let reads = 0;
  const { bot, calls } = await connect(t, () => {
    const windows = [{ ...window, processId: 33 }];
    if (++reads >= 2) windows.push(window);
    if (reads >= 3) windows.push({ ...window, windowId: '601' });
    return structured({ windows });
  });
  const desktop = bot.device('macos-host');
  assert.deepEqual(await desktop.waitForWindow({ processId: 32, title: 'Orbit' }, { timeout: 1_000 }), window);
  await assert.rejects(desktop.waitForWindow({ processId: 32 }), /Multiple windows match PID 32/);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.name === 'mobile_list_windows'));
});

test('scrolls in either direction while keeping the touch path inside the region', async t => {
  const { bot, calls } = await connect(t, () => undefined);
  const device = bot.device('emulator-5556');
  const bounds = { left: 10, top: 20, right: 110, bottom: 220 };
  await device.scrollWithin(bounds, { x: 0, y: 100 });
  await device.scrollWithin(bounds, { x: 0, y: -100 });
  await assert.rejects(device.scrollWithin(bounds, { x: 0, y: 200 }), RangeError);
  assert.deepEqual(calls, [
    { name: 'mobile_scroll', arguments: { deviceId: device.id, x: 60, y: 170, deltaX: 0, deltaY: 100 } },
    { name: 'mobile_scroll', arguments: { deviceId: device.id, x: 60, y: 70, deltaX: 0, deltaY: -100 } },
  ]);
});

test('polls a fresh snapshot and clicks one exact ID when it becomes enabled', async t => {
  let reads = 0;
  const { bot, calls } = await connect(t, (name, args) => {
    if (name !== 'mobile_list_elements_on_screen') return;
    assert.equal(args.source, 'native');
    assert.equal(args.filter, 'login-submit');
    return structured({ elements: [
      element('login-submit-secondary'),
      element('login-submit', { enabled: ++reads > 1 }),
    ] });
  });
  const device = bot.device('emulator-5556');
  await device.getByTestId('login-submit').click({ timeout: 2_000 });
  assert.equal(reads, 2);
  assert.deepEqual(calls.at(-1), {
    name: 'mobile_click_on_screen_at_coordinates',
    arguments: { deviceId: device.id, x: 20, y: 30 },
  });
});

test('clicks the portion of a native element inside the viewport', async t => {
  let reads = 0;
  const { bot, calls } = await connect(t, name => {
    if (name === 'mobile_list_elements_on_screen') {
      const left = ++reads === 1 ? 90 : 40;
      return structured({ elements: [element('checkbox', { bounds: { left, right: 120, top: 30, bottom: 60 } })] });
    }
  });
  const device = bot.device('simulator-fixture');
  const viewport = { left: 0, right: 60, top: 0, bottom: 40 };
  await device.getByTestId('checkbox').click({ within: viewport, timeout: 1_000 });
  assert.equal(reads, 2);
  assert.deepEqual(calls.at(-1), {
    name: 'mobile_click_on_screen_at_coordinates', arguments: { deviceId: device.id, x: 50, y: 35 },
  });
});

test('falls back after client-side matching, handles regex and rejects ambiguities before input', async t => {
  const { bot, calls } = await connect(t, (name, { source, elementType }) => {
    if (name !== 'mobile_list_elements_on_screen') return;
    assert.equal(elementType, 'button');
    const elements = source === 'native'
      ? [element('other', { text: 'キャンセル' })]
      : [element('done-1', { contentDescription: '戻 る' }), element('done-2', { text: 'Back' })];
    return structured({ elements });
  });
  const back = bot.device('emulator-5556').getByRole('button', { name: /^(Back|戻\s*る)$/g });
  await assert.rejects(back.click(), /matched 2 elements/);
  await back.last().longPress({ durationMs: 650 });
  assert.deepEqual(calls.map(call => call.arguments.source), ['native', 'flutter', 'native', 'flutter', undefined]);
  assert.equal(calls.at(-1).arguments.gesture, 'long_press');
  assert.equal(calls.at(-1).arguments.durationMs, 650);
});

test('fills a text field with a tap, clear, and literal input in its document context', async t => {
  const webContext = { framePath: [{ name: 'account-form' }] };
  const { bot, calls } = await connect(t, name => {
    if (name === 'mobile_list_elements_on_screen') return structured({
      elements: [element('email-field', { elementType: 'textField', webContext })],
    });
  });
  const device = bot.device('chrome:page');
  const text = '日本語 ${env:FIXTURE_VALUE}';
  const editor = device.locator({ testId: 'email-field', role: 'textbox' });
  await editor.fill(text);
  assert.deepEqual(calls.slice(1), [
    { name: 'mobile_click_on_screen_at_coordinates', arguments: { deviceId: device.id, x: 20, y: 30, webContext } },
    { name: 'mobile_type_keys', arguments: { deviceId: device.id, text: '', clear: true, webContext } },
    { name: 'mobile_type_keys', arguments: { deviceId: device.id, text, webContext } },
  ]);
  calls.length = 0;
  await editor.fill('');
  assert.equal(calls.length, 3, 'empty fill ends after clear');
});

test('waits for focus and reacquires the editor if clearing rebuilds it', async t => {
  let focused = false;
  let firstClear = true;
  let webContext = { elementRef: 'initial' };
  const { bot, calls } = await connect(t, (name, args) => {
    if (name === 'mobile_list_elements_on_screen') return structured({
      elements: [element('email', { elementType: 'textField', focused, webContext })],
    });
    if (name === 'mobile_click_on_screen_at_coordinates') focused = true;
    if (name === 'mobile_type_keys' && args.clear) {
      if (firstClear) {
        firstClear = false;
        focused = false;
        return {
          isError: true,
          content: [{ type: 'text', text: 'invalid input: Focus an editable field before clearing text' }],
        };
      }
      focused = false;
      webContext = { elementRef: 'rebuilt' };
    }
  });
  const editor = bot.device('chrome:page').locator({ testId: 'email', role: 'textbox' });
  assert.deepEqual(await editor.boundingBox(), { x: 10, y: 20, width: 20, height: 20 });
  await editor.fill('qa@example.org');
  const actions = calls.filter(call => call.name !== 'mobile_list_elements_on_screen');
  assert.deepEqual(actions.map(call => call.name), [
    'mobile_click_on_screen_at_coordinates', 'mobile_type_keys',
    'mobile_click_on_screen_at_coordinates', 'mobile_type_keys',
    'mobile_click_on_screen_at_coordinates', 'mobile_type_keys',
  ]);
  assert.deepEqual(actions.at(-1).arguments.webContext, { elementRef: 'rebuilt' });
});

test('verified fill polls for the exact value and preserves empty input', async t => {
  const text = '日本語 🎉 á';
  let value = 'previous';
  let pending;
  const { bot, calls } = await connect(t, (name, args) => {
    if (name === 'mobile_list_elements_on_screen') {
      const snapshot = structured({ elements: [element('editor', { elementType: 'textField', value })] });
      if (pending !== undefined) {
        value = pending;
        pending = undefined;
      }
      return snapshot;
    }
    if (name === 'mobile_type_keys') {
      value = args.clear ? '' : args.text.slice(0, 3);
      pending = args.clear ? undefined : args.text;
    }
  });
  const editor = bot.device('chrome:page').getByTestId('editor');
  await editor.fill(text, { verify: true });
  assert.equal(await editor.inputValue(), text);
  await editor.fill('', { verify: true });
  assert.equal(await editor.inputValue(), '');
  assert.deepEqual(calls.filter(call => call.name === 'mobile_type_keys').map(call => call.arguments.text), ['', text, '']);
});

test('unreadable editor values time out without retyping or disclosing the expected value', async t => {
  const text = 'unobservable fixture value';
  const { bot, calls } = await connect(t, name => {
    if (name === 'mobile_list_elements_on_screen') {
      return structured({ elements: [element('editor', { elementType: 'textField', text: 'Editor' })] });
    }
  });
  const editor = bot.device('iphone:fixture').getByTestId('editor');
  await assert.rejects(editor.inputValue({ timeout: 400 }), LocatorTimeoutError);
  await assert.rejects(editor.fill(text, { verify: true, timeout: 400 }), error =>
    error instanceof LocatorTimeoutError && error.message.includes('exact editor value') && !error.message.includes(text),
  );
  assert.equal(calls.filter(call => call.name === 'mobile_type_keys' && !call.arguments.clear).length, 1);
});

test('does not mistake tool errors or truncated snapshots for absence', async t => {
  const { bot, calls } = await connect(t, (_name, args) => {
    if (args.filter === 'rpc') return { error: { code: -32602, message: 'Invalid params' } };
    if (args.filter === 'tool') return { isError: true, content: [{ type: 'text', text: 'device locked' }] };
    if (args.filter === 'large') return structured({ elements: Array.from({ length: 100 }, () => element('large')) });
    return structured({ elements: [] });
  });
  const device = bot.device('emulator-5556');
  await assert.rejects(device.getByTestId('rpc').count(), /MCP error -32602/);
  await assert.rejects(device.getByTestId('tool').waitFor({ state: 'hidden' }), /device locked/);
  assert.equal(calls.length, 2, 'errors are not retried through the Flutter source');
  await assert.rejects(device.getByTestId('large').count(), /query limit/);
  await assert.rejects(device.getByTestId('missing').waitFor({ timeout: 120 }), LocatorTimeoutError);
});

test('retries Flutter Web readiness errors before evaluating an absence check', async t => {
  let reads = 0;
  const { bot } = await connect(t, () => {
    if (++reads === 1) return {
      isError: true,
      content: [{ type: 'text', text: 'Flutter Web accessibility did not become ready within 3500 ms' }],
    };
    return structured({ elements: [] });
  });
  await bot.device('chrome:page', { source: 'native' }).getByTestId('dialog')
    .waitFor({ state: 'hidden', timeout: 2_000 });
  assert.equal(reads, 2);
});

test('saves screenshot bytes locally and accepts a full MCP URL', async t => {
  const data = Buffer.from('fake test image');
  const fixture = await serveMcp(() => ({
    content: [{ type: 'image', mimeType: 'image/png', data: data.toString('base64') }],
  }));
  t.after(() => fixture.close());
  await assert.rejects(DeviceBot.connect({ url: fixture.url + '/mcp/', token: 'wrong' }), /HTTP 401/);
  const bot = await DeviceBot.connect({ url: fixture.url + '/mcp', token });
  const directory = await mkdtemp(join(tmpdir(), 'device-bot-ts-'));
  try {
    const path = join(directory, 'evidence', 'screen.png');
    assert.deepEqual(await bot.device('emulator-5556').screenshot({ path }), data);
    assert.deepEqual(await readFile(path), data);
  } finally {
    await bot.close();
    await rm(directory, { recursive: true, force: true });
  }
});
