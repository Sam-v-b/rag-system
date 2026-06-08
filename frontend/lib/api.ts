const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface Source {
  source: string;
  source_type: string;
  chunk_index?: number;
  rerank_score?: number;
  preview?: string;
}

export interface QueryResult {
  answer: string;
  sources: Source[];
}

export interface IngestResult {
  message: string;
  chunks_stored: number;
}

export interface SourceItem {
  name: string;
  type: string;
}

// ── Ingest ─────────────────────────────────────────────────────────────────

export async function ingestPDF(file: File): Promise<IngestResult> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_URL}/ingest/pdf`, { method: "POST", body: form });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function ingestURL(url: string): Promise<IngestResult> {
  const res = await fetch(`${API_URL}/ingest/url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function ingestText(content: string, filename?: string): Promise<IngestResult> {
  const res = await fetch(`${API_URL}/ingest/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, filename }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function listSources(): Promise<SourceItem[]> {
  const res = await fetch(`${API_URL}/sources`);
  if (!res.ok) throw new Error(await res.text());
  const data = await res.json();
  return data.sources;
}

// ── Query with streaming SSE ───────────────────────────────────────────────

export async function queryStream(
  question: string,
  onToken: (token: string) => void,
  onDone: () => void,
  onError: (err: string) => void
): Promise<void> {
  try {
    const res = await fetch(`${API_URL}/query/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });

    if (!res.ok) {
      onError("Failed to connect to RAG API");
      return;
    }

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const text = decoder.decode(value, { stream: true });
      const lines = text.split("\n");

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const data = line.slice(6);
          if (data === "[DONE]") {
            onDone();
            return;
          }
          onToken(JSON.parse(data));
        }
      }
    }
    onDone();
  } catch (err: any) {
    onError(err.message || "Unknown error");
  }
}
