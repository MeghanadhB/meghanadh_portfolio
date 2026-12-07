# Meghanadh Bodapati — Portfolio, Resume-Grounded RAG Chatbot & Analytics Dashboard

A clean, single-page Data Science & Developer portfolio for **Meghanadh Bodapati** featuring an integrated **Resume-Grounded RAG Chatbot** (`@google/genai` + MongoDB vector embeddings) and a **Live Chatbot Performance Analytics Dashboard** powered by Python (`pymongo` + `pandas`).

---

## Project Structure

```text
meghanadh-portfolio/
├── .env.example                 # Environment variable template (MONGODB_URI, GEMINI_API_KEY, PORT)
├── vercel.json                  # Vercel deployment routing for frontend + backend API
├── README.md                    # Setup, seeding, execution, and deployment guide
├── frontend/
│   ├── index.html               # Single-page responsive portfolio + chat widget + KPI dashboard
│   ├── styles.css               # Minimalist dark/light developer theme
│   └── app.js                   # Vanilla JS controller for theme, RAG chat, and /api/metrics
├── backend/
│   ├── package.json             # Node.js dependencies (express, mongodb, @google/genai, cors, dotenv)
│   ├── rag_utils.js             # Shared MongoDB connection, Gemini embeddings, cosine similarity & intent helper
│   ├── seed_kb.js               # Chunks resume sections, embeds with text-embedding-004, seeds resume_chunks
│   └── server.js                # Express API (/api/chat, /api/metrics, /api/health) + static frontend host
└── analytics/
    ├── requirements.txt         # Python dependencies (pymongo, pandas, python-dotenv)
    └── analyze_metrics.py       # Computes KPIs from chat_logs using Pandas & upserts metrics_summary
```

---

## Prerequisites

- **Node.js** 18+ (tested on v24)
- **Python** 3.10+
- **MongoDB** (Local MongoDB instance or MongoDB Atlas URI)
- **Google Gemini API Key** (from Google AI Studio)

---

## Step-by-Step Setup & Execution

### 1. Configure Environment Variables

Copy `.env.example` to `.env` in the repository root and fill in your credentials:

```bash
cp .env.example .env
```

Edit `.env`:

```env
MONGODB_URI=mongodb://localhost:27017/meghanadh_portfolio
MONGODB_DB_NAME=meghanadh_portfolio
GEMINI_API_KEY=your_actual_gemini_api_key
PORT=3000
```

---

### 2. Install Backend Dependencies & Seed the Knowledge Base

```bash
cd backend
npm install
npm run seed
```

`npm run seed` executes `seed_kb.js`, which:
1. Chunks Meghanadh's resume into structured sections (`profile_contact`, `professional_summary`, `technical_skills`, `experience_apollo247`, projects, education & certifications).
2. Generates dense vector embeddings via Gemini `text-embedding-004`.
3. Upserts the embedded documents into the MongoDB `resume_chunks` collection.

---

### 3. Install Python Dependencies & Run Analytics Script

From the repository root:

```bash
cd analytics
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python analyze_metrics.py
```

What `analyze_metrics.py` does:
- If `chat_logs` is empty on first run, it automatically inserts **18 realistic synthetic sample logs** (covering skills, Apollo 24|7 internship, projects, education, and out-of-scope fallbacks) so the dashboard displays meaningful metrics immediately.
- Reads all documents from `chat_logs` into a `pandas.DataFrame` and computes:
  - **Total Queries Evaluated**
  - **Average Latency (ms) & P95 Latency (ms)**
  - **Fallback Rate (%)**
  - **Average Retrieval Cosine Similarity Score**
  - **Top Asked Intents** (count & percentage breakdown)
- Upserts the computed summary into MongoDB's `metrics_summary` collection (`summary_id: "latest"`).

> Tip: You can pass `--seed-synthetic` at any time (`python analyze_metrics.py --seed-synthetic`) to append another batch of sample logs and recompute metrics.

---

### 4. Start the Node.js Server

From `/backend`:

```bash
npm start
```

Open your browser at **http://localhost:3000** to view:
- The single-page portfolio website (with dark/light mode toggle).
- The **Live Chatbot Performance Metrics** section populated from `GET /api/metrics`.
- The **Resume RAG Assistant** floating widget in the bottom-right corner (`POST /api/chat`).

After asking a few new questions in the chat widget, re-run `python analytics/analyze_metrics.py` and click **Refresh Metrics** on the webpage to see the updated KPIs and intent chart!

---

## API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Verifies MongoDB connection and returns counts for `resume_chunks` and `chat_logs`. |
| `POST` | `/api/chat` | Embeds `query` via `text-embedding-004`, retrieves top-3 chunks by cosine similarity, generates a grounded reply via `gemini-2.5-flash`, and logs telemetry to `chat_logs`. |
| `GET` | `/api/metrics` | Returns the latest `metrics_summary` document computed by `analyze_metrics.py`. |

---

## Deploying to Vercel

1. Push this repository to GitHub and import it into Vercel.
2. Add `MONGODB_URI`, `MONGODB_DB_NAME`, and `GEMINI_API_KEY` in Vercel **Project Settings → Environment Variables**.
3. Ensure `resume_chunks` and `metrics_summary` are seeded in your MongoDB Atlas cluster using `backend/seed_kb.js` and `analytics/analyze_metrics.py`.
4. Deploy — `vercel.json` routes `/api/*` to `backend/server.js` and serves `/frontend` statically.
