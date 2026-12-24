import 'package:analyzer/analysis_rule/analysis_rule.dart';
import 'package:analyzer/analysis_rule/rule_context.dart';
import 'package:analyzer/analysis_rule/rule_visitor_registry.dart';
import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/ast/visitor.dart';
import 'package:analyzer/error/error.dart';

import 'flutter_widgets.dart';

class WebButtonProgressSemantics extends AnalysisRule {
  WebButtonProgressSemantics()
    : super(
        name: code.lowerCaseName,
        description: 'Reviews progress indicators nested inside a button.',
      );

  static const code = LintCode(
    'web_button_progress_semantics',
    'A progress indicator can replace the enclosing button in Flutter Web semantics.',
    correctionMessage:
        'For a decorative spinner, exclude its semantics and expose the loading name and disabled state on the button.',
  );

  @override
  LintCode get diagnosticCode => code;

  @override
  void registerNodeProcessors(
    RuleVisitorRegistry registry,
    RuleContext context,
  ) {
    if (context.isInLibDir) {
      registry.addInstanceCreationExpression(this, _ProgressVisitor(this));
    }
  }
}

class _ProgressVisitor extends SimpleAstVisitor<void> {
  _ProgressVisitor(this.rule);

  final WebButtonProgressSemantics rule;

  @override
  void visitInstanceCreationExpression(InstanceCreationExpression node) {
    if (!isFlutterWidget(node, 'CircularProgressIndicator') &&
        !isFlutterWidget(node, 'LinearProgressIndicator')) {
      return;
    }
    for (var parent = node.parent; parent != null; parent = parent.parent) {
      if (parent is FunctionBody) return;
      if (parent is! InstanceCreationExpression) continue;
      if (isFlutterWidget(parent, 'ExcludeSemantics')) {
        final excluding = namedArgument(parent, 'excluding');
        if (excluding == null ||
            (excluding is BooleanLiteral && excluding.value)) {
          return;
        }
      }
      if (isFlutterWidget(parent, 'Semantics')) {
        final exclude = namedArgument(parent, 'excludeSemantics');
        if (exclude is BooleanLiteral && exclude.value) return;
      }
      final widget = widgetClass(parent);
      if (isFlutterLibrary(widget?.library) &&
          const {
            'ElevatedButton',
            'FilledButton',
            'IconButton',
            'OutlinedButton',
            'TextButton',
          }.contains(widget?.name)) {
        rule.reportAtNode(node.constructorName);
        return;
      }
    }
  }
}
