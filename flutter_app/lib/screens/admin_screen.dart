import 'package:flutter/material.dart';
import '../api_client.dart';

class AdminScreen extends StatefulWidget {
  final ApiClient api;
  final VoidCallback onLogout;
  final bool isDark;
  final VoidCallback onToggleTheme;
  const AdminScreen({
    super.key,
    required this.api,
    required this.onLogout,
    this.isDark = false,
    required this.onToggleTheme,
  });

  @override
  State<AdminScreen> createState() => _AdminScreenState();
}

class _AdminScreenState extends State<AdminScreen> {
  int _tab = 0;
  Map<String, dynamic>? _overview;
  Map<String, dynamic>? _infData;
  List _brands = [];
  List _opps = [];
  Map<String, dynamic>? _pipeline;
  Map<String, dynamic>? _gamification;
  List _referrals = [];
  Map<String, dynamic>? _reports;
  final _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  Future<void> _loadAll() async {
    final q = _searchCtrl.text.trim();
    final results = await Future.wait([
      widget.api.request('/api/admin/overview'),
      widget.api.request('/api/admin/influencers${q.isNotEmpty ? '?search=${Uri.encodeComponent(q)}' : ''}'),
      widget.api.request('/api/admin/brands'),
      widget.api.request('/api/admin/opportunities'),
      widget.api.request('/api/admin/pipeline'),
      widget.api.request('/api/admin/gamification'),
      widget.api.request('/api/admin/referrals'),
      widget.api.request('/api/admin/reports'),
    ]);
    if (!mounted) return;
    setState(() {
      _overview = results[0] as Map<String, dynamic>;
      _infData = results[1] as Map<String, dynamic>;
      _brands = (results[2]['brands'] as List?) ?? [];
      _opps = (results[3]['opportunities'] as List?) ?? [];
      _pipeline = results[4] as Map<String, dynamic>;
      _gamification = results[5] as Map<String, dynamic>;
      _referrals = (results[6]['referrals'] as List?) ?? [];
      _reports = results[7] as Map<String, dynamic>;
    });
  }

