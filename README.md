# GharStay – Poora India, Apna Ghar

An Indian homestay, farm-stay, and tourism accommodation booking platform built with **React + TypeScript + Vite + Tailwind CSS**, **Python FastAPI**, **MongoDB Atlas (`pymongo`)**, and **Redis**.

## Core Modules
- **Guest Module (`/guest/dashboard`, `/search`, `/listing/:id`, `/checkout`, `/my-trips`, `/support`)**:
  - Search & autocomplete by state, district, city, pincode, property name, and cultural/tourist attractions.
  - Interactive Leaflet + OpenStreetMap nearby destination map (Cultural & Tourist markers, Haversine distances, Google/OSM directions).
  - Room-type & multi-room booking with atomic 15-minute inventory holds, Razorpay integration, scannable SVG QR booking tickets, wishlist comparison, and multi-category reviews.
- **Host Module (`/host/dashboard`)**:
  - Host onboarding (pending admin approval), property CRUD, room-type inventory management, image upload validation (`< 5 MB`, JPG/PNG/WEBP), centralized Nearby Places linking with duplicate prevention, availability calendar, and offline reservations.
- **Property Manager PRO (`/manager/*`)**:
  - Multi-calendar bulk date blocking, unified multi-channel inbox (GharStay, Airbnb, Booking.com) with night auto-reply, PriceOptimizer, automation rules & cleaning task board, owner reports, and one-click direct booking website (`/direct/:slug`).
- **Admin Module (`/admin/dashboard`)**:
  - Overview analytics, user & host suspension/approval, property & place verification/merging, booking refunds, review moderation, support ticket management, and audit logs.
- **Security & Settings**:
  - Strong password policy, bcrypt OTPs & passwords, JWT access tokens + rotated refresh tokens with session revocation (`sessions` collection), Light/Dark theme, English/Kannada/Hindi localization, and in-app notifications.

## Local Development (Docker Compose)
1. Copy `.env.example` to `.env` and set `MONGODB_URI`, `MONGODB_DB`, and optional `BREVO_API_KEY` / `RAZORPAY_KEY_ID`.
2. Start the stack:
   ```bash
   docker compose up --build -d
   ```
3. Frontend: `http://localhost:5173` · Backend API: `http://localhost:8000/docs`

## Running Tests
```bash
cd backend
MONGODB_DB=gharstay_test pytest
```

## Production Deployment
- **Backend (Render)**: Root Directory `backend`, Build `pip install -r requirements.txt`, Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set `MONGODB_URI`, `MONGODB_DB`, `REDIS_URL`, `SECRET_KEY`, `DEMO_MODE=false`, `CORS_ORIGINS`, `FRONTEND_URL`, `BREVO_API_KEY`, `EMAIL_FROM`.
- **Frontend (Vercel)**: Root Directory `frontend`, Build `npm run build`, Output `dist` (API requests proxy via `frontend/vercel.json`).
