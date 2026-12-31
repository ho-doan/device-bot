# Device Bot TypeScript SDK

Use `@device-bot/sdk` to drive a device through Device Bot HTTP MCP. Use
`@device-bot/sdk/test` for Playwright Test fixtures, retrying assertions,
`test.step`, and reporter attachments. The SDK requires Node.js 22 or later
and a Device Bot server with the MCP device tools, such as Device Bot 0.1.29.

## Set up

Build a package from a Device Bot checkout and install the tarball in your test project.

```sh
cd packages/device-bot-ts
npm ci
npm pack
```

```sh
npm install -D /path/to/device-bot/packages/device-bot-ts/device-bot-sdk-0.1.2.tgz @playwright/test
```

For standalone scripts, install the tarball by itself. Start an HTTP server
and give the test process the same bearer token.

```sh
DEVICE_BOT_AUTH=local-qa-token device-bot mcp --listen 127.0.0.1:3337
```

Set `DEVICE_BOT_AUTH=local-qa-token` in the test shell. The SDK defaults to
`http://127.0.0.1:3337/mcp`. Set `DEVICE_BOT_URL` to use a different server.
The target device or Chrome installation belongs to the server machine.

## Publish to npm

Run these commands from `packages/device-bot-ts` using an npm account with
publish access to the `@device-bot` scope. The package builds during publication.

```sh
npm login --registry https://registry.npmjs.org
npm run publish:npm -- --dry-run
npm run publish:npm
```

## Playwright Test

```ts
// device-bot.config.ts
import { defineConfig, type DeviceBotTestOptions } from '@device-bot/sdk/test';

export default defineConfig<DeviceBotTestOptions>({
  workers: 1,
  use: { deviceBotOptions: { deviceId: 'emulator-5556' } },
});
```

```ts
import { expect, test } from '@device-bot/sdk/test';

test('open the Orbit demo workspace', async ({ device }, testInfo) => {
  await device.launchApp('com.example.flutter_app');
  await test.step('Open the demo workspace', async () => {
    await device.getByTestId('demo-button').click();
    await expect(device.getByText('A fresh start, Alex.', { exact: true }).first()).toBeVisible();
  });
  await testInfo.attach('workspace', {
    body: await device.screenshot(),
    contentType: 'image/png',
  });
});
```

Set `deviceBotOptions.chromeUrl` to
boot a Chrome page and navigate at the start of each test. For an existing
device, pass `deviceId` in the config or set `DEVICE_BOT_DEVICE_ID`. Each test
that uses the fixture gets an MCP session that is released during teardown.
For a shared native device, run one worker and set up app state in a hook.
The SDK uses Device Bot for browser control, so these fixtures do not need a
Playwright browser download.

### Record device video

For tests that use the `device` fixture, set `deviceBotOptions.video` to `'on'`
to attach `device-video.mp4` to each test report. Use `'retain-on-failure'` to
download and attach the video only when the test outcome differs from its expected
status. The MCP server stores the original recording in its artifact directory.
The default is `'off'`.

```ts
export default defineConfig<DeviceBotTestOptions>({
  workers: 1,
  use: { deviceBotOptions: { deviceId: 'emulator-5556', video: 'retain-on-failure' } },
});
```

The fixture starts recording after selecting the device and finalizes the video
before closing the MCP session. Recording requires a target that supports screen
recording and a Device Bot server with `mobile_read_screen_recording_chunk`.
Check `device.capabilities()` for the target's `screenRecording` status.

### Try recording on each platform

Run the [recording example](examples/recording.spec.ts) from `packages/device-bot-ts`
after `npm ci` and `npm run build`. Each test starts recording the selected
screen, waits about two seconds, and stops recording. It downloads the MP4,
checks its file type, and attaches it to the Playwright result. This example
runs without an Orbit app.

```sh
DEVICE_BOT_RECORDING_TARGETS=chrome npx playwright test --config examples/recording.config.ts
```

Select comma-separated targets available from the MCP server configured by
`DEVICE_BOT_URL` and `DEVICE_BOT_AUTH`. The default target is `chrome`.

```powershell
$env:DEVICE_BOT_RECORDING_TARGETS = 'windows'
npx playwright test --config examples/recording.config.ts
```

