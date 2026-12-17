import 'package:flutter/material.dart';
import '../api_client.dart';

class PublicScreen extends StatefulWidget {
  final ApiClient api;
  final VoidCallback onAuthSuccess;
  final bool isDark;
  final VoidCallback onToggleTheme;
  const PublicScreen({
    super.key,
    required this.api,
    required this.onAuthSuccess,
    this.isDark = false,
    required this.onToggleTheme,
  });

  @override
  State<PublicScreen> createState() => _PublicScreenState();
}

class _PublicScreenState extends State<PublicScreen> {
  String _view = 'landing'; // landing | register | login | admin | forgot
  Map<String, dynamic> _summary = {
    'publishedOpportunities': 0,
    'registeredInfluencers': 0,
    'activeBrands': 0,
  };
  String _error = '';
  bool _busy = false;

  // Login / Forgot fields
  final _emailCtrl = TextEditingController(text: 'rohan@creator.in');
  final _passCtrl = TextEditingController(text: 'Creator@123');
  final _resetTokenCtrl = TextEditingController();
  final _newPassCtrl = TextEditingController();

  // Registration fields (all 11 + referral code)
  final _regName = TextEditingController();
  final _regEmail = TextEditingController();
  final _regPhone = TextEditingController();
  final _regPass = TextEditingController();
  final _regIg = TextEditingController();
  final _regYt = TextEditingController();
  final _regOther = TextEditingController();
  final _regFollowers = TextEditingController(text: '15000');
  String _regNiche = 'Tech & Gadgets';
  final _regCity = TextEditingController();
  final _regPortfolio = TextEditingController();
  final _regRef = TextEditingController();

  @override
  void initState() {
    super.initState();
    widget.api.request('/api/public/summary').then((data) {
      if (mounted && data is Map<String, dynamic>) {
        setState(() => _summary = data);
      }
    }).catchError((_) {});
  }

  void _switchView(String view) {
    setState(() {
      _view = view;
      _error = '';
      if (view == 'admin') {
        _emailCtrl.text = 'admin@influencerhub.in';
        _passCtrl.text = 'Admin@123';
      } else if (view == 'login') {
        _emailCtrl.text = 'rohan@creator.in';
        _passCtrl.text = 'Creator@123';
      }
    });
  }

