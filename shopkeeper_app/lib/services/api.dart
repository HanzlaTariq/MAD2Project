import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:get/get.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

import '../core/config.dart';
import '../features/auth/session.dart';
import '../models/repair.dart';

class ApiError implements Exception {
  final String message;
  final int status;
  ApiError(this.message, [this.status = 0]);
  @override
  String toString() => message;
}

class Api extends GetxService {
  final _pending = <String, String>{};
  String? _token;
  String email = '';

  bool get signedIn => _token != null;

  /// Loads the saved login (kept in the app's private storage).
  Future<void> restore() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      _token = prefs.getString('rp_token');
      email = prefs.getString('rp_email') ?? '';
    } catch (_) {
      _token = null;
      email = '';
    }
  }

  Future<void> forgetSession() async {
    _token = null;
    email = '';
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove('rp_token');
      await prefs.remove('rp_email');
    } catch (_) {}
  }

  Future<void> signIn(String address, String password) =>
      _authenticate('login', address, password);

  Future<void> register(String address, String password) =>
      _authenticate('register', address, password);

  Future<void> _authenticate(String path, String address, String password) async {
    final body = await _send('/auth/$path', {
      'email': address,
      'password': password,
    });
    _token = body['token'].toString();
    email = body['email'].toString();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('rp_token', _token!);
      await prefs.setString('rp_email', email);
    } catch (_) {}
    clear();
  }

  /// Quick connection test used by the Server address dialog.
  Future<bool> ping() async {
    try {
      final response = await http
          .get(Uri.parse('${AppConfig.tracking}/healthz'))
          .timeout(const Duration(seconds: 6));
      return response.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  Future<String> requestReset(String address) async {
    final body = await _send('/auth/reset-request', {'email': address});
    return body['message'].toString();
  }

  Future<Json> _send(String path, Json data, [String? token]) async {
    try {
      final response = await http
          .post(
            Uri.parse('${AppConfig.api}$path'),
            headers: {
              if (token != null) 'Authorization': 'Bearer $token',
              'Content-Type': 'application/json',
            },
            body: jsonEncode(data),
          )
          .timeout(const Duration(seconds: 45));
      Json body;
      try {
        body = map(jsonDecode(utf8.decode(response.bodyBytes)));
      } catch (_) {
        throw ApiError(
          'Cannot reach the repair service. Retry when connected.',
        );
      }
      if (response.statusCode != 200) {
        throw ApiError(
          body['error']?.toString() ?? 'Request failed.',
          response.statusCode,
        );
      }
      return body;
    } on ApiError {
      rethrow;
    } catch (_) {
      throw ApiError(
        'Save could not be confirmed. Reconnect and retry the same action.',
      );
    }
  }

  Future<Json> call(String operation, [Json data = const {}]) async {
    final token = _token;
    if (token == null) throw ApiError('Please sign in.', 401);
    try {
      return await _send('/owner/$operation', data, token);
    } on ApiError catch (e) {
      // A wrong password on account deletion is not an expired session.
      if (e.status == 401 && operation != 'deleteAccount') {
        await forgetSession();
        Get.find<Session>().expired();
      }
      rethrow;
    }
  }

  Future<Json> command(String operation, Json data) async {
    final key = '$operation:${jsonEncode(data)}';
    final id = _pending.putIfAbsent(key, () => const Uuid().v4());
    try {
      final result = await call(operation, {...data, 'requestId': id});
      _pending.remove(key);
      return result;
    } on ApiError catch (e) {
      if (e.status >= 400 && e.status < 500 && e.status != 429) {
        _pending.remove(key);
      }
      rethrow;
    }
  }

  void clear() => _pending.clear();
}
