# RAG System — Document Intelligence

Production-grade RAG system with hybrid retrieval and cross-encoder reranking.
Supports **PDFs, Web URLs, YouTube transcripts, and plain text**.

## Architecture

```
Frontend (Next.js → Vercel)
        ↕ REST + SSE streaming
Backend (FastAPI → Render free tier)
        ↕
Gemini Flash (LLM) + text-embedding-004 (embeddings)
        ↕
Chroma (vector DB, persisted on Render disk)
        ↕
BM25 (sparse) + Cross-Encoder reranker
```

## Project Structure

```
rag-system/
├── backend/
│   ├── ingestion/
│   │   ├── loader.py       # PDF, URL, YouTube, text loaders
│   │   └── chunker.py      # Smart recursive chunking
│   ├── retrieval/
│   │   ├── vector_store.py # Chroma + hybrid BM25 retrieval
│   │   └── reranker.py     # Cross-encoder reranking (free HuggingFace)
│   ├── chain/
│   │   └── rag_chain.py    # Full RAG pipeline with streaming
│   ├── core/
│   │   └── config.py       # Centralized settings
│   ├── api/
│   │   └── main.py         # FastAPI endpoints
│   ├── requirements.txt
│   ├── render.yaml         # Render deployment config
│   └── .env.example
└── frontend/
    ├── app/
    │   ├── page.tsx        # Main chat + ingest UI
    │   ├── layout.tsx
    │   └── globals.css
    ├── lib/
    │   └── api.ts          # API client
    ├── package.json
    └── .env.example
```

## Getting Started (Local Dev)

### 1. Get free API keys
- **Gemini**: https://aistudio.google.com → "Get API Key" (free, 15 req/min)
- **Groq**: https://console.groq.com (free, rate-limited)
- **LangSmith**: https://smith.langchain.com (free, 5k traces/mo)

### 2. Backend setup
```bash
cd backend
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# Fill in your API keys in .env

uvicorn api.main:app --reload --port 8000
```
API runs at: http://localhost:8000
Docs at: http://localhost:8000/docs

### 3. Frontend setup
```bash
cd frontend
npm install

cp .env.example .env.local
# .env.local: NEXT_PUBLIC_API_URL=http://localhost:8000

npm run dev
```
App runs at: http://localhost:3000

---

## Deployment

### Backend → Render (free tier)

1. Push code to GitHub
2. Go to https://render.com → New Web Service
3. Connect your repo, set root directory to `backend/`
4. Render auto-detects `render.yaml`
5. Add environment variables in Render dashboard:
   - `GOOGLE_API_KEY`
   - `GROQ_API_KEY`
   - `LANGCHAIN_API_KEY` (optional)
   - `FRONTEND_URL` → your Vercel URL
6. Deploy. Note your Render URL: `https://your-app.onrender.com`

> **Important**: Render free tier spins down after 15 min inactivity.
> First request after spin-down takes ~30s. Upgrade to $7/mo to avoid this.

### Frontend → Vercel

1. Push `frontend/` to GitHub (or monorepo)
2. Go to https://vercel.com → New Project
3. Import repo, set root to `frontend/`
4. Add environment variable:
   - `NEXT_PUBLIC_API_URL` = your Render backend URL
5. Deploy!

---

## How it works (architecture decisions)

### Why Hybrid Retrieval?
- **Dense (vector)**: catches semantic similarity — "cost" matches "price"
- **Sparse (BM25)**: catches exact keywords — "GPT-4o" exact term
- Combined: significantly better recall than either alone

### Why Cross-Encoder Reranking?
- Vector search is fast but approximate (cosine similarity)
- Cross-encoder reads query + passage *together* → better precision
- Pattern: retrieve broad (top-6) → rerank → use top-3

### Why Gemini Flash?
- Free tier: 15 requests/min, 1M tokens/day
- Fast, capable, and free for development

### Chunking strategy
- Recursive splitter respects natural boundaries (paragraphs → sentences → words)
- YouTube transcripts: larger chunks (1500 tokens) — dense run-on text
- PDFs: 1000 tokens with 200 overlap
- Web content: 800 tokens with 150 overlap

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /health | Health check |
| POST | /ingest/pdf | Upload PDF file |
| POST | /ingest/url | Ingest URL or YouTube |
| POST | /ingest/text | Ingest plain text |
| GET | /sources | List all ingested sources |
| POST | /query | Full response with citations |
| POST | /query/stream | Streaming SSE response |

---

## Roadmap (next steps)
- [ ] Multi-collection support (separate knowledge bases)
- [ ] Delete individual sources
- [ ] Conversation memory (multi-turn Q&A)
- [ ] Confidence score display
- [ ] Source preview modal
