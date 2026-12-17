# Safe Route — Truck Route Safety Planner

A React + Django web app that helps a truck driver choose the safest route
between an origin and a destination, based on forecasted weather along the
corridor, load weight, and travel time.

## Table of contents

- [Overview](#overview)
- [How recommendation works](#how-recommendation-works)
- [Risk rules](#risk-rules)
- [Architecture](#architecture)
  - [Backend modules](#backend-modules-backend)
  - [Frontend modules](#frontend-modules-frontend)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Development conventions](#development-conventions)
- [Testing](#testing)
- [Deployment](#deployment)
- [Walkthrough](#walkthrough)

## Overview

**Inputs:** origin, destination, departure date/time, load weight.

**What the app does:**
1. Generates 3 candidate routes via a routing API.
2. Samples weather every 10 / 25 / 50 miles along each route, using the truck's
   *estimated arrival time* at each checkpoint (not the current time).
3. Classifies weather risk at each checkpoint (Low / Moderate / High / Severe /
   No Travel), adjusted for load weight.
4. Recommends the safest route, balancing weather risk against travel time.
5. Displays all routes, checkpoints, ETAs, and risk levels on a map.
6. Displays a weather heatmap along the trip corridor with a 0–48 hour forecast
   slider.

## How recommendation works

Routes are compared in strict priority order (each tier only breaks ties left
by the one above it):

1. Fewest **Severe**-risk miles
2. Fewest **High**-risk miles
3. Lowest average risk score
4. Shortest travel time

A route with any **No Travel** stretch is never recommended, however short that
stretch is. If all three routes have one, the app recommends none of them.

Average risk scores Low as 0 up to No Travel as 4, weighted by the miles each
checkpoint represents.

The recommendation response includes the breakdown behind the pick (miles per
risk tier, average risk, ETA) rather than just a final answer, so the choice is
traceable back to these rules.

## Risk rules

Each checkpoint is classified per condition, and its overall risk is the
**worst** of wind, rain and snow:

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind | < 25 mph | 25–34 mph | 35–44 mph | 45–54 mph | ≥ 55 mph |
| Rain | < 0.10 in/hr | 0.10–0.25 in/hr | 0.25–0.50 in/hr | 0.50–1.00 in/hr | > 1.00 in/hr |
| Snow | < 0.5 in/hr | 0.5–1.0 in/hr | 1.0–2.0 in/hr | 2.0–3.0 in/hr | > 3.0 in/hr |

Where two ranges share a boundary, the higher risk applies: rain of exactly
0.25 in/hr is High.

Load weight then raises the wind risk:

- Wind ≥ 55 mph → **No Travel**, for any load.
- Wind 45–54 mph **and** load > 30,000 lb → **No Travel**.
- Wind 35–44 mph **and** load > 40,000 lb → **Severe**.

## Architecture

```
Assesment2/
├── backend/     Django REST API
└── frontend/    React SPA
```

### Backend modules (`backend/`)

| Module | Responsibility |
|---|---|
| `config/` | Django project settings, root URLconf, WSGI/ASGI entry points |
| `trips/` | Accepts and validates a trip request (origin, destination, departure time, load weight) |
| `routing/` | Talks to the routing API; generates the 3 candidate routes and their geometry/distance/duration |
| `weather/` | Places checkpoints every 10/25/50 miles along a route, computes each checkpoint's ETA, and fetches the forecast for that place/time |
| `risk/` | Pure logic: wind/rain/snow + load weight → risk classification. No network calls, no database — isolated so it's trivially unit-testable |
| `recommendation/` | Scores and ranks the 3 routes using `risk/` output and travel time, per the priority order above |

### Frontend modules (`frontend/src`)

| Module | Responsibility |
|---|---|
| `features/landing/` | Opening 3D highway scene that introduces the trip form |
| `features/trip-form/` | Collects origin, destination, departure date/time, and load weight |
| `features/route-map/` | Renders the map: route polylines, checkpoint markers colored by risk, ETAs |
| `features/weather-heatmap/` | Renders the corridor weather heatmap with the 0–48h forecast slider |
| `features/recommendation/` | Shows the recommended route, the reasoning breakdown, and a comparison of all 3 routes |
| `lib/` | API client, shared formatting (risk → color/label), constants |
| `components/` | Shared, presentational UI primitives |

## Tech stack

- **Backend:** Django, Django REST Framework, Python
- **Frontend:** React + TypeScript (Vite), Three.js for the landing scene, a map library (Leaflet/Mapbox GL)
- **External APIs:** routing, geocoding, and weather providers (see
  [Environment variables](#environment-variables))

## Getting started

### Backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env        # fill in API keys, see below
python manage.py migrate
python manage.py runserver
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local  # fill in API keys / backend URL
npm run dev
```

The frontend expects the backend API at the URL set in its env file (defaults
to `http://localhost:8000`).

## Environment variables

Neither `.env` file is committed. Each side ships a `.env.example` listing the
required keys (routing/geocoding API key, weather API key, Django secret key,
allowed hosts, frontend API base URL). Copy it to `.env` and fill in real
values locally; the hosted deployment sets these as platform secrets.

## Development conventions

- **Branches:** `feature/<topic>`, `fix/<topic>`, `chore/<topic>`,
  `docs/<topic>`, merged into `main` via PR.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/) —
  `type(scope): summary`, e.g. `feat(risk): add wind/rain/snow threshold classification`.
- **Backend style:** PEP 8, formatted, linted and import-sorted with `ruff`. Type hints on all function signatures.
- **Frontend style:** strict TypeScript, functional components and hooks only, linted with
  `oxlint`.
- **Business logic stays out of views/components:** routing, weather, and risk
  logic live in their own modules as pure, testable functions; views and
  components call into them and render results.
- **UI direction:** a logistics/fleet-ops dashboard feel — high-contrast,
  data-dense, consistent risk-level color coding across the map, heatmap, and
  summary panel. Not a generic AI-chat or marketing-site aesthetic.

## Testing

- `risk/` and `recommendation/` are pure functions and are unit tested
  exhaustively, including every threshold boundary and load-rule override.
- Run backend tests: `python manage.py test`
- Lint: `ruff check .` (backend), `npm run lint` (frontend)

## Deployment

- **Hosted app:** _link to be added_
- **Repository:** https://github.com/hassan210302/safe-route-assessment (private)

## Walkthrough

A 5–10 minute Loom walkthrough covering the routing/weather/risk logic, the UI,
and trade-offs made: _link to be added_
