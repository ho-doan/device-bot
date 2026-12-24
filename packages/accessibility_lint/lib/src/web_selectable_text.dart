import 'package:analyzer/analysis_rule/analysis_rule.dart';
import 'package:analyzer/analysis_rule/rule_context.dart';
import 'package:analyzer/analysis_rule/rule_visitor_registry.dart';
import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/ast/visitor.dart';
import 'package:analyzer/error/error.dart';

import 'flutter_widgets.dart';

class WebSelectableText extends AnalysisRule {
  WebSelectableText()
    : super(
        name: code.lowerCaseName,
        description:
            'Reviews SelectableText used to display read-only content.',
      );

  static const code = LintCode(
    'web_selectable_text',
    'SelectableText can expose read-only content as a text field in Flutter Web.',
    correctionMessage:
        'For selectable display text, consider SelectionArea with a Text child and verify how the browser exposes it.',
  );

  @override
  LintCode get diagnosticCode => code;

  @override
  void registerNodeProcessors(
    RuleVisitorRegistry registry,
    RuleContext context,
  ) {
    if (context.isInLibDir) {
      registry.addInstanceCreationExpression(
        this,
        _SelectableTextVisitor(this),
      );
    }
  }
}

class _SelectableTextVisitor extends SimpleAstVisitor<void> {
  _SelectableTextVisitor(this.rule);

  final WebSelectableText rule;

  @override
  void visitInstanceCreationExpression(InstanceCreationExpression node) {
    if (isFlutterWidget(node, 'SelectableText')) {
      rule.reportAtNode(node.constructorName);
    }
  }
}
