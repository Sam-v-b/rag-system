import io
import json
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import Optional

from core.config import get_settings
from ingestion.loader import load_pdf, load_url, load_text
from ingestion.chunker import chunk_documents
from retrieval.vector_store import add_documents, list_sources
from chain.rag_chain import rag_stream, rag_query

settings = get_settings()

app = FastAPI(
    title="RAG System API",
    description="Production RAG system with hybrid retrieval and reranking",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url, "https://*.vercel.app"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Health ─────────────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok", "version": "1.0.0"}


# ── Ingest: PDF ────────────────────────────────────────────────────────────────
@app.post("/ingest/pdf")
async def ingest_pdf(file: UploadFile = File(...)):
    if not file.filename.endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are supported")

    raw = await file.read()
    try:
        docs = load_pdf(raw, file.filename)
        if not docs or not any(doc.page_content.strip() for doc in docs):
            raise ValueError("No extractable text found in this PDF (it may be scanned or image-based)")
        chunks = chunk_documents(docs)
        count = add_documents(chunks)
    except Exception as e:
        raise HTTPException(422, f"Failed to process '{file.filename}': {str(e)}")

    return {
        "message": f"Successfully ingested '{file.filename}'",
        "chunks_stored": count,
        "pages": len(docs),
    }


# ── Ingest: URL or YouTube ─────────────────────────────────────────────────────
class UrlRequest(BaseModel):
    url: str


@app.post("/ingest/url")
async def ingest_url(req: UrlRequest):
    try:
        docs = load_url(req.url)
    except Exception as e:
        raise HTTPException(422, f"Failed to load URL: {str(e)}")

    chunks = chunk_documents(docs)
    count = add_documents(chunks)

    source_type = docs[0].metadata.get("source_type", "url") if docs else "url"
    return {
        "message": f"Successfully ingested {source_type}: {req.url}",
        "chunks_stored": count,
        "source_type": source_type,
    }


# ── Ingest: Plain text ─────────────────────────────────────────────────────────
class TextRequest(BaseModel):
    content: str
    filename: Optional[str] = "text_input"


@app.post("/ingest/text")
async def ingest_text(req: TextRequest):
    if not req.content.strip():
        raise HTTPException(400, "Text content cannot be empty")

    docs = load_text(req.content, req.filename)
    chunks = chunk_documents(docs)
    count = add_documents(chunks)

    return {
        "message": f"Successfully ingested text: '{req.filename}'",
        "chunks_stored": count,
    }


# ── Query: Streaming ───────────────────────────────────────────────────────────
class QueryRequest(BaseModel):
    question: str


@app.post("/query/stream")
async def query_stream(req: QueryRequest):
    """Server-Sent Events streaming endpoint for real-time token delivery."""
    if not req.question.strip():
        raise HTTPException(400, "Question cannot be empty")

    async def event_generator():
        try:
            async for token in rag_stream(req.question):
                # JSON-encode so embedded newlines don't break SSE framing
                # (a raw "\n" in token would produce a continuation line with no "data: " prefix)
                yield f"data: {json.dumps(token)}\n\n"
        except Exception as e:
            # The LLM call can fail mid-stream (rate limits, API errors) after
            # the 200 OK is already sent — surface it as a chat message instead
            # of letting the connection drop (which the browser reports as "network error").
            error_msg = "\n\n*Error: " + str(e) + "*"
            yield f"data: {json.dumps(error_msg)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# ── Query: Full response with sources ─────────────────────────────────────────
@app.post("/query")
async def query(req: QueryRequest):
    """Non-streaming query — returns full answer + source citations."""
    if not req.question.strip():
        raise HTTPException(400, "Question cannot be empty")

    result = rag_query(req.question)
    return result


# ── Sources list ───────────────────────────────────────────────────────────────
@app.get("/sources")
def get_sources():
    """List all ingested documents."""
    sources = list_sources()
    return {"sources": sources, "total": len(sources)}
