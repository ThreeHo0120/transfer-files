import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:webview_windows/webview_windows.dart';

void main() => runApp(const Fangcun());

class Fangcun extends StatelessWidget {
  const Fangcun({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Fangcun',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(
        seedColor: const Color(0xffa5bd94),
        brightness: Brightness.dark,
        surface: const Color(0xff232723),
      ),
      fontFamily: 'Microsoft YaHei UI',
    ),
    home: const DriveWindow(),
  );
}

class DriveWindow extends StatefulWidget {
  const DriveWindow({super.key});

  @override
  State<DriveWindow> createState() => _DriveWindowState();
}

class _DriveWindowState extends State<DriveWindow> {
  WebviewController? _view;
  Process? _service;
  int? _port;
  String? _error;
  bool _busy = false;
  bool _webEnvironmentReady = false;
  bool _english = false;
  StreamSubscription<dynamic>? _webMessages;

  String _label(String chinese, String english) => _english ? english : chinese;

  String _launchError(Object error) {
    if (!_english) return error.toString();
    return 'Check the installation and whether the configured port is already in use.';
  }

  static const _runKey = r'HKCU\Software\Microsoft\Windows\CurrentVersion\Run';
  static const _startupName = 'Fangcun';
  static String get _registryTool =>
      '${Platform.environment['SystemRoot']}\\System32\\reg.exe';

