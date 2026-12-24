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
        description: 'Reviews text that may need heading semantics.',
      );

  static const code = LintCode(
    'web_heading_semantics',
    'Review whether this styled text needs heading semantics.',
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
      registry.addInstanceCreationExpression(
        this,
        _HeadingVisitor(this, context),
      );
    }
  }
}

class _HeadingVisitor extends SimpleAstVisitor<void> {
  _HeadingVisitor(this.rule, this.context);

  final WebHeadingSemantics rule;
  final RuleContext context;

  late final _initializers = _StyleInitializers(context.allUnits).values;

  @override
  void visitInstanceCreationExpression(InstanceCreationExpression node) {
    if (!isFlutterWidget(node, 'Text') && !isFlutterWidget(node, 'RichText')) {
      return;
    }
    if (semanticsWrappers(node).any(_declaresHeading)) return;
    if (_hasHeadingSignal(namedArgument(node, 'style'), {}) ||
        _richTextHasHeadingSignal(node)) {
      rule.reportAtNode(node.constructorName);
    }
  }

  bool _richTextHasHeadingSignal(InstanceCreationExpression node) {
    Expression? span;
    if (isFlutterWidget(node, 'RichText')) {
      span = namedArgument(node, 'text');
    } else if (node.constructorName.name?.name == 'rich') {
      final arguments = node.argumentList.arguments;
      if (arguments.isNotEmpty) {
        span = arguments.first.argumentExpression.unParenthesized;
      }
    }
    return span is InstanceCreationExpression &&
        isFlutterWidget(span, 'TextSpan') &&
        _hasHeadingSignal(namedArgument(span, 'style'), {});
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

  bool _hasHeadingSignal(
    Expression? expression,
    Set<VariableElement> visiting,
  ) {
    if (expression is InstanceCreationExpression) {
      return isFlutterWidget(expression, 'TextStyle') &&
          _hasTypographyOverride(expression.argumentList);
    }
    if (expression is MethodInvocation) {
      final method = expression.methodName.element;
      if (method is MethodElement &&
          method.name == 'copyWith' &&
          method.enclosingElement?.name == 'TextStyle' &&
          isFlutterLibrary(method.library)) {
        return _hasTypographyOverride(expression.argumentList) ||
            _hasHeadingSignal(expression.target?.unParenthesized, visiting);
      }
    }
    if (expression is ConditionalExpression) {
      return _hasHeadingSignal(
            expression.thenExpression.unParenthesized,
            visiting,
          ) ||
          _hasHeadingSignal(
            expression.elseExpression.unParenthesized,
            visiting,
          );
    }

    final accessor = switch (expression) {
      PropertyAccess(:final propertyName) => propertyName,
      PrefixedIdentifier(:final identifier) => identifier,
      SimpleIdentifier() => expression,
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
        'titleLarge',
        'titleMedium',
        'titleSmall',
      }.contains(accessor?.name);
    }

    final variable = switch (element) {
      GetterElement(:final variable) => variable,
      VariableElement() => element,
      _ => null,
    };
    if (variable == null || !visiting.add(variable)) return false;
    try {
      final initializer =
          _initializers[variable] ?? variable.constantInitializer;
      return _hasHeadingSignal(initializer?.unParenthesized, visiting);
    } finally {
      visiting.remove(variable);
    }
  }

  bool _hasTypographyOverride(ArgumentList arguments) {
    return const ['fontSize', 'fontWeight'].any((name) {
      final value = namedArgumentIn(arguments, name);
      return value != null && value is! NullLiteral;
    });
  }
}

class _StyleInitializers extends RecursiveAstVisitor<void> {
  _StyleInitializers(List<RuleContextUnit> units) {
    for (final unit in units) {
      unit.unit.accept(this);
    }
  }

  final values = <VariableElement, Expression>{};

  @override
  void visitVariableDeclaration(VariableDeclaration node) {
    final variable = node.declaredFragment?.element;
    final initializer = node.initializer;
    if (variable != null &&
        initializer != null &&
        (node.isFinal || node.isConst)) {
      values[variable] = initializer;
    }
    super.visitVariableDeclaration(node);
  }
}
