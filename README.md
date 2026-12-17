# Influencer Opportunity Platform

A brand-influencer marketplace and CRM with a ₹99 Creator Pass subscription gate, Razorpay and demo payment verification, an 8-stage campaign pipeline, Bronze/Silver/Gold gamification, and ₹100 referral rewards.

## Structure

| Directory      | Purpose                                                                         |
| :------------- | :------------------------------------------------------------------------------ |
| `backend/`     | Express 5 REST API, PostgreSQL / PGlite data layer, auth, and integration tests |
| `frontend/`    | React 19 + Vite + Tailwind CSS web client                                       |
| `flutter_app/` | Flutter client connected to the same REST API                                   |
| `scripts/`     | Local development runner (`dev.ts`)                                             |

## Tech Stack

- **Backend**: Node.js (native TypeScript), Express 5, Zod, Pino, PostgreSQL (`pg` via `DATABASE_URL` or embedded `@electric-sql/pglite` in `./data/pgdata`)
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Recharts
- **Mobile**: Flutter (`flutter_app/`)

## Quick Start

1. Install dependencies:

   ```bash
   npm run setup
   ```

2. Optionally configure environment variables using `.env.example` (or start external PostgreSQL with `docker-compose.yml`). Without `DATABASE_URL`, the backend uses embedded PGlite automatically.

3. Start development servers (API on `http://localhost:4000`, Vite dev server on `http://localhost:5173`):

   ```bash
   npm run dev
   ```

   Or build the frontend and run the production server on `http://localhost:4000`:

   ```bash
   npm run build
   npm start
   ```

## Scripts

| Command             | Description                                                |
| :------------------ | :--------------------------------------------------------- |
| `npm run setup`     | Install dependencies for `backend/` and `frontend/`        |
| `npm run dev`       | Run backend and frontend dev servers together              |
| `npm run typecheck` | Type-check `backend/`, `frontend/`, and `scripts/`         |
| `npm run build`     | Run all type checks and build `frontend/dist`              |
| `npm start`         | Start the backend API (and serve `frontend/dist` if built) |
| `npm test`          | Run backend integration and boundary tests                 |

## Demo Accounts

The database seeds automatically on startup in development:

| Role                          | Email                                                      | Password      |
| :---------------------------- | :--------------------------------------------------------- | :------------ |
| Admin CRM                     | `admin@influencerhub.in`                                   | `Admin@123`   |
| Free Influencer (locked gate) | `rohan@creator.in`                                         | `Creator@123` |
| Subscribed Influencers        | `aarav@creator.in`, `priya@creator.in`, `meera@creator.in` | `Creator@123` |