  Future<void> _startupSettings() async {
    try {
      final current = await Process.run(_registryTool, [
        'query',
        _runKey,
        '/v',
        _startupName,
      ]);
      if (!mounted) return;
      final enabled = current.exitCode == 0;
      final value = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(_label('登录时自动启动', 'Start when I sign in')),
          content: Text(
            enabled
                ? _label('当前已开启。', 'Currently enabled.')
                : _label('当前已关闭。', 'Currently disabled.'),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(_label('取消', 'Cancel')),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, !enabled),
              child: Text(
                enabled
                    ? _label('关闭自启', 'Disable startup')
                    : _label('开启自启', 'Enable startup'),
              ),
            ),
          ],
        ),
      );
      if (value == null || !mounted) return;
      final result = await Process.run(
        _registryTool,
        value
            ? [
                'add',
                _runKey,
                '/v',
                _startupName,
                '/t',
                'REG_SZ',
                '/d',
                '"${Platform.resolvedExecutable}"',
                '/f',
              ]
            : ['delete', _runKey, '/v', _startupName, '/f'],
      );
      if (result.exitCode != 0) throw StateError('无法保存自启动设置。');
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            value
                ? _label('已开启登录自启', 'Startup enabled')
                : _label('已关闭登录自启', 'Startup disabled'),
          ),
        ),
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            _label(
              '无法修改自启动设置，请在 Windows 启动设置中检查。',
              'Could not change startup. Check Windows Startup settings.',
            ),
          ),
        ),
      );
    }
  }

  @override
  void initState() {
    super.initState();
    unawaited(_start());
  }

  Future<void> _start() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (await WebviewController.getWebViewVersion() == null) {
        throw StateError('缺少 Microsoft Edge WebView2 Runtime。请重新运行安装程序。');
      }
      if (!mounted) return;
      final profile = Platform.environment['LOCALAPPDATA'];
      if (profile == null) throw StateError('无法定位 Windows 用户数据目录。');
      final root = '$profile\\Fangcun';
      if (!_webEnvironmentReady) {
        await Directory('$root\\WebView').create(recursive: true);
        if (!mounted) return;
        await WebviewController.initializeEnvironment(
          userDataPath: '$root\\WebView',
        );
        _webEnvironmentReady = true;
      }
      if (_view == null) {
        if (!mounted) return;
        final view = WebviewController();
        try {
          await view.initialize();
        } catch (_) {
          await view.dispose();
          rethrow;
        }
        if (!mounted) {
          await view.dispose();
          return;
        }
        _view = view;
        _webMessages = view.webMessage.listen((message) {
          if (mounted && message is Map && message['type'] == 'language') {
            setState(() => _english = message['value'] == 'en');
          }
        }, onError: (Object error) => debugPrint(error.toString()));
      }
      final runtime =
          '${File(Platform.resolvedExecutable).parent.path}\\backend';
      final service = await Process.start(
        '$runtime\\node.exe',
        ['server/index.js'],
        workingDirectory: runtime,
        environment: {
          'LANDISK_DESKTOP': '1',
          'LANDISK_PORT': '',
          'LANDISK_DATA': '$root\\state',
          'LANDISK_WORKSPACE': '$root\\files',
        },
      );
      if (!mounted) {
        service.stdout.drain<void>();
        service.stderr.drain<void>();
        await service.stdin.close();
        return;
      }
      _service = service;
      final ready = Completer<int>();
      var diagnostic = '';
      service.stderr
          .transform(const Utf8Decoder(allowMalformed: true))
          .transform(const LineSplitter())
          .listen((line) => diagnostic = line);
      service.stdout
          .transform(const Utf8Decoder(allowMalformed: true))
          .transform(const LineSplitter())
          .listen((line) {
            final port = int.tryParse(
              line.startsWith('FANGCUN_READY:') ? line.substring(14) : '',
            );
            if (port != null && !ready.isCompleted) ready.complete(port);
          });
      unawaited(
        service.exitCode.then((code) {
          final message = diagnostic.isEmpty
              ? '网盘服务已停止（退出码 $code）。'
              : diagnostic;
          if (!ready.isCompleted) {
            ready.completeError(StateError(message));
          } else if (mounted && identical(_service, service)) {
            setState(() {
              _service = null;
              _port = null;
              _error = message;
            });
          }
        }),
      );
      final port = await ready.future.timeout(const Duration(seconds: 20));
      if (!mounted) return;
      await _view!.loadUrl('http://127.0.0.1:$port/?desktop=1');
      if (mounted && identical(_service, service)) setState(() => _port = port);
    } catch (error) {
      final service = _service;
      _service = null;
      if (service != null) {
        await service.stdin.close();
        await service.exitCode.timeout(
          const Duration(seconds: 6),
          onTimeout: () {
            service.kill();
            return -1;
          },
        );
      }
      if (mounted) {
        setState(() {
          _port = null;
          _error = _launchError(error);
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final port = _port;
    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 42,
        backgroundColor: const Color(0xff232723),
        surfaceTintColor: Colors.transparent,
        actions: [
          IconButton(
            tooltip: _label('登录自启', 'Startup'),
            icon: const Icon(Icons.power_settings_new),
            onPressed: _startupSettings,
          ),
          IconButton(
            tooltip: _label('网盘首页', 'Home'),
            icon: const Icon(Icons.home_outlined),
            onPressed: port == null
                ? null
                : () => _view!.loadUrl('http://127.0.0.1:$port/?desktop=1'),
          ),
          IconButton(
            tooltip: _label('管理页面', 'Administration'),
            icon: const Icon(Icons.settings_outlined),
            onPressed: port == null
                ? null
                : () => _view!.loadUrl('http://127.0.0.1:$port/admin?desktop=1'),
          ),
          IconButton(
            tooltip: _label('刷新', 'Refresh'),
            icon: const Icon(Icons.refresh),
            onPressed: port == null ? null : () => _view!.reload(),
          ),
          const SizedBox(width: 12),
        ],
      ),
      body: port != null
          ? Webview(_view!)
          : Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 520),
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (_error == null) ...[
                        const CircularProgressIndicator(),
                        const SizedBox(height: 16),
                        Text(_label('正在启动局域网网盘…', 'Starting the LAN drive…')),
                      ] else ...[
                        const Icon(Icons.error_outline, size: 36),
                        const SizedBox(height: 16),
                        Text(_label('网盘启动失败', 'Could not start Fangcun')),
                        const SizedBox(height: 8),
                        SelectableText(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 16),
                        FilledButton(
                          onPressed: _busy ? null : _start,
                          child: Text(_label('重试', 'Retry')),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
    );
  }

  @override
  void dispose() {
    final service = _service;
    if (service != null) unawaited(service.stdin.close());
    unawaited(_webMessages?.cancel());
    final view = _view;
    if (view != null) unawaited(view.dispose());
    super.dispose();
  }
}
