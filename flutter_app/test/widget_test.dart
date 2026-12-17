import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:influencer_opportunity_platform/main.dart';

void main() {
  testWidgets('renders landing screen and toggles persistent dark theme', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({});
    appThemeNotifier.value = ThemeMode.light;
    await tester.pumpWidget(const InfluencerOpportunityApp());
    await tester.pumpAndSettle();

    expect(find.text('Influencer Opportunity Platform'), findsOneWidget);
    expect(find.text('Verified Brand Collaborations, Unlocked for ₹99.'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.dark_mode));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.light_mode), findsOneWidget);

    // Persists across navigation to Login screen
    await tester.tap(find.text('Influencer Login').first);
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.light_mode), findsOneWidget);
  });
}
