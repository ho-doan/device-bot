// ignore_for_file: non_constant_identifier_names

import 'package:accessibility_lint/src/enable_web_semantics.dart';
import 'package:accessibility_lint/src/web_button_progress_semantics.dart';
import 'package:accessibility_lint/src/web_control_identifier.dart';
import 'package:accessibility_lint/src/web_heading_semantics.dart';
import 'package:accessibility_lint/src/web_live_region_role.dart';
import 'package:accessibility_lint/src/web_navigation_landmark.dart';
import 'package:accessibility_lint/src/web_selectable_text.dart';
import 'package:analyzer_testing/analysis_rule/analysis_rule.dart';
import 'package:test_reflective_loader/test_reflective_loader.dart';

void main() {
  defineReflectiveSuite(() {
    defineReflectiveTests(EnableWebSemanticsTest);
    defineReflectiveTests(WebHeadingSemanticsTest);
    defineReflectiveTests(WebControlIdentifierTest);
    defineReflectiveTests(WebNavigationLandmarkTest);
    defineReflectiveTests(WebLiveRegionRoleTest);
    defineReflectiveTests(WebButtonProgressSemanticsTest);
    defineReflectiveTests(WebSelectableTextTest);
  });
}

abstract class FlutterRuleTest extends AnalysisRuleTest {
  static const flutterImport = "import 'package:flutter/material.dart';\n";

  @override
  void setUp() {
    final flutter = newPackage('flutter');
    flutter.addFile('lib/material.dart', r'''
void runApp(Object widget) {}

class WidgetsFlutterBinding {
  static WidgetsFlutterBinding ensureInitialized() => WidgetsFlutterBinding();
  Object ensureSemantics() => Object();
}

class TextTheme {
  TextStyle? get headlineLarge => null;
  TextStyle? get titleLarge => null;
  TextStyle? get bodyLarge => null;
}

class TextStyle {
  const TextStyle({double? fontSize, int? fontWeight, int? color});
  TextStyle copyWith({double? fontSize, int? fontWeight}) => this;
}

class Text {
  const Text(String text, {TextStyle? style});
  const Text.rich(TextSpan text, {TextStyle? style});
}

class SelectableText {
  const SelectableText(String text);
}

class SelectionArea {
  const SelectionArea({required Object child});
}

class TextSpan {
  const TextSpan({required String text, TextStyle? style});
}

enum SemanticsRole { navigation, main, alert, status }

class NavigationRail {
  const NavigationRail();
}

class NavigationBar {
  const NavigationBar();
}

class RichText {
  const RichText({required TextSpan text});
}

class FilledButton {
  const FilledButton({Object? key, Object? child});
  const FilledButton.icon();
}

class ValueKey {
  const ValueKey(String key);
}

class Semantics {
  const Semantics({
    Object? child,
    String? identifier,
    bool? header,
    int? headingLevel,
    SemanticsRole? role,
    String? label,
    bool? liveRegion,
    bool excludeSemantics = false,
  });
}

class MergeSemantics {
  const MergeSemantics({required Object child});
}

class CircularProgressIndicator {
  const CircularProgressIndicator();
}

class ExcludeSemantics {
  const ExcludeSemantics({required Object child, bool excluding = true});
}

class Column {
  const Column({required List<Object> children});
}
''');
    newPackage('flutter_app').addFile('lib/identified_control.dart', '''
class IdentifiedControl {
  const IdentifiedControl({required String identifier, required Object child});
}
''');
    newPackage('design').addFile('lib/styles.dart', '''
import 'package:flutter/material.dart';

const pageTitle = TextStyle(fontSize: 32, fontWeight: 700);
''');
    super.setUp();
  }
}

@reflectiveTest
class WebSelectableTextTest extends FlutterRuleTest {
  @override
  void setUp() {
    rule = WebSelectableText();
    super.setUp();
  }

