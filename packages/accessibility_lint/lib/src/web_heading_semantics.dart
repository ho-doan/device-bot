import 'package:analyzer/analysis_rule/analysis_rule.dart';
import 'package:analyzer/analysis_rule/rule_context.dart';
import 'package:analyzer/analysis_rule/rule_visitor_registry.dart';
import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/ast/visitor.dart';
import 'package:analyzer/dart/element/element.dart';
import 'package:analyzer/error/error.dart';

import 'flutter_widgets.dart';

class WebHeadingSemantics extends AnalysisRule {
  WebHeadingSemantics()
    : super(
        name: code.lowerCaseName,
        description: 'Exposes themed headings to Flutter Web semantics.',
      );

  static const code = LintCode(
    'web_heading_semantics',
    'This Text uses a heading style without heading semantics.',
    correctionMessage:
        'If this text is a heading, wrap it in Semantics(header: true, headingLevel: ..., child: ...) and choose its level in the page hierarchy.',
  );

  @override
  LintCode get diagnosticCode => code;

  @override
  void registerNodeProcessors(
    RuleVisitorRegistry registry,
    RuleContext context,
  ) {
    if (context.isInLibDir) {
      registry.addInstanceCreationExpression(this, _HeadingVisitor(this));
    }
  }
}

class _HeadingVisitor extends SimpleAstVisitor<void> {
  _HeadingVisitor(this.rule);

  final WebHeadingSemantics rule;

  @override
  void visitInstanceCreationExpression(InstanceCreationExpression node) {
    if (!isFlutterWidget(node, 'Text') ||
        !_usesHeadingStyle(namedArgument(node, 'style'))) {
      return;
    }
    if (semanticsWrappers(node).any(_declaresHeading)) return;
    rule.reportAtNode(node.constructorName);
  }

  bool _declaresHeading(InstanceCreationExpression wrapper) {
    if (!isFlutterWidget(wrapper, 'Semantics')) return false;
    final header = namedArgument(wrapper, 'header');
    final level = namedArgument(wrapper, 'headingLevel');
    return (header is BooleanLiteral && header.value) ||
        (level is IntegerLiteral &&
            level.value != null &&
            level.value! >= 1 &&
            level.value! <= 6);
  }

  bool _usesHeadingStyle(Expression? expression) {
    final accessor = switch (expression) {
      PropertyAccess(:final propertyName) => propertyName,
      PrefixedIdentifier(:final identifier) => identifier,
      _ => null,
    };

    final element = accessor?.element;
    if (element is GetterElement &&
        element.enclosingElement.name == 'TextTheme' &&
        isFlutterLibrary(element.library)) {
      return const {
        'headlineLarge',
        'headlineMedium',
        'headlineSmall',
        'displayLarge',
        'displayMedium',
        'displaySmall',
      }.contains(accessor?.name);
    }
    return expression is MethodInvocation &&
        expression.methodName.name == 'copyWith' &&
        _usesHeadingStyle(expression.target?.unParenthesized);
  }
}
