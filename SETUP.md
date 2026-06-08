# RAG System — Complete Setup Guide

Everything you need to run locally and deploy to production.

---

## Prerequisites

Install these once on your machine:

- **Python 3.10+** → https://www.python.org/downloads
- **Node.js 18+** → https://nodejs.org (pick LTS)
- **VS Code** → https://code.visualstudio.com

---

## Free API Keys (get these before starting)

| Key | Where to get it | Free limit |
|-----|----------------|------------|
| `GOOGLE_API_KEY` | https://aistudio.google.com → Get API Key → Create API Key | 15 req/min, 1M tokens/day |
| `GROQ_API_KEY` | https://console.groq.com → API Keys → Create | Generous free tier |
| `LANGCHAIN_API_KEY` | https://smith.langchain.com → Settings → API Keys | 5k traces/mo (optional) |

> Your Gemini key must start with `AIza...` — if it starts with anything else, it's the wrong key type.

---

## Part 1 — Run Locally

### Step 1 — Open project in VS Code

File → Open Folder → select the `rag-system` folder.

You should see `backend/` and `frontend/` in the Explorer.

---

### Step 2 — Backend setup

Open a terminal in VS Code with `` Ctrl+` ``

```bash
cd backend
```

Create virtual environment:
```bash
python -m venv venv
```

Activate it:

**Windows:**
```powershell
venv\Scripts\activate
```

**Mac/Linux:**
```bash
source venv/bin/activate
```

You should see `(venv)` at the start of the line.

Install dependencies:
```bash
pip install -r requirements.txt
pip install python-multipart google-generativeai
```

Create `__init__.py` files (Windows):
```powershell
"" | Out-File core/__init__.py
"" | Out-File ingestion/__init__.py
"" | Out-File retrieval/__init__.py
"" | Out-File chain/__init__.py
"" | Out-File api/__init__.py
```

Create `__init__.py` files (Mac/Linux):
```bash
touch core/__init__.py ingestion/__init__.py retrieval/__init__.py chain/__init__.py api/__init__.py
```

Create your `.env` file:
```bash
cp .env.example .env
```

Open `.env` in VS Code and fill in your keys:
```env
GOOGLE_API_KEY=AIzaSy...your_actual_key
GROQ_API_KEY=
LANGCHAIN_API_KEY=
LANGCHAIN_TRACING_V2=false
LANGCHAIN_PROJECT=rag-system
FRONTEND_URL=http://localhost:3000
CHROMA_PERSIST_DIR=./chroma_db
USER_AGENT=rag-system/1.0
```

Clear Python cache (Windows) — do this any time you change code:
```powershell
Get-ChildItem -Recurse -Filter "*.pyc" | Remove-Item -Force
Get-ChildItem -Recurse -Filter "__pycache__" | Remove-Item -Recurse -Force
```

Start the backend:
```bash
uvicorn api.main:app --port 8000
```

✅ Backend is running when you see:
```
INFO:     Application startup complete.
```

Test it at: http://localhost:8000/docs

---

### Step 3 — Frontend setup

Open a **second terminal** in VS Code (click the + button in the terminal panel).

```bash
cd frontend
```

Install dependencies:
```bash
npm install
```

Create your `.env.local` file:
```bash
cp .env.example .env.local
```

Open `.env.local` and make sure it has:
```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Start the frontend:
```bash
npm run dev
```

✅ Frontend is running when you see:
```
▲ Next.js 14.x.x
- Local: http://localhost:3000
✓ Ready in 2s
```

Open: http://localhost:3000

---

### Step 4 — Test locally

1. Open http://localhost:3000
2. In the sidebar, click **URL** tab
3. Paste any webpage URL and click **Ingest URL**
4. Wait for "chunks stored" success message
5. Type a question in the chat and hit Send
6. You should get a streamed answer with citations ✅

---

### Troubleshooting

| Problem | Fix |
|---------|-----|
| `uvicorn not recognized` | Run `venv\Scripts\activate` first |
| `ModuleNotFoundError` | Make sure `(venv)` is showing in terminal |
| `Failed to fetch` in UI | Backend isn't running — check backend terminal |
| Gemini quota exceeded | Free tier is 15 req/min — wait 1 min and retry |
| `GOOGLE_API_KEY` invalid | Key must start with `AIza` — get from aistudio.google.com |
| Embeddings empty error | Clear pycache (command above) and restart backend |

---

## Part 2 — Deploy to Production

### Architecture
```
Your Code (GitHub)
      ↓
Backend → Render (free tier) → https://your-app.onrender.com
Frontend → Vercel (free tier) → https://your-app.vercel.app
```

