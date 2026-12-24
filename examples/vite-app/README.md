# Orbit — Vite + React login example

A clone of [`examples/flutter_app`](../flutter_app) with the same demo
authentication, routing, checklist, and responsive workspace.

Routes use normal paths, for example `/account`.

## Run

```sh
cd examples/vite-app
npm install
npm run dev
```

Demo credentials: **alex@orbit.demo** / **Orbit123!**.
Use **Try demo workspace** to fill the credentials and sign in immediately.

Behavior source of truth: [../flutter_app/BEHAVIOR_FLOWS.md](../flutter_app/BEHAVIOR_FLOWS.md).

## Check

```sh
npm test
npm run build
```

## Orbit browser tests

Run from this directory with port 5173 free. Playwright starts and stops Vite
and opens a fresh Chromium context per test.

```sh
npm ci
npx playwright install chromium
npm run test:e2e
npm run test:e2e -- -g IT-08
npx playwright show-report
```

[The suite](automation_test/orbit.e2e.ts) ports the Flutter example's web smoke
and IT-01 through IT-09 to HTML. Tab and Enter exercise browser focus and
submission. IT-07 opens the protected route directly. IT-09 also covers sign-out
and return to Account. This suite does not exercise the native IME or count
duplicate requests. Failures retain a screenshot and trace. Reports can contain
the fixture credentials.

### Compare IT-01 on Vite and Flutter Web

Both tests find the login and workspace headings by role, check the initial
task count, and assert one Workspace landmark at 800 and 799 px. Both call
`getByTestId()` for the desktop Sign out button.

| | [Vite case](automation_test/orbit.e2e.ts) | [Flutter Web case](automation_test/orbit.flutter.ts) |
| --- | --- | --- |
| Login route | `/login` | `/#/login` |
| Attribute used by `getByTestId()` | `data-testid` | `flt-semantics-identifier` |
| ID passed to `getByTestId()` | `rail-sign-out-control` | `rail-sign-out-button` |

The [React component](src/screens/Workspace.tsx) sets `data-testid` in JSX.
The [Flutter widget](../flutter_app/lib/screens/workspace_screen.dart) sets
`Semantics.identifier`, which Flutter exposes in its web accessibility tree.
The [Flutter Playwright config](playwright.flutter.config.ts) selects that
attribute. [Flutter identifier reference](https://api.flutter.dev/flutter/semantics/SemanticsProperties/identifier.html)

Run from this directory after installing the Playwright dependencies above.

```sh
(cd ../flutter_app && flutter build web --release --no-web-resources-cdn --output=build/playwright-flutter-web)
npm run test:e2e -- --grep IT-01 --workers=2 --repeat-each=3 --trace on --output=test-results/vite-it01
npm run test:e2e:flutter -- --grep IT-01 --workers=2 --repeat-each=3 --trace on
npx playwright show-report playwright-report
npx playwright show-report playwright-report-flutter-web
```

See [Flutter Web coverage](automation_test/flutter-web-coverage.md) for the
rest of IT-02 through IT-09, the semantics lints and runtime checks.

### Same smoke through Device Bot

Start Vite separately with `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`.
With Chrome and the Device Bot CLI installed, run from this directory in a
second terminal. The flow boots a Chrome session and selects its runtime page.

```sh
device-bot run --dry-run --profiles ../automation_test/targets.yaml --target vite --confirm fixture_ready automation_test/smoke.yaml
device-bot run --profiles ../automation_test/targets.yaml --target vite --confirm fixture_ready automation_test/smoke.yaml
```

Both smoke tests check the login heading, open the demo workspace, check its
heading and capture a screenshot. Keep `scroll_into_view: true` on the demo
button for shorter viewports.
