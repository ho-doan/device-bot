import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/widgets.dart';
import 'package:flutter/services.dart';

import 'widget_tree.dart';
import 'bridge_protocol.dart';
import 'widget_actions.dart';
import 'window_geometry.dart';

/// Opt-in discovery bridge. Call [start] once before runApp.
class DeviceBotFlutter {
  static WidgetTreeBridge? _bridge;
  static Future<void>? _starting;

  static Future<void> start({
    int? port,
    String? token,
    bool allowKeyboardDismissal = false,
    bool allowMacosTextEditing = false,
  }) {
    WidgetsFlutterBinding.ensureInitialized();
    return _starting ??= _start(
      port: port,
      token: token,
      allowKeyboardDismissal: allowKeyboardDismissal,
      allowMacosTextEditing: allowMacosTextEditing,
    );
  }

  static Future<void> _start({
    int? port,
    String? token,
    required bool allowKeyboardDismissal,
    required bool allowMacosTextEditing,
  }) async {
    final mobile = Platform.isAndroid || Platform.isIOS;
    final macosTextEditing = Platform.isMacOS && allowMacosTextEditing;
    const configuredToken = String.fromEnvironment('DEVICE_BOT_FLUTTER_TOKEN');
    final bridgeToken =
        token ?? (configuredToken.isEmpty ? null : configuredToken);
    Future<Offset> origin() async {
      if (Platform.isWindows) return flutterScreenOrigin();
      if (Platform.isMacOS) {
        final point = await const MethodChannel(
          'device_bot_flutter/geometry',
        ).invokeListMethod<num>('screenOrigin');
        if (point == null || point.length != 2) {
          throw StateError('Flutter macOS view origin unavailable');
        }
        return Offset(point[0].toDouble(), point[1].toDouble());
      }
      return Offset.zero;
    }

    final bridge = WidgetTreeBridge(
      port: port ?? (mobile ? 39787 : 0),
      token: bridgeToken,
      macosTextEditing: macosTextEditing,
      action: (request) async {
        if (request.command == BridgeCommand.insertText ||
            request.command == BridgeCommand.clearText) {
          if (!macosTextEditing || request.processId != pid) {
            throw UnsupportedError(
              'Flutter editor is unavailable for this process',
            );
          }
          await WidgetsBinding.instance.endOfFrame.timeout(
            const Duration(milliseconds: 800),
          );
          WidgetTreeActions.editFocusedText(
            request.command == BridgeCommand.clearText
                ? null
                : request.text ?? (throw ArgumentError('Missing editor text')),
          );
          return;
        }
        if (request.command == BridgeCommand.dismissKeyboard) {
          if (!mobile || !allowKeyboardDismissal) {
            throw UnsupportedError('Keyboard dismissal is disabled');
          }
          await WidgetTreeActions.dismissKeyboard(
            request.expectedText ??
                (throw ArgumentError('Missing expected editor text')),
          );
          return;
        }
        if (!Platform.isWindows) {
          throw UnsupportedError(
            'Widget actions are Windows-only; use native input',
          );
        }
        await WidgetsBinding.instance.endOfFrame.timeout(
          const Duration(milliseconds: 800),
        );
        switch (request.command) {
          case BridgeCommand.imeAction:
            WidgetTreeActions.pressImeAction(
              request.action?.name ??
                  (throw ArgumentError('Missing IME action')),
            );
          case BridgeCommand.swipe:
            await WidgetTreeActions.swipe(
              start: Offset(
                request.startX ?? (throw ArgumentError('Missing startX')),
                request.startY ?? (throw ArgumentError('Missing startY')),
              ),
              end: Offset(
                request.endX ?? (throw ArgumentError('Missing endX')),
                request.endY ?? (throw ArgumentError('Missing endY')),
              ),
              screenOrigin: await origin(),
              duration: Duration(
                milliseconds:
                    (request.durationMs ??
                            (throw ArgumentError('Missing durationMs')))
                        .clamp(0, 2000),
              ),
            );
          default:
            throw ArgumentError('Unknown bridge command');
        }
      },
      snapshot: () async {
        await WidgetsBinding.instance.endOfFrame.timeout(
          const Duration(milliseconds: 800),
        );
        return WidgetTreeSnapshot.captureNodes(
          screenOrigin: await origin(),
          pixelRatio: Platform.isIOS || Platform.isMacOS ? 1 : null,
        );
      },
    );
    try {
      await bridge.start();
      _bridge = bridge;
    } catch (_) {
      _starting = null;
      rethrow;
    }
  }

