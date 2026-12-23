import { createNotification, notifyAdmins } from "./domain.ts";
import type { QueryExecutor } from "../types/index.ts";

export type EngagementFlag = "verified" | "review" | "suspicious";

export interface EngagementAnalysis {
  engagementRate: number;
  authenticityScore: number;
  fakeEngagementFlag: EngagementFlag;
  analysisNote: string;
}

/** Evaluates engagement rate and comment-to-like ratios to flag inorganic/bot traffic. */
export function analyzeEngagement(
  followers: number,
  avgLikes: number,
  avgComments: number,
): EngagementAnalysis {
  const safeFollowers = Math.max(1, followers);
  const engagementRate = Number(
    (((avgLikes + avgComments) / safeFollowers) * 100).toFixed(2),
  );
  const commentRatio = avgLikes > 0 ? avgComments / avgLikes : 0;

  let score = 92;
  const issues: string[] = [];

  if (followers >= 20_000 && engagementRate < 0.45) {
    score -= 42;
    issues.push("Very low engagement relative to follower count");
  } else if (engagementRate < 1.0) {
    score -= 16;
    issues.push("Below-average engagement rate");
  }

  if (engagementRate > 25 && followers >= 5_000) {
    score -= 38;
    issues.push("Unnatural spike (>25% engagement)");
  }

  if (avgLikes >= 500 && commentRatio < 0.005) {
    score -= 32;
    issues.push("Near-zero comments compared to likes (possible pod/bot likes)");
  } else if (avgLikes >= 500 && commentRatio > 0.35) {
    score -= 18;
    issues.push("Unusual comment-to-like ratio");
  }

  const authenticityScore = Math.max(10, Math.min(99, Math.round(score)));
  const fakeEngagementFlag: EngagementFlag =
    authenticityScore < 55
      ? "suspicious"
      : authenticityScore < 75
        ? "review"
        : "verified";

  return {
    engagementRate,
    authenticityScore,
    fakeEngagementFlag,
    analysisNote:
      issues.length > 0
        ? issues.join("; ")
        : "Healthy organic engagement & comment depth",
  };
}

export interface RecommendationCreatorInput {
  user_id: number;
  niche: string;
  city: string;
  instagram_username: string;
  youtube_channel: string;
  total_followers: number;
  total_points: number;
  completed_campaigns: number;
  engagement_rate: number;
  audience_authenticity_score: number;
  fake_engagement_flag: EngagementFlag;
}

export interface RecommendationCampaignInput {
  niche: string;
  platform: string;
  location: string;
  min_followers: number;
  max_followers: number;
  slots: number;
}

/** Scores how well a creator matches a campaign brief (0-100) with explainable reasons. */
export function scoreCreatorRecommendation(
  campaign: RecommendationCampaignInput,
  creator: RecommendationCreatorInput,
): { matchScore: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  const cNiche = creator.niche.toLowerCase();
  const oNiche = campaign.niche.toLowerCase();
  if (cNiche === oNiche || cNiche.includes(oNiche) || oNiche.includes(cNiche)) {
    score += 34;
    reasons.push(`Direct ${campaign.niche} niche fit`);
  } else if (
    oNiche.split(/\W+/).some((w) => w.length > 3 && cNiche.includes(w))
  ) {
    score += 18;
    reasons.push("Adjacent audience interest");
  }

  const plat = campaign.platform.toLowerCase();
  const hasIg = Boolean(creator.instagram_username);
  const hasYt = Boolean(creator.youtube_channel);
  if (
    (plat.includes("instagram") && hasIg) ||
    (plat.includes("youtube") && hasYt) ||
    (hasIg && hasYt)
  ) {
    score += 15;
    reasons.push(`Active on ${campaign.platform}`);
  }

  if (
    creator.total_followers >= campaign.min_followers &&
    creator.total_followers <= campaign.max_followers
  ) {
    score += 20;
    reasons.push("Within target follower band");
  } else if (creator.total_followers >= campaign.min_followers * 0.7) {
    score += 10;
    reasons.push("Close to follower range");
  }

  const loc = campaign.location.toLowerCase();
  if (loc.includes("pan india") || loc.includes(creator.city.toLowerCase())) {
    score += 10;
    reasons.push(`Location match (${creator.city})`);
  }

  if (creator.fake_engagement_flag === "verified") {
    score += 12;
    reasons.push(`${creator.audience_authenticity_score}% verified authenticity`);
  } else if (creator.fake_engagement_flag === "suspicious") {
    score -= 25;
  }

  if (creator.completed_campaigns > 0 || creator.total_points >= 100) {
    score += Math.min(9, creator.completed_campaigns * 3 + 3);
    reasons.push(`${creator.completed_campaigns} completed campaign(s)`);
  }

  return {
    matchScore: Math.max(5, Math.min(99, Math.round(score))),
    reasons,
  };
}

