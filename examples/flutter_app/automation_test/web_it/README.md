# Orbit Flutter Web through Device Bot

This project runs IT-01 through IT-09 against the Flutter Web release build.
Each flow starts a Chrome session through MCP. The project serves the ZIP on a
temporary loopback URL. Chrome discovers the controls through the DOM generated
by Flutter Semantics, including IDs such as `email-field` and
`task-1-checkbox`.

The Chrome driver's `source: native` reads the browser DOM. Text field
selectors pair the Semantics ID with `element_type: textField` to select the
editable input inside its wrapper. The shared replacement recipe clears the
existing value, verifies that it is empty and reacquires focus before typing.

Run from the Device Bot repository root with Chrome, Flutter and the
[Device Bot CLI](../../../../server/README.md) installed.

```sh
(cd examples/flutter_app && flutter build web --release --no-web-resources-cdn --output=build/device-bot-web)
mkdir -p artifacts/orbit-web
(cd examples/flutter_app/build/device-bot-web && zip -qr ../../../../artifacts/orbit-web/orbit.zip .)
device-bot run examples/flutter_app/automation_test/web_it --platform web --artifact artifacts/orbit-web/orbit.zip --dry-run
device-bot run examples/flutter_app/automation_test/web_it --platform web --artifact artifacts/orbit-web/orbit.zip --artifacts artifacts/orbit-web/results
```

The suite uses Orbit's in-memory demo account. Some reports and screen images
can contain the fixture credentials. `PARTIAL` in a live report means the
scoped actions and assertions passed and the report records a coverage gap.
The project stops on a failing case.

| Case | Device Bot checks | Complementary checks |
| --- | --- | --- |
| IT-01 | Demo workspace, initial count and navigation controls | Playwright verifies the landmark and the 800/799 px breakpoint. |
| IT-02 | Required fields, invalid email, field correction and successful login | Playwright verifies the precise alert role. |
| IT-03 | Focus, password visibility, value preservation and submit | Playwright verifies Tab and Enter. |
| IT-04 | Sign-in controls lock, rejection preserves values and retry works | The flow does not count submit requests. |
| IT-05 | Password case and spaces are significant, email is normalized | Both suites verify the literal credential inputs and outcomes. |
| IT-06 | Reset validation, disabled controls, confirmation and unchanged credentials | Playwright verifies Enter on the reset field. |
| IT-07 | Protected Account entry, reset cancellation and completion, and return to Account | Playwright verifies the redirect URL and decoded `from` parameters. |
| IT-08 | Task state, counters, progress semantics and Account entry points | Flutter widget tests verify the paint-only line-through and numeric progress value. |
| IT-09 | Sign-out hides signed-in UI, re-login returns to Account, and both direct routes require authentication | Playwright verifies the redirect URLs. |

See [Flutter Web Playwright coverage](../../../vite-app/automation_test/flutter-web-coverage.md)
for the corresponding browser assertions.
