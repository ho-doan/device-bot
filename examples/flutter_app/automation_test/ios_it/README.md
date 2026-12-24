# Orbit on iOS Simulator through Device Bot

This suite runs IT-01 through IT-09 against the native Orbit app. XCTest reads
Flutter `Semantics.identifier` values through `source: native`. The
[web suite](../web_it/README.md) reads those same IDs from the DOM, including
`email-field`, `password-field`, `sign-in-button` and `task-1-checkbox`. The iOS
profile uses XCTest labels for tabs and validation text, native scrolling for
offscreen controls, and the software keyboard for form submission.

Build Orbit with `flutter build ios --simulator --debug` from
`examples/flutter_app`. Boot an iOS Simulator and install its `Runner.app`.
Keep the Simulator software keyboard enabled. Then run from the repository root
with the matching Device Bot binary:

```sh
suite=examples/flutter_app/automation_test/ios_it
bot=server/target/debug/device-bot
simulator='<iOS Simulator UDID>'

xcrun simctl install "$simulator" examples/flutter_app/build/ios/iphonesimulator/Runner.app
"$bot" run "$suite" --platform ios-sim --device "$simulator" --dry-run
"$bot" run "$suite" --platform ios-sim --device "$simulator" \
  --rpc-timeout 100 --case-timeout 160 --artifacts "$PWD/artifacts/orbit-ios-it"
```

Each flow restarts the app process to reset its in-memory demo session. To run an
individual case, pass its file and the profile to the runner:

```sh
"$bot" run --profiles "$suite/profiles.yaml" --target ios-sim --device "$simulator" \
  --rpc-timeout 100 --case-timeout 160 "$suite/it-02.yaml"
```

With Flutter 3.41.3 and Xcode 27 on Apple Silicon, a generic Simulator build can
fail when Flutter tries to thin the framework for both `arm64` and `x86_64`.
Build the Runner workspace for the selected Simulator with `ARCHS=arm64`,
`EXCLUDED_ARCHS=x86_64` and `ONLY_ACTIVE_ARCH=YES`. If using a custom `BUILD_DIR`,
use its absolute path for Swift package framework resolution. The app from a
direct Xcode build is in `<BUILD_DIR>/Debug-iphonesimulator/Runner.app`.

| Cases | Coverage |
| --- | --- |
| IT-01–03, IT-05 | Demo workspace, validation and retry, password visibility and iOS keyboard actions, and credential normalization. |
| IT-04, IT-06 | Rejected sign-in and retry, and reset validation and completion. The brief disabled states remain covered separately. |
| IT-07, IT-09 | Account return through sign-out and re-login. The web suite covers direct protected URL entry. |
| IT-08 | Task state, counters and three Account entry points. Flutter widget tests cover the progress value and paint decoration. |

`PARTIAL` means the scoped assertions passed and the report records a coverage
limit. Reports and screenshots can contain demo credentials.
