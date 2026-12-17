import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../api_client.dart';

class InfluencerScreen extends StatefulWidget {
  final ApiClient api;
  final VoidCallback onLogout;
  final bool isDark;
  final VoidCallback onToggleTheme;
  const InfluencerScreen({
    super.key,
    required this.api,
    required this.onLogout,
    this.isDark = false,
    required this.onToggleTheme,
  });

  @override
  State<InfluencerScreen> createState() => _InfluencerScreenState();
}

class _InfluencerScreenState extends State<InfluencerScreen> {
  int _tab = 0;
  Map<String, dynamic>? _dash;
  Map<String, dynamic>? _opps;
  Map<String, dynamic>? _sub;
  Map<String, dynamic>? _refs;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  Future<void> _loadAll() async {
    final results = await Future.wait([
      widget.api.request('/api/influencer/dashboard'),
      widget.api.request('/api/influencer/opportunities'),
      widget.api.request('/api/subscriptions/me'),
      widget.api.request('/api/influencer/referrals'),
    ]);
    if (!mounted) return;
    setState(() {
      _dash = results[0] as Map<String, dynamic>;
      _opps = results[1] as Map<String, dynamic>;
      _sub = results[2] as Map<String, dynamic>;
      _refs = results[3] as Map<String, dynamic>;
    });
  }