  Future<void> test_reportsSelectableText() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build() => const SelectableText('Account email');
''';
    await assertDiagnostics(source, [
      lint(source.indexOf('SelectableText'), 14),
    ]);
  }

  Future<void> test_acceptsSelectionAreaWithText() async {
    await assertNoDiagnostics('''
${FlutterRuleTest.flutterImport}Object build() => const SelectionArea(child: Text('Account email'));
''');
  }
}

@reflectiveTest
class WebLiveRegionRoleTest extends FlutterRuleTest {
  @override
  void setUp() {
    rule = WebLiveRegionRole();
    super.setUp();
  }

  Future<void> test_reportsLiveRegionWithoutRole() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build() => const Semantics(liveRegion: true, child: Text('Error'));
''';
    await assertDiagnostics(source, [lint(source.indexOf('Semantics('), 9)]);
  }

  Future<void> test_reportsAlertWithRedundantLiveRegion() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build() => const Semantics(
  liveRegion: true, role: SemanticsRole.alert, child: Text('Error'),
);
''';
    await assertDiagnostics(source, [lint(source.indexOf('Semantics('), 9)]);
  }

  Future<void> test_acceptsAlertAndRegularSemantics() async {
    await assertNoDiagnostics('''
${FlutterRuleTest.flutterImport}Object build() => const Column(children: [
  Semantics(role: SemanticsRole.alert, child: Text('Error')),
  Semantics(child: Text('Ordinary text')),
]);
''');
  }
}

@reflectiveTest
class WebButtonProgressSemanticsTest extends FlutterRuleTest {
  @override
  void setUp() {
    rule = WebButtonProgressSemantics();
    super.setUp();
  }

  Future<void> test_reportsSpinnerInsideButton() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build() => const FilledButton(
  child: Semantics(label: 'Please wait', child: CircularProgressIndicator()),
);
''';
    await assertDiagnostics(source, [
      lint(source.indexOf('CircularProgressIndicator'), 25),
    ]);
  }

  Future<void> test_acceptsDecorativeAndStandaloneSpinner() async {
    await assertNoDiagnostics('''
${FlutterRuleTest.flutterImport}Object build() => const Column(children: [
  FilledButton(child: ExcludeSemantics(child: CircularProgressIndicator())),
  CircularProgressIndicator(),
]);
''');
  }
}

@reflectiveTest
class WebNavigationLandmarkTest extends FlutterRuleTest {
  @override
  void setUp() {
    rule = WebNavigationLandmark();
    super.setUp();
  }

  Future<void> test_reportsMissingAndUnnamedLandmarks() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build() => const Column(children: [
  NavigationRail(),
  Semantics(role: SemanticsRole.navigation, label: ' ', child: NavigationBar()),
]);
''';
    await assertDiagnostics(source, [
      lint(source.indexOf('NavigationRail'), 14),
      lint(source.indexOf('NavigationBar'), 13),
    ]);
  }

  Future<void> test_acceptsNamedNavigationLandmark() async {
    await assertNoDiagnostics('''
${FlutterRuleTest.flutterImport}Object build() => const Semantics(
  role: SemanticsRole.navigation,
  label: 'Workspace',
  child: NavigationRail(),
);
''');
  }
}

@reflectiveTest
class EnableWebSemanticsTest extends FlutterRuleTest {
  @override
  void setUp() {
    rule = EnableWebSemantics();
    super.setUp();
  }

  Future<void> test_suggestsSemanticsBeforeRunApp() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}void main() {
  runApp(Object());
  WidgetsFlutterBinding.ensureInitialized().ensureSemantics();
}
''';
    await assertDiagnostics(source, [lint(source.indexOf('runApp'), 6)]);
  }

  Future<void> test_acceptsStartupActivation() async {
    await assertNoDiagnostics('''
${FlutterRuleTest.flutterImport}void main() {
  WidgetsFlutterBinding.ensureInitialized().ensureSemantics();
  runApp(Object());
}
''');
  }
}

@reflectiveTest
class WebHeadingSemanticsTest extends FlutterRuleTest {
  @override
  void setUp() {
    rule = WebHeadingSemantics();
    super.setUp();
  }

