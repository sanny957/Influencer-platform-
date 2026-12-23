export type UserRole = "admin" | "influencer";
export type Theme = "light" | "dark";
export type ToastTone = "info" | "error";

export interface ToastState {
  message: string;
  tone: ToastTone;
}

export interface PublicSummary {
  publishedOpportunities: number;
  registeredInfluencers: number;
  activeBrands: number;
  subscriptionPriceRs: number;
  referralRewardRs: number;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface InfluencerProfile {
  full_name: string;
  niche: string;
  city: string;
  total_followers: number;
}

export interface InfluencerApplication {
  id: number;
  title: string;
  brand_name: string;
  stage: string;
  feedback_rating: number | null;
  feedback_comment: string | null;
}

export interface PointsEntry {
  id: number;
  reason: string;
  points: number;
  created_at: string;
}

export interface LeaderboardEntry {
  full_name: string;
  niche: string;
  completed_campaigns: number;
  total_points: number;
  current_medal_code: string;
}

export interface InfluencerDashboardData {
  profile: InfluencerProfile | null;
  isSubscribed: boolean;
  kpis: {
    availableOpportunities: number;
    acceptedOpportunities: number;
    completedCampaigns: number;
    pendingApplications: number;
    currentPoints: number;
    currentMedal: string;
    currentMedalCode: string;
    nextMedal: { name: string; pointsNeeded: number } | null;
    progressPct: number;
    referralEarningsRs: number;
  };
  myApplications: InfluencerApplication[];
  pointsHistory: PointsEntry[];
  leaderboard: LeaderboardEntry[];
  notifications: NotificationItem[];
}

export interface InfluencerOpportunity {
  id: number;
  locked: boolean;
  platform: string;
  niche: string;
  min_followers: number;
  max_followers: number;
  slots: number;
  title?: string;
  brand_name?: string;
  description?: string;
  compensation?: string;
  deliverables?: string;
  eligibility?: string;
  deadline?: string;
  my_decision: "accepted" | "passed" | null;
  my_stage: string | null;
}

export interface InfluencerOpportunitiesData {
  isSubscribed: boolean;
  totalAvailable: number;
  opportunities: InfluencerOpportunity[];
}

export interface SubscriptionPayment {
  id: number;
  order_id: string;
  amount_rs: number;
  gateway: string;
  is_simulated: boolean;
  webhook_verified: boolean;
  status: string;
  created_at: string;
}

export interface SubscriptionStatusData {
  activeSubscription: { expires_at: string; is_simulated: boolean } | null;
  demoMode: boolean;
  payments: SubscriptionPayment[];
}

export interface InfluencerReferralsData {
  referralCode: string;
  summary: {
    totalReferrals: number;
    pendingReferrals: number;
    successfulReferrals: number;
    totalEarnedRs: number;
    pendingRewardsRs: number;
    paidRewardsRs: number;
  };
  referrals: Array<{
    id: number;
    referred_name: string;
    referred_email: string;
    referral_status: string;
    amount_rs: number | null;
    reward_status: string | null;
  }>;
}

export interface AdminOverviewData {
  kpis: {
    totalInfluencers: number;
    activeSubscribers: number;
    freeRegistrations: number;
    totalOpportunities: number;
    activeCampaigns: number;
    pendingApplications: number;
    acceptedOpportunities: number;
    completedCampaigns: number;
    totalSubscriptionRevenueRs: number;
    referralLiabilitiesRs: number;
  };
  charts: {
    monthlyRegistrations: Array<{ month: string; registrations: number }>;
    subscriptionRevenue: Array<{ month: string; revenue_rs: number }>;
    opportunityMetrics: Array<{
      campaign: string;
      accepted: number;
      completed: number;
    }>;
  };
  notifications: NotificationItem[];
}

export interface AdminInfluencer {
  id: number;
  email: string;
  status: "active" | "suspended";
  full_name: string;
  phone: string;
  instagram_username: string;
  youtube_channel: string;
  total_followers: number;
  niche: string;
  city: string;
  referral_code: string;
  total_points: number;
  current_medal_code: string;
  completed_campaigns: number;
  sub_status: string | null;
  referrals_count: number;
  engagement_rate?: number;
  audience_authenticity_score?: number;
  fake_engagement_flag?: "verified" | "review" | "suspicious";
}

export interface AdminInfluencersData {
  influencers: AdminInfluencer[];
  notes: Array<{ id: number; influencer_user_id: number; note: string }>;
  applications: Array<{
    id: number;
    influencer_user_id: number;
    opportunity_title: string;
    brand_name: string;
    stage: string;
  }>;
}

export interface BrandItem {
  id: number;
  name: string;
  contact_person: string;
  email: string;
  phone: string;
  industry: string;
  location: string;
  opportunities_count: number;
  status: string;
}

export interface AdminOpportunity {
  id: number;
  title: string;
  brand_name: string;
  platform: string;
  niche: string;
  compensation: string;
  deadline: string;
  status: string;
  views_count: number;
  accepted_count: number;
  passed_count: number;
  shortlisted_count: number;
  selected_count: number;
  completed_count: number;
  rejected_count: number;
}

export interface PipelineOpportunityCard {
  id: number;
  title: string;
  brand_name: string;
  status: string;
  pipeline_stage: string;
}

export interface PipelineApplicationCard {
  id: number;
  influencer_name: string;
  opportunity_title: string;
  brand_name: string;
  current_medal_code: string;
  stage: string;
  progress_note: string | null;
  feedback_rating: number | null;
  feedback_comment: string | null;
}

export interface AdminPipelineData {
  stages: string[];
  opportunityCards: PipelineOpportunityCard[];
  applications: PipelineApplicationCard[];
}

export interface GamificationData {
  medals: Array<{ code: string; name: string; min_points: number }>;
  rules: Array<{ rule_key: string; label: string; points: number }>;
}

export interface AdminReferralItem {
  referral_id: number;
  referrer_name: string;
  referral_code: string;
  referred_name: string;
  referred_email: string;
  referral_status: string;
  reward_id: number | null;
  amount_rs: number | null;
  reward_status: string | null;
  payout_reference: string | null;
}

export interface AdminReportsData {
  medalDistribution: Array<{ medal: string; count: number }>;
  referralPerformance: Array<{
    status: string;
    count: number;
    total_rs: number;
  }>;
  revenue: Array<{
    id: number;
    full_name: string | null;
    email: string;
    gateway: string;
    is_simulated: boolean;
    amount_rs: number;
    created_at: string;
  }>;
}
