# Orbit on Android through Device Bot

This suite runs IT-01 through IT-09 against the native Orbit app. Android reads
Flutter `Semantics.identifier` values through `source: native`. The
[web](../web_it/README.md) and [iOS](../ios_it/README.md) suites use the same
control IDs, including `email-field`, `sign-in-button` and `task-1-checkbox`.
The Android profile uses native scrolling, text entry and the software keyboard.

Build Orbit from `examples/flutter_app` with `flutter build apk --debug`.
Start an Android emulator or connect an unlocked Android device with ADB access.
Keep its software keyboard enabled. From the repository root:

```sh
suite=examples/flutter_app/automation_test/android_it
bot=server/target/debug/device-bot
device='<ADB serial>'

adb -s "$device" install -r examples/flutter_app/build/app/outputs/flutter-apk/app-debug.apk
"$bot" run "$suite" --platform android --device "$device" --dry-run
DEVICE_BOT_ANDROID_UI_HELPER=1 "$bot" run "$suite" --platform android --device "$device" \
  --rpc-timeout 100 --case-timeout 240 --artifacts "$PWD/artifacts/orbit-android-it"
```

`DEVICE_BOT_ANDROID_UI_HELPER=1` enables the bundled native tree helper on API
34 and later. The Android driver uses UIAutomator on devices without the helper.
Each flow force-stops and relaunches Orbit to reset its in-memory demo session.
To run an individual case:

```sh
DEVICE_BOT_ANDROID_UI_HELPER=1 "$bot" run --profiles "$suite/profiles.yaml" \
  --target android --device "$device" --rpc-timeout 100 --case-timeout 240 "$suite/it-02.yaml"
```

IT-04 and IT-06 record the limits of observing brief disabled states through
sequential snapshots. IT-07 and IT-09 use sign-out to set the pending Account
destination. The web suite covers direct protected URL entry. IT-08 checks
native task state and counters while Flutter widget tests cover the progress
value and line-through styling. `PARTIAL` means the scoped assertions passed
with a documented coverage limit. Screenshots and reports can contain demo
credentials.
