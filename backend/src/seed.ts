import {
  REFERRAL_REWARD_RS,
  SUBSCRIPTION_PRICE_RS,
  env,
} from "./config/index.ts";
import { hashPassword } from "./lib/crypto.ts";
import type { DbClient } from "./types/index.ts";

interface SeedCreator {
  email: string;
  name: string;
  phone: string;
  ig: string;
  yt: string;
  other: string;
  followers: number;
  niche: string;
  city: string;
  portfolio: string;
  code: string;
  referredByIndex?: number;
  subscribed: boolean;
  points: number;
  medal: "BRONZE" | "SILVER" | "GOLD";
  completed: number;
  accepted: number;
}

export async function ensureSeedData(db: DbClient): Promise<boolean> {
  await db.query(`
    INSERT INTO medals (code, name, min_points, rank_order) VALUES
      ('BRONZE', 'Bronze Medal', 0, 1),
      ('SILVER', 'Silver Medal', 100, 2),
      ('GOLD', 'Gold Medal', 250, 3)
    ON CONFLICT (code) DO NOTHING
  `);

  await db.query(`
    INSERT INTO points_rules (rule_key, label, points) VALUES
      ('accept_opportunity', 'Accepting an opportunity', 5),
      ('complete_campaign', 'Completing a campaign', 50),
      ('meet_deadline', 'Meeting campaign deadline', 15),
      ('excellent_feedback', 'Excellent brand feedback', 20),
      ('cancel_after_accept', 'Cancellation after acceptance', -20)
    ON CONFLICT (rule_key) DO NOTHING
  `);

  if (env.NODE_ENV === "production") return false;

  const { rows: existingUsers } = await db.query<{ cnt: number }>(
    "SELECT COUNT(*)::int AS cnt FROM users",
  );
  if (existingUsers[0].cnt > 0) return false;

  const [adminPass, infPass] = await Promise.all([
    hashPassword("Admin@123"),
    hashPassword("Creator@123"),
  ]);

  await db.transaction(async (tx) => {
    const { rows: adminRows } = await tx.query<{ id: number }>(
      "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin') RETURNING id",
      ["admin@influencerhub.in", adminPass],
    );
    const adminId = adminRows[0].id;
    await tx.query(
      "INSERT INTO admin_profiles (user_id, full_name, title) VALUES ($1, $2, $3)",
      [adminId, "Ananya Verma", "Head of Creator Partnerships"],
    );

    const creators: SeedCreator[] = [
      {
        email: "aarav@creator.in",
        name: "Aarav Sharma",
        phone: "+91 9876543210",
        ig: "@aarav.tech",
        yt: "AaravTechReviews",
        other: "X: @aaravtech",
        followers: 85000,
        niche: "Tech & Gadgets",
        city: "Bengaluru",
        portfolio: "https://aaravtech.in",
        code: "AARAV99",
        subscribed: true,
        points: 145,
        medal: "SILVER",
        completed: 2,
        accepted: 3,
      },
      {
        email: "priya@creator.in",
        name: "Priya Nair",
        phone: "+91 9820112233",
        ig: "@priyaglows",
        yt: "PriyaBeautyDiaries",
        other: "Pinterest: @priyaglows",
        followers: 120000,
        niche: "Beauty & Fashion",
        city: "Mumbai",
        portfolio: "https://priyanair.studio",
        code: "PRIYA99",
        referredByIndex: 0,
        subscribed: true,
        points: 75,
        medal: "BRONZE",
        completed: 1,
        accepted: 2,
      },
      {
        email: "meera@creator.in",
        name: "Meera Kapoor",
        phone: "+91 9811223344",
        ig: "@meerafit",
        yt: "MeeraWellness",
        other: "",
        followers: 240000,
        niche: "Fitness & Wellness",
        city: "Delhi",
        portfolio: "https://meerakapoor.fit",
        code: "MEERA99",
        subscribed: true,
        points: 280,
        medal: "GOLD",
        completed: 4,
        accepted: 4,
      },
      {
        email: "rohan@creator.in",
        name: "Rohan Mehta",
        phone: "+91 9765432109",
        ig: "@rohanbites",
        yt: "",
        other: "Mojo: @rohanbites",
        followers: 32000,
        niche: "Food & Lifestyle",
        city: "Pune",
        portfolio: "https://rohanbites.in",
        code: "ROHAN99",
        subscribed: false,
        points: 0,
        medal: "BRONZE",
        completed: 0,
        accepted: 0,
      },
    ];

    const creatorIds: number[] = [];
    for (const c of creators) {
      const { rows: uRows } = await tx.query<{ id: number }>(
        "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'influencer') RETURNING id",
        [c.email, infPass],
      );
      const uid = uRows[0].id;
      creatorIds.push(uid);
      const refBy =
        c.referredByIndex !== undefined ? creatorIds[c.referredByIndex] : null;
      await tx.query(
        `INSERT INTO influencer_profiles
          (user_id, full_name, phone, instagram_username, youtube_channel, other_socials, total_followers, niche, city, portfolio_url, referral_code, referred_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          uid,
          c.name,
          c.phone,
          c.ig,
          c.yt,
          c.other,
          c.followers,
          c.niche,
          c.city,
          c.portfolio,
          c.code,
          refBy,
        ],
      );
      await tx.query(
        `INSERT INTO scorecards (user_id, total_points, current_medal_code, completed_campaigns, accepted_campaigns)
         VALUES ($1, $2, $3, $4, $5)`,
        [uid, c.points, c.medal, c.completed, c.accepted],
      );

      if (c.subscribed) {
        const { rows: subRows } = await tx.query<{ id: number }>(
          `INSERT INTO subscriptions (user_id, plan_name, amount_rs, status, is_simulated, starts_at, expires_at)
           VALUES ($1, $2, $3, 'active', TRUE, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days')
           RETURNING id`,
          [
            uid,
            `Creator Pass ₹${SUBSCRIPTION_PRICE_RS}`,
            SUBSCRIPTION_PRICE_RS,
          ],
        );
        await tx.query(
          `INSERT INTO payments (user_id, subscription_id, gateway, order_id, payment_id, amount_rs, status, is_simulated, webhook_verified)
           VALUES ($1, $2, 'demo', $3, $4, $5, 'verified', TRUE, TRUE)`,
          [
            uid,
            subRows[0].id,
            `order_seed_${uid}`,
            `pay_seed_${uid}`,
            SUBSCRIPTION_PRICE_RS,
          ],
        );
      }
    }

    // Seed referral + reward for Aarav -> Priya
    const { rows: refRows } = await tx.query<{ id: number }>(
      `INSERT INTO referrals (referrer_user_id, referred_user_id, referral_code, status)
       VALUES ($1, $2, 'AARAV99', 'qualified') RETURNING id`,
      [creatorIds[0], creatorIds[1]],
    );
    await tx.query(
      `INSERT INTO referral_rewards (referral_id, referrer_user_id, amount_rs, status, payout_reference, reviewed_by, paid_at)
       VALUES ($1, $2, $3, 'paid', 'UPI-REF-100-SEED', $4, NOW() - INTERVAL '5 days')`,
      [refRows[0].id, creatorIds[0], REFERRAL_REWARD_RS, adminId],
    );

    const brandsData = [
      [
        "boAt Audio Labs",
        "Kabir Malhotra",
        "partnerships@boat-demo.in",
        "+91 9900112233",
        "Consumer Electronics",
        "https://boat-lifestyle.com",
        "Mumbai",
        "Wearables & audio gear for Gen-Z creators",
      ],
      [
        "Nykaa Glow Studio",
        "Rhea Sen",
        "creators@nykaa-demo.in",
        "+91 9900223344",
        "Beauty & Cosmetics",
        "https://nykaa.com",
        "Mumbai",
        "Skincare & festive beauty launches",
      ],
      [
        "WholeTruth Foods",
        "Vikram Joshi",
        "collab@wholetruth-demo.in",
        "+91 9900334455",
        "Health & Nutrition",
        "https://thewholetruthfoods.com",
        "Bengaluru",
        "Clean-label protein & fitness snacks",
      ],
      [
        "Zepto Express",
        "Neha Kulkarni",
        "brand@zepto-demo.in",
        "+91 9900445566",
        "Quick Commerce",
        "https://zeptonow.com",
        "Bengaluru",
        "10-minute delivery campaigns across metros",
      ],
    ];
    const brandIds: number[] = [];
    for (const b of brandsData) {
      const { rows } = await tx.query<{ id: number }>(
        `INSERT INTO brands (name, contact_person, email, phone, industry, website, location, description, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'active') RETURNING id`,
        b,
      );
      brandIds.push(rows[0].id);
    }

    const oppsData = [
      [
        brandIds[0],
        "boAt Airdopes ANC Launch Reel",
        "Create a high-energy 45-second unboxing + street noise-cancellation test Reel featuring Airdopes 800.",
        "Instagram Reels",
        "Tech & Gadgets",
        25000,
        500000,
        "Pan India",
        "1 Instagram Reel + 2 Story frames with swipe-up link",
        "₹18,000 + Free Airdopes 800",
        "2027-01-25",
        10,
        "Active tech/lifestyle creator with >2.5% engagement",
        "2026-12-18",
        "2027-01-30",
        "published",
        "Published",
      ],
      [
        brandIds[1],
        "Winter Barrier Repair Serum Review",
        "Share an authentic 7-day AM/PM skincare routine integrating the Ceramide Serum.",
        "YouTube Shorts",
        "Beauty & Fashion",
        50000,
        1000000,
        "Mumbai, Delhi, Bengaluru",
        "1 YouTube Short + 1 Carousel post",
        "₹25,000 + PR Kit",
        "2027-01-20",
        8,
        "Beauty/skincare creators with clean video production",
        "2026-12-20",
        "2027-01-28",
        "published",
        "Published",
      ],
      [
        brandIds[2],
        "Clean Protein Challenge 14-Day Series",
        "Document a 14-day morning workout + clean protein shake challenge with honest macro breakdown.",
        "Instagram & YouTube",
        "Fitness & Wellness",
        40000,
        800000,
        "Pan India",
        "2 Reels + 1 Community post",
        "₹30,000 + 3-month supply",
        "2027-02-05",
        6,
        "Certified fitness or wellness creators",
        "2026-12-22",
        "2027-02-15",
        "published",
        "Published",
      ],
      [
        brandIds[3],
        "Midnight Cravings 10-Min Delivery Skit",
        "Produce a relatable comedy skit showing Zepto delivering snacks in 10 minutes during a late-night study/work session.",
        "Instagram Reels",
        "Food & Lifestyle",
        15000,
        300000,
        "Mumbai, Pune, Bengaluru, Delhi",
        "1 Reel + Story poll",
        "₹12,000 + ₹2,000 Zepto credits",
        "2027-01-18",
        15,
        "Open to metro city lifestyle and food creators",
        "2026-12-17",
        "2027-01-22",
        "published",
        "Published",
      ],
      [
        brandIds[0],
        "Smartwatch Fitness Run Integration",
        "Feature boAt Lunar Pro GPS tracking during an outdoor 5K run.",
        "YouTube",
        "Tech & Gadgets",
        75000,
        1500000,
        "Pan India",
        "1 dedicated 60s YouTube integration",
        "₹40,000",
        "2027-02-12",
        4,
        "Tech or running channels with 75K+ subscribers",
        "2026-12-25",
        "2027-02-20",
        "published",
        "Published",
      ],
      [
        brandIds[1],
        "Summer SPF Mist Teaser (Upcoming)",
        "Pre-launch teaser campaign — paused until final creative brief approval.",
        "Instagram Reels",
        "Beauty & Fashion",
        30000,
        500000,
        "Pan India",
        "1 Teaser Reel",
        "₹15,000",
        "2027-03-01",
        5,
        "Skincare creators",
        "2027-01-15",
        "2027-03-05",
        "paused",
        "New Opportunity",
      ],
    ];

    const oppIds: number[] = [];
    for (const o of oppsData) {
      const { rows } = await tx.query<{ id: number }>(
        `INSERT INTO opportunities
          (brand_id, title, description, platform, niche, min_followers, max_followers, location, deliverables, compensation, deadline, slots, eligibility, start_date, end_date, status, pipeline_stage, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
         RETURNING id`,
        [...o, adminId],
      );
      oppIds.push(rows[0].id);
    }

    // Seed views & applications across stages
    await tx.query(
      "INSERT INTO opportunity_views (opportunity_id, user_id) VALUES ($1,$2), ($3,$2), ($1,$4), ($2,$4), ($3,$5)",
      [oppIds[0], creatorIds[0], oppIds[1], creatorIds[1], creatorIds[2]],
    );

    const { rows: app1 } = await tx.query<{ id: number }>(
      `INSERT INTO applications (opportunity_id, influencer_user_id, decision, stage, assigned_deliverables, progress_note)
       VALUES ($1, $2, 'accepted', 'Completed', '1 Reel + 2 Stories delivered', 'Published on schedule; strong engagement')
       RETURNING id`,
      [oppIds[0], creatorIds[0]],
    );
    await tx.query(
      `INSERT INTO campaign_feedback (application_id, rating, comment, excellent_bonus, created_by)
       VALUES ($1, 5, 'Crisp audio demo and 4.8% engagement rate!', TRUE, $2)`,
      [app1[0].id, adminId],
    );
    await tx.query(
      `INSERT INTO applications (opportunity_id, influencer_user_id, decision, stage, assigned_deliverables, progress_note)
       VALUES ($1, $2, 'accepted', 'In Progress', '1 YouTube Short in edit', 'Draft script approved')`,
      [oppIds[1], creatorIds[1]],
    );
    await tx.query(
      `INSERT INTO applications (opportunity_id, influencer_user_id, decision, stage)
       VALUES ($1, $2, 'accepted', 'Shortlisted')`,
      [oppIds[2], creatorIds[2]],
    );
    await tx.query(
      `INSERT INTO applications (opportunity_id, influencer_user_id, decision, stage)
       VALUES ($1, $2, 'accepted', 'Applications Received')`,
      [oppIds[4], creatorIds[0]],
    );

    // Seed points history for Aarav
    await tx.query(
      `INSERT INTO points_transactions (user_id, application_id, rule_key, points, reason, awarded_by)
       VALUES
         ($1, $2, 'accept_opportunity', 5, 'Accepted boAt Airdopes ANC Launch Reel', $3),
         ($1, $2, 'complete_campaign', 50, 'Completed boAt Airdopes ANC Launch Reel', $3),
         ($1, $2, 'meet_deadline', 15, 'Delivered before deadline', $3),
         ($1, $2, 'excellent_feedback', 20, '5/5 brand feedback bonus', $3),
         ($1, NULL, 'manual_bonus', 55, 'Prior verified campaigns carried over', $3)`,
      [creatorIds[0], app1[0].id, adminId],
    );

    // Seed notifications & admin note
    await tx.query(
      `INSERT INTO notifications (user_id, type, title, message) VALUES
         ($1, 'referral_reward_earned', $4, $5),
         ($2, 'new_opportunity', 'New Campaign Live: Midnight Cravings', 'Zepto Express published a new opportunity matching creators.'),
         ($3, 'new_registration', 'Seeded Demo Workspace Ready', '4 influencers, 4 brands, and 6 opportunities loaded.')`,
      [
        creatorIds[0],
        creatorIds[1],
        adminId,
        `₹${REFERRAL_REWARD_RS} Referral Paid`,
        `Your ₹${REFERRAL_REWARD_RS} referral reward for Priya Nair has been marked paid.`,
      ],
    );

    await tx.query(
      "INSERT INTO admin_notes (influencer_user_id, admin_user_id, note) VALUES ($1, $2, $3)",
      [
        creatorIds[0],
        adminId,
        "Reliable tech reviewer; consistently meets briefs early.",
      ],
    );

    await tx.query(
      "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details) VALUES ($1, 'seed_initialized', 'system', '0', 'Demo data seeded')",
      [adminId],
    );
  });

  return true;
}