  void _snack(String msg) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _promptText(String title, Future<void> Function(String val) onConfirm) async {
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(controller: ctrl, autofocus: true),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Submit')),
        ],
      ),
    );
    if (ok == true && ctrl.text.trim().isNotEmpty) {
      await onConfirm(ctrl.text.trim());
    }
  }

  Future<void> _showAddBrandDialog() async {
    final name = TextEditingController();
    final contact = TextEditingController();
    final email = TextEditingController();
    final phone = TextEditingController();
    final industry = TextEditingController();
    final location = TextEditingController();

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Create Brand'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: name, decoration: const InputDecoration(labelText: 'Brand Name *')),
              TextField(controller: contact, decoration: const InputDecoration(labelText: 'Contact Person *')),
              TextField(controller: email, decoration: const InputDecoration(labelText: 'Email *')),
              TextField(controller: phone, decoration: const InputDecoration(labelText: 'Phone *')),
              TextField(controller: industry, decoration: const InputDecoration(labelText: 'Industry *')),
              TextField(controller: location, decoration: const InputDecoration(labelText: 'Location *')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save')),
        ],
      ),
    );
    if (ok == true) {
      await widget.api.request('/api/admin/brands', method: 'POST', body: {
        'name': name.text.trim(),
        'contactPerson': contact.text.trim(),
        'email': email.text.trim(),
        'phone': phone.text.trim(),
        'industry': industry.text.trim(),
        'location': location.text.trim(),
      });
      _snack('Brand created.');
      await _loadAll();
    }
  }

  Future<void> _showAddOppDialog() async {
    if (_brands.isEmpty) return;
    int brandId = _brands.first['id'] as int;
    final title = TextEditingController();
    final desc = TextEditingController();
    final platform = TextEditingController(text: 'Instagram Reels');
    final niche = TextEditingController(text: 'Tech & Gadgets');
    final comp = TextEditingController(text: '₹20,000');
    final deliv = TextEditingController(text: '1 Reel + 2 Stories');
    final elig = TextEditingController(text: '10k+ followers');

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Create Opportunity'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<int>(
                value: brandId,
                items: _brands.map((b) => DropdownMenuItem(value: b['id'] as int, child: Text('${b['name']}'))).toList(),
                onChanged: (v) => brandId = v ?? brandId,
                decoration: const InputDecoration(labelText: 'Brand'),
              ),
              TextField(controller: title, decoration: const InputDecoration(labelText: 'Title *')),
              TextField(controller: desc, decoration: const InputDecoration(labelText: 'Description *')),
              TextField(controller: platform, decoration: const InputDecoration(labelText: 'Platform *')),
              TextField(controller: niche, decoration: const InputDecoration(labelText: 'Niche *')),
              TextField(controller: comp, decoration: const InputDecoration(labelText: 'Compensation *')),
              TextField(controller: deliv, decoration: const InputDecoration(labelText: 'Deliverables *')),
              TextField(controller: elig, decoration: const InputDecoration(labelText: 'Eligibility *')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Publish')),
        ],
      ),
    );
    if (ok == true) {
      await widget.api.request('/api/admin/opportunities', method: 'POST', body: {
        'brandId': brandId,
        'title': title.text.trim(),
        'description': desc.text.trim(),
        'platform': platform.text.trim(),
        'niche': niche.text.trim(),
        'minFollowers': 10000,
        'maxFollowers': 500000,
        'location': 'Pan India',
        'deliverables': deliv.text.trim(),
        'compensation': comp.text.trim(),
        'deadline': '2027-02-01',
        'slots': 5,
        'eligibility': elig.text.trim(),
        'startDate': '2026-12-20',
        'endDate': '2027-02-15',
        'status': 'published',
      });
      _snack('Opportunity published.');
      await _loadAll();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_overview == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    const tabs = [
      'CRM Dashboard',
      'Influencer CRM',
      'Brand CRM',
      'Opportunities',
      'Kanban Pipeline',
      'Medals & Rules',
      'Referrals ₹100',
      'Reports',
    ];

    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF0F172A),
        foregroundColor: Colors.white,
        title: Text('Admin CRM — ${tabs[_tab]}'),
        actions: [
          IconButton(icon: Icon(widget.isDark ? Icons.light_mode : Icons.dark_mode), onPressed: widget.onToggleTheme),
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadAll),
          IconButton(icon: const Icon(Icons.logout), onPressed: widget.onLogout),
        ],
      ),
      drawer: Drawer(
        backgroundColor: const Color(0xFF0F172A),
        child: ListView(
          children: [
            const DrawerHeader(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  Text('Admin CRM', style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)),
                  Text('Influencer Opportunity Platform', style: TextStyle(color: Colors.white60, fontSize: 12)),
                ],
              ),
            ),
            for (var i = 0; i < tabs.length; i++)
              ListTile(
                selected: _tab == i,
                selectedTileColor: Colors.indigo,
                title: Text(tabs[i], style: const TextStyle(color: Colors.white)),
                onTap: () {
                  setState(() => _tab = i);
                  Navigator.pop(context);
                },
              ),
          ],
        ),
      ),
      body: _buildTabBody(),
    );
  }

  Widget _buildTabBody() {
    switch (_tab) {
      case 0:
        final k = _overview!['kpis'] as Map<String, dynamic>;
        final notifs = (_overview!['notifications'] as List?) ?? [];
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Wrap(
              spacing: 12,
              runSpacing: 12,
              children: [
                _Kpi('Total Influencers', '${k['totalInfluencers']}'),
                _Kpi('Paid Subscribers', '${k['activeSubscribers']}'),
                _Kpi('Free Users', '${k['freeRegistrations']}'),
                _Kpi('Opportunities', '${k['totalOpportunities']}'),
                _Kpi('Active Campaigns', '${k['activeCampaigns']}'),
                _Kpi('Pending Apps', '${k['pendingApplications']}'),
                _Kpi('Accepted', '${k['acceptedOpportunities']}'),
                _Kpi('Completed', '${k['completedCampaigns']}'),
                _Kpi('Revenue', '₹${k['totalSubscriptionRevenueRs']}'),
                _Kpi('Ref Liabilities', '₹${k['referralLiabilitiesRs']}'),
              ],
            ),
            const SizedBox(height: 16),
            const Text('Admin Notifications', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            for (final n in notifs)
              ListTile(
                title: Text('${n['title']}'),
                subtitle: Text('${n['message']}'),
              ),
          ],
        );

      case 1:
        final infs = (_infData?['influencers'] as List?) ?? [];
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _searchCtrl,
                    decoration: const InputDecoration(hintText: 'Search name, email, phone'),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton(onPressed: _loadAll, child: const Text('Search')),
              ],
            ),
            const SizedBox(height: 12),
            for (final inf in infs)
              Card(
                child: ListTile(
                  title: Text('${inf['full_name']} (${inf['sub_status'] == 'active' ? '₹99 Active' : 'Free'})'),
                  subtitle: Text('${inf['email']} · ${inf['niche']} · ${inf['total_points'] ?? 0} pts (${inf['current_medal_code'] ?? 'BRONZE'})'),
                  trailing: PopupMenuButton<String>(
                    onSelected: (act) async {
                      if (act == 'toggle') {
                        final next = inf['status'] == 'active' ? 'suspended' : 'active';
                        await widget.api.request('/api/admin/influencers/${inf['id']}/status',
                            method: 'PATCH', body: {'status': next});
                        await _loadAll();
                      } else if (act == 'note') {
                        await _promptText('Internal Note', (val) async {
                          await widget.api.request('/api/admin/influencers/${inf['id']}/notes',
                              method: 'POST', body: {'note': val});
                          _snack('Note saved.');
                        });
                      } else if (act == 'contact') {
                        await _promptText('Send Message to Influencer', (val) async {
                          await widget.api.request('/api/admin/influencers/${inf['id']}/contact',
                              method: 'POST', body: {'message': val});
                          _snack('Notification sent.');
                        });
                      }
                    },
                    itemBuilder: (_) => [
                      PopupMenuItem(value: 'toggle', child: Text(inf['status'] == 'active' ? 'Suspend' : 'Activate')),
                      const PopupMenuItem(value: 'note', child: Text('Add Internal Note')),
                      const PopupMenuItem(value: 'contact', child: Text('Contact Influencer')),
                    ],
                  ),
                ),
              ),
          ],
        );

      case 2:
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.icon(onPressed: _showAddBrandDialog, icon: const Icon(Icons.add), label: const Text('Add Brand')),
            ),
            const SizedBox(height: 12),
            for (final b in _brands)
              Card(
                child: ListTile(
                  title: Text('${b['name']}'),
                  subtitle: Text('${b['contact_person']} · ${b['industry']} · ${b['location']}'),
                  trailing: Text('${b['opportunities_count']} opps'),
                ),
              ),
          ],
        );

      case 3:
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.icon(onPressed: _showAddOppDialog, icon: const Icon(Icons.add), label: const Text('Create Opportunity')),
            ),
            const SizedBox(height: 12),
            for (final o in _opps)
              Card(
                child: ListTile(
                  title: Text('${o['title']} (${o['status']})'),
                  subtitle: Text('${o['brand_name']} · ${o['compensation']}\nViews: ${o['views_count']} | Acc: ${o['accepted_count']} | Pass: ${o['passed_count']} | Comp: ${o['completed_count']}'),
                  isThreeLine: true,
                  trailing: PopupMenuButton<String>(
                    onSelected: (s) async {
                      if (s == 'delete') {
                        await widget.api.request('/api/admin/opportunities/${o['id']}', method: 'DELETE');
                      } else {
                        await widget.api.request('/api/admin/opportunities/${o['id']}/status',
                            method: 'PATCH', body: {'status': s});
                      }
                      await _loadAll();
                    },
                    itemBuilder: (_) => const [
                      PopupMenuItem(value: 'published', child: Text('Publish')),
                      PopupMenuItem(value: 'paused', child: Text('Pause')),
                      PopupMenuItem(value: 'closed', child: Text('Close')),
                      PopupMenuItem(value: 'delete', child: Text('Delete')),
                    ],
                  ),
                ),
              ),
          ],
        );

      case 4:
        final stages = (_pipeline?['stages'] as List?) ?? [];
        final apps = (_pipeline?['applications'] as List?) ?? [];
        final oppCards = (_pipeline?['opportunityCards'] as List?) ?? [];
        return SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.all(16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final stage in stages)
                Container(
                  width: 260,
                  margin: const EdgeInsets.only(right: 12),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Theme.of(context).brightness == Brightness.dark ? const Color(0xFF182235) : const Color(0xFFEAEEF5),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('$stage', style: const TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 8),
                      if (stage == 'New Opportunity' || stage == 'Published')
                        for (final c in oppCards.where((x) => x['pipeline_stage'] == stage))
                          Card(child: ListTile(title: Text('${c['title']}'), subtitle: Text('${c['brand_name']}')))
                      else
                        for (final a in apps.where((x) => x['stage'] == stage))
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(8),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('${a['influencer_name']}', style: const TextStyle(fontWeight: FontWeight.bold)),
                                  Text('${a['opportunity_title']}', style: const TextStyle(fontSize: 12)),
                                  DropdownButton<String>(
                                    isExpanded: true,
                                    value: a['stage'] as String,
                                    items: stages
                                        .skip(2)
                                        .map((s) => DropdownMenuItem(value: s as String, child: Text(s, style: const TextStyle(fontSize: 12))))
                                        .toList(),
                                    onChanged: (next) async {
                                      if (next == null) return;
                                      await widget.api.request('/api/admin/applications/${a['id']}', method: 'PATCH', body: {
                                        'stage': next,
                                        if (next == 'Completed') ...{'rating': 5, 'metDeadline': true, 'excellentFeedback': true},
                                      });
                                      await _loadAll();
                                    },
                                  ),
                                ],
                              ),
                            ),
                          ),
                    ],
                  ),
                ),
            ],
          ),
        );

      case 5:
        final medals = (_gamification?['medals'] as List?) ?? [];
        final rules = (_gamification?['rules'] as List?) ?? [];
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text('Medal Thresholds', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            for (final m in medals)
              ListTile(title: Text('${m['name']}'), trailing: Text('${m['min_points']} pts')),
            const Divider(),
            const Text('Points Rules', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            for (final r in rules)
              ListTile(title: Text('${r['label']}'), trailing: Text('${r['points']} pts')),
          ],
        );

      case 6:
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            for (final r in _referrals)
              Card(
                child: ListTile(
                  title: Text('${r['referrer_name']} → ${r['referred_name']}'),
                  subtitle: Text('Referral: ${r['referral_status']} · Reward: ${r['reward_status'] ?? 'awaiting ₹99'}'),
                  trailing: (r['reward_id'] != null && (r['reward_status'] == 'pending' || r['reward_status'] == 'approved'))
                      ? PopupMenuButton<String>(
                          onSelected: (act) async {
                            await widget.api.request('/api/admin/referrals/rewards/${r['reward_id']}',
                                method: 'PATCH', body: {'action': act, 'payoutReference': 'UPI-${r['reward_id']}'});
                            await _loadAll();
                          },
                          itemBuilder: (_) => const [
                            PopupMenuItem(value: 'approve', child: Text('Approve ₹100')),
                            PopupMenuItem(value: 'pay', child: Text('Mark Paid')),
                            PopupMenuItem(value: 'reject', child: Text('Reject Fraud')),
                          ],
                        )
                      : null,
                ),
              ),
          ],
        );

      default:
        final rev = (_reports?['revenue'] as List?) ?? [];
        final med = (_reports?['medalDistribution'] as List?) ?? [];
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text('Medal Distribution', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            for (final m in med) ListTile(title: Text('${m['medal']}'), trailing: Text('${m['count']}')),
            const Divider(),
            const Text('Subscription Revenue Ledger', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            for (final r in rev)
              ListTile(
                title: Text('${r['full_name'] ?? r['email']} · ₹${r['amount_rs']}'),
                subtitle: Text('${r['gateway']} · ${r['is_simulated'] == true ? 'Simulated' : 'Verified'}'),
              ),
          ],
        );
    }
  }
}

class _Kpi extends StatelessWidget {
  final String label;
  final String value;
  const _Kpi(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 155,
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
