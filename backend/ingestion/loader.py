import re
import tempfile
from pathlib import Path
from typing import List

from langchain_core.documents import Document
from langchain_community.document_loaders import (
    PyPDFLoader,
    WebBaseLoader,
    TextLoader,
)
from youtube_transcript_api import YouTubeTranscriptApi


def _extract_youtube_id(url: str) -> str | None:
    patterns = [
        r"(?:v=|youtu\.be/)([A-Za-z0-9_-]{11})",
        r"(?:embed/)([A-Za-z0-9_-]{11})",
    ]
    for pattern in patterns:
        match = re.search(pattern, url)
        if match:
            return match.group(1)
    return None


def load_pdf(file_bytes: bytes, filename: str) -> List[Document]:
    """Load and parse a PDF file from raw bytes."""
    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        tmp.write(file_bytes)
        tmp_path = tmp.name

    loader = PyPDFLoader(tmp_path)
    docs = loader.load()
    Path(tmp_path).unlink(missing_ok=True)

    # Attach source metadata
    for doc in docs:
        doc.metadata["source_type"] = "pdf"
        doc.metadata["filename"] = filename
    return docs


def load_url(url: str) -> List[Document]:
    """Load a web page. Detects YouTube URLs and fetches transcript instead."""
    yt_id = _extract_youtube_id(url)
    if yt_id:
        return load_youtube(yt_id, url)

    loader = WebBaseLoader(url)
    loader.requests_kwargs = {"timeout": 15}
    docs = loader.load()
    for doc in docs:
        doc.metadata["source_type"] = "url"
        doc.metadata["source"] = url
    return docs


def load_youtube(video_id: str, original_url: str = "") -> List[Document]:
    """Fetch YouTube transcript via youtube-transcript-api (no API key needed)."""
    transcript_list = YouTubeTranscriptApi.get_transcript(video_id)
    full_text = " ".join(entry["text"] for entry in transcript_list)

    doc = Document(
        page_content=full_text,
        metadata={
            "source_type": "youtube",
            "video_id": video_id,
            "source": original_url or f"https://youtu.be/{video_id}",
        },
    )
    return [doc]


def load_text(content: str, filename: str = "text_input") -> List[Document]:
    """Wrap plain text in a Document."""
    doc = Document(
        page_content=content,
        metadata={"source_type": "text", "filename": filename},
    )
    return [doc]