| Target | Setup |
| --- | --- |
| `android` | Set `DEVICE_BOT_DEVICE_ID` to the ADB ID of a connected device or booted emulator. |
| `ios-sim` | Set `ORBIT_IOS_SIMULATOR_ID` to the UDID of a booted simulator. |
| `ios-real` | Set `DEVICE_BOT_IOS_DEVICE` to the paired iPhone's ID. Connect it over USB and make its screen available in QuickTime. |
| `macos` | Run MCP on macOS with Screen Recording permission and FFmpeg. This records the host display. |
| `windows` | Run MCP in an unlocked Windows desktop session with FFmpeg (`gdigrab` and `libx264`). This records the desktop. |
| `chrome` | Make Chrome and FFmpeg available to MCP. The test opens a dedicated Chrome page and optionally navigates to `ORBIT_WEB_URL`. |

For setup details, see the [Device Bot platform guide](../../server/README.md#platform-support-and-known-gaps).

## Standalone TypeScript

```ts
import { DeviceBot } from '@device-bot/sdk';

const bot = await DeviceBot.connect();
try {
  console.table(await bot.devices());
  const device = bot.device('emulator-5556');
  await device.launchApp('com.example.qa');
  await device.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
  await device.screenshot({ path: 'artifacts/sign-in.png' });
} finally {
  await bot.close();
}
```

| Use case | APIs |
| --- | --- |
| Start or select a target | `devices`, `bootDevice`, `device`, `openChrome`, `launchApp`, `terminateApp`, `goto` (Chrome), `listRunningApps`, `listWindows`, `waitForWindow`, `activateApp` (desktop) |
| Locate an element | `getByTestId`, `getByRole`, `getByText`, `locator({ testId, role, text, name, focused })`, `first`, `last`, `nth` |
| Interact | `click`, `dblclick`, `longPress`, `fill`, coordinate `tap`, `scroll`, `scrollWithin`, `swipe`, `pressImeAction` |
| Observe and collect evidence | `capabilities`, `count`, `isVisible`, `boundingBox`, `inputValue`, `waitFor`, `screenshot`, `elements`, `viewport` (Chrome) |
| Record device video | `device.startScreenRecording()`, `device.stopScreenRecording()`, `bot.downloadScreenRecording(recordingId, path)` |
| Assert in a test | `toBeVisible`, `toBeHidden`, `toBeEnabled`, `toBeDisabled`, `toBeFocused`, `toBeChecked`, `toHaveCount`, `toHaveText`, `toHaveValue`, with `.not` |
| Call other MCP tools | `bot.callTool(name, args)` or `device.callTool(name, args)` with the selected `deviceId` |

Use the same `DeviceBot` session to start, finalize, and download a recording.
The download writes the MP4 to a path on the SDK client's machine.

```ts
await device.startScreenRecording();
try {
  await device.getByTestId('demo-button').click();
} finally {
  const { recordingId } = await device.stopScreenRecording();
  await bot.downloadScreenRecording(recordingId, 'artifacts/sign-in.mp4');
}
```

Locators resolve against a fresh accessibility snapshot. `getByTestId` matches
the exact `resourceId` exposed by the driver, such as a Flutter Semantics
identifier, Android resource ID, or HTML `id`. `getByText` matches text or the
accessible description. `getByRole` uses Device Bot's projected element types
and the accessible description or text as the name. String text and name
selectors use case-insensitive substring matching by default. They also accept
regular expressions and support `exact: true` for strings. Use `device.elements()`
to inspect the fields a target actually exposes.

Actions wait for a single match with non-empty bounds and an enabled state.
Visibility reflects the bounds in the snapshot. Use explicit scroll or swipe
where needed. `device.scrollWithin(bounds, delta)` uses the driver's native
scroll action and keeps the touch swipe inside the supplied region.
Use `locator.click({ within: bounds })` with native screen bounds to click
the visible part of a control inside a known viewport.
Selectors combine fields on the same node. The accessibility
snapshot has no portable parent/child contract, so DOM CSS and descendant
selectors belong in browser tests. Narrow queries that reach the MCP result cap
of 100 elements. In `source: 'auto'`, the SDK checks the native tree first and
queries Flutter only when no native node matches the selector. Use
`source: 'native'` or `source: 'flutter'` to pin the lookup source.

Locator actions default to a 10-second timeout. Configure `actionTimeout` on
the device or pass `{ timeout }` in milliseconds to an action. Assertions use
Playwright's expect timeout unless overridden. Requests have a separate
`requestTimeout` limit. `count()` and `isVisible()` read the current state.
State assertions require an observed boolean, including `.not.toBeChecked()`
and `.not.toBeFocused()`. An absent element or an unreported state times out.
`toHaveText` reads the node's text field and `toHaveValue` requires the driver
to expose the editor value. Use `fill` on a locator that resolves to the
actual editor. If an ID labels a wrapper, inspect the tree for the text field
or focus it first and use `locator({ role: 'textbox', focused: true })`.
Use `fill(text, { verify: true })` when the driver exposes the editor value
and the next step depends on an exact match. The SDK waits within the same
action timeout. Use `inputValue()` to wait for and read the value, including
an empty string. For protected editors, use the outcome of the form as the
assertion.

On desktop, use `device.waitForWindow({ processId, title })` when an app may
open its window asynchronously. The title is optional for a single-window app.
Pass a Windows window to `device.activateApp(window)`. On macOS, use
`device.activateApp({ processId })` to bring the app forward. Use
`device.capabilities()` for the server's read-only readiness report. Its
statuses are `available`, `blocked`, `unsupported`, and `unknown` with a reason
for each capability. This requires a server that exposes `mobile_get_capabilities`.

## Orbit Flutter examples

[The example suite](examples/orbit.spec.ts) uses Orbit's demo app from
[`examples/flutter_app`](../../examples/flutter_app). It adapts IT-01 through
IT-09 from [the existing Orbit flows](../../examples/flutter_app/automation_test).
The same spec covers demo login, validation, password visibility and input
handling, password reset, checklist and Account navigation, and sign-out.
Web checks direct requests for protected routes. Android and iOS Simulator use
the software keyboard's Next and Done actions. If XCTest cannot see one of
those keys, the iOS report records the fallback to the corresponding control.

- **Android** — install the Orbit debug APK on an emulator and set
  `DEVICE_BOT_DEVICE_ID` to its ADB ID. The suite relaunches Orbit before each test.
- **Web** — build Orbit with `flutter build web --release --no-web-resources-cdn`
  from `examples/flutter_app`, serve `build/web`, and set `ORBIT_WEB_URL`
  to the URL of that build.
- **iOS Simulator** — boot a Simulator, install Orbit's `Runner.app`, and set
  `ORBIT_IOS_SIMULATOR_ID` to its UDID. Keep the software keyboard enabled.
  See [Orbit Simulator setup](../../examples/flutter_app/automation_test/ios_it/README.md).
- **macOS** — build and open Orbit, keep its single 800 × 600 window in the
  foreground, and set `ORBIT_MACOS_PID` to the running Orbit process ID in the test shell.
  Start the MCP server with the Orbit Flutter bridge manifest registered under
  `macos-host`. See [Orbit macOS setup](../../examples/flutter_app/automation_test/macos_it/README.md)
  for the manifest path and macOS permissions. The SDK uses the Flutter tree for
  lookup, Device Bot's macOS pointer input for focus, and System Events for
  typing. For credential replacement, the suite verifies the reported editor
  value is empty before typing the new password.
- **Windows** — from `examples/flutter_app`, run `flutter build windows --debug`.
  Set `ORBIT_WINDOWS_APP_PATH` to the absolute path of
  `build/windows/x64/runner/Debug/flutter_app.exe`. Run MCP and Playwright in
  the same unlocked Windows desktop session. The suite uses the local
  `device-bot project windows-fixture` helper to start and stop Orbit per case.
  Set `WINDOWS_DEVICE_BOT_BIN` if the matching Device Bot build is outside
  `PATH`. Close existing Orbit fixture windows before running the suite.

For the macOS SDK project, replace the PID below with Orbit's running PID and
set the manifest on the shell that starts the server:

```sh
orbit_pid=123
export ORBIT_MACOS_PID="$orbit_pid"
orbit_manifest="$HOME/Library/Containers/com.example.flutterApp/Data/tmp/device-bot-flutter/$orbit_pid.json"
export DEVICE_BOT_FLUTTER_ENDPOINTS="$(jq -c '{ "macos-host": . }' "$orbit_manifest")"
```

Keep that Orbit process open for the suite. If it restarts, update the
manifest and restart the MCP server before running the tests.

After `npm ci` and `npm run build`, run from the SDK directory:

```sh
npx playwright test --config examples/device-bot.config.ts
```

Set the variables for the targets you want to run, or use
`--project web`, `--project android`, `--project ios-sim`, `--project macos`,
or `--project windows`.

Set `ORBIT_VIDEO=on` for video attachments on every Orbit test, or
`ORBIT_VIDEO=retain-on-failure` for unexpected outcomes only. By default,
the Orbit suite runs with video disabled.

Run `npm test` to check the SDK and Playwright integration against a local MCP
test server without a physical device.