---

### Step 5 — Push to GitHub

Create a new repo at https://github.com/new

Then in VS Code terminal (from the `rag-system` root folder):

```bash
git init
git add .
git commit -m "initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
git push -u origin main
```

> Make sure `.gitignore` exists — never commit `.env` files or `chroma_db/`

Create a `.gitignore` file in the root if you don't have one:
```
backend/.env
backend/chroma_db/
backend/venv/
frontend/.env.local
frontend/node_modules/
__pycache__/
*.pyc
.DS_Store
```

---

### Step 6 — Deploy Backend to Render

1. Go to https://render.com and sign up (free)
2. Click **New +** → **Web Service**
3. Connect your GitHub account and select your repo
4. Fill in these settings:

| Setting | Value |
|---------|-------|
| Name | `rag-system-backend` |
| Root Directory | `backend` |
| Runtime | `Python 3` |
| Build Command | `pip install -r requirements.txt && pip install python-multipart google-generativeai` |
| Start Command | `uvicorn api.main:app --host 0.0.0.0 --port $PORT` |
| Plan | `Free` |

5. Click **Advanced** → **Add Environment Variable** and add each one:

```
GOOGLE_API_KEY        = AIzaSy...your_key
GROQ_API_KEY          = (leave blank or add later)
LANGCHAIN_API_KEY     = (leave blank)
LANGCHAIN_TRACING_V2  = false
LANGCHAIN_PROJECT     = rag-system
CHROMA_PERSIST_DIR    = ./chroma_db
USER_AGENT            = rag-system/1.0
FRONTEND_URL          = https://your-app.vercel.app  ← update after Vercel deploy
```

6. Click **Add Disk** (under Advanced):

| Setting | Value |
|---------|-------|
| Name | `chroma-storage` |
| Mount Path | `/opt/render/project/src/chroma_db` |
| Size | `1 GB` |

7. Click **Create Web Service**

Wait 3-5 minutes for the first deploy. Your backend URL will be:
```
https://rag-system-backend.onrender.com
```

Test it: `https://rag-system-backend.onrender.com/health` should return `{"status":"ok"}`

> ⚠️ Render free tier **spins down after 15 min** of inactivity. First request after sleep takes ~30 seconds. This is normal on the free plan.

---

### Step 7 — Deploy Frontend to Vercel

1. Go to https://vercel.com and sign up with GitHub (free)
2. Click **Add New** → **Project**
3. Import your GitHub repo
4. Configure the project:

| Setting | Value |
|---------|-------|
| Root Directory | `frontend` |
| Framework Preset | `Next.js` (auto-detected) |
| Build Command | `npm run build` (default) |
| Output Directory | `.next` (default) |

5. Click **Environment Variables** and add:

```
NEXT_PUBLIC_API_URL = https://rag-system-backend.onrender.com
```

6. Click **Deploy**

Your frontend URL will be:
```
https://rag-system-backend.vercel.app
```

---

### Step 8 — Update CORS on Render

Now that you have your Vercel URL, go back to Render:

1. Go to your web service → **Environment**
2. Update `FRONTEND_URL` to your actual Vercel URL:
```
FRONTEND_URL = https://your-app.vercel.app
```
3. Click **Save Changes** — Render will redeploy automatically

---

### Step 9 — Test production

1. Open your Vercel URL
2. Upload a PDF or paste a URL
3. Ask a question
4. ✅ Full RAG system running in production, for free!

---

## Restarting locally (every time)

Each time you open VS Code and want to run the project:

**Terminal 1 — Backend:**
```bash
cd backend
venv\Scripts\activate    # Windows
# source venv/bin/activate  # Mac/Linux
uvicorn api.main:app --port 8000
```

**Terminal 2 — Frontend:**
```bash
cd frontend
npm run dev
```

That's it. Both commands, two terminals, every time.

---

## Project structure recap

```
rag-system/
├── backend/
│   ├── api/main.py           ← FastAPI endpoints
│   ├── chain/rag_chain.py    ← RAG pipeline
│   ├── ingestion/            ← PDF/URL/YouTube/text loaders
│   ├── retrieval/            ← Chroma + BM25 + reranker
│   ├── core/config.py        ← All settings
│   ├── requirements.txt      ← Python dependencies
│   ├── render.yaml           ← Render deploy config
│   └── .env                  ← Your secrets (never commit!)
└── frontend/
    ├── app/page.tsx          ← Main UI
    ├── lib/api.ts            ← API client
    ├── package.json          ← Node dependencies
    └── .env.local            ← Frontend env (never commit!)
```
