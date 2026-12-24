import 'package:analyzer/analysis_rule/analysis_rule.dart';
import 'package:analyzer/analysis_rule/rule_context.dart';
import 'package:analyzer/analysis_rule/rule_visitor_registry.dart';
import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/ast/visitor.dart';
import 'package:analyzer/error/error.dart';

import 'flutter_widgets.dart';

class EnableWebSemantics extends AnalysisRule {
  EnableWebSemantics()
    : super(
        name: code.lowerCaseName,
        description: 'Suggests activating semantics for web automation.',
      );

  static const code = LintCode(
    'enable_web_semantics',
    'Flutter Web semantics may require activation for browser automation.',
    correctionMessage:
        'For a web build that must expose semantics on startup, call WidgetsFlutterBinding.ensureInitialized().ensureSemantics() before runApp and retain its handle.',
  );

  @override
  LintCode get diagnosticCode => code;

  @override
  void registerNodeProcessors(
    RuleVisitorRegistry registry,
    RuleContext context,
  ) {
    if (context.isInLibDir) {
      registry.addFunctionDeclaration(this, _MainVisitor(this));
    }
  }
}

class _MainVisitor extends SimpleAstVisitor<void> {
  _MainVisitor(this.rule);

  final EnableWebSemantics rule;

  @override
  void visitFunctionDeclaration(FunctionDeclaration node) {
    if (node.parent is! CompilationUnit || node.name.lexeme != 'main') return;
    final calls = _BootstrapCalls();
    node.functionExpression.body.accept(calls);
    final runApp = calls.runApp;
    if (runApp == null ||
        calls.activationOffsets.any((offset) => offset < runApp.offset)) {
      return;
    }
    rule.reportAtNode(runApp.methodName);
  }
}

class _BootstrapCalls extends RecursiveAstVisitor<void> {
  MethodInvocation? runApp;
  final activationOffsets = <int>[];

  @override
  void visitFunctionExpression(FunctionExpression node) {}

  @override
  void visitMethodInvocation(MethodInvocation node) {
    final method = node.methodName.element;
    if (isFlutterLibrary(method?.library)) {
      switch (method?.name) {
        case 'runApp':
          runApp ??= node;
        case 'ensureSemantics':
          activationOffsets.add(node.offset);
      }
    }
    super.visitMethodInvocation(node);
  }
}
