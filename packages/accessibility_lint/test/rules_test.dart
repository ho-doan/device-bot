// ignore_for_file: non_constant_identifier_names

import 'package:accessibility_lint/src/enable_web_semantics.dart';
import 'package:accessibility_lint/src/web_control_identifier.dart';
import 'package:accessibility_lint/src/web_heading_semantics.dart';
import 'package:analyzer_testing/analysis_rule/analysis_rule.dart';
import 'package:test_reflective_loader/test_reflective_loader.dart';

void main() {
  defineReflectiveSuite(() {
    defineReflectiveTests(EnableWebSemanticsTest);
    defineReflectiveTests(WebHeadingSemanticsTest);
    defineReflectiveTests(WebControlIdentifierTest);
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
  TextStyle? get bodyLarge => null;
}

class TextStyle {
  TextStyle copyWith() => this;
}

class Text {
  const Text(String text, {TextStyle? style});
}

class FilledButton {
  const FilledButton({Object? key});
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
  });
}

class MergeSemantics {
  const MergeSemantics({required Object child});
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
    super.setUp();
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
]);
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
