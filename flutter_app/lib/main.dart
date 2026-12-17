import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api_client.dart';
import 'screens/admin_screen.dart';
import 'screens/influencer_screen.dart';
import 'screens/public_screen.dart';

final ValueNotifier<ThemeMode> appThemeNotifier = ValueNotifier(ThemeMode.light);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  final savedDark = prefs.getBool('iop_dark_theme') ?? false;
  appThemeNotifier.value = savedDark ? ThemeMode.dark : ThemeMode.light;
  runApp(const InfluencerOpportunityApp());
}

ThemeData _buildTheme(Brightness brightness) {
  final isDark = brightness == Brightness.dark;
  final bg = isDark ? const Color(0xFF070709) : const Color(0xFFF4F7FC);
  final surface = isDark ? const Color(0xFF101014) : const Color(0xFFFFFFFF);
  final ink = isDark ? const Color(0xFFF8FAFC) : const Color(0xFF0B1324);
  final line = isDark ? const Color(0x18FFFFFF) : const Color(0x242563EB);
  final accent = isDark ? const Color(0xFFE2B659) : const Color(0xFF2563EB);
  final accentBtn = isDark ? const Color(0xFFD4A24C) : const Color(0xFF2563EB);
  final btnInk = isDark ? const Color(0xFF09090B) : Colors.white;
  final emerald = isDark ? const Color(0xFF1DC476) : const Color(0xFF18B46B);

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    scaffoldBackgroundColor: bg,
    colorScheme: ColorScheme(
      brightness: brightness,
      primary: accent,
      onPrimary: btnInk,
      secondary: emerald,
      onSecondary: Colors.white,
      tertiary: isDark ? const Color(0xFFF2C9A0) : const Color(0xFFD98E32),
      onTertiary: const Color(0xFF080705),
      error: isDark ? const Color(0xFFFB7185) : const Color(0xFFBE123C),
      onError: Colors.white,
      surface: surface,
      onSurface: ink,
    ),
    cardTheme: CardThemeData(
      color: surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: line),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: accentBtn,
        foregroundColor: btnInk,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: isDark ? const Color(0xFF161410) : const Color(0xFFF1F5FB),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: BorderSide(color: line),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: BorderSide(color: line),
      ),
    ),
  );
}

class InfluencerOpportunityApp extends StatefulWidget {
  const InfluencerOpportunityApp({super.key});

  @override
  State<InfluencerOpportunityApp> createState() => _InfluencerOpportunityAppState();
}

class _InfluencerOpportunityAppState extends State<InfluencerOpportunityApp> {
  final ApiClient _api = ApiClient();
  String? _role;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _hydrate();
  }

  Future<void> _hydrate() async {
    await _api.loadToken();
    if (!_api.hasToken) {
      if (mounted) setState(() { _role = null; _loading = false; });
      return;
    }
    try {
      final me = await _api.request('/api/auth/me');
      if (mounted) setState(() { _role = me['user']?['role'] as String?; _loading = false; });
    } catch (_) {
      await _api.setToken(null);
      if (mounted) setState(() { _role = null; _loading = false; });
    }
  }

  Future<void> _toggleTheme() async {
    final next = appThemeNotifier.value == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark;
    appThemeNotifier.value = next;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('iop_dark_theme', next == ThemeMode.dark);
  }

  Future<void> _logout() async {
    try {
      await _api.request('/api/auth/logout', method: 'POST');
    } catch (_) {}
    await _api.setToken(null);
    if (mounted) setState(() => _role = null);
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: appThemeNotifier,
      builder: (context, themeMode, _) {
        final isDark = themeMode == ThemeMode.dark;
        return MaterialApp(
          title: 'Influencer Opportunity Platform',
          debugShowCheckedModeBanner: false,
          themeMode: themeMode,
          theme: _buildTheme(Brightness.light),
          darkTheme: _buildTheme(Brightness.dark),
          home: _loading
              ? const Scaffold(body: Center(child: CircularProgressIndicator()))
              : _role == 'admin'
                  ? AdminScreen(api: _api, onLogout: _logout, isDark: isDark, onToggleTheme: _toggleTheme)
                  : _role == 'influencer'
                      ? InfluencerScreen(api: _api, onLogout: _logout, isDark: isDark, onToggleTheme: _toggleTheme)
                      : PublicScreen(api: _api, onAuthSuccess: _hydrate, isDark: isDark, onToggleTheme: _toggleTheme),
        );
      },
    );
  }
}
