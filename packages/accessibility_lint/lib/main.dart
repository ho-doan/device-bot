import 'package:analysis_server_plugin/plugin.dart';
import 'package:analysis_server_plugin/registry.dart';

import 'src/enable_web_semantics.dart';
import 'src/web_button_progress_semantics.dart';
import 'src/web_control_identifier.dart';
import 'src/web_heading_semantics.dart';
import 'src/web_live_region_role.dart';
import 'src/web_navigation_landmark.dart';
import 'src/web_selectable_text.dart';

final plugin = AccessibilityLint();

class AccessibilityLint extends Plugin {
  @override
  String get name => 'Accessibility Lint';

  @override
  void register(PluginRegistry registry) {
    registry.registerLintRule(EnableWebSemantics());
    registry.registerLintRule(WebHeadingSemantics());
    registry.registerLintRule(WebControlIdentifier());
    registry.registerLintRule(WebNavigationLandmark());
    registry.registerLintRule(WebLiveRegionRole());
    registry.registerLintRule(WebButtonProgressSemantics());
    registry.registerLintRule(WebSelectableText());
  }
}
