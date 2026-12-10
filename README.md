# GharStay - Poora India, Apna Ghar

Homestays, farm stays and village stays across India.

**Stack:** React, Vite, TypeScript, Tailwind CSS, React Router, Leaflet + OpenStreetMap · FastAPI, SQLAlchemy, Pydantic, JWT · PostgreSQL + PostGIS, Redis · Razorpay test mode or mock UPI.

## Run

Needs Docker Desktop (or Docker Engine with Compose v2).

```bash
docker compose up --build
```

(`docker-compose up --build` on older installs.)

| What | URL |
|---|---|
| Website | http://localhost:5173 |
| API docs | http://localhost:8000/docs |

The first start creates the tables and loads 30 listings and 6 experiences.
Reset all data with `docker compose down -v`.

## Demo logins (OTP is always 123456)

| Role | Mobile |
|---|---|
| Admin | 9000000000 |
| Guest with a past trip (can write a review) | 9000000001 |
| Host of "Jaipur Haveli" | 9800000000 |
| Any other 10-digit number starting 6-9 | new guest account |

## Try this

1. Home → tap a state, a category or a trending city. Switch List / Map. Change the language.
2. Open a stay, pick dates, **Book Now**, pay. The exact address and host phone appear after confirmation.
3. **Become a Host** → add a listing (click the map to set its location). It shows first on the home page.
4. Log in as admin → `/admin` for revenue, state analytics, KYC and listing approvals.

## Run without Docker

Start PostgreSQL 16 with PostGIS, and Redis. Create database `gharstay` owned by user `gharstay` (password `gharstay`). The user needs permission to create the `postgis` extension.

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload

cd frontend      # in a second terminal
npm install
npm run dev
```

## Tests

Use a separate database, because the tests drop all tables and flush the Redis database.

```bash
cd backend
DATABASE_URL=postgresql+psycopg://gharstay:gharstay@localhost:5432/gharstay_test \
REDIS_URL=redis://localhost:6379/1 pytest
```

## Layout

```
backend/app/   main.py, models.py, schemas.py, services.py, seed.py, routes/
backend/tests/ API tests
frontend/src/  pages/, components/, lib/
docker-compose.yml
```

## Rules the code follows

- Fees: guest pays price × nights + 5%. Host receives price × nights − 10%.
- Public pages get a point near the property with a 500 m circle. Address and phone are sent only to a confirmed guest, the host and admins.
- An unpaid booking holds its dates for 15 minutes. Overlapping bookings are refused.
- Reviews are allowed only after a completed stay.
- Spec additions: `tea_garden` category, `emi` payment method, `blocked_dates` table, and listing languages, nearby places and approval flag.

## What is simulated, and limits

- **Sample data:** hosts, addresses, ratings, reviews, verification badges, past bookings, nearby distances and coordinates are made up or approximate. Do not present them as real.
- **Photos** are Unsplash links chosen by theme, not pictures of these places. Check each one and replace as needed; a drawing is shown if a link fails.
- **OTP:** no SMS is sent. With `DEMO_MODE=false` a random OTP is printed to the server log; add an SMS provider in `backend/app/routes/auth.py`.
- **Aadhaar:** only an admin-set flag. No Aadhaar numbers are collected and nothing is checked with UIDAI.
- **Payments:** without Razorpay keys every online method is a mock. There are no webhooks and no automatic refunds. EMI amounts are illustrative.
- **Languages:** main navigation, search, listing and trip labels are translated. Listing text, forms and dashboards stay in English. Have a native speaker review the translations.
- **Experiences** are listed only; they cannot be booked.
- **Map and geocoding** use the free OpenStreetMap services, which are not meant for heavy traffic.

## Before real use

This is a demo. Anyone can log in as admin while `DEMO_MODE=true`, so do not put it on the public internet in that mode (Docker binds it to localhost only). A real launch needs `DEMO_MODE=false`, a strong `SECRET_KEY`, an SMS provider, HTTPS, database migrations, rate limiting, object storage for photos, webhooks, refunds and legal review (KYC, privacy, payments).
