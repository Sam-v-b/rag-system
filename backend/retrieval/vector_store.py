from typing import List
from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings
from rank_bm25 import BM25Okapi
from google import genai
import chromadb
from core.config import get_settings

settings = get_settings()


class GeminiEmbeddings(Embeddings):
    def __init__(self, api_key: str, model: str):
        self.client = genai.Client(api_key=api_key)
        self.model = model

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        results = []
        for text in texts:
            response = self.client.models.embed_content(
                model=self.model,
                contents=text,
            )
            results.append([float(v) for v in response.embeddings[0].values])
        return results

    def embed_query(self, text: str) -> List[float]:
        response = self.client.models.embed_content(
            model=self.model,
            contents=text,
        )
        return [float(v) for v in response.embeddings[0].values]


_embeddings = None
_chroma_client = None
_collection = None


def get_embeddings() -> GeminiEmbeddings:
    global _embeddings
    if _embeddings is None:
        _embeddings = GeminiEmbeddings(
            api_key=settings.google_api_key,
            model=settings.embedding_model,
        )
    return _embeddings


def get_collection():
    global _chroma_client, _collection
    if _collection is None:
        _chroma_client = chromadb.PersistentClient(path=settings.chroma_persist_dir)
        _collection = _chroma_client.get_or_create_collection(
            name=settings.collection_name
        )
    return _collection


def add_documents(chunks: List[Document]) -> int:
    emb = get_embeddings()
    texts = [c.page_content for c in chunks]
    metadatas = [c.metadata for c in chunks]
    ids = [str(abs(hash(t + str(i))))[:16] for i, t in enumerate(texts)]

    embeddings = emb.embed_documents(texts)

    collection = get_collection()
    collection.upsert(
        documents=texts,
        embeddings=embeddings,
        metadatas=metadatas,
        ids=ids,
    )
    return len(chunks)


def list_sources() -> List[dict]:
    collection = get_collection()
    results = collection.get(include=["metadatas"])
    seen = set()
    sources = []
    for meta in results["metadatas"]:
        key = meta.get("source") or meta.get("filename", "unknown")
        if key not in seen:
            seen.add(key)
            sources.append({
                "name": key,
                "type": meta.get("source_type", "unknown"),
            })
    return sources


def hybrid_retrieve(query: str, top_k: int = None) -> List[Document]:
    k = top_k or settings.top_k
    emb = get_embeddings()
    collection = get_collection()

    # Dense retrieval
    query_embedding = emb.embed_query(query)
    dense_results = collection.query(
        query_embeddings=[query_embedding],
        n_results=k,
        include=["documents", "metadatas"],
    )
    dense_docs = [
        Document(page_content=doc, metadata=meta)
        for doc, meta in zip(
            dense_results["documents"][0],
            dense_results["metadatas"][0],
        )
    ]

    # BM25 sparse retrieval
    all_data = collection.get(include=["documents", "metadatas"])
    all_texts = all_data["documents"]
    all_metas = all_data["metadatas"]

    if not all_texts:
        return dense_docs

    tokenized = [text.lower().split() for text in all_texts]
    bm25 = BM25Okapi(tokenized)
    scores = bm25.get_scores(query.lower().split())

    top_indices = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)[:k]
    bm25_docs = [
        Document(page_content=all_texts[i], metadata=all_metas[i])
        for i in top_indices
        if scores[i] > 0
    ]

    # Merge and deduplicate
    seen_content = set()
    merged = []
    for doc in dense_docs + bm25_docs:
        content_key = doc.page_content[:100]
        if content_key not in seen_content:
            seen_content.add(content_key)
            merged.append(doc)

    return merged[:k]