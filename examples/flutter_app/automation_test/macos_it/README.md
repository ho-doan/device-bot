# Orbit Flutter macOS through Device Bot

This suite runs IT-01 through IT-09 on the native Orbit macOS app. Each case
starts with a fresh app process because Orbit keeps its demo session in memory.
The profile uses the Flutter bridge to find controls and edit the focused
field. It temporarily reveals password fields to verify their values, then
restores the masked state.

## Run

From the repository root, use a Device Bot build that includes the Flutter
macOS text editing workaround. macOS Accessibility permission enables input
and Screen Recording permission enables screenshots.

```sh
cargo build --manifest-path server/Cargo.toml --locked -p device-bot
(cd examples/flutter_app && flutter build macos --debug)

suite=examples/flutter_app/automation_test/macos_it
bot=server/target/debug/device-bot
"$bot" run --dry-run --profiles "$suite/profiles.yaml" --target macos \
  --device macos:1:1 "$suite"/it-0*.yaml
```

Open a new Orbit process using LaunchServices.

```sh
open -n -a "$PWD/examples/flutter_app/build/macos/Build/Products/Debug/flutter_app.app"
```

Use `mobile_list_running_apps` and `mobile_list_windows` on `macos-host` to
find the Orbit process and window. Keep the default 800 × 600 content size so
the scroll steps and desktop navigation rail match the replay. Keep the Orbit
window unobstructed during the run.

```sh
orbit_pid='<Orbit process ID>'
orbit_window='<Orbit window ID>'
orbit_device="macos:$orbit_pid:$orbit_window"
orbit_manifest="$HOME/Library/Containers/com.example.flutterApp/Data/tmp/device-bot-flutter/$orbit_pid.json"
export DEVICE_BOT_FLUTTER_ENDPOINTS="$(jq -c --arg id "$orbit_device" '{($id): .}' "$orbit_manifest")"

"$bot" run --profiles "$suite/profiles.yaml" --target macos \
  --device "$orbit_device" --artifacts artifacts/orbit-macos "$suite/it-02.yaml"
```

Repeat the live command for IT-01 through IT-09. Quit and reopen Orbit before
each case, then refresh the PID, window ID and bridge mapping. Reports and
screenshots can contain the example's demo credentials.

## Comparison with the web suite

The recorded live runs were **2 PASS, 7 PARTIAL, 0 FAIL on macOS** and
**3 PASS, 6 PARTIAL, 0 FAIL on web**. `PARTIAL` means the assertions run by
that flow passed and the report records a coverage limitation.

| Case | [Web](../web_it/README.md) | macOS | Coverage difference |
| --- | --- | --- | --- |
| IT-01 | PARTIAL | PARTIAL | Both check the workspace, initial count and navigation controls. The macOS run uses the 800 px rail. The responsive breakpoint and landmark are checked separately in Playwright. |
| IT-02 | PASS | PASS | Both verify invalid credentials, field correction and successful login. |
| IT-03 | PARTIAL | PARTIAL | Both verify password visibility and retained text. Playwright covers Tab traversal and Enter submission. |
| IT-04 | PASS | PARTIAL | Both check the disabled submit button, preserved input and retry. The web DOM also exposes the disabled email and password fields, which the macOS Flutter bridge omits while loading. |
| IT-05 | PASS | PASS | Both verify that password case and whitespace matter and that the app normalizes email. |
| IT-06 | PARTIAL | PARTIAL | Both submit reset with the button. The macOS bridge also omits the disabled email field during the request. |
| IT-07 | PARTIAL | PARTIAL | Web starts from a protected Account URL. macOS creates the same pending destination by signing out from Account before checking reset and return through the UI. |
| IT-08 | PARTIAL | PARTIAL | Both verify task states, counters and Account entry points. Web also reads the progress semantics label. The macOS bridge exposes the counter text. |
| IT-09 | PARTIAL | PARTIAL | Both verify sign-out and return to Account. The web flow also opens the protected URLs directly. |