export interface CampaignPrediction {
  expectedViews: number;
  expectedEngagements: number;
  expectedConversions: number;
  estimatedCtrPct: number;
  confidence: "High" | "Medium" | "Low";
}

/** Predicts campaign reach, engagement, and conversions from slots, follower target, and benchmark creator metrics. */
export function predictCampaignPerformance(
  campaign: RecommendationCampaignInput,
  matchedCreators: RecommendationCreatorInput[],
): CampaignPrediction {
  const sample = matchedCreators.slice(0, Math.max(1, campaign.slots));
  const avgFollowers =
    sample.length > 0
      ? sample.reduce((acc, c) => acc + c.total_followers, 0) / sample.length
      : (campaign.min_followers + campaign.max_followers) / 2;
  const avgEr =
    sample.length > 0
      ? sample.reduce((acc, c) => acc + Number(c.engagement_rate || 3.0), 0) /
        sample.length
      : 3.1;
  const avgAuth =
    sample.length > 0
      ? sample.reduce(
          (acc, c) => acc + Number(c.audience_authenticity_score || 85),
          0,
        ) / sample.length
      : 85;

  const expectedViews = Math.max(
    1000,
    Math.round(avgFollowers * 0.24 * campaign.slots * (avgAuth / 100)),
  );
  const expectedEngagements = Math.max(
    50,
    Math.round(expectedViews * (avgEr / 100)),
  );
  const estimatedCtrPct = Number((0.9 + avgEr * 0.22).toFixed(2));
  const expectedConversions = Math.max(
    2,
    Math.round(expectedViews * (estimatedCtrPct / 100) * 0.08),
  );
  const confidence: CampaignPrediction["confidence"] =
    sample.length >= Math.min(3, campaign.slots) && avgAuth >= 80
      ? "High"
      : sample.length >= 1
        ? "Medium"
        : "Low";

  return {
    expectedViews,
    expectedEngagements,
    expectedConversions,
    estimatedCtrPct,
    confidence,
  };
}

