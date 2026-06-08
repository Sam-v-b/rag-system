from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    # LLM
    google_api_key: str
    groq_api_key: str

    # LangSmith (observability)
    langchain_api_key: str = ""
    langchain_tracing_v2: str = "false"
    langchain_project: str = "rag-system"

    # Vector DB
    chroma_persist_dir: str = "./chroma_db"
    collection_name: str = "rag_documents"

    # Retrieval
    top_k: int = 6
    rerank_top_k: int = 3
    chunk_size: int = 1000
    chunk_overlap: int = 200

    # Models
    gemini_model: str = "gemini-2.5-flash"
    groq_model: str = "llama-3.1-8b-instant"
    embedding_model: str = "models/gemini-embedding-001"
    # CORS
    frontend_url: str = "http://localhost:3000"

    class Config:
        env_file = ".env"
        extra = "ignore"


@lru_cache()
def get_settings() -> Settings:
    return Settings()
