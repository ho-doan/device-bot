# Accessibility Lint

Dart Analyzer plugin for making Flutter Web widgets easier to find through
browser accessibility roles and identifiers. The plugin only analyzes source
files under `lib/`.

```yaml
plugins:
  accessibility_lint:
    path: ../../packages/accessibility_lint
    diagnostics:
      enable_web_semantics: true
      web_heading_semantics: true
      web_control_identifier: true
      web_navigation_landmark: true
      web_live_region_role: true
      web_button_progress_semantics: true
      web_selectable_text: true
```

Adjust the path relative to the consumer's `analysis_options.yaml`. Run
`flutter analyze --no-fatal-infos` to review suggestions without treating them
as CI failures. Restart the Dart Analysis Server after changing plugin
configuration. The plugin is loaded separately from the app's Pub dependencies.

| Diagnostic | Suggestion |
| --- | --- |
| `enable_web_semantics` | For a web build that needs accessible nodes on startup, activate semantics before `runApp` and retain the handle. This rule looks for direct Flutter calls in `main`. Activation through a helper or conditional flow needs manual review. |
| `web_heading_semantics` | Review heading semantics for `Text` and `RichText` using Material headline, display or title styles. The rule also flags an explicit `fontSize` or `fontWeight` in `TextStyle` and `copyWith`, including on a root rich-text span. |
| `web_control_identifier` | Give supported buttons, inputs, switches and checkboxes a stable `Semantics.identifier`. The rule recognizes direct semantic wrappers, `MergeSemantics` and the Orbit example's `IdentifiedControl`. An ID on the enclosing form or a Flutter `ValueKey` alone does not identify the control in the web DOM. |
| `web_navigation_landmark` | Wrap navigation rails, bars and drawers in a named `SemanticsRole.navigation` landmark so browser users and tests can locate the region. The rule recognizes direct semantic wrappers. |
| `web_live_region_role` | Choose an explicit role such as alert for urgent errors or status for non-urgent updates. Flutter's alert and status roles already announce updates, so omit `liveRegion: true` when using those roles. |
| `web_button_progress_semantics` | Review a progress indicator inside a button. A decorative spinner should leave the button's role and disabled state in the accessibility tree. |
| `web_selectable_text` | Review read-only `SelectableText` on the web. Where browser text access matters, test whether `SelectionArea` with `Text` preserves both selection and readable text. |

Flutter Web exposes a Semantics identifier as `flt-semantics-identifier`.
In a Flutter Playwright project, set `use.testIdAttribute` to that attribute
for `getByTestId`. Use stable unique values for controls on the same screen.
Check the browser's accessibility tree to confirm roles and IDs. The lints
cannot establish that dynamic IDs are unique or that interactions match HTML.

The heading rule follows final and const style aliases in the same library and
reads imported constant styles when the analyzer can resolve them. Changes to
color or decoration alone do not trigger the rule. An info diagnostic requests
a review. The same typography can be used for headings, counters, logos and
labels. Headings styled through inherited typography or runtime functions still
need manual review.

Run `dart pub get`, `dart analyze` and `dart test` in this package to check
the plugin.

- [Dart Analyzer plugins](https://dart.dev/tools/analyzer-plugins)
- [Flutter Web accessibility](https://docs.flutter.dev/ui/accessibility/web-accessibility)
- [Flutter Semantics identifier](https://api.flutter.dev/flutter/semantics/SemanticsProperties/identifier.html)
