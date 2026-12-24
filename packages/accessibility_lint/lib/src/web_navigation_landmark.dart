import 'package:analyzer/analysis_rule/analysis_rule.dart';
import 'package:analyzer/analysis_rule/rule_context.dart';
import 'package:analyzer/analysis_rule/rule_visitor_registry.dart';
import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/ast/visitor.dart';
import 'package:analyzer/error/error.dart';

import 'flutter_widgets.dart';

class WebNavigationLandmark extends AnalysisRule {
  WebNavigationLandmark()
    : super(
        name: code.lowerCaseName,
        description: 'Reviews Flutter navigation widgets for a named landmark.',
      );

  static const code = LintCode(
    'web_navigation_landmark',
    'This navigation widget has no detectable named navigation landmark.',
    correctionMessage:
        'Wrap the widget in Semantics(container: true, explicitChildNodes: true, role: SemanticsRole.navigation, label: ..., child: ...).',
  );

  @override
  LintCode get diagnosticCode => code;

  @override
  void registerNodeProcessors(
    RuleVisitorRegistry registry,
    RuleContext context,
  ) {
    if (context.isInLibDir) {
      registry.addInstanceCreationExpression(this, _NavigationVisitor(this));
    }
  }
}

class _NavigationVisitor extends SimpleAstVisitor<void> {
  _NavigationVisitor(this.rule);

  final WebNavigationLandmark rule;

  @override
  void visitInstanceCreationExpression(InstanceCreationExpression node) {
    final widget = widgetClass(node);
    if (!isFlutterLibrary(widget?.library) ||
        !const {
          'BottomNavigationBar',
          'NavigationBar',
          'NavigationDrawer',
          'NavigationRail',
        }.contains(widget?.name)) {
      return;
    }
    if (!semanticsWrappers(node).any(_isNamedLandmark)) {
      rule.reportAtNode(node.constructorName);
    }
  }

  bool _isNamedLandmark(InstanceCreationExpression wrapper) {
    if (!isFlutterWidget(wrapper, 'Semantics')) return false;
    final label = namedArgument(wrapper, 'label');
    if (label == null || label is NullLiteral) return false;
    if (label is StringLiteral && label.stringValue?.trim().isEmpty == true) {
      return false;
    }
    final role = namedArgument(wrapper, 'role');
    final roleName = switch (role) {
      PrefixedIdentifier(:final identifier) => identifier.name,
      PropertyAccess(:final propertyName) => propertyName.name,
      _ => null,
    };
    return roleName == 'navigation';
  }
}
