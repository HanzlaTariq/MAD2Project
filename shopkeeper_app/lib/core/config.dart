import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

class AppConfig {
  static const emulators = bool.fromEnvironment(
    'USE_EMULATORS',
    defaultValue: true,
  );
  static const host = String.fromEnvironment(
    'EMULATOR_HOST',
    defaultValue: '10.0.2.2',
  );
  static const _api = String.fromEnvironment('API_BASE');
  static const _tracking = String.fromEnvironment('TRACKING_BASE');
  // Server address typed inside the app (login screen → Server address). It overrides the build setting
  // so the app can be pointed at a laptop's current IP without rebuilding.
  static String? _override;
  static String? get serverOverride => _override;
  static Future<void> loadOverride() async {
    try {
      _override = (await SharedPreferences.getInstance()).getString('rp_server');
    } catch (_) {
      _override = null;
    }
  }

  /// Accepts "192.168.43.20", "192.168.43.20:8787" or a full URL. Empty clears the override.
  static Future<void> setServer(String? input) async {
    final prefs = await SharedPreferences.getInstance();
    var value = (input ?? '').trim();
    if (value.isEmpty) {
      await prefs.remove('rp_server');
      _override = null;
      return;
    }
    if (!value.startsWith('http://') && !value.startsWith('https://')) {
      value = 'http://$value';
    }
    final uri = Uri.tryParse(value);
    if (uri == null || uri.host.isEmpty) {
      throw const FormatException('Enter an address like 192.168.43.20');
    }
    if (!emulators && uri.scheme != 'https') {
      throw const FormatException('This build only accepts https:// addresses.');
    }
    final port = uri.hasPort
        ? ':${uri.port}'
        : uri.scheme == 'http'
        ? ':8787'
        : '';
    _override = '${uri.scheme}://${uri.host}$port';
    await prefs.setString('rp_server', _override!);
  }

  static String get api => _override != null
      ? '$_override/api'
      : _api.isNotEmpty
      ? _api
      : 'http://${kIsWeb ? '127.0.0.1' : host}:8787/api';
  static String get tracking =>
      _override ?? (_tracking.isNotEmpty ? _tracking : 'http://127.0.0.1:8787');
  static void validate() {
    if (!emulators && (_api.isEmpty || _tracking.isEmpty)) {
      throw StateError(
        'Production server settings are missing. Follow SETUP_ROMAN_URDU.md.',
      );
    }
    if (!emulators &&
        (!api.startsWith('https://') || !tracking.startsWith('https://'))) {
      throw StateError('Production API and tracking links require HTTPS.');
    }
  }
}
