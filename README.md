[![CI](https://github.com/Ansh-san/logistics-route-optimizer/actions/workflows/ci.yml/badge.svg)](https://github.com/Ansh-san/logistics-route-optimizer/actions/workflows/ci.yml)
# 🚚 Logistics Route Optimizer

**An interactive, full-stack route optimization visualizer** for logistics networks — built with server-side pathfinding algorithms, real road geometry from OSRM, and a live MERN backend.

Plan optimal delivery routes across a network of Indian warehouses, compare alternate paths, optimize multi-stop delivery orders, and watch it all animate on a live map with real road geometry — not just straight lines between cities.

🔗 **[Live Demo](https://logistics-route-optimizer.netlify.app)**

> **Note:** The backend is hosted on Render's free tier, which spins down after periods of inactivity. The **first** request after idle time may take 30–60 seconds to wake the server back up — this is expected, not a bug. Every request after that is fast.

---

## 👤 Who is this for

A regional dispatcher has trucks leaving one warehouse and needs to serve several others in a single trip. They pick the starting warehouse and the stops, and the app returns the visiting order with the shortest total road distance, the driving time, and the road path drawn on a map. They can also compare the best route between two warehouses with the next-best alternative before committing to a plan.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    B["Browser (React + Leaflet)"] -->|"REST: routes and graph"| A["Express API"]
    A -->|"warehouses and edges"| M[("MongoDB")]
    A -->|"per-edge distance and duration\ncached 24 h, static fallback"| O["OSRM route API"]
    B -->|"map geometry only"| O
```

- MongoDB stores the warehouses and the edges between them (connectivity and stored distances).
- The Express API builds the routing graph, asks OSRM for the road distance and duration of every edge, and runs Dijkstra, Yen's algorithm and the Held-Karp solver on the result.
- If OSRM cannot be reached for any edge, the API uses the stored distances for the whole request.
- The browser only asks OSRM for the road geometry it draws on the map.

---

## ✨ Features

### 🗺️ Real Road-Network Routing
Routes aren't drawn as straight lines between coordinates. Road distances and driving durations come from **OSRM (Open Source Routing Machine)**, fetched **by the server**, and route optimization (shortest path, multi-stop order, alternates) runs on those road distances. The browser also uses OSRM, but only for the curved road geometry drawn on the map.

- **Connectivity** (which warehouses are linked) still comes from MongoDB.
- **Distance and duration** come from OSRM for each edge, fetched in parallel and cached in server memory for 24 hours (failed fetches are cached for 60 seconds).
- **Fallback:** if any OSRM call fails, the server uses the stored MongoDB distances for the whole request (never a mix) and reports `distanceSource: "static"`; `durationMin` is then `null`.
- The cache is per server process, so a Render free-tier cold start refetches road data.

Every route response includes `distanceSource` (`"osrm"` or `"static"`) and `durationMin` (the summed driving time along the path, or `null` if unavailable). The compare endpoint returns `distanceSource` once at the top level and `durationMin` on each route.

### ⚡ Single Route Optimization
Pick any two warehouses and instantly compute the shortest path using **Dijkstra's Algorithm**, complete with total distance and estimated travel time (`durationMin`) from server-side OSRM road data, plus `distanceSource` to show whether OSRM or stored distances were used.

### 📦 Multi-Stop Delivery Optimization
Select a starting warehouse and multiple delivery stops — the app solves for the **optimal visiting order** (an open-path TSP solved exactly with a Held-Karp bitmask dynamic program, up to 15 stops), minimizing total road distance across the entire route.

### 🔀 Route Comparison Mode
See the **top 2 alternate paths** between any two points side by side, powered by **Yen's k-shortest-paths algorithm** — useful for understanding trade-offs, not just the single "best" answer.

### 🚚 Animated Vehicle Tracking
A vehicle icon glides smoothly along the calculated route in real time, interpolated across the actual road geometry.

### 🌗 Dark Mode
Full dark theme support, including a dark map mode (OpenStreetMap tiles darkened with a CSS filter, so no API key is needed).

### 🌐 Full MERN Stack
- **MongoDB Atlas** — cloud-hosted graph data (warehouses & routes)
- **Express.js** — REST API serving pathfinding results computed server-side
- **React (Vite)** — fast, modern frontend
- **Node.js** — backend runtime

---

## 🧠 Algorithms Under the Hood

| Algorithm | Purpose |
|---|---|
| **Dijkstra's Algorithm** | Shortest single path between two warehouses |
| **Yen's Algorithm** | Top-k shortest loopless paths, for route comparison |
| **Held-Karp DP (bitmask)** | Optimal visiting order for multi-stop deliveries (open path, max 15 stops) |

All routing runs server-side, on edge weights built by `server/utils/roadData.js` (OSRM road distances, or stored distances as a fallback). The algorithms are implemented in pure, framework-agnostic JavaScript (`server/utils/routingUtils.js`), decoupled from the database layer and covered by unit tests; the React client only calls the API and renders the results.

---

## 🛠️ Tech Stack

**Frontend**
- React (Vite)
- Tailwind CSS
- react-leaflet / Leaflet.js
- OSRM API (road geometry for the map only)

**Backend**
- Node.js + Express
- MongoDB Atlas + Mongoose
- OSRM API (road distances and durations, via `server/utils/osrmClient.js`)

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v18+)
- A MongoDB Atlas connection string (free tier works)

### 1. Clone the repository
```bash
git clone https://github.com/Ansh-san/logistics-route-optimizer.git
cd logistics-route-optimizer
```

### 2. Set up the backend
```bash
cd server
npm install
```

Copy the example env files (`server/.env.example` to `server/.env`, and `logistics-visualizer/.env.example` to `logistics-visualizer/.env`) and fill in your values. For the backend, `server/.env` should contain:
```env
MONGODB_URI=your_mongodb_atlas_connection_string
PORT=5000
```

Seed the database:
```bash
npm run seed
```

Start the server:
```bash
npm run dev
```

### 3. Set up the frontend
```bash
cd ../logistics-visualizer
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## 📸 Preview

![Demo](demo.gif)

---

## 🗺️ Warehouse Network

The demo dataset includes 6 major Indian logistics hubs:

**Delhi · Mumbai · Bengaluru · Kolkata · Hyderabad · Chennai**

Each is connected by road routes stored in MongoDB, which define the connectivity. The server fetches road distances and driving durations from OSRM for those routes; the browser fetches OSRM road geometry for drawing them.

> **Note:** The seed distances stored in MongoDB were estimates, and the OSRM road data corrects them. For example, Delhi to Mumbai is 1424 km stored versus 1330.9 km from OSRM in a local run. The stored values remain as the fallback.

---

## 📁 Project Structure

```
logistics-route-optimizer/
├── logistics-visualizer/     # React (Vite) frontend
│   └── src/
│       ├── components/       # Map, control panels, comparison UI
│       ├── services/         # API client for the Express backend
│       └── utils/             # OSRM service (road geometry for the map)
└── server/                    # Express + MongoDB backend
    ├── bench/                  # Benchmark script
    ├── controllers/
    ├── models/
    ├── routes/
    ├── test/                   # Unit tests (node:test)
    └── utils/                  # routingUtils.js (Dijkstra, Yen's, TSP solver),
                                #   osrmClient.js (OSRM road distance/duration client),
                                #   roadData.js (edge weights, 24h cache, static fallback)
```

---

## 📡 API reference

Base path `/api`. All POST bodies are JSON.

| Method and path | Request body | Success response |
|---|---|---|
| `POST /api/routes/shortest` | `{ "source": "mumbai", "destination": "chennai" }` | `path`, `distance` (km), `distanceSource`, `durationMin` |
| `POST /api/routes/multi-stop` | `{ "startId": "delhi", "stopIds": ["mumbai", "chennai"] }` | `order`, `path`, `distance` (km), `legs`, `distanceSource`, `durationMin` |
| `POST /api/routes/compare` | `{ "source": "mumbai", "destination": "chennai" }` | `routes` (up to 2, each with `path`, `distance`, `durationMin`), `distanceSource` |
| `GET /api/warehouses/graph` | none | `warehouses` (`id`, `name`, `lat`, `lng`) and `edges` (`source`, `target`, `distance`) |
| `GET /api/health` | none | `status` (`"ok"`) and `uptime` (seconds) |

- `distanceSource` is `"osrm"` when road distances from OSRM were used, or `"static"` when the stored MongoDB distances were used (OSRM failed for at least one edge).
- `durationMin` is the summed driving time along the returned path in minutes, or `null` when unavailable (always `null` when `distanceSource` is `"static"`).
- `distance` is in km, rounded to one decimal.
- `legs` in a multi-stop response is a list of `{ from, to, distance, path }`.

Example: `POST /api/routes/shortest` with `{ "source": "mumbai", "destination": "chennai" }` (from a local run):

```json
{
  "path": ["mumbai", "bengaluru", "chennai"],
  "distance": 1309.3,
  "distanceSource": "osrm",
  "durationMin": 972
}
```

**Errors**

| Status | When |
|---|---|
| 400 | `shortest` and `compare`: `source` or `destination` missing. `multi-stop`: invalid input (below). |
| 404 | No route found between the requested warehouses. |
| 500 | Unexpected server error. |

**Multi-stop validation** (returns `400` with `{ "error": "<message>" }`):
- `startId` must be a non-empty string and `stopIds` a non-empty array of non-empty strings.
- `startId` and every id in `stopIds` must be a known warehouse id (unknown ids are rejected).
- At most 15 unique stops, not counting `startId` and ignoring duplicates; more than that is rejected.

---

## ⏱️ Benchmarks

Measured on an AMD Ryzen 3 3250U (4 logical cores), Windows 10.0.26300, Node v24.18.0. Rows whose first run took under 100 ms are the median of 25 runs after 3 warm-ups; rows that took over 100 ms are a single run. These are figures from one laptop, not a guarantee for other machines.

**Multi-stop solver, 12-node complete graph** (old permutation solver from [benchmarks-baseline.md](docs/benchmarks-baseline.md), Held-Karp from [benchmarks-after.md](docs/benchmarks-after.md)):

| Stops | Old permutation solver | Held-Karp (median of 25) |
|---:|---:|---:|
| 6 | 4.298 ms (median of 25) | 1.233 ms |
| 7 | 15.756 ms (median of 25) | 1.551 ms |
| 8 | 132.309 ms (single run) | 2.324 ms |
| 9 | 1.48 s (single run) | 3.044 ms |
| 10 | 20.16 s (single run) | 3.560 ms |

The old solver's 10-stop figure is a single run on the 12-node graph. The old solver could not run the larger cases below, so they only have Held-Karp figures (median of 25):

| Graph | Stops | Held-Karp |
|---|---:|---:|
| 13-node complete graph | 11 | 7.233 ms |
| 13-node complete graph | 12 | 7.765 ms |
| 16-node complete graph | 15 | 46.583 ms |

The Held-Karp medians are from run 1 of 2; run 2 agreed within 25% on every row except the 7-stop one on the 12-node graph. Full tables, including the Dijkstra and Yen's rows: [benchmarks-baseline.md](docs/benchmarks-baseline.md), [benchmarks-after.md](docs/benchmarks-after.md) and [benchmarks-compare.md](docs/benchmarks-compare.md).

---

## 🧪 Testing and CI

```bash
# server unit tests (44 tests: routing algorithms, road data cache and fallback, Held-Karp, input validation)
cd server
npm test

# benchmark (prints a markdown report)
npm run bench
```

The GitHub Actions workflow (`.github/workflows/ci.yml`) runs on pushes and pull requests to `main`:
- **server job:** `npm ci` and `npm test` (Node 20).
- **client job:** `npm ci`, `npm run lint` and `npm run build` for the frontend (Node 20).

---

## ⚠️ Limitations and next steps

**Limitations**
- Only one fixed 6-warehouse network is supported.
- The public OSRM demo server is not meant for heavy production use.
- The first request after a cold start fetches road data for all edges and is slower.
- The in-memory road-data cache is per server process, so each new process (for example a Render cold start) refetches.
- There is no authentication on the API.
- Multi-stop requests are capped at 15 unique stops, because Held-Karp is exponential in the number of stops.

**Next ideas**
- Capacity and time-window constraints.
- A larger real road network.
- Switching to the OSRM Table API for bigger graphs, instead of one request per edge.

---

## 🎯 Why This Project

This project was built to explore how classic graph algorithms — Dijkstra's and Yen's — translate into real, usable logistics tooling. It's designed to be **modular and production-shaped**, with algorithmic logic fully isolated from the UI and database layers, making it straightforward to extend to larger networks, additional constraints (vehicle capacity, time windows), or a production routing provider.

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

---

<p align="center">Built by <a href="https://github.com/Ansh-san">Ansh-san</a></p>
