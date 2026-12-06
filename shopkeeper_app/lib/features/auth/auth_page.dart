import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../core/config.dart';
import '../../core/theme.dart';
import '../../services/api.dart';
import '../../widgets/common.dart';
import 'session.dart';

class AuthPage extends StatefulWidget {
  final bool register, reset;
  const AuthPage({super.key, this.register = false, this.reset = false});
  @override
  State<AuthPage> createState() => _AuthPageState();
}

class _AuthPageState extends State<AuthPage> {
  final email = TextEditingController(), password = TextEditingController();
  final form = GlobalKey<FormState>();
  bool busy = false, accepted = false;
  String message = '';
  @override
  void dispose() {
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (!form.currentState!.validate()) return;
    if (widget.register && (!accepted || password.text.length < 8)) {
      setState(
        () => message =
            'Use at least 8 password characters and accept the privacy notice.',
      );
      return;
    }
    setState(() {
      busy = true;
      message = '';
    });
    try {
      if (widget.reset) {
        final text = await Get.find<Api>().requestReset(email.text.trim());
        if (mounted) setState(() => message = text);
      } else if (widget.register) {
        await Get.find<Api>().register(email.text.trim(), password.text);
        await Get.find<Session>().signedIn();
      } else {
        await Get.find<Api>().signIn(email.text.trim(), password.text);
        await Get.find<Session>().signedIn();
      }
    } on ApiError catch (e) {
      if (mounted) setState(() => message = e.message);
    } catch (e) {
      if (mounted) {
        setState(() => message = 'Cannot connect. Check the server address and retry.');
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: PageBody(
      maxWidth: 470,
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(28),
        child: Form(
          key: form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 35),
              Align(
                alignment: Alignment.centerLeft,
                child: Container(
                  padding: const EdgeInsets.all(15),
                  decoration: BoxDecoration(
                    color: primary,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: const Icon(
                    Icons.verified_user_outlined,
                    color: Colors.white,
                    size: 35,
                  ),
                ),
              ),
              const SizedBox(height: 20),
              const Text(
                'RepairProof',
                style: TextStyle(
                  fontSize: 31,
                  fontWeight: FontWeight.w800,
                  color: ink,
                ),
              ),
              const Text(
                'Every repair has a record.',
                style: TextStyle(color: primary),
              ),
              const SizedBox(height: 36),
              Text(
                widget.reset
                    ? 'Reset your password'
                    : widget.register
                    ? 'Create your shop account'
                    : 'Welcome back.',
                style: const TextStyle(
                  fontSize: 26,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                widget.reset
                    ? 'Request a password-reset link for your account. The shop administrator gives you the link.'
                    : 'Manage your repairs, from first handover to final receipt.',
                style: const TextStyle(color: Color(0xFF61786A)),
              ),
              const SizedBox(height: 26),
              field(
                email,
                'Email',
                max: 160,
                keyboard: TextInputType.emailAddress,
              ),
              if (!widget.reset)
                field(password, 'Password', obscure: true, max: 128),
              if (widget.register)
                CheckboxListTile(
                  value: accepted,
                  onChanged: (v) => setState(() => accepted = v ?? false),
                  contentPadding: EdgeInsets.zero,
                  title: const Text(
                    'I have read the privacy notice and will record customer permission.',
                    style: TextStyle(fontSize: 13),
                  ),
                ),
              if (message.isNotEmpty) notice(message),
              FilledButton(
                onPressed: busy ? null : submit,
                child: Text(
                  busy
                      ? 'Please wait…'
                      : widget.reset
                      ? 'Request reset link'
                      : widget.register
                      ? 'Create account'
                      : 'Sign in',
                ),
              ),
              const SizedBox(height: 12),
              if (!widget.register && !widget.reset)
                TextButton(
                  onPressed: () => Get.toNamed('/reset'),
                  child: const Text('Forgot password?'),
                ),
              TextButton(
                onPressed: () => Get.offAllNamed(
                  widget.register || widget.reset ? '/login' : '/register',
                ),
                child: Text(
                  widget.register || widget.reset
                      ? 'Back to sign in'
                      : 'New shop? Create an account',
                ),
              ),
              TextButton(
                onPressed: () => Get.toNamed('/privacy'),
                child: const Text('Privacy & account deletion'),
              ),
              if (AppConfig.emulators)
                notice(
                  'Local development mode · Use fictitious test data only.',
                ),
              const SizedBox(height: 30),
            ],
          ),
        ),
      ),
    ),
  );
}
