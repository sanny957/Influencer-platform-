# Influencer Opportunity Platform

Full-stack brand-influencer marketplace and CRM with a **₹99 Creator Pass** gate, **Razorpay + Demo payment verification**, **8-stage Kanban pipeline**, **Bronze/Silver/Gold gamification**, and **₹100 referral rewards**.

## Tech Stack

- **Backend**: Node.js (TypeScript), Express, PostgreSQL (`pg` when `DATABASE_URL` is set, or embedded persistent `@electric-sql/pglite` in `./data/pgdata`)
- **Web Frontend**: React, TypeScript, Tailwind CSS, Recharts (Light Blue + Dark Black/Gold themes)
- **Mobile / Cross-Platform Client**: Flutter (`flutter_app/`) connected to the same REST API

## Quick Start

1. Install dependencies:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
2. Optional environment variables (see `.env.example` and `docker-compose.yml` for external PostgreSQL & Razorpay keys).
3. Build frontend and start server (`http://localhost:4000`):
   ```bash
   npm run build
   npm start
   ```
4. Run tests:
   ```bash
   npm test
   ```

## Demo Accounts (Seeded Automatically)

- **Admin CRM**: `admin@influencerhub.in` / `Admin@123`
- **Free Influencer (₹99 Blurred Gate)**: `rohan@creator.in` / `Creator@123`
- **Subscribed Influencers**: `aarav@creator.in`, `priya@creator.in`, `meera@creator.in` / `Creator@123`
