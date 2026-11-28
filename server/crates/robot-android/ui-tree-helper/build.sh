#!/bin/sh
set -eu
umask 077

cd "$(dirname "$0")"
sdk="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
tools="$sdk/build-tools/${ANDROID_BUILD_TOOLS_VERSION:-36.0.0}"
platform="$sdk/platforms/android-34/android.jar"
keystore="${DEVICE_BOT_UI_TREE_KEYSTORE:-$HOME/.android/device-bot-ui-tree.jks}"
storepass="${DEVICE_BOT_UI_TREE_STOREPASS:-android}"
export DEVICE_BOT_UI_TREE_STOREPASS="$storepass"

if [ ! -f "$platform" ] || [ ! -x "$tools/aapt2" ]; then
    echo "Set ANDROID_SDK_ROOT to an SDK with platforms;android-34 and build-tools;36.0.0" >&2
    exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes" "$work/dex"
javac --release 8 -Xlint:-options -classpath "$platform" -d "$work/classes" \
    TreeInstrumentation.java TreeSnapshot.java
jar cf "$work/helper.jar" -C "$work/classes" .
"$tools/d8" --lib "$platform" --min-api 34 --output "$work/dex" "$work/helper.jar"
"$tools/aapt2" link -o "$work/unsigned.apk" -I "$platform" --manifest AndroidManifest.xml
zip -qj "$work/unsigned.apk" "$work/dex/classes.dex"
"$tools/zipalign" -f 4 "$work/unsigned.apk" "$work/aligned.apk"

if [ ! -f "$keystore" ]; then
    mkdir -p "$(dirname "$keystore")"
    keytool -genkeypair -keystore "$keystore" -alias device-bot-ui-tree -keyalg RSA \
        -keysize 2048 -validity 10000 -dname "CN=Device Bot UI Tree Helper" \
        -storepass:env DEVICE_BOT_UI_TREE_STOREPASS
fi
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias device-bot-ui-tree \
    --ks-pass env:DEVICE_BOT_UI_TREE_STOREPASS --v4-signing-enabled false \
    --out "$work/signed.apk" "$work/aligned.apk"
"$tools/apksigner" verify "$work/signed.apk"
cp "$work/signed.apk" ui-tree-helper.apk