  static Future<void> stop() async {
    await _starting;
    await _bridge?.stop();
    _bridge = null;
    _starting = null;
  }
}

/// Private protocol implementation; separated from Win32 for transport tests.
class WidgetTreeBridge {
  WidgetTreeBridge({
    required this.snapshot,
    this.action,
    Directory? directory,
    this.port = 0,
    this.token,
    this.macosTextEditing = false,
  }) : directory =
           directory ??
           Directory('${Directory.systemTemp.path}/device-bot-flutter');

  final FutureOr<List<FlutterWidgetNode>> Function() snapshot;
  final FutureOr<void> Function(BridgeRequest)? action;
  final Directory directory;
  final int port;
  final String? token;
  final bool macosTextEditing;
  final _sockets = <Socket>{};
  ServerSocket? _server;
  String? _token;

  File get manifest => File('${directory.path}/$pid.json');

  Future<void> start() async {
    if (_server != null) return;
    final random = Random.secure();
    if (token != null && (token!.length < 32 || token!.length > 128)) {
      throw ArgumentError('Bridge token must contain 32..128 characters');
    }
    _token =
        token ??
        base64Url.encode(List.generate(32, (_) => random.nextInt(256)));
    final server = await ServerSocket.bind(InternetAddress.loopbackIPv4, port);
    _server = server;
    server.listen((socket) => unawaited(_handle(socket)));
    try {
      await directory.create(recursive: true);
      // A reader racing startup sees either a complete manifest or no bridge.
      final pending = File('${manifest.path}.tmp');
      await pending.writeAsString(
        jsonEncode(
          BridgeManifest(
            processId: pid,
            port: server.port,
            token: _token!,
            macosTextEditing: macosTextEditing ? true : null,
          ),
        ),
        flush: true,
      );
      await pending.rename(manifest.path);
    } catch (_) {
      await stop();
      rethrow;
    }
  }

  Future<void> _handle(Socket socket) async {
    _sockets.add(socket);
    try {
      // One bounded newline-delimited JSON request per connection.
      final request = await socket
          .expand((chunk) => chunk)
          .take(4096)
          .takeWhile((byte) => byte != 10)
          .toList()
          .timeout(const Duration(seconds: 2));
      final data = BridgeRequest.decode(utf8.decode(request));
      if (!data.isAuthorized(_token)) {
        socket.writeln(
          jsonEncode(
            const BridgeResponse(
              version: null,
              error: 'Unauthorized bridge request',
            ),
          ),
        );
      } else {
        final command = data.command;
        if (command != null) {
          if (command == BridgeCommand.unknown) {
            throw ArgumentError('Unknown bridge command');
          }
          if (command == BridgeCommand.imeAction &&
              data.action == BridgeImeAction.unknown) {
            throw ArgumentError('Unknown bridge IME action');
          }
          if (action == null) {
            throw UnsupportedError('Bridge actions unavailable');
          }
          await action!(data);
        }
        socket.writeln(
          jsonEncode(
            BridgeResponse(
              processId: pid,
              elements: command == null ? await snapshot() : null,
              ok: command == null ? null : true,
            ),
          ),
        );
      }
      await socket.flush();
    } catch (error) {
      // Protocol errors also cause the robot to retry through native UIA.
      try {
        socket.writeln(
          jsonEncode(BridgeResponse(processId: pid, error: error.toString())),
        );
        await socket.flush();
      } catch (_) {
        // The client may already have closed the connection.
      }
    } finally {
      _sockets.remove(socket);
      socket.destroy();
    }
  }

  Future<void> stop() async {
    await _server?.close();
    _server = null;
    for (final socket in _sockets.toList()) {
      socket.destroy();
    }
    _sockets.clear();
    if (await manifest.exists()) {
      // Do not remove a newer instance's registration after a hot restart.
      try {
        final data = BridgeManifest.decode(await manifest.readAsString());
        if (data.token == _token) await manifest.delete();
      } on Object {
        // An absent, invalid or newer registration must be left untouched.
      }
    }
  }
}
