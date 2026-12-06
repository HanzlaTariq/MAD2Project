import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import '../../services/api.dart';

class Session extends GetxController {
  final profile = <String, dynamic>{}.obs;
  final error = ''.obs;
  @override
  void onReady() {
    super.onReady();
    start();
  }

  /// Restores the saved login on app start.
  Future<void> start() async {
    final api = Get.find<Api>();
    await api.restore();
    if (api.signedIn) {
      await load();
    } else {
      Get.offAllNamed('/login');
    }
  }

  /// Called right after a successful sign-in or registration.
  Future<void> signedIn() async {
    profile.clear();
    Get.find<Api>().clear();
    await load();
  }

  /// Called by Api when the server says the saved login is no longer valid.
  void expired() {
    profile.clear();
    Get.offAllNamed('/login');
  }

  Future<void> load() async {
    error.value = '';
    try {
      final data = await Get.find<Api>().call('getShop');
      profile.assignAll(data);
      Get.offAllNamed('/home');
    } on ApiError catch (e) {
      if (e.status == 404) {
        Get.offAllNamed('/setup');
      } else {
        error.value = e.message;
        Get.offAllNamed('/session');
      }
    } catch (e) {
      error.value = e.toString();
      Get.offAllNamed('/session');
    }
  }

  Future<void> signOut() async {
    profile.clear();
    Get.find<Api>().clear();
    await Clipboard.setData(const ClipboardData(text: ''));
    await Get.find<Api>().forgetSession();
    Get.offAllNamed('/login');
  }
}

class SessionPage extends GetView<Session> {
  const SessionPage({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
    body: Center(
      child: Padding(
        padding: const EdgeInsets.all(30),
        child: Obx(
          () => controller.error.isEmpty
              ? const CircularProgressIndicator()
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(controller.error.value, textAlign: TextAlign.center),
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: controller.load,
                      child: const Text('Retry connection'),
                    ),
                    TextButton(
                      onPressed: controller.signOut,
                      child: const Text('Sign out'),
                    ),
                  ],
                ),
        ),
      ),
    ),
  );
}
