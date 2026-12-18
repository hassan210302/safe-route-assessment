# Safe Route — Truck Route Safety Planner

A React + Django web app that helps a truck driver choose the safest route
between an origin and a destination, based on forecasted weather along the
corridor, load weight, and travel time.

## Table of contents

- [Overview](#overview)
- [How checkpoint weather works](#how-checkpoint-weather-works)
- [How recommendation works](#how-recommendation-works)
- [Risk rules](#risk-rules)
- [Design decisions](#design-decisions)
- [Performance](#performance)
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

## How checkpoint weather works

The weather that matters is the weather when the truck gets there, so every
checkpoint is looked up at its own arrival time.

1. **Arrival times come with the route.** The routing request includes the
   departure time and the truck's total weight (load plus an assumed 35,000 lb
   empty truck). TomTom returns distance and travel time along the road, and
   `routing/progress.py` turns that into a milestone every 5 miles: position,
   miles from the start and minutes after departure. 10, 25 and 50 are all
   multiples of 5, so the page can switch spacing without asking for routes
   again.
2. **Nearby checkpoints share a forecast.** Each checkpoint is snapped to a
   0.05° grid cell (about 3.5 miles). Where the three routes overlap, their
   checkpoints fall in the same cells and are fetched once.
3. **Only the hours needed are requested.** A checkpoint needs the two forecast
   hours around its arrival time, not the whole forecast. `weather/batching.py`
   sorts the needed (cell, hour) pairs by time and packs them into batches of
   up to 40 cells and 6 hours.
4. **Batches run in parallel and stream back.** `weather/services.py` fetches
   the batches from Open-Meteo on a thread pool. `POST /api/weather/` streams
   one JSON line per finished batch, so the page fills in checkpoint by
   checkpoint. Every (cell, hour) is cached for 30 minutes, and cached results
   are sent first.
5. **The reading at the arrival time.** Wind speed is interpolated between the
   two hours. Gusts, rain (rain plus showers) and snowfall are hourly totals,
   so the hour the truck is in is used directly as inches per hour.

Measured on real trips: weather for three Denver–Chicago routes at 10-mile
spacing (357 checkpoints) arrives in about 0.6 seconds, and in about 0.01
seconds from cache.

**Staying inside the free limit.** Open-Meteo allows 600 locations a minute.
Three coast-to-coast routes at 10-mile spacing need about 870, so:

- `weather/quota.py` keeps one shared count of locations used in the last
  minute. A request gets what is left; the rest of its checkpoints are sent
  back as "deferred" with the number of seconds to wait.
- The page asks for checkpoints widest spacing first (50-mile marks, then 25,
  then 10). The first wave therefore covers every route from start to end, and
  the next wave only adds detail. The page shows what it has, says how many
  checkpoints are still being checked, and loads the rest by itself.
- A long trip starts at a wider spacing (25 miles above 600 miles, 50 miles
  above 1,500 miles), so the first view is complete at once. The driver can
  switch to any spacing; readings already loaded are reused.

Measured: Los Angeles–New York at 10-mile spacing shows about 550 checkpoints
within 2 seconds and the remaining ones about a minute later, with no failures.

If no road can carry the truck's weight, the app returns routes that ignore
weight limits and says so on the page.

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

`POST /api/recommendation/` receives each checkpoint's weather and the load
weight. For every route it returns the risk at each checkpoint, the miles at
each risk level, the average risk, its rank, and the rule on which it loses to
the recommended route. The page shows that breakdown next to each route, so the
choice can be traced back to these rules.

Details the brief leaves open, and what this app does:

- **Miles per checkpoint.** A checkpoint stands for the road from halfway to
  the checkpoint before it to halfway to the one after it, so the stretches add
  up to the whole route.
- **Average risk** is weighted by miles (Low = 0 … No Travel = 4).
- **No Travel.** A route with a No Travel stretch is never recommended. If
  every route has one, no route is recommended and the page says so.
- **Missing weather** counts as "not scored" miles, never as safe. No route is
  recommended until every route has some weather.

Scoring and ranking three coast-to-coast routes (870 checkpoints) takes about
1 ms, so it runs again whenever more weather arrives.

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

Where the brief's ranges share an edge (0.25 in/hr of rain is in both Moderate
and High), the higher risk is used. Wind between two listed ranges (34.5 mph)
belongs to the lower one, so Moderate runs up to, but not including, 35 mph.
Steady wind speed is used; gusts are shown but not scored.

## Design decisions

The brief leaves several things open. Each choice below is deliberate, and
this is the reasoning.

| Question | Decision | Why |
|---|---|---|
| Which routing API? | TomTom Routing v1 | The only free option tested that offers real truck routing (weight limits, truck speeds) and several alternatives on long trips. OpenRouteService caps alternatives at 100 km; OSRM's public server is car-only. |
| How to get 3 distinct routes? | Ask for the fastest route with alternatives and the shortest route in parallel. If two overlap by more than 70%, add routes through a point on each side of the direct line, dropping any more than 1.4× slower than the fastest. | TomTom alone sometimes returns two near-identical routes. |
| Which weather API? | Open-Meteo | No key, hourly forecast for any coordinate, wind in mph and rain/snow in inches per hour, which are the units of the risk table. |
| Arrival time at a checkpoint? | TomTom's own distance and travel-time data along the route, interpolated to a point every 5 miles | No second routing call, and 10, 25 and 50 are all multiples of 5. |
| Weather "at arrival time"? | Wind speed interpolated between the two hours around the arrival; rain and snow from the hour the truck is in | Wind is a snapshot on the hour; rain and snow are hourly totals, so they already are "inches per hour". |
| Wind or gusts? | Steady wind speed is scored; gusts are shown | The brief's table says "wind". |
| Ranges that share an edge (rain 0.25 is in two columns) | The higher risk | It is a safety tool. |
| How to rank? | Strict order, never a weighted score | The brief gives an order, and a score could let a fast route hide Severe miles. Every pick can be explained in one sentence. |
| No Travel in the ranking? | A route with a No Travel stretch is never recommended | The truck would have to drive that stretch to finish the trip. |
| Missing weather | Counted as "not scored" miles, never as safe | A gap in the data must not look like good weather. |
| The forecast limit (600 locations a minute) | Load in waves, widest spacing first, and say so on the page | Mixing a second weather source was rejected: two sources give slightly different numbers, so a route could look riskier only because of where its data came from. |
| Empty truck weight | Assumed 35,000 lb (tractor and empty 53 ft trailer) | TomTom needs the total weight; the form asks only for the load. |
| Which map? | MapLibre GL JS with OpenFreeMap tiles | Open source, no key and no usage bill. It draws on the GPU, so three long routes and hundreds of checkpoints stay smooth. |
| How to show risk on the map? | The route line itself is coloured by risk, stretch by stretch, with a dot per checkpoint | The driver sees where on the road the problem is. Each stretch is the same one the ranking counts, so map and numbers agree. |
| What does the heatmap show? | Risk level (the legend's five colours), not raw wind or rain | One picture for wind, rain, snow and the load rules together. It uses the same risk engine as the routes. |
| Heatmap area and detail | A grid over the land within about 25 miles of any route, at most 150 cells; the cell size grows with the trip | Each cell costs one forecast location. 150 keeps the heatmap inside the free limit next to the checkpoint weather. |
| Slider hour 0 | The departure hour, then 48 hours on | The driver cares about the weather during the trip, not at the moment of planning. A marker shows where the truck is at that hour. |
| Heatmap and checkpoints share one forecast limit | The heatmap loads after checkpoint weather and always leaves 200 locations free | The recommendation depends on checkpoints; the heatmap is the optional part and can wait. |

Known limits: arrival times are driving time only (no rest stops), and TomTom
drives the truck at the posted limit, which is optimistic on 75 mph roads.
Wider checkpoint spacing can step over a short storm, so 10 miles is the most
accurate setting. The heatmap grid is coarse on long trips (about 40 miles a
cell coast to coast), so it shows the weather pattern, not single roads; the
checkpoints stay the exact answer.

## Performance

"Load only what is needed, when it is needed."

| Technique | Where | Effect |
|---|---|---|
| Lazy-loaded 3D scene | `features/landing/HighwayBackdrop.tsx` | The first page needs 76 KB of JavaScript (gzip); the 256 KB scene loads separately. |
| Instanced drawing, animation outside React | `features/landing/` | 900 trees in one draw call, no React re-render per frame; 60 fps measured. |
| Parallel route requests | `routing/services.py` | Fastest-with-alternatives and shortest are requested at the same time. |
| Only the forecast hours needed | `weather/batching.py` | A checkpoint asks for 2 hours, not the whole forecast. |
| Shared grid cells | `weather/grid.py` | Where routes overlap, a place is fetched once. |
| Parallel batches, streamed results | `weather/services.py`, `weather/views.py` | 357 checkpoints in about 0.6 s; the page fills in as each batch lands. |
| Cache per cell and hour | `weather/services.py` | A repeat request takes about 0.01 s. |
| Shared forecast budget and waves | `weather/quota.py`, `features/routes/useTripPlan.ts` | Trips larger than the free limit still finish, with no failed checkpoints. |
| Widest spacing first | `features/weather/checkpoints.ts` | The first wave already covers every route end to end. |
| Reuse across spacings | `features/weather/checkpoints.ts` | Switching to a wider spacing is instant; a narrower one loads only the new checkpoints. |
| Debounced, cancellable place search | `features/place-search/` | No request per keystroke, and stale answers are dropped. |
| Checkpoint tables built on demand | `features/weather/RouteWeather.tsx` | Up to 290 rows per route are not rendered until opened. |
| Risk scoring is pure and fast | `risk/`, `recommendation/` | 870 checkpoints scored and ranked in about 1 ms, so it reruns after every wave. |
| Map loaded on demand and early | `App.tsx`, `features/route-map/RouteMap.tsx` | The map code (309 KB gzip) is not in the first page. It downloads and starts while the routes are being found, so it is ready when they arrive. |
| Map created once | `features/route-map/RouteMap.tsx` | New routes, weather or selection only change data and paint values; the map is never rebuilt. |
| Few layers instead of many markers | `features/route-map/mapLayers.ts` | All checkpoints are one data source drawn by the GPU. Wider spacings show first; 25 and 10 mile dots appear as you zoom in. |
| 3D scene paused behind the map | `features/landing/HighwayScene.tsx` | Only one WebGL scene draws at a time. |
| One request for all 49 heatmap hours | `weather/corridor.py` | Moving the slider never calls the server. About 0.7 s cold and 0.01 s cached; the answer is 3 to 7 KB. |
| Heatmap is one small image | `features/weather-heatmap/raster.ts`, `heatmapLayer.ts` | Blend weights are worked out once per trip. Each slider step repaints the image and hands it to the map in the same frame: steady 16.7 ms frames measured while dragging. |
| Slider outside React's render path | `lib/uiStore.ts`, `features/weather-heatmap/` | The map subscribes to the hour directly. Dragging re-renders the slider only, not the map or the route list. |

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
| `routing/` | Talks to TomTom: place suggestions, the 3 candidate truck routes, and a milestone every 5 miles with its arrival time |
| `weather/` | Fetches the Open-Meteo forecast for each checkpoint at its arrival time: grid cells, parallel batches, cache, streamed results. `corridor.py` builds the heatmap's hourly risk grid |
| `risk/` | Pure logic: wind/rain/snow + load weight → risk classification. No network calls, no database — isolated so it's trivially unit-testable |
| `recommendation/` | Scores every checkpoint with `risk/`, totals each route's miles per risk level, and ranks the routes in the priority order above |

### Frontend modules (`frontend/src`)

| Module | Responsibility |
|---|---|
| `features/landing/` | Opening 3D highway scene that introduces the trip form |
| `features/trip-form/` | Collects the trip details |
| `features/place-search/` | Address box with live suggestions |
| `features/routes/` | Lists the route options with time, distance and main roads; loads routes, then weather |
| `features/weather/` | Picks the checkpoints for the chosen spacing and shows their weather as it loads |
| `features/route-map/` | The map: route lines coloured by risk, checkpoint dots with a weather and ETA card, route selection |
| `features/weather-heatmap/` | The corridor risk heatmap, the 0–48 hour slider with play, and the truck position marker |
| `features/recommendation/` | Shows each route's miles per risk level, the recommended route and why the others were not chosen |
| `lib/` | API client, formatting, the single risk level → colour/label table (`risk.ts`), and the small UI store (selected route, slider hour) |
| `components/` | Shared, presentational UI primitives |

## Tech stack

- **Backend:** Django, Django REST Framework, Python
- **Frontend:** React + TypeScript (Vite), Three.js for the landing scene, MapLibre GL JS with OpenFreeMap tiles for the map, Zustand for shared UI state
- **External APIs:** TomTom Routing and Search (routes, place suggestions),
  Open-Meteo (forecast, no key needed)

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
required values (TomTom API key, Django secret key, allowed hosts, frontend API
base URL). Copy it to `.env` and fill in real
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
  `risk/test_exhaustive.py` compares the engine with a second, plain reading of
  the brief on 747 combinations of wind, rain, snow and load around every
  cutoff, and checks that risk never falls when an input rises.
- `weather/` and `routing/` tests cover milestone spacing and timing, batch
  planning, the reading at an arrival time, caching and the streamed API. They
  use fake API responses, so they run offline.
- `weather/test_corridor.py` covers the heatmap grid (size cap, only cells near
  a route), the checkpoint reserve, and that a rate limit never returns a
  half-filled grid. Frontend tests cover the heatmap image, the truck position
  and the route line colouring.
- Run backend tests: `python manage.py test`
- Run frontend tests: `npm test`
- Lint: `ruff check .` (backend), `npm run lint` (frontend)

## Deployment

**Live app:** https://safe-route-iuqi.onrender.com/

The app is hosted on Render as one free web service, built from the
`Dockerfile` in the repo root:

1. The React app is built with an empty API address, so the page calls the API
   on its own address.
2. Django serves that build (WhiteNoise) and the API, behind `gunicorn`.

It runs as **one process with threads** on purpose: the forecast cache and the
shared forecast limit live in memory, so a second process would not see them.

To deploy your own copy: in Render choose **New > Blueprint**, pick this repo
(`render.yaml` describes the service), and set `TOMTOM_API_KEY` when asked.
The free plan sleeps after 15 minutes without visitors, so the first visit
after a pause can take up to a minute.

Run the same image locally:

```bash
docker build -t safe-route .
docker run --env-file backend/.env -e DJANGO_DEBUG=False -p 8000:8000 safe-route
```

## Walkthrough

A 5–10 minute Loom walkthrough covering the routing/weather/risk logic, the UI,
and trade-offs made: _link to be added_
