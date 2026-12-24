import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/element/element.dart';

bool isFlutterLibrary(LibraryElement? library) {
  final uri = library?.uri;
  return uri != null &&
      uri.scheme == 'package' &&
      uri.path.startsWith('flutter/');
}

InterfaceElement? widgetClass(InstanceCreationExpression node) =>
    node.constructorName.element?.enclosingElement;

bool isFlutterWidget(InstanceCreationExpression node, String name) {
  final widget = widgetClass(node);
  return widget?.name == name && isFlutterLibrary(widget?.library);
}

Expression? namedArgument(InstanceCreationExpression node, String name) =>
    namedArgumentIn(node.argumentList, name);

Expression? namedArgumentIn(ArgumentList arguments, String name) {
  for (final argument in arguments.arguments) {
    if (argument is NamedArgument && argument.name.lexeme == name) {
      return argument.argumentExpression.unParenthesized;
    }
  }
  return null;
}

/// Follows only direct, single-child annotations. A semantic ID on an entire
/// form or list does not identify each actionable control inside it.
Iterable<InstanceCreationExpression> semanticsWrappers(
  InstanceCreationExpression widget,
) sync* {
  var child = widget;
  while (true) {
    final parent = child.parent
        ?.thisOrAncestorOfType<InstanceCreationExpression>();
    if (parent == null || namedArgument(parent, 'child') != child) return;

    final type = widgetClass(parent);
    if (type?.name == 'IdentifiedControl' &&
        type?.library.uri.toString() ==
            'package:flutter_app/identified_control.dart') {
      yield parent;
      return;
    }
    if (isFlutterWidget(parent, 'Semantics')) {
      yield parent;
    } else if (!isFlutterWidget(parent, 'MergeSemantics')) {
      return;
    }
    child = parent;
  }
}
