from typing import AsyncGenerator, List
from langchain_core.documents import Document
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_google_genai import ChatGoogleGenerativeAI
from retrieval.vector_store import hybrid_retrieve
from retrieval.reranker import rerank
from core.config import get_settings

settings = get_settings()

# ── Prompt ────────────────────────────────────────────────────────────────────
# Carefully engineered to:
# 1. Force grounding in retrieved context (reduces hallucination)
# 2. Require citations by source
# 3. Gracefully handle out-of-context questions
RAG_PROMPT = ChatPromptTemplate.from_messages([
    ("system", """You are a precise, trustworthy AI assistant that answers questions \
strictly based on the provided context documents.

RULES:
1. Answer ONLY using information from the context below.
2. Always cite your sources using [Source: <source_name>] inline.
3. If the context does not contain enough information, say:
   "I don't have enough information in the provided documents to answer this accurately."
4. Never fabricate facts, statistics, or details not in the context.
5. Be concise but complete. Use bullet points for lists.

CONTEXT:
{context}
"""),
    ("human", "{question}"),
])


def _format_context(docs: List[Document]) -> str:
    """Format retrieved docs into a clean context block with source labels."""
    parts = []
    for i, doc in enumerate(docs, 1):
        source = (
            doc.metadata.get("source")
            or doc.metadata.get("filename")
            or f"Document {i}"
        )
        source_type = doc.metadata.get("source_type", "")
        label = f"[{source_type.upper()}] {source}" if source_type else source
        parts.append(f"--- Source {i}: {label} ---\n{doc.page_content}")
    return "\n\n".join(parts)


def get_llm() -> ChatGoogleGenerativeAI:
    return ChatGoogleGenerativeAI(
        model=settings.gemini_model,
        google_api_key=settings.google_api_key,
        temperature=0.2,           # Low temp = more factual
        streaming=True,
    )


def retrieve_context(query: str) -> tuple[List[Document], str]:
    """Run hybrid retrieval + reranking. Returns docs and formatted context."""
    candidates = hybrid_retrieve(query, top_k=settings.top_k)
    reranked = rerank(query, candidates, top_k=settings.rerank_top_k)
    context = _format_context(reranked)
    return reranked, context


async def rag_stream(query: str) -> AsyncGenerator[str, None]:
    """
    Full RAG pipeline with streaming output.
    Yields text tokens as they arrive from Gemini.
    """
    _, context = retrieve_context(query)

    llm = get_llm()
    chain = RAG_PROMPT | llm | StrOutputParser()

    async for token in chain.astream({"question": query, "context": context}):
        yield token


def rag_query(query: str) -> dict:
    """
    Non-streaming RAG query. Returns answer + source metadata.
    Used for API endpoints that need the full response at once.
    """
    import asyncio

    docs, context = retrieve_context(query)

    llm = ChatGoogleGenerativeAI(
        model=settings.gemini_model,
        google_api_key=settings.google_api_key,
        temperature=0.2,
    )
    chain = RAG_PROMPT | llm | StrOutputParser()
    answer = chain.invoke({"question": query, "context": context})

    return {
        "answer": answer,
        "sources": [
            {
                "source": doc.metadata.get("source") or doc.metadata.get("filename"),
                "source_type": doc.metadata.get("source_type"),
                "chunk_index": doc.metadata.get("chunk_index"),
                "rerank_score": round(doc.metadata.get("rerank_score", 0), 4),
                "preview": doc.page_content[:200] + "...",
            }
            for doc in docs
        ],
    }
