CREATE TABLE IF NOT EXISTS users (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (role IN ('admin', 'influencer', 'brand')),
  status VARCHAR(32) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  reset_token VARCHAR(255) NULL,
  reset_token_expires_at DATETIME(3) NULL,
  token_version INT NOT NULL DEFAULT 0,
  firebase_uid VARCHAR(191) NULL UNIQUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS influencer_profiles (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(64) NOT NULL,
  instagram_username VARCHAR(255) NOT NULL DEFAULT '',
  youtube_channel VARCHAR(255) NOT NULL DEFAULT '',
  other_socials VARCHAR(512) NOT NULL DEFAULT '',
  total_followers INT NOT NULL DEFAULT 0 CHECK (total_followers >= 0),
  avg_likes INT NOT NULL DEFAULT 0 CHECK (avg_likes >= 0),
  avg_comments INT NOT NULL DEFAULT 0 CHECK (avg_comments >= 0),
  engagement_rate DECIMAL(5,2) NOT NULL DEFAULT 3.20,
  audience_authenticity_score INT NOT NULL DEFAULT 90 CHECK (audience_authenticity_score BETWEEN 0 AND 100),
  fake_engagement_flag VARCHAR(32) NOT NULL DEFAULT 'verified' CHECK (fake_engagement_flag IN ('verified', 'review', 'suspicious')),
  social_synced_at DATETIME(3) NULL,
  niche VARCHAR(128) NOT NULL,
  city VARCHAR(128) NOT NULL,
  portfolio_url VARCHAR(512) NOT NULL DEFAULT '',
  referral_code VARCHAR(64) NOT NULL UNIQUE,
  referred_by_user_id INT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_inf_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_inf_referred_by FOREIGN KEY (referred_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_profiles (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL DEFAULT 'Platform Administrator',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_admin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS brands (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  contact_person VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(64) NOT NULL,
  industry VARCHAR(128) NOT NULL,
  website VARCHAR(512) NOT NULL DEFAULT '',
  location VARCHAR(255) NOT NULL,
  description VARCHAR(2000) NOT NULL DEFAULT '',
  status VARCHAR(32) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_brand_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS opportunities (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  brand_id INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  image_url VARCHAR(512) NOT NULL DEFAULT '',
  platform VARCHAR(128) NOT NULL,
  niche VARCHAR(128) NOT NULL,
  min_followers INT NOT NULL DEFAULT 0 CHECK (min_followers >= 0),
  max_followers INT NOT NULL DEFAULT 10000000,
  location VARCHAR(255) NOT NULL,
  deliverables TEXT NOT NULL,
  compensation VARCHAR(255) NOT NULL,
  deadline DATE NOT NULL,
  slots INT NOT NULL DEFAULT 1 CHECK (slots > 0),
  eligibility TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'paused', 'closed')),
  pipeline_stage VARCHAR(64) NOT NULL DEFAULT 'Published',
  created_by INT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK (max_followers >= min_followers),
  INDEX idx_opportunities_status (status),
  INDEX idx_opportunities_brand (brand_id),
  CONSTRAINT fk_opp_brand FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE,
  CONSTRAINT fk_opp_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS opportunity_views (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  opportunity_id INT NOT NULL,
  user_id INT NOT NULL,
  viewed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_opp_view (opportunity_id, user_id),
  CONSTRAINT fk_opp_view_opp FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_opp_view_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS applications (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  opportunity_id INT NOT NULL,
  influencer_user_id INT NOT NULL,
  decision VARCHAR(32) NOT NULL CHECK (decision IN ('accepted', 'passed')),
  stage VARCHAR(64) NOT NULL CHECK (stage IN (
    'New Opportunity',
    'Published',
    'Applications Received',
    'Shortlisted',
    'Accepted',
    'In Progress',
    'Completed',
    'Rejected / Cancelled',
    'Passed'
  )),
  assigned_deliverables VARCHAR(2000) NOT NULL DEFAULT '',
  progress_note VARCHAR(2000) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_app_opp_inf (opportunity_id, influencer_user_id),
  INDEX idx_applications_opp (opportunity_id),
  INDEX idx_applications_inf (influencer_user_id),
  INDEX idx_applications_stage (stage),
  CONSTRAINT fk_app_opp FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_app_inf FOREIGN KEY (influencer_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subscriptions (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  plan_name VARCHAR(128) NOT NULL DEFAULT 'Creator Pass ₹99',
  amount_rs INT NOT NULL CHECK (amount_rs = 99),
  status VARCHAR(32) NOT NULL CHECK (status IN ('pending', 'active', 'expired')),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  starts_at DATETIME(3) NULL,
  expires_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_subscriptions_user (user_id, status, expires_at),
  CONSTRAINT fk_sub_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  subscription_id INT NOT NULL,
  gateway VARCHAR(32) NOT NULL CHECK (gateway IN ('razorpay', 'demo')),
  order_id VARCHAR(191) NOT NULL UNIQUE,
  payment_id VARCHAR(191) NULL,
  signature VARCHAR(255) NOT NULL DEFAULT '',
  amount_rs INT NOT NULL CHECK (amount_rs = 99),
  status VARCHAR(32) NOT NULL CHECK (status IN ('created', 'verified', 'failed')),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  webhook_verified BOOLEAN NOT NULL DEFAULT FALSE,
  raw_payload MEDIUMTEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_payments_user (user_id),
  INDEX idx_payments_created (created_at),
  CONSTRAINT fk_pay_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_pay_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS medals (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE CHECK (code IN ('BRONZE', 'SILVER', 'GOLD')),
  name VARCHAR(64) NOT NULL,
  min_points INT NOT NULL CHECK (min_points >= 0),
  rank_order INT NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS points_rules (
  rule_key VARCHAR(64) PRIMARY KEY,
  label VARCHAR(255) NOT NULL,
  points INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS scorecards (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  total_points INT NOT NULL DEFAULT 0,
  current_medal_code VARCHAR(32) NOT NULL DEFAULT 'BRONZE',
  completed_campaigns INT NOT NULL DEFAULT 0,
  accepted_campaigns INT NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_sc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sc_medal FOREIGN KEY (current_medal_code) REFERENCES medals(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS points_transactions (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  application_id INT NULL,
  rule_key VARCHAR(64) NOT NULL,
  points INT NOT NULL,
  reason VARCHAR(512) NOT NULL,
  awarded_by INT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_points_tx_user (user_id),
  CONSTRAINT fk_ptx_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ptx_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE SET NULL,
  CONSTRAINT fk_ptx_awarder FOREIGN KEY (awarded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS referrals (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  referrer_user_id INT NOT NULL,
  referred_user_id INT NOT NULL UNIQUE,
  referral_code VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'qualified', 'fraudulent')),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_referrals_referrer (referrer_user_id),
  CONSTRAINT fk_ref_referrer FOREIGN KEY (referrer_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ref_referred FOREIGN KEY (referred_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS referral_rewards (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  referral_id INT NOT NULL UNIQUE,
  referrer_user_id INT NOT NULL,
  amount_rs INT NOT NULL DEFAULT 100 CHECK (amount_rs = 100),
  status VARCHAR(32) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
  payout_reference VARCHAR(255) NOT NULL DEFAULT '',
  reviewed_by INT NULL,
  paid_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_referral_rewards_status_created (status, created_at),
  CONSTRAINT fk_rew_referral FOREIGN KEY (referral_id) REFERENCES referrals(id) ON DELETE CASCADE,
  CONSTRAINT fk_rew_referrer FOREIGN KEY (referrer_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_rew_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  type VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_notifications_user (user_id, is_read),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS campaign_feedback (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id INT NOT NULL UNIQUE,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment VARCHAR(2000) NOT NULL DEFAULT '',
  excellent_bonus BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_fb_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  CONSTRAINT fk_fb_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_notes (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  influencer_user_id INT NOT NULL,
  admin_user_id INT NOT NULL,
  note TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_note_inf FOREIGN KEY (influencer_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_note_admin FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS brand_creator_crm (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  brand_id INT NOT NULL,
  influencer_user_id INT NOT NULL,
  relationship_stage VARCHAR(32) NOT NULL DEFAULT 'saved' CHECK (relationship_stage IN ('saved', 'invited', 'in_talks', 'partnered', 'archived')),
  note VARCHAR(2000) NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_brand_creator (brand_id, influencer_user_id),
  CONSTRAINT fk_bcc_brand FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE,
  CONSTRAINT fk_bcc_inf FOREIGN KEY (influencer_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_user_id INT NULL,
  action VARCHAR(128) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  details VARCHAR(2000) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS social_sync_accounts (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  platform VARCHAR(32) NOT NULL CHECK (platform IN ('Instagram', 'YouTube')),
  handle VARCHAR(255) NOT NULL,
  followers INT NOT NULL DEFAULT 0 CHECK (followers >= 0),
  avg_likes INT NOT NULL DEFAULT 0 CHECK (avg_likes >= 0),
  avg_comments INT NOT NULL DEFAULT 0 CHECK (avg_comments >= 0),
  engagement_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  authenticity_score INT NOT NULL DEFAULT 90,
  sync_mode VARCHAR(32) NOT NULL DEFAULT 'simulated' CHECK (sync_mode IN ('api', 'simulated')),
  last_synced_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_social_user_platform (user_id, platform),
  CONSTRAINT fk_social_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS campaign_tracking_links (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  opportunity_id INT NOT NULL,
  brand_id INT NOT NULL,
  influencer_user_id INT NULL,
  utm_source VARCHAR(64) NOT NULL,
  utm_medium VARCHAR(64) NOT NULL DEFAULT 'influencer',
  utm_campaign VARCHAR(128) NOT NULL,
  discount_code VARCHAR(64) NOT NULL UNIQUE,
  clicks INT NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  conversions INT NOT NULL DEFAULT 0 CHECK (conversions >= 0),
  revenue_rs INT NOT NULL DEFAULT 0 CHECK (revenue_rs >= 0),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_tracking_brand (brand_id),
  CONSTRAINT fk_trk_opp FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_trk_brand FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE,
  CONSTRAINT fk_trk_inf FOREIGN KEY (influencer_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS competitor_ads (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  brand_id INT NOT NULL,
  competitor_name VARCHAR(255) NOT NULL,
  platform VARCHAR(64) NOT NULL,
  niche VARCHAR(128) NOT NULL,
  campaign_hook VARCHAR(512) NOT NULL,
  estimated_spend_rs INT NOT NULL DEFAULT 0 CHECK (estimated_spend_rs >= 0),
  estimated_reach INT NOT NULL DEFAULT 0 CHECK (estimated_reach >= 0),
  ad_url VARCHAR(512) NOT NULL DEFAULT '',
  status VARCHAR(32) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  observed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_comp_brand (brand_id),
  CONSTRAINT fk_comp_brand FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
