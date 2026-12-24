import 'package:analyzer/analysis_rule/analysis_rule.dart';
import 'package:analyzer/analysis_rule/rule_context.dart';
import 'package:analyzer/analysis_rule/rule_visitor_registry.dart';
import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/ast/visitor.dart';
import 'package:analyzer/error/error.dart';

import 'flutter_widgets.dart';

class WebControlIdentifier extends AnalysisRule {
  WebControlIdentifier()
    : super(
        name: code.lowerCaseName,
        description: 'Suggests stable semantics IDs for actionable widgets.',
      );

  static const code = LintCode(
    'web_control_identifier',
    'This control has no detectable Semantics.identifier.',
    correctionMessage:
        'Wrap the control in Semantics(identifier: ..., child: ...) with a stable ID. Flutter Web exposes it as flt-semantics-identifier.',
  );

  @override
  LintCode get diagnosticCode => code;

  @override
  void registerNodeProcessors(
    RuleVisitorRegistry registry,
    RuleContext context,
  ) {
    if (context.isInLibDir) {
      registry.addInstanceCreationExpression(this, _ControlVisitor(this));
    }
  }
}

class _ControlVisitor extends SimpleAstVisitor<void> {
  _ControlVisitor(this.rule);

  final WebControlIdentifier rule;

  static const controlTypes = {
    'Checkbox',
    'CheckboxListTile',
    'ElevatedButton',
    'FilledButton',
    'IconButton',
    'OutlinedButton',
    'RadioListTile',
    'Switch',
    'SwitchListTile',
    'TextButton',
    'TextField',
    'TextFormField',
  };

  @override
  void visitInstanceCreationExpression(InstanceCreationExpression node) {
    final widget = widgetClass(node);
    if (!isFlutterLibrary(widget?.library) ||
        !controlTypes.contains(widget?.name)) {
      return;
    }
    if (semanticsWrappers(node).any(_hasIdentifier)) return;
    rule.reportAtNode(node.constructorName);
  }

  bool _hasIdentifier(InstanceCreationExpression wrapper) {
    final identifier = namedArgument(wrapper, 'identifier');
    if (identifier == null || identifier is NullLiteral) return false;
    if (identifier is StringLiteral) {
      final literal = identifier.stringValue;
      return literal == null || literal.trim().isNotEmpty;
    }
    return true;
  }
}