  void _snack(String msg) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _subscribe99() async {
    setState(() => _busy = true);
    try {
      final order = await widget.api.request('/api/subscriptions/create-order', method: 'POST');
      await widget.api.request('/api/subscriptions/verify', method: 'POST', body: {
        'orderId': order['orderId'],
      });
      _snack(order['isSimulated'] == true
          ? 'Simulated Demo ₹99 payment complete! Opportunities unlocked.'
          : 'Verified ₹99 subscription activated!');
      await _loadAll();
    } catch (e) {
      _snack(e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _respondOpp(int id, String decision) async {
    setState(() => _busy = true);
    try {
      await widget.api.request('/api/influencer/opportunities/$id/respond', method: 'POST', body: {'decision': decision});
      _snack(decision == 'accepted' ? 'Opportunity accepted! +5 points awarded.' : 'Opportunity passed.');
      await _loadAll();
    } catch (e) {
      _snack(e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_dash == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    final k = _dash!['kpis'] as Map<String, dynamic>;
    final isSub = _dash!['isSubscribed'] == true;
    final notifs = (_dash!['notifications'] as List?) ?? [];
    final unread = notifs.where((n) => n['is_read'] != true).length;

    return Scaffold(
      appBar: AppBar(
        title: Text('Creator Studio — ${_dash!['profile']?['full_name'] ?? ''}'),
        actions: [
          if (!isSub)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: FilledButton(
                onPressed: _busy ? null : _subscribe99,
                child: const Text('Subscribe ₹99'),
              ),
            ),
          IconButton(icon: Icon(widget.isDark ? Icons.light_mode : Icons.dark_mode), onPressed: widget.onToggleTheme),
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadAll),
          IconButton(icon: const Icon(Icons.logout), onPressed: widget.onLogout),
        ],
      ),
      body: IndexedStack(
        index: _tab,
        children: [
          _buildOverview(k, isSub),
          _buildOpportunities(),
          _buildCampaignsAndMedals(),
          _buildSubscription(),
          _buildReferrals(),
          _buildNotifications(notifs),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: [
          const NavigationDestination(icon: Icon(Icons.dashboard), label: 'Dashboard'),
          const NavigationDestination(icon: Icon(Icons.work_outline), label: 'Opportunities'),
          const NavigationDestination(icon: Icon(Icons.emoji_events_outlined), label: 'Medals'),
          const NavigationDestination(icon: Icon(Icons.credit_card), label: '₹99 Pass'),
          const NavigationDestination(icon: Icon(Icons.card_giftcard), label: 'Refer ₹100'),
          NavigationDestination(
            icon: Badge(label: Text('$unread'), isLabelVisible: unread > 0, child: const Icon(Icons.notifications)),
            label: 'Alerts',
          ),
        ],
      ),
    );
  }

  Widget _buildOverview(Map<String, dynamic> k, bool isSub) {
    final pct = ((k['progressPct'] as num?) ?? 0) / 100.0;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (!isSub)
          Card(
            color: Theme.of(context).colorScheme.tertiary.withValues(alpha: 0.14),
            child: ListTile(
              leading: Icon(Icons.lock_outline, color: Theme.of(context).colorScheme.tertiary),
              title: Text('${k['availableOpportunities']} Brand Opportunities Available'),
              subtitle: const Text('Subscribe for ₹99 to unlock brand briefs and Apply/Pass buttons.'),
              trailing: FilledButton(onPressed: _busy ? null : _subscribe99, child: const Text('Pay ₹99')),
            ),
          ),
        Wrap(
          spacing: 12,
          runSpacing: 12,
          children: [
            _KpiCard('Available', '${k['availableOpportunities']}'),
            _KpiCard('Accepted', '${k['acceptedOpportunities']}'),
            _KpiCard('Completed', '${k['completedCampaigns']}'),
            _KpiCard('Pending', '${k['pendingApplications']}'),
            _KpiCard('Points', '${k['currentPoints']}'),
            _KpiCard('Medal', '${k['currentMedal']}'),
            _KpiCard('Referral Earned', '₹${k['referralEarningsRs']}'),
          ],
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${k['currentMedal']} (${k['currentPoints']} pts)', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                const SizedBox(height: 6),
                Text(k['nextMedal'] != null
                    ? '${k['nextMedal']['pointsNeeded']} points to ${k['nextMedal']['name']}'
                    : 'Highest medal unlocked!'),
                const SizedBox(height: 10),
                LinearProgressIndicator(
                  value: pct.clamp(0.0, 1.0),
                  minHeight: 8,
                  backgroundColor: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.12),
                  valueColor: AlwaysStoppedAnimation(Theme.of(context).colorScheme.primary),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildOpportunities() {
    final list = (_opps?['opportunities'] as List?) ?? [];
    final isSub = _opps?['isSubscribed'] == true;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Available Opportunities (${_opps?['totalAvailable'] ?? 0})', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            if (!isSub) FilledButton(onPressed: _busy ? null : _subscribe99, child: const Text('Subscribe ₹99')),
          ],
        ),
        const SizedBox(height: 12),
        for (final o in list)
          Card(
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: o['locked'] == true
                  ? Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Chip(label: Text('${o['platform']}')),
                            Text('${o['niche']}', style: TextStyle(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.65))),
                          ],
                        ),
                        const SizedBox(height: 8),
                        ImageFiltered(
                          imageFilter: ImageFilter.blur(sigmaX: 5, sigmaY: 5),
                          child: const Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Confidential Brand Campaign Title', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                              SizedBox(height: 4),
                              Text('Brand name, payout, deliverables and eligibility are hidden until ₹99 subscription.'),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                        FilledButton.icon(
                          onPressed: _busy ? null : _subscribe99,
                          icon: const Icon(Icons.lock_open),
                          label: const Text('Subscribe for ₹99 to Unlock'),
                        ),
                      ],
                    )
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Chip(label: Text('${o['platform']}')),
                            Text('Deadline: ${o['deadline'].toString().substring(0, 10)}'),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text('${o['title']}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                        Text('${o['brand_name']} · ${o['niche']}', style: const TextStyle(color: Colors.indigo, fontWeight: FontWeight.w600)),
                        const SizedBox(height: 6),
                        Text('${o['description']}'),
                        const SizedBox(height: 8),
                        Text('Compensation: ${o['compensation']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                        Text('Eligibility: ${o['eligibility']}'),
                        const SizedBox(height: 12),
                        if (o['my_decision'] != null)
                          Chip(label: Text(o['my_decision'] == 'accepted' ? 'Taken · ${o['my_stage']}' : 'Passed'))
                        else
                          Row(
                            children: [
                              Expanded(
                                child: FilledButton(
                                  onPressed: _busy ? null : () => _respondOpp(o['id'] as int, 'accepted'),
                                  child: const Text('TAKE OPPORTUNITY'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              OutlinedButton(
                                onPressed: _busy ? null : () => _respondOpp(o['id'] as int, 'passed'),
                                child: const Text('PASS'),
                              ),
                            ],
                          ),
                      ],
                    ),
            ),
          ),
      ],
    );
  }

