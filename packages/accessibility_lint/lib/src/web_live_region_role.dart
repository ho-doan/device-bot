import 'package:analyzer/analysis_rule/analysis_rule.dart';
import 'package:analyzer/analysis_rule/rule_context.dart';
import 'package:analyzer/analysis_rule/rule_visitor_registry.dart';
import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/ast/visitor.dart';
import 'package:analyzer/error/error.dart';

import 'flutter_widgets.dart';

class WebLiveRegionRole extends AnalysisRule {
  WebLiveRegionRole()
    : super(
        name: code.lowerCaseName,
        description: 'Reviews live regions for an explicit accessibility role.',
      );

  static const code = LintCode(
    'web_live_region_role',
    'Review the accessibility role of this live region.',
    correctionMessage:
        'Use SemanticsRole.alert for urgent errors or SemanticsRole.status for non-urgent updates where appropriate. Both roles announce updates without liveRegion: true.',
  );

  @override
  LintCode get diagnosticCode => code;

  @override
  void registerNodeProcessors(
    RuleVisitorRegistry registry,
    RuleContext context,
  ) {
    if (context.isInLibDir) {
      registry.addInstanceCreationExpression(this, _LiveRegionVisitor(this));
    }
  }
}

class _LiveRegionVisitor extends SimpleAstVisitor<void> {
  _LiveRegionVisitor(this.rule);

  final WebLiveRegionRole rule;

  @override
  void visitInstanceCreationExpression(InstanceCreationExpression node) {
    if (!isFlutterWidget(node, 'Semantics')) return;
    final live = namedArgument(node, 'liveRegion');
    if (live is! BooleanLiteral || !live.value) return;
    final role = namedArgument(node, 'role');
    final roleName = switch (role) {
      PrefixedIdentifier(:final identifier) => identifier.name,
      PropertyAccess(:final propertyName) => propertyName.name,
      _ => null,
    };
    if (role == null ||
        role is NullLiteral ||
        roleName == 'alert' ||
        roleName == 'status' ||
        roleName == 'none') {
      rule.reportAtNode(node.constructorName);
    }
  }
}
