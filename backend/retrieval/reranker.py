from typing import List
from langchain_core.documents import Document
from sentence_transformers import CrossEncoder
from core.config import get_settings

settings = get_settings()

# Free cross-encoder model from HuggingFace — no API key needed
_reranker = None


def get_reranker() -> CrossEncoder:
    global _reranker
    if _reranker is None:
        # ms-marco is the gold standard for passage reranking
        _reranker = CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2")
    return _reranker


def rerank(query: str, docs: List[Document], top_k: int = None) -> List[Document]:
    """
    Cross-encoder reranking.

    Why rerank?
    - Vector similarity finds *roughly* relevant docs (recall-focused)
    - Cross-encoder reads query + passage together → better precision
    - This single step typically improves answer quality significantly

    Cross-encoder scores each (query, passage) pair jointly —
    more accurate than cosine similarity but too slow to run on the full corpus.
    So we retrieve broadly first, then rerank the shortlist.
    """
    k = top_k or settings.rerank_top_k

    if not docs:
        return []

    reranker = get_reranker()
    pairs = [(query, doc.page_content) for doc in docs]
    scores = reranker.predict(pairs)

    # Attach score to metadata for transparency
    for doc, score in zip(docs, scores):
        doc.metadata["rerank_score"] = float(score)

    ranked = sorted(zip(docs, scores), key=lambda x: x[1], reverse=True)
    return [doc for doc, _ in ranked[:k]]
