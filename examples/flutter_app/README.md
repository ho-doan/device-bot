# Orbit — Flutter login example

A responsive Material 3 app designed with UI/UX Pro Max: calm teal surfaces,
clear typography, accessible form controls, and a two-column desktop layout.
Supports system light/dark themes, keyboard navigation, password autofill and
scrollable layouts on phones, tablets and desktop.

## Run

```sh
cd examples/flutter_app
flutter pub get
flutter run
# Browser:
flutter run -d chrome
```

Demo credentials: **alex@orbit.demo** / **Orbit123!**.
Use **Try demo workspace** to fill the credentials and sign in immediately.
Other credentials show an authentication error.

## macOS UI map

Build Orbit from this directory with `flutter build macos --debug` and open
`build/macos/Build/Products/Debug/flutter_app.app`. The example targets macOS
12 or newer. In QC, open **UI map** for the Mac and select the Orbit window.
At the default window size, **Try demo workspace** may start below the fold.
The macOS crawler probes Orbit's scroll viewport and records a wheel step
before tapping the discovered control, so this path can be replayed without
enlarging the window.

To explore without a manual Back control, enable **Try all eligible buttons**
and enter `com.example.flutterApp` in **Fixture bundle ID**. For MCP pass
`allButtons: true` and `resetAppId: com.example.flutterApp` with the selected
`macos:<pid>:<windowId>`. The crawler can reopen Orbit and replay known routes
when it gets stuck. Orbit must have one window and open to the entry screen
again on relaunch. The scanner can locate Orbit's sandboxed Flutter bridge for
each new process without an environment override.

Without fixture mode, if native Accessibility only exposes the window chrome,
configure the sandboxed Flutter endpoint on the MCP server manually.
Get the Orbit PID and window ID with the
`mobile_list_running_apps` and `mobile_list_windows` tools, then start the server
with these values:

```sh
orbit_pid=123  # Replace with Orbit's PID.
orbit_window=456  # Replace with Orbit's window ID.
orbit_manifest="$HOME/Library/Containers/com.example.flutterApp/Data/tmp/device-bot-flutter/$orbit_pid.json"
export DEVICE_BOT_FLUTTER_ENDPOINTS="$(jq -c --arg id "macos:$orbit_pid:$orbit_window" '{($id): .}' "$orbit_manifest")"
device-bot mcp --listen 127.0.0.1:3337
```

Reconnect QC to this server and regenerate a manually configured endpoint if you relaunch Orbit.
The bridge only exposes visible controls and requires Orbit to have one window.
Orbit also opts into editing its focused Flutter field through that endpoint on
macOS. This works around [Flutter #197605](https://github.com/flutter/flutter/issues/197605),
where a native accessibility write can update the macOS value without changing
the Flutter editor. Use the same window-scoped endpoint for typing and clearing.
For a small MCP smoke scan, pass `forgot-password-button` and
`back-to-sign-in-button` in `allowedTaps`. No extra override is needed for
password-related buttons.

## Flow

See [Behavior flows (Mermaid, tiếng Việt)](BEHAVIOR_FLOWS.md) for the implemented
navigation, authentication, reset, checklist, and responsive behavior.

- `/login`: email/password validation, visibility toggle, loading/error states.
- `/forgot-password`: validates email and simulates a reset request. No email is sent.
- `/home`: protected overview with interactive daily tasks.
- `/account`: protected demo profile and sign out.
- `/`: redirects to the workspace; unknown routes show a recovery screen.

`MaterialApp.router` uses `go_router` named routes and a `ShellRoute` for shared
navigation. `DemoSession` notifies the router when authentication changes.
Opening a protected route while signed out redirects to login and preserves the
intended destination. Signing out returns to login and protects browser/back
navigation. Web deep links use Flutter's default hash URL strategy, for example
`/#/account`.

Authentication is simulated locally, with a short delay to demonstrate loading.
There is no backend, token storage, or persistent session. Restart/reload signs
out. Replace `DemoSession` with real authentication for production use.

## Check

```sh
flutter analyze
flutter test
flutter build web
```

Tests cover validation, incorrect credentials, password visibility, successful
login, protected deep links, logout, reset navigation, unknown routes, and layout
at phone/tablet/desktop sizes including large text and reduced motion.

Example GitHub Actions and GitLab CI configurations are included for using this
app as a standalone repository. They validate the app and run the nine
`automation_test/it-0*.yaml` scenarios through Rust `robot-flow`, with videos and JUnit.
See [CI setup, runner requirements and evidence](ci/README.md).

For native Android/iOS execution, see the [integration test scenarios and commands](integration_test/README.md).
The suite in `integration_test/app_flows_test.dart` exercises the app UI, routing,
demo authentication, reset, checklist, and session lifecycle on a selected device.

Design direction: flat surfaces, teal focus, 8-point spacing, restrained Material
icons; system typography keeps the example independent of network font loading.
Router reference: [go_router redirection](https://pub.dev/documentation/go_router/latest/topics/Redirection-topic.html).
