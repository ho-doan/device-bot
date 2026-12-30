# Android UI tree helper

`ui-tree-helper.apk` is embedded in the Device Bot binary. It has no launcher
activity. Instrumentation targets its own APK and uses public APIs on
Android 12 (API 31) and later to read the active accessibility tree. The
request protocol only reads snapshots. The helper binds device loopback,
authenticates a single backend connection and exits when that connection closes.

To rebuild the APK, use a JDK, Android platform 34 and Android Build Tools
36.0.0. Point `ANDROID_SDK_ROOT` at the SDK and run `sh build.sh` in this
directory. The script signs and verifies the APK. A signing key is generated
locally when the configured keystore does not exist. Use
`DEVICE_BOT_UI_TREE_KEYSTORE` and `DEVICE_BOT_UI_TREE_STOREPASS` to select
a keystore and its password. Store signing keys outside the repository.

The installed package is identified by the APK bytes and its versioned
package name. Bump the package name in the manifest, Java sources and
`src/ui_tree.rs` when distributing a changed APK. For local testing against
another build of the same package, uninstall the old helper before running
the new backend.

Enable the helper with `DEVICE_BOT_ANDROID_UI_HELPER=1`. The
[server README](../../../README.md) describes its lifecycle and fallback.