  Widget _buildCampaignsAndMedals() {
    final apps = (_dash!['myApplications'] as List?) ?? [];
    final pts = (_dash!['pointsHistory'] as List?) ?? [];
    final lb = (_dash!['leaderboard'] as List?) ?? [];
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('My Applications', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        for (final a in apps)
          Card(
            child: ListTile(
              title: Text('${a['title']} (${a['brand_name']})'),
              subtitle: Text('Stage: ${a['stage']}'),
              trailing: (a['stage'] == 'Accepted' || a['stage'] == 'In Progress')
                  ? TextButton(
                      onPressed: () async {
                        await widget.api.request('/api/influencer/applications/${a['id']}/request-completion',
                            method: 'POST', body: {'note': 'Submitted from Flutter app'});
                        _snack('Completion review requested.');
                      },
                      child: const Text('Submit Completion'),
                    )
                  : null,
            ),
          ),
        const SizedBox(height: 16),
        const Text('Points History', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        for (final p in pts)
          ListTile(
            dense: true,
            title: Text('${p['reason']}'),
            trailing: Text('${(p['points'] as int) >= 0 ? '+' : ''}${p['points']}',
                style: TextStyle(fontWeight: FontWeight.bold, color: (p['points'] as int) >= 0 ? Colors.green : Colors.red)),
          ),
        const SizedBox(height: 16),
        const Text('Leaderboard', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        for (var i = 0; i < lb.length; i++)
          ListTile(
            dense: true,
            leading: Text('#${i + 1}', style: const TextStyle(fontWeight: FontWeight.bold)),
            title: Text('${lb[i]['full_name']} (${lb[i]['current_medal_code']})'),
            trailing: Text('${lb[i]['total_points']} pts'),
          ),
      ],
    );
  }

  Widget _buildSubscription() {
    final active = _sub?['activeSubscription'];
    final payments = (_sub?['payments'] as List?) ?? [];
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(active != null ? 'Creator Pass ₹99 — Active' : 'Free Tier — Subscription Required',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                const SizedBox(height: 6),
                if (active != null)
                  Text('Expires: ${active['expires_at'].toString().substring(0, 10)} · ${active['is_simulated'] == true ? 'Simulated Demo Payment' : 'Verified Razorpay Payment'}'),
                if (_sub?['demoMode'] == true)
                  const Padding(
                    padding: EdgeInsets.only(top: 6),
                    child: Text('Demo Payment Mode active (RAZORPAY_KEY_ID not set).', style: TextStyle(color: Colors.orange)),
                  ),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: _busy ? null : _subscribe99,
                  child: Text(active != null ? 'Renew 30 Days — ₹99' : 'Subscribe Now — ₹99'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        const Text('Payment History', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        for (final p in payments)
          ListTile(
            title: Text('${p['order_id']} · ₹${p['amount_rs']}'),
            subtitle: Text('${p['gateway']} · ${p['is_simulated'] == true ? 'Simulated' : 'Verified'}'),
            trailing: Text('${p['status']}'),
          ),
      ],
    );
  }

  Widget _buildReferrals() {
    final code = _refs?['referralCode'] ?? '';
    final summary = _refs?['summary'] ?? {};
    final items = (_refs?['referrals'] as List?) ?? [];
    final link = '${ApiClient.baseUrl}/?ref=$code';
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Your Referral Code: $code', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                const SizedBox(height: 6),
                const Text('Earn ₹100 when a referred creator completes a ₹99 subscription (pending admin approval).'),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: link));
                    _snack('Referral link copied!');
                  },
                  icon: const Icon(Icons.copy),
                  label: Text('Copy $link'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 12,
          runSpacing: 12,
          children: [
            _KpiCard('Total', '${summary['totalReferrals'] ?? 0}'),
            _KpiCard('Pending', '${summary['pendingReferrals'] ?? 0}'),
            _KpiCard('Successful', '${summary['successfulReferrals'] ?? 0}'),
            _KpiCard('Earned', '₹${summary['totalEarnedRs'] ?? 0}'),
            _KpiCard('Pending ₹', '₹${summary['pendingRewardsRs'] ?? 0}'),
            _KpiCard('Paid ₹', '₹${summary['paidRewardsRs'] ?? 0}'),
          ],
        ),
        const SizedBox(height: 12),
        for (final r in items)
          ListTile(
            title: Text('${r['referred_name']} (${r['referred_email']})'),
            subtitle: Text('Referral: ${r['referral_status']}'),
            trailing: Text(r['reward_status'] != null ? '₹${r['amount_rs']} (${r['reward_status']})' : 'Awaiting ₹99'),
          ),
      ],
    );
  }

  Widget _buildNotifications(List notifs) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Notifications', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            TextButton(
              onPressed: () async {
                await widget.api.request('/api/influencer/notifications/read-all', method: 'POST');
                await _loadAll();
              },
              child: const Text('Mark all read'),
            ),
          ],
        ),
        for (final n in notifs)
          Card(
            child: ListTile(
              title: Text('${n['title']}', style: TextStyle(fontWeight: n['is_read'] == true ? FontWeight.normal : FontWeight.bold)),
              subtitle: Text('${n['message']}'),
            ),
          ),
      ],
    );
  }
}

class _KpiCard extends StatelessWidget {
  final String label;
  final String value;
  const _KpiCard(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 165,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.65))),
              const SizedBox(height: 4),
              Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            ],
          ),
        ),
      ),
    );
  }
}