  Future<void> test_reportsHeadlineWithCopyWith() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build(TextTheme theme) =>
    Text('Welcome back.', style: theme.headlineLarge?.copyWith());
''';
    await assertDiagnostics(source, [lint(source.indexOf('Text('), 4)]);
  }

  Future<void> test_acceptsHeadingAndBodyText() async {
    await assertNoDiagnostics('''
${FlutterRuleTest.flutterImport}Object build(TextTheme theme) => Column(children: [
  Semantics(headingLevel: 1, child: Text('Heading', style: theme.headlineLarge)),
  Semantics(header: true, child: Text('Another heading', style: theme.headlineLarge)),
  Text('Body', style: theme.bodyLarge),
  const Text('Color only', style: TextStyle(color: 0)),
  const Text('Inherited typography', style: TextStyle(fontSize: null)),
]);
''');
  }

  Future<void> test_reportsMaterialTitle() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build(TextTheme theme) =>
    Text('Section title', style: theme.titleLarge);
''';
    await assertDiagnostics(source, [lint(source.indexOf('Text('), 4)]);
  }

  Future<void> test_reportsCustomStyleAndCopyWith() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build(TextTheme theme) => Column(children: [
  Text('Inline heading', style: TextStyle(fontSize: 32, fontWeight: 700)),
  Text('Custom heading', style: theme.bodyLarge?.copyWith(fontSize: 28)),
]);
''';
    await assertDiagnostics(source, [
      lint(source.indexOf("Text('Inline"), 4),
      lint(source.indexOf("Text('Custom"), 4),
    ]);
  }

  Future<void> test_followsLocalAndImportedStyles() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}import 'package:design/styles.dart' as design;

Object build(TextTheme theme, bool useDesign) {
  final sectionStyle = theme.titleLarge;
  final style = useDesign ? design.pageTitle : sectionStyle;
  return Column(children: [
    Text('Local alias', style: style),
    const Text('Imported constant', style: design.pageTitle),
  ]);
}
''';
    await assertDiagnostics(source, [
      lint(source.indexOf("Text('Local"), 4),
      lint(source.indexOf("Text('Imported"), 4),
    ]);
  }

  Future<void> test_reportsStyledRichText() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build() => const Column(children: [
  Text.rich(TextSpan(text: 'Title', style: TextStyle(fontSize: 32))),
  RichText(text: TextSpan(text: 'Subtitle', style: TextStyle(fontWeight: 700))),
]);
''';
    await assertDiagnostics(source, [
      lint(source.indexOf('Text.rich'), 9),
      lint(source.indexOf('RichText('), 8),
    ]);
  }

  Future<void> test_acceptsExplicitSemanticsOnCustomHeading() async {
    await assertNoDiagnostics('''
${FlutterRuleTest.flutterImport}Object build() => const Semantics(
  headingLevel: 2,
  child: Text('Custom heading', style: TextStyle(fontSize: 32)),
);
''');
  }
}

@reflectiveTest
class WebControlIdentifierTest extends FlutterRuleTest {
  @override
  void setUp() {
    rule = WebControlIdentifier();
    super.setUp();
  }

  Future<void> test_widgetKeyDoesNotExportAnId() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build() => const FilledButton(key: ValueKey('sign-in'));
''';
    await assertDiagnostics(source, [lint(source.indexOf('FilledButton'), 12)]);
  }

  Future<void> test_ignoresAncestorIdentifierAndEmptyIdentifier() async {
    final source =
        '''
${FlutterRuleTest.flutterImport}Object build() => const Semantics(identifier: 'form', child: Column(children: [
  Semantics(identifier: ' ', child: FilledButton.icon()),
]));
''';
    await assertDiagnostics(source, [lint(source.indexOf('FilledButton'), 17)]);
  }

  Future<void> test_acceptsRealSemanticsAndOrbitWrapper() async {
    await assertNoDiagnostics('''
${FlutterRuleTest.flutterImport}import 'package:flutter_app/identified_control.dart';

Object build(int index) => Column(children: [
  const MergeSemantics(child: Semantics(identifier: 'demo', child: FilledButton())),
  IdentifiedControl(identifier: 'task-\$index', child: const FilledButton.icon()),
]);
''');
  }

  Future<void> test_ignoresUnrelatedClassWithSameName() async {
    await assertNoDiagnostics('''
class FilledButton {}
Object build() => FilledButton();
''');
  }
}