/** Runs automated checks for approaching campaign deadlines, expiring creator passes, and fake engagement flags. */
export async function runCampaignAlertSweep(db: QueryExecutor): Promise<number> {
  let alertsCreated = 0;

  const [{ rows: deadlines }, { rows: expiringSubs }, { rows: suspicious }] =
    await Promise.all([
      db.query<{
        user_id: number;
        title: string;
        deadline: string;
      }>(
        `SELECT a.influencer_user_id AS user_id, o.title, o.deadline
         FROM applications a
         JOIN opportunities o ON o.id = a.opportunity_id
         WHERE a.decision = 'accepted'
           AND a.stage IN ('Accepted', 'In Progress')
           AND o.deadline BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 3 DAY)`,
      ),
      db.query<{ user_id: number; expires_at: string }>(
        `SELECT user_id, expires_at
         FROM subscriptions
         WHERE status = 'active'
           AND expires_at BETWEEN NOW(3) AND DATE_ADD(NOW(3), INTERVAL 3 DAY)`,
      ),
      db.query<{ user_id: number; full_name: string; audience_authenticity_score: number }>(
        `SELECT ip.user_id, ip.full_name, ip.audience_authenticity_score
         FROM influencer_profiles ip
         JOIN users u ON u.id = ip.user_id
         WHERE u.status = 'active' AND ip.fake_engagement_flag = 'suspicious'`,
      ),
    ]);

  const insertIfNotRecent = async (
    userId: number,
    type: string,
    title: string,
    message: string,
  ): Promise<boolean> => {
    const { rows } = await db.query<{ cnt: number }>(
      `SELECT CAST(COUNT(*) AS SIGNED) AS cnt FROM notifications
       WHERE user_id = ? AND type = ? AND title = ? AND created_at >= DATE_SUB(NOW(3), INTERVAL 1 DAY)`,
      [userId, type, title],
    );
    if (rows[0]?.cnt > 0) return false;
    await createNotification(db, userId, type, title, message);
    return true;
  };

  for (const d of deadlines) {
    const title = `Deadline Approaching: ${d.title}`;
    if (
      await insertIfNotRecent(
        d.user_id,
        "deadline_approaching",
        title,
        `Campaign "${d.title}" is due on ${String(d.deadline).slice(0, 10)}. Submit your deliverables soon.`,
      )
    ) {
      alertsCreated++;
    }
  }

  for (const s of expiringSubs) {
    const title = "Creator Pass Expiring Soon";
    if (
      await insertIfNotRecent(
        s.user_id,
        "subscription_expiry",
        title,
        `Your ₹99 Creator Pass expires on ${String(s.expires_at).slice(0, 10)}. Renew to keep full campaign access.`,
      )
    ) {
      alertsCreated++;
    }
  }

  for (const bad of suspicious) {
    const { rows: recentAdmin } = await db.query<{ cnt: number }>(
      `SELECT CAST(COUNT(*) AS SIGNED) AS cnt FROM notifications
       WHERE type = 'fraud_engagement_alert' AND title = ? AND created_at >= DATE_SUB(NOW(3), INTERVAL 1 DAY)`,
      [`Fake Engagement Flag: ${bad.full_name}`],
    );
    if ((recentAdmin[0]?.cnt ?? 0) === 0) {
      await notifyAdmins(
        db,
        "fraud_engagement_alert",
        `Fake Engagement Flag: ${bad.full_name}`,
        `${bad.full_name} scored ${bad.audience_authenticity_score}% authenticity and needs manual review.`,
      );
      alertsCreated++;
    }
  }

  return alertsCreated;
}

function pdfTextEscape(raw: string): string {
  return raw
    .replace(/₹/g, "INR ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/** Builds a valid multi-page PDF 1.4 binary buffer using pure Helvetica streams (zero external dependencies). */
export function buildPdfReport(
  title: string,
  subtitle: string,
  sections: Array<{ heading: string; lines: string[] }>,
): Buffer {
  const allLines: Array<{ text: string; size: number }> = [
    { text: title, size: 16 },
    { text: subtitle, size: 10 },
    { text: "", size: 10 },
  ];
  for (const sec of sections) {
    allLines.push({ text: sec.heading, size: 12 });
    for (const line of sec.lines) {
      allLines.push({ text: `  ${line}`, size: 10 });
    }
    allLines.push({ text: "", size: 10 });
  }

  const linesPerPage = 44;
  const pages: Array<Array<{ text: string; size: number }>> = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([{ text: title, size: 16 }]);

  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  const pageObjIds: number[] = [];
  for (let p = 0; p < pages.length; p++) {
    pageObjIds.push(4 + p * 2);
  }
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  );

  for (let p = 0; p < pages.length; p++) {
    const pageId = 4 + p * 2;
    const contentId = pageId + 1;
    let stream = "BT\n";
    let y = 760;
    for (const item of pages[p]) {
      if (item.text) {
        stream += `/F1 ${item.size} Tf\n1 0 0 1 45 ${y} Tm\n(${pdfTextEscape(item.text)}) Tj\n`;
      }
      y -= item.size >= 14 ? 22 : item.size >= 12 ? 17 : 14;
    }
    stream += "ET";

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}
