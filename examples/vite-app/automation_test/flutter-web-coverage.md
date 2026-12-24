# Orbit IT cases on Flutter Web

The Flutter suite uses the same product flows as the [Vite suite](orbit.e2e.ts).
Run the [Flutter Web build and Playwright commands](../README.md#compare-it-01-on-vite-and-flutter-web).
Remove the IT-01 filter to run all cases. Use `--trace on` to retain traces
for successful runs as well.

| IT | Chromium checks | Dart lint or supporting check |
| --- | --- | --- |
| 01 | Demo startup, initial task count and exactly one named Workspace landmark at 800 and 799 px | `web_navigation_landmark` detects an unlabelled navigation rail or bar. The Flutter config reads the existing Flutter ID through `getByTestId`. |
| 02 | Empty and invalid validation, named alert, and successful correction | `web_live_region_role` flags an untyped live region. The alert role supplies its own live behavior. Scope field error text to the form viewport because the browser can also expose an announcement. |
| 03 | Tab transfers focus, toggling visibility keeps the value, and Enter submits | Playwright exercises actual browser focus and keyboard behavior. Existing identifier and control semantics checks cover the static markup. |
| 04 | Disabled submit and fields during sign-in, named rejection alert, preserved input and retry | `web_button_progress_semantics` detects a spinner nested in the submit button. Excluding the decorative spinner retains the button's role, ID and disabled state. |
| 05 | Reject password case and whitespace variants, normalize email, then sign in | Reuses the alert and submit button checks for every attempt. Playwright verifies the literal input values and outcomes. |
| 06 | Reset field validation, keyboard submit, disabled controls while busy, and reusing the original password | Reuses the live-region and loading-control rules. The existing Dart submit actions and keyboard semantics support the flow. |
| 07 | Protected Account route, preserve `from` through reset cancellation and completion, then log in | `web_selectable_text` detects the account email rendering that exposed an empty textbox in Chromium. Playwright validates the decoded hash route as well as the readable account identity. |
| 08 | Checkbox state, counter, ARIA progress, reset on returning to Overview and three Account entry points | The selectable email check applies after every entry. Flutter widget tests verify the text decoration and progress value. Canvas-rendered text does not have the React app's CSS decoration property. |
| 09 | Sign out, hide signed-in content, return to Account on re-login and protect both routes | The selectable email check applies before and after re-login. Playwright verifies session and route behavior. |

The browser run checks reset and sign-in behavior with Orbit's in-memory demo.
The results do not cover native IME behavior or request counts.
