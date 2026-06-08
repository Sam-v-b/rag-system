from typing import List
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter
from core.config import get_settings


def chunk_documents(docs: List[Document]) -> List[Document]:
    """
    Smart chunking strategy:
    - Recursive splitter respects natural text boundaries (paragraphs → sentences → words)
    - Overlap ensures context isn't lost at chunk boundaries
    - Source type aware: larger chunks for transcripts (less structured)
    """
    settings = get_settings()
    chunks = []

    for doc in docs:
        source_type = doc.metadata.get("source_type", "text")

        # Transcripts are dense run-on text — use bigger chunks
        if source_type == "youtube":
            chunk_size = 1500
            chunk_overlap = 300
        elif source_type == "pdf":
            chunk_size = settings.chunk_size
            chunk_overlap = settings.chunk_overlap
        else:
            chunk_size = 800
            chunk_overlap = 150

        splitter = RecursiveCharacterTextSplitter(
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
            separators=["\n\n", "\n", ". ", "? ", "! ", ", ", " ", ""],
            length_function=len,
        )

        doc_chunks = splitter.split_documents([doc])

        # Add chunk index metadata for traceability
        for i, chunk in enumerate(doc_chunks):
            chunk.metadata["chunk_index"] = i
            chunk.metadata["total_chunks"] = len(doc_chunks)

        chunks.extend(doc_chunks)

    return chunks
