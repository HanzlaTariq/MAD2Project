import 'package:flutter/foundation.dart';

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
  static String get api => _api.isNotEmpty
      ? _api
      : 'http://${kIsWeb ? '127.0.0.1' : host}:8787/api';
  static String get tracking =>
      _tracking.isNotEmpty ? _tracking : 'http://127.0.0.1:8787';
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