  Future<void> _submitLogin(String role) async {
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final res = await widget.api.request('/api/auth/login', method: 'POST', body: {
        'email': _emailCtrl.text.trim(),
        'password': _passCtrl.text,
        'role': role,
      });
      await widget.api.setToken(res['token'] as String);
      widget.onAuthSuccess();
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _submitRegister() async {
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final res = await widget.api.request('/api/auth/register', method: 'POST', body: {
        'fullName': _regName.text.trim(),
        'email': _regEmail.text.trim(),
        'phone': _regPhone.text.trim(),
        'password': _regPass.text,
        'instagramUsername': _regIg.text.trim(),
        'youtubeChannel': _regYt.text.trim(),
        'otherSocials': _regOther.text.trim(),
        'totalFollowers': int.tryParse(_regFollowers.text.trim()) ?? 0,
        'niche': _regNiche,
        'city': _regCity.text.trim(),
        'portfolioUrl': _regPortfolio.text.trim(),
        'referralCode': _regRef.text.trim(),
      });
      await widget.api.setToken(res['token'] as String);
      widget.onAuthSuccess();
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _requestReset() async {
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final res = await widget.api.request('/api/auth/forgot-password', method: 'POST', body: {
        'email': _emailCtrl.text.trim(),
      });
      if (res['resetToken'] != null) {
        _resetTokenCtrl.text = res['resetToken'].toString();
      }
      setState(() => _error = res['message']?.toString() ?? 'Token generated');
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirmReset() async {
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final res = await widget.api.request('/api/auth/reset-password', method: 'POST', body: {
        'token': _resetTokenCtrl.text.trim(),
        'newPassword': _newPassCtrl.text,
      });
      setState(() => _error = res['message']?.toString() ?? 'Password updated');
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_view == 'landing') {
      final isDark = Theme.of(context).brightness == Brightness.dark;
      final onSurface = Theme.of(context).colorScheme.onSurface;
      return Scaffold(
        appBar: AppBar(
          title: const Text('Influencer Opportunity Platform', style: TextStyle(fontWeight: FontWeight.bold)),
          actions: [
            TextButton(
              onPressed: () => _switchView('login'),
              child: const Text('Influencer Login'),
            ),
            TextButton(
              onPressed: () => _switchView('admin'),
              child: const Text('Admin CRM'),
            ),
            IconButton(
              onPressed: widget.onToggleTheme,
              icon: Icon(widget.isDark ? Icons.light_mode : Icons.dark_mode),
            ),
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: FilledButton(onPressed: () => _switchView('register'), child: const Text('Join Free')),
            ),
          ],
        ),
        body: Container(
          decoration: BoxDecoration(
            gradient: RadialGradient(
              center: const Alignment(-0.75, -0.85),
              radius: 1.25,
              colors: isDark
                  ? [const Color(0x33D98E32), const Color(0x00050507)]
                  : [const Color(0x1E2563EB), const Color(0x00F4F7FC)],
            ),
          ),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 960),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Verified Brand Collaborations, Unlocked for ₹99.',
                      style: TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: onSurface),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Register free to preview open campaign counts. Activate the ₹99 pass to unlock brand briefs, '
                      'accept or pass campaigns, and earn ₹100 per paid referral.',
                      style: TextStyle(fontSize: 16, color: onSurface.withValues(alpha: 0.72), height: 1.5),
                    ),
                    const SizedBox(height: 24),
                    Wrap(
                      spacing: 12,
                      runSpacing: 12,
                      children: [
                        FilledButton(onPressed: () => _switchView('register'), child: const Text('Register as Influencer')),
                        OutlinedButton(
                          onPressed: () => _switchView('login'),
                          child: const Text('Influencer Login'),
                        ),
                        OutlinedButton(
                          onPressed: () => _switchView('admin'),
                          child: const Text('Admin CRM Portal'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 28),
                    Wrap(
                      spacing: 16,
                      runSpacing: 16,
                      children: [
                        _StatTile('Live Opportunities', '${_summary['publishedOpportunities']}'),
                        _StatTile('Registered Creators', '${_summary['registeredInfluencers']}'),
                        _StatTile('Subscription Pass', '₹99 / 30d', accentColor: isDark ? const Color(0xFFE8B04A) : const Color(0xFFD98E32)),
                        _StatTile('Referral Reward', '₹100 / sub', accentColor: isDark ? const Color(0xFFF2C9A0) : const Color(0xFF8C5A2B)),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(_view == 'register'
            ? 'Influencer Registration'
            : _view == 'admin'
                ? 'Admin CRM Login'
                : _view == 'forgot'
                    ? 'Reset Password'
                    : 'Influencer Login'),
        leading: IconButton(icon: const Icon(Icons.arrow_back), onPressed: () => _switchView('landing')),
        actions: [
          IconButton(
            onPressed: widget.onToggleTheme,
            icon: Icon(widget.isDark ? Icons.light_mode : Icons.dark_mode),
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (_view == 'register') ...[
                      TextField(controller: _regName, decoration: const InputDecoration(labelText: 'Full Name *')),
                      TextField(controller: _regEmail, decoration: const InputDecoration(labelText: 'Email *')),
                      TextField(controller: _regPhone, decoration: const InputDecoration(labelText: 'Phone Number *')),
                      TextField(controller: _regPass, obscureText: true, decoration: const InputDecoration(labelText: 'Password (6+ chars) *')),
                      TextField(controller: _regIg, decoration: const InputDecoration(labelText: 'Instagram Username')),
                      TextField(controller: _regYt, decoration: const InputDecoration(labelText: 'YouTube Channel')),
                      TextField(controller: _regOther, decoration: const InputDecoration(labelText: 'Other Social Accounts')),
                      TextField(controller: _regFollowers, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Total Followers *')),
                      DropdownButtonFormField<String>(
                        value: _regNiche,
                        decoration: const InputDecoration(labelText: 'Content Niche *'),
                        items: ['Tech & Gadgets', 'Beauty & Fashion', 'Fitness & Wellness', 'Food & Lifestyle', 'Finance', 'Gaming']
                            .map((n) => DropdownMenuItem(value: n, child: Text(n)))
                            .toList(),
                        onChanged: (v) => setState(() => _regNiche = v ?? _regNiche),
                      ),
                      TextField(controller: _regCity, decoration: const InputDecoration(labelText: 'City *')),
                      TextField(controller: _regPortfolio, decoration: const InputDecoration(labelText: 'Portfolio URL')),
                      TextField(controller: _regRef, decoration: const InputDecoration(labelText: 'Referral Code (Optional)')),
                      const SizedBox(height: 16),
                      FilledButton(
                        onPressed: _busy ? null : _submitRegister,
                        child: Text(_busy ? 'Registering...' : 'Create Free Account'),
                      ),
                    ] else if (_view == 'forgot') ...[
                      TextField(controller: _emailCtrl, decoration: const InputDecoration(labelText: 'Registered Email')),
                      const SizedBox(height: 12),
                      OutlinedButton(onPressed: _busy ? null : _requestReset, child: const Text('Generate Reset Token')),
                      const SizedBox(height: 12),
                      TextField(controller: _resetTokenCtrl, decoration: const InputDecoration(labelText: 'Reset Token')),
                      TextField(controller: _newPassCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'New Password (6+ chars)')),
                      const SizedBox(height: 12),
                      FilledButton(onPressed: _busy ? null : _confirmReset, child: const Text('Update Password')),
                    ] else ...[
                      TextField(controller: _emailCtrl, decoration: const InputDecoration(labelText: 'Email')),
                      TextField(controller: _passCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Password')),
                      const SizedBox(height: 16),
                      FilledButton(
                        onPressed: _busy ? null : () => _submitLogin(_view == 'admin' ? 'admin' : 'influencer'),
                        child: Text(_busy ? 'Signing in...' : 'Sign In'),
                      ),
                      const SizedBox(height: 12),
                      if (_view == 'login')
                        Wrap(
                          spacing: 8,
                          children: [
                            ActionChip(
                              label: const Text('Free: rohan@creator.in'),
                              onPressed: () => setState(() {
                                _emailCtrl.text = 'rohan@creator.in';
                                _passCtrl.text = 'Creator@123';
                              }),
                            ),
                            ActionChip(
                              label: const Text('Paid: aarav@creator.in'),
                              onPressed: () => setState(() {
                                _emailCtrl.text = 'aarav@creator.in';
                                _passCtrl.text = 'Creator@123';
                              }),
                            ),
                          ],
                        ),
                      TextButton(onPressed: () => _switchView('forgot'), child: const Text('Forgot Password?')),
                    ],
                    if (_error.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Text(_error, style: const TextStyle(color: Colors.redAccent)),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  final String label;
  final String value;
  final Color? accentColor;
  const _StatTile(this.label, this.value, {this.accentColor});

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return SizedBox(
      width: 210,
      child: Card(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: accentColor?.withValues(alpha: 0.45) ?? Theme.of(context).dividerColor.withValues(alpha: 0.25)),
        ),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: TextStyle(color: scheme.onSurface.withValues(alpha: 0.65), fontSize: 13)),
              const SizedBox(height: 6),
              Text(value, style: TextStyle(color: accentColor ?? scheme.onSurface, fontSize: 24, fontWeight: FontWeight.bold)),
            ],
          ),
        ),
      ),
    );
  }
}
