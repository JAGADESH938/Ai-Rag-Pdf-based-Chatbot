# AI PDF RAG Chatbot

[![Next.js](https://img.shields.io/badge/Frontend-Next.js%2016-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/UI-React%2019-61DAFB?logo=react&logoColor=000000)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![ChromaDB](https://img.shields.io/badge/Vector%20DB-ChromaDB-FF6F00)](https://www.trychroma.com/)
[![Gemini](https://img.shields.io/badge/LLM%20%26%20Embeddings-Google%20Gemini-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![Docker](https://img.shields.io/badge/Container-Docker%20Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)

A full-stack **Retrieval-Augmented Generation (RAG)** web application that lets you upload PDF documents, index them into a persistent **ChromaDB** vector store using **Google Gemini** embeddings, and have grounded, multi-turn conversations with **page-level source citations**, **real-time SSE streaming**, and **one-click document summaries**.

---

## Table of Contents

- [What Was Achieved](#what-was-achieved)
- [Architecture & End-to-End Flow](#architecture--end-to-end-flow)
  - [System Architecture](#system-architecture)
  - [PDF Ingestion Pipeline](#pdf-ingestion-pipeline)
  - [Question Answering & Streaming Flow](#question-answering--streaming-flow)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Key Engineering Improvements](#key-engineering-improvements)
- [Getting Started From Scratch](#getting-started-from-scratch)
  - [Prerequisites](#prerequisites)
  - [Option 1: Local Development (Windows PowerShell)](#option-1-local-development-windows-powershell)
  - [Option 2: Local Development (macOS / Linux)](#option-2-local-development-macos--linux)
  - [Option 3: Docker Compose (Recommended Full Stack)](#option-3-docker-compose-recommended-full-stack)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
  - [Example Requests](#example-requests)
- [Using the Application](#using-the-application)
- [Verification & Smoke Checks](#verification--smoke-checks)
- [Production Hardening & Roadmap](#production-hardening--roadmap)
- [Troubleshooting](#troubleshooting)

---

## What Was Achieved

- **End-to-End PDF RAG Pipeline:** Upload text-based PDFs → validate file type, magic bytes (`%PDF-`), and size limit → extract non-empty pages with `pypdf` → split into overlapping chunks (`1000` chars, `200` overlap) → embed with Gemini (`models/gemini-embedding-001`) → auto-persist vectors in ChromaDB (`langchain-chroma`).
- **Smart Document Lifecycle Management:**
  - Re-uploading the same PDF **replaces its previous chunks** instead of creating duplicates.
  - List all indexed documents with chunk counts (`GET /documents`).
  - Scope chat or summarization to a **single selected PDF** or across **all uploaded PDFs**.
  - Delete an individual PDF (`DELETE /documents/{filename}`) or clear the entire knowledge base (`DELETE /documents`).
  - Automatic cleanup of uploaded files if validation or processing fails.
- **Grounded Q&A + Citations:** Every answer is constrained to retrieved vector chunks and returns exact source filenames, page numbers, and snippet previews.
- **Multi-Turn Chat & Markdown UI:** Maintains conversation history (last 6 turns injected into prompt), renders formatted Markdown responses (`react-markdown`), supports `Enter` to send / `Shift+Enter` for newline, and auto-scrolls to the latest message.
- **Reliable Real-Time Streaming (SSE):** Uses `sse-starlette` with **JSON-encoded token payloads** (`{"token": "..."}`) so newlines, indentation, and Markdown syntax are never corrupted, plus explicit `done` and `error` events.
- **One-Click Summarization:** Summarize either all indexed PDFs or a single selected PDF with cited source passages (`POST /summarize`).
- **Database-Backed Authentication:** Working `/auth/register`, `/auth/login`, and `/auth/me` routes using **SQLAlchemy** (SQLite locally by default, PostgreSQL in Docker), direct **`bcrypt`** hashing (72-byte safe), and signed **JWT** bearer tokens.
- **Live Health Monitoring:** `GET /health` reports API status, Gemini key configuration, active model, indexed chunk count, database engine, and vector store health — displayed directly in the frontend header badge.
- **Production-Friendly Container Setup:** Docker Compose with PostgreSQL healthcheck, Redis, container-scoped service URLs, `.dockerignore` files, and clean slim Dockerfiles.

---

## Architecture & End-to-End Flow

### System Architecture

```mermaid
flowchart LR
    U["User Browser"] --> FE["Next.js 16 Frontend (:3000)<br/>UploadBox + ChatBox + Health Badge"]
    FE -->|"REST + SSE (HTTP)"| BE["FastAPI Backend (:8000)"]

    subgraph BE_MODULES["Backend Modules"]
        UP["Upload & Documents API"]
        CH["Chat & Stream API"]
        SU["Summarize API"]
        AU["Auth API (JWT + bcrypt)"]
        HL["Health API"]
    end

    BE --> UP
    BE --> CH
    BE --> SU
    BE --> AU
    BE --> HL

    UP --> PDF["pypdf Extractor +<br/>RecursiveCharacterTextSplitter"]
    PDF --> EMB["Gemini Embeddings<br/>(gemini-embedding-001)"]
    EMB --> CHROMA["ChromaDB Vector Store<br/>(Persistent Directory)"]

    CH --> CHROMA
    SU --> CHROMA
    CH --> LLM["Gemini Chat Model<br/>(gemini-2.5-flash-lite)"]
    SU --> LLM

    AU --> DB["SQLAlchemy DB<br/>(SQLite locally / PostgreSQL in Docker)"]
    BE -.->|"Optional Workers"| REDIS["Redis (:6379)"]
```

### PDF Ingestion Pipeline

```mermaid
flowchart TD
    A["User drops or selects PDF"] --> B["POST /upload (multipart/form-data)"]
    B --> C{"Valid .pdf extension,<br/>%PDF- magic bytes,<br/>size <= MAX_UPLOAD_MB?"}
    C -- No --> D["Reject (400 / 413) &<br/>clean temp file"]
    C -- Yes --> E["Save file to backend/uploads/"]
    E --> F["Extract text per page via pypdf<br/>(strip empty pages & server paths)"]
    F --> G{"Extractable text found?"}
    G -- No --> H["Delete file & return 422<br/>(scanned/image-only PDF hint)"]
    G -- Yes --> I["Chunk text<br/>(chunk_size=1000, overlap=200)"]
    I --> J["Generate embeddings via Gemini"]
    J --> K["Delete old chunks matching filename<br/>(prevents duplicates on re-upload)"]
    K --> L["Persist chunks in ChromaDB<br/>(collection: rag_documents)"]
    L --> M["Return filename, pages & chunk count<br/>to frontend UI"]
```

### Question Answering & Streaming Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as Next.js ChatBox
    participant API as FastAPI Backend
    participant DB as ChromaDB
    participant AI as Google Gemini

    User->>UI: Enter question (optional PDF filter)
    alt Standard Q&A (POST /chat)
        UI->>API: { query, filename?, history[] }
        API->>DB: Similarity search (k=5, optional source filter)
        DB-->>API: Top matching chunks + metadata
        API->>AI: Grounded prompt (history + context + query)
        AI-->>API: Complete answer
        API-->>UI: { answer, sources[] }
        UI-->>User: Render Markdown + page citations
    else Streaming Q&A (GET /chat/stream)
        UI->>API: EventSource ?query=...&filename=...
        API->>DB: Similarity search (k=5, optional source filter)
        DB-->>API: Top matching chunks + metadata
        API->>AI: llm.astream(prompt)
        loop Each streamed token
            AI-->>API: Text chunk
            API-->>UI: event: token | data: {"token": "..."}
            UI-->>User: Append token live
        end
        API-->>UI: event: done | data: [sources]
        UI-->>User: Display final page citations
    end
```

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js `16.2.6` (App Router, Turbopack), React `19.2.4`, TypeScript `5`, Tailwind CSS `4`, `lucide-react`, `react-markdown` |
| **Backend** | FastAPI, Uvicorn, Pydantic, `python-dotenv`, `sse-starlette`, `python-multipart` |
| **RAG & AI** | `langchain-core`, `langchain-text-splitters`, `langchain-chroma`, `langchain-google-genai`, `chromadb`, `pypdf` |
| **LLM & Embeddings** | Google Gemini `gemini-2.5-flash-lite` (chat/summary) & `models/gemini-embedding-001` (embeddings) — both configurable via `.env` |
| **Database & Auth** | SQLAlchemy (SQLite by default locally, PostgreSQL `16-alpine` in Docker), `psycopg2-binary`, `bcrypt`, `python-jose[cryptography]`, `email-validator` |
| **Infra / Optional** | Docker Compose, Redis `7-alpine`, optional OCR (`pytesseract`, `pillow`, `pymupdf`), optional Celery workers (`redis`, `celery`) |

---

## Project Structure

```text
ai-rag-chatbot-main/
├── .gitignore                    # Root ignore rules (secrets, venv, db, builds)
├── docker-compose.yml            # Full-stack Compose (frontend, backend, postgres, redis)
├── README.md                     # Project documentation (this file)
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── upload.py         # POST /upload, GET /documents, DELETE /documents
│   │   │   ├── chat.py           # POST /chat, GET /chat/stream (SSE)
│   │   │   └── summarize.py      # POST /summarize
│   │   ├── auth/
│   │   │   ├── dependencies.py   # OAuth2 bearer token & get_current_user()
│   │   │   ├── hashing.py        # Direct bcrypt hashing (72-byte safe)
│   │   │   ├── jwt_handler.py    # JWT creation using centralized secret
│   │   │   └── routes.py         # /auth/register, /auth/login, /auth/me
│   │   ├── database/
│   │   │   └── session.py        # SQLAlchemy engine, SessionLocal, init_db()
│   │   ├── models/
│   │   │   └── user.py           # User ORM model (id, email, password, created_at)
│   │   ├── rag/
│   │   │   ├── pdf_loader.py     # pypdf page extraction & metadata cleanup
│   │   │   ├── chunking.py       # RecursiveCharacterTextSplitter
│   │   │   ├── embeddings.py     # Gemini embeddings factory + key guard
│   │   │   ├── vector_store.py   # Lazy-loaded ChromaDB CRUD helpers
│   │   │   └── llm.py            # Gemini chat LLM, content normalizer, streaming
│   │   ├── services/
│   │   │   ├── process_pdf.py    # Ingestion orchestration + deduplication
│   │   │   ├── ocr.py            # Optional Tesseract OCR helper
│   │   │   └── tasks.py          # Optional Celery app factory
│   │   ├── core.py               # Centralized env loading, paths, CORS, defaults
│   │   └── main.py               # FastAPI app, lifespan init, CORS, /health
│   ├── chroma_db/                # Persistent Chroma vector storage (gitignored)
│   ├── uploads/                  # Uploaded PDF storage (gitignored)
│   ├── .dockerignore
│   ├── .env.example              # Environment variable template
│   ├── .gitignore
│   ├── Dockerfile                # python:3.11-slim backend container
│   ├── requirements.txt          # Core MVP + auth/DB dependencies
│   ├── requirements-base.txt     # Core API/DB/auth deps split
│   ├── requirements-rag.txt      # Core RAG deps split
│   ├── requirements-ocr.txt      # Optional scanned-PDF OCR deps
│   └── requirements-workers.txt  # Optional Redis/Celery worker deps
│
└── frontend/
    ├── src/
    │   ├── app/
    │   │   ├── globals.css       # Theme palette + rendered Markdown styles
    │   │   ├── layout.tsx        # Root layout, Geist fonts, metadata
    │   │   └── page.tsx          # Main dashboard, health badge, shared state
    │   ├── components/
    │   │   ├── UploadBox.tsx     # Drag-and-drop upload + document manager
    │   │   └── ChatBox.tsx       # Multi-turn chat, SSE stream, citations, summarize
    │   └── lib/
    │       └── api.ts            # Strongly typed backend API client
    ├── public/
    ├── .dockerignore
    ├── .gitignore
    ├── Dockerfile                # node:20-slim dev server bound to 0.0.0.0
    ├── package.json
    ├── tsconfig.json
    └── README.md
```

---

## Key Engineering Improvements

During development and review, the application was hardened from an initial MVP scaffold into a clean, reliable full-stack app:

1. **Migrated ChromaDB & Removed Deprecated APIs:** Replaced deprecated `langchain_community.vectorstores.Chroma` and removed the deleted `db.persist()` call in favor of `langchain-chroma` (auto-persisted).
2. **Removed Sunset `langchain-community` Loader:** Switched PDF extraction directly to `pypdf.PdfReader`, cutting bloat and deprecation warnings.
3. **Fixed `passlib` / `bcrypt` Incompatibility:** Replaced unmaintained `passlib` with direct `bcrypt` calls and explicit 72-byte UTF-8 checks.
4. **Centralized Environment Loading:** Moved `load_dotenv()` and all env lookups into `app/core.py` so `JWT_SECRET_KEY`, `DATABASE_URL`, and `REDIS_URL` are never silently ignored due to import order.
5. **Real Database-Backed Authentication:** Replaced demo auth stubs with SQLAlchemy persistence, password verification, duplicate-email checks (`409`), safe responses (never returning password hashes), and `/auth/me`.
6. **Hardened Upload & Vector Management:** Added `%PDF-` magic-byte checks, file-size limits, cleanup on failure, filename-only citation metadata (no leaked absolute paths), and chunk replacement on re-upload to prevent duplicates.
7. **Reliable SSE Streaming:** Normalized Gemini content blocks (`str` or `list`), JSON-encoded streamed tokens to preserve newlines/Markdown, and added explicit `error` event handling in both backend and frontend.
8. **Upgraded Frontend UX:** Added true drag-and-drop uploading, input reset for re-selecting files, indexed document list with per-PDF filtering/deletion, multi-turn chat history, Markdown rendering, one-click summarization, and live backend health status.
9. **Trimmed Dependencies & Fixed Docker:** Removed heavy unused packages (like PyTorch/`sentence-transformers`) from core `requirements.txt`, added `.dockerignore` files, PostgreSQL healthcheck, container service URLs, and `--hostname 0.0.0.0` binding for Next.js.

---

## Getting Started From Scratch

### Prerequisites

- **Google Gemini API Key** — free key available from [Google AI Studio](https://aistudio.google.com/app/apikey)
- **Local run:**
  - **Python 3.11–3.13** *(recommended over Python 3.14 for wheel compatibility)*
  - **Node.js 20+** and **npm**
- **Containerized run:**
  - **Docker Desktop** (or Docker Engine + Compose v2+)

---

### Option 1: Local Development (Windows PowerShell)

#### 1. Clone the repository
```powershell
git clone https://github.com/<your-username>/<your-repo-name>.git
cd <your-repo-name>
```

#### 2. Set up and run the Backend
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Edit `backend\.env` and add your Gemini API key and a random JWT secret:
```env
GEMINI_API_KEY=your_real_gemini_api_key
JWT_SECRET_KEY=replace_with_a_long_random_secret
```

*(Tip: generate a strong secret with `python -c "import secrets; print(secrets.token_urlsafe(32))"`)*

Start the FastAPI server:
```powershell
uvicorn app.main:app --reload
```

- Backend API: `http://127.0.0.1:8000`
- Swagger UI: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/health`

#### 3. Set up and run the Frontend (new terminal)
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

---

### Option 2: Local Development (macOS / Linux)

```bash
# Terminal 1 — Backend
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env to set GEMINI_API_KEY and JWT_SECRET_KEY
uvicorn app.main:app --reload

# Terminal 2 — Frontend
cd frontend
npm install
npm run dev
```

---

### Option 3: Docker Compose (Recommended Full Stack)

1. Start **Docker Desktop**.
2. Create `backend/.env` from `backend/.env.example` and set `GEMINI_API_KEY` and `JWT_SECRET_KEY`.
3. Build and start all services:

```bash
docker compose up --build
```

| Service | URL / Port | Notes |
|---|---|---|
| Frontend (Next.js) | `http://localhost:3000` | Connects to `http://localhost:8000` |
| Backend (FastAPI) | `http://localhost:8000` | Swagger docs at `/docs` |
| PostgreSQL 16 | `localhost:5432` | Persistent volume `postgres_data`, healthcheck enabled |
| Redis 7 | `localhost:6379` | Ready for optional Celery workers |

Docker Compose automatically overrides `DATABASE_URL` and `REDIS_URL` inside containers to use the `postgres` and `redis` service hostnames.

To stop containers:
```bash
docker compose down
```

---

## Environment Variables

Configure these in `backend/.env` (see [`backend/.env.example`](backend/.env.example)):

| Variable | Required | Default | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | **Yes** | *(empty)* | Google AI Studio API key for embeddings & chat |
| `GEMINI_CHAT_MODEL` | No | `gemini-2.5-flash-lite` | Gemini model used for answers & summaries |
| `GEMINI_EMBEDDING_MODEL` | No | `models/gemini-embedding-001` | Gemini embedding model |
| `FRONTEND_ORIGIN` | No | `http://localhost:3000` | Allowed CORS origin for the frontend |
| `JWT_SECRET_KEY` | **Prod** | `change_me` | Secret key for signing JWT access tokens |
| `DATABASE_URL` | No | `sqlite:///backend/app.db` | SQLAlchemy DB URL (PostgreSQL in Docker) |
| `REDIS_URL` | No | `redis://localhost:6379/0` | Redis URL for optional background workers |
| `MAX_UPLOAD_MB` | No | `25` | Maximum allowed PDF upload size in MB |
| `CHROMA_COLLECTION` | No | `rag_documents` | ChromaDB collection name |

Optional frontend override (`frontend/.env.local`):

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:8000` | FastAPI backend base URL |

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Root status, Gemini configuration flag, and docs path |
| `GET` | `/health` | Live status: Gemini key, active model, chunk count, DB type, vector store status |
| `POST` | `/upload` | Upload & index a PDF (`multipart/form-data`, field `file`) |
| `GET` | `/documents` | List indexed PDFs and their chunk counts |
| `DELETE` | `/documents/{filename}` | Delete a single PDF and its ChromaDB chunks |
| `DELETE` | `/documents` | Clear all uploaded PDFs and vector chunks |
| `POST` | `/chat` | Grounded Q&A with optional `filename` filter and conversation `history` |
| `GET` | `/chat/stream` | Real-time SSE streaming (`?query=...&filename=...`) with `token`, `done`, and `error` events |
| `POST` | `/summarize` | Generate a structured Markdown summary with citations |
| `POST` | `/auth/register` | Create a user account in the database (`201`, `409` on duplicate) |
| `POST` | `/auth/login` | Verify credentials and issue a JWT bearer token |
| `GET` | `/auth/me` | Return authenticated user (`Authorization: Bearer <token>`) |

### Example Requests

**Health Check**
```bash
curl http://127.0.0.1:8000/health
```

**Upload a PDF**
```bash
curl -X POST http://127.0.0.1:8000/upload \
  -F "file=@sample.pdf"
```

**Ask a Question**
```bash
curl -X POST http://127.0.0.1:8000/chat \
  -H "Content-Type: application/json" \
  -d '{"query": "What are the main conclusions?", "filename": "sample.pdf", "history": []}'
```

**Stream an Answer (SSE)**
```bash
curl -N "http://127.0.0.1:8000/chat/stream?query=Summarize%20chapter%201"
```

**Summarize All or One PDF**
```bash
curl -X POST http://127.0.0.1:8000/summarize \
  -H "Content-Type: application/json" \
  -d '{"filename": "sample.pdf"}'
```

**Register & Authenticate**
```bash
curl -X POST http://127.0.0.1:8000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email": "user@example.com", "password": "strongpassword123"}'

curl -X POST http://127.0.0.1:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "user@example.com", "password": "strongpassword123"}'
```

---

## Using the Application

1. **Check the Header Badge:** Wait for the status pill in the top-right to turn green (`API online · gemini-2.5-flash-lite · X chunks`).
2. **Upload a PDF:** Drag and drop a PDF into **Step 1** or click to browse. It appears in the **Indexed documents** list with its chunk count.
3. **Optional Filter:** Click a specific document name to scope questions and summaries to that file, or choose **Search across all uploaded PDFs**.
4. **Ask or Stream:** Type a question in **Step 2** and press `Enter` (or click **Ask**) for standard multi-turn answers, or click **Stream answer** for real-time token streaming.
5. **Summarize:** Click **Summarize** in the chat header (or the sparkle icon beside any file) for a bulleted Markdown summary with citations.
6. **Manage Documents:** Use the trash icon beside any file to remove it, or **Clear all** to reset the knowledge base.

---

## Verification & Smoke Checks

```bash
# Frontend checks
cd frontend
npm run lint
npx tsc --noEmit
npm run build

# Backend checks (with venv activated)
cd backend
python -c "import pathlib, ast; [ast.parse(p.read_text(encoding='utf-8')) for p in pathlib.Path('app').rglob('*.py')]; print('OK')"
```

---

## Production Hardening & Roadmap

- **Enforce Auth on RAG Routes:** `/upload`, `/documents`, `/chat`, `/chat/stream`, and `/summarize` are open by default for the frictionless local UI. Add `Depends(get_current_user)` from `app.auth.dependencies` to protect them in multi-user production deployments.
- **Add Login UI:** Connect the existing `/auth/*` endpoints to a frontend sign-in flow and per-user document isolation (`user_id` metadata filter in ChromaDB).
- **Production Frontend Build:** Replace `npm run dev` in `frontend/Dockerfile` with a multi-stage `npm run build` + `npm run start` image for deployment.
- **Scanned-PDF OCR:** Install Tesseract OCR on your OS (or inside `backend/Dockerfile`), run `pip install -r backend/requirements-ocr.txt`, and wire `app.services.ocr` into `process_pdf.py` as a fallback when `pypdf` extracts zero text.
- **Async Background Ingestion:** Install `backend/requirements-workers.txt`, add a Celery worker service to `docker-compose.yml`, and offload large PDF embedding jobs to Redis/Celery.
- **Secrets Management:** Never commit `.env` files, database files (`*.db`), uploaded documents, or ChromaDB storage directories.

---

## Troubleshooting

| Issue | Fix |
|---|---|
| `GEMINI_API_KEY is not configured` (`503`) | Set a valid key in `backend/.env` and restart the backend server. |
| `No extractable text found in this PDF` (`422`) | The PDF is likely scanned/image-only. Use a text-based PDF or enable Tesseract OCR (`requirements-ocr.txt`). |
| Backend shows `Offline` in frontend header | Verify FastAPI is running on port `8000` and `NEXT_PUBLIC_API_BASE_URL` matches. |
| `DLL load failed while importing cygrpc` on Windows | Strict Windows Application Control (WDAC / Smart App Control) can block `grpcio`'s native binary. Run with **Docker Compose** (Linux containers) instead, or ask your admin to allow `grpcio` in `backend/venv`. |
| Docker fails to connect to daemon | Open **Docker Desktop** and wait until the engine reports running before running `docker compose up --build`. |
| `CORS` error in browser | Confirm `FRONTEND_ORIGIN` in `backend/.env` matches your frontend URL (default `http://localhost:3000`). |
