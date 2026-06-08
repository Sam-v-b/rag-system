"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  FileText, Link, Type, Youtube, Send, Upload,
  ChevronRight, Loader2, CheckCircle2, AlertCircle,
  BookOpen, Sparkles, X, Plus, Database
} from "lucide-react";
import {
  ingestPDF, ingestURL, ingestText, listSources, queryStream,
  type SourceItem,
} from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────────
type MessageRole = "user" | "assistant";
interface Message {
  id: string;
  role: MessageRole;
  content: string;
  streaming?: boolean;
}
type IngestTab = "pdf" | "url" | "text";
type Status = { type: "idle" | "loading" | "success" | "error"; message?: string };

// ── Helpers ────────────────────────────────────────────────────────────────────
const uid = () => Math.random().toString(36).slice(2, 9);

const sourceIcon = (type: string) => {
  if (type === "pdf") return <FileText size={13} />;
  if (type === "youtube") return <Youtube size={13} />;
  if (type === "text") return <Type size={13} />;
  return <Link size={13} />;
};

const sourceColor = (type: string) => {
  if (type === "pdf") return "bg-blue-50 text-blue-700 border-blue-200";
  if (type === "youtube") return "bg-red-50 text-red-700 border-red-200";
  if (type === "text") return "bg-green-50 text-green-700 border-green-200";
  return "bg-purple-50 text-purple-700 border-purple-200";
};

// ── Component ──────────────────────────────────────────────────────────────────
export default function Home() {
  // Chat state
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isQuerying, setIsQuerying] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Ingest state
  const [ingestTab, setIngestTab] = useState<IngestTab>("pdf");
  const [urlInput, setUrlInput] = useState("");
  const [textInput, setTextInput] = useState("");
  const [textLabel, setTextLabel] = useState("");
  const [ingestStatus, setIngestStatus] = useState<Status>({ type: "idle" });

  // Sources
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);

  // Sidebar
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // ── Load sources ─────────────────────────────────────────────────────────────
  const refreshSources = useCallback(async () => {
    setSourcesLoading(true);
    try {
      const s = await listSources();
      setSources(s);
    } catch {}
    setSourcesLoading(false);
  }, []);

  useEffect(() => { refreshSources(); }, [refreshSources]);

  // ── Auto-scroll chat ─────────────────────────────────────────────────────────
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── PDF dropzone ──────────────────────────────────────────────────────────────
  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;
    setIngestStatus({ type: "loading", message: `Uploading ${file.name}…` });
    try {
      const res = await ingestPDF(file);
      setIngestStatus({ type: "success", message: `${res.chunks_stored} chunks stored from ${file.name}` });
      refreshSources();
    } catch (e: any) {
      setIngestStatus({ type: "error", message: e.message });
    }
  }, [refreshSources]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop, accept: { "application/pdf": [".pdf"] }, maxFiles: 1,
  });

  // ── Ingest URL ────────────────────────────────────────────────────────────────
  const handleIngestURL = async () => {
    if (!urlInput.trim()) return;
    setIngestStatus({ type: "loading", message: "Fetching and ingesting…" });
    try {
      const res = await ingestURL(urlInput.trim());
      setIngestStatus({ type: "success", message: res.message });
      setUrlInput("");
      refreshSources();
    } catch (e: any) {
      setIngestStatus({ type: "error", message: e.message });
    }
  };

  // ── Ingest text ───────────────────────────────────────────────────────────────
  const handleIngestText = async () => {
    if (!textInput.trim()) return;
    setIngestStatus({ type: "loading", message: "Storing text…" });
    try {
      const res = await ingestText(textInput.trim(), textLabel || undefined);
      setIngestStatus({ type: "success", message: res.message });
      setTextInput(""); setTextLabel("");
      refreshSources();
    } catch (e: any) {
      setIngestStatus({ type: "error", message: e.message });
    }
  };

  // ── Query ─────────────────────────────────────────────────────────────────────
  const handleQuery = async () => {
    const q = input.trim();
    if (!q || isQuerying) return;

    setInput("");
    setIsQuerying(true);

    const userMsg: Message = { id: uid(), role: "user", content: q };
    const assistantId = uid();
    const assistantMsg: Message = { id: assistantId, role: "assistant", content: "", streaming: true };

    setMessages(prev => [...prev, userMsg, assistantMsg]);

    await queryStream(
      q,
      (token) => {
        setMessages(prev => prev.map(m =>
          m.id === assistantId ? { ...m, content: m.content + token } : m
        ));
      },
      () => {
        setMessages(prev => prev.map(m =>
          m.id === assistantId ? { ...m, streaming: false } : m
        ));
        setIsQuerying(false);
      },
      (err) => {
        setMessages(prev => prev.map(m =>
          m.id === assistantId ? { ...m, content: `Error: ${err}`, streaming: false } : m
        ));
        setIsQuerying(false);
      }
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleQuery(); }
  };

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "var(--surface)" }}>

      {/* ── Sidebar ────────────────────────────────────────────────────────────── */}
      <aside
        className="flex flex-col border-r transition-all duration-300 flex-shrink-0"
        style={{
          width: sidebarOpen ? 320 : 0,
          borderColor: "var(--surface-border)",
          background: "var(--surface-card)",
          overflow: "hidden",
        }}
      >
        <div className="flex flex-col h-full" style={{ minWidth: 320 }}>
          {/* Logo */}
          <div className="px-5 py-5 border-b" style={{ borderColor: "var(--surface-border)" }}>
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center"
                style={{ background: "var(--accent)" }}>
                <Sparkles size={14} color="white" />
              </div>
              <div>
                <p className="font-semibold text-sm tracking-tight" style={{ fontFamily: "Lora, serif" }}>
                  RAG System
                </p>
                <p className="text-xs" style={{ color: "var(--muted)" }}>Document Intelligence</p>
              </div>
            </div>
          </div>

          {/* Ingest panel */}
          <div className="p-4 border-b" style={{ borderColor: "var(--surface-border)" }}>
            <p className="text-xs font-semibold uppercase tracking-widest mb-3"
              style={{ color: "var(--muted)", fontFamily: "JetBrains Mono, monospace" }}>
              Add Documents
            </p>

            {/* Tabs */}
            <div className="flex gap-1 mb-3 rounded-lg p-1" style={{ background: "var(--surface-border)" }}>
              {(["pdf", "url", "text"] as IngestTab[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => { setIngestTab(tab); setIngestStatus({ type: "idle" }); }}
                  className="flex-1 text-xs py-1.5 rounded-md font-medium transition-all capitalize"
                  style={{
                    background: ingestTab === tab ? "white" : "transparent",
                    color: ingestTab === tab ? "var(--ink)" : "var(--muted)",
                    boxShadow: ingestTab === tab ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
                  }}
                >
                  {tab === "pdf" ? "PDF" : tab === "url" ? "URL" : "Text"}
                </button>
              ))}
            </div>

            {/* PDF drop */}
            {ingestTab === "pdf" && (
              <div
                {...getRootProps()}
                className="border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-all"
                style={{
                  borderColor: isDragActive ? "var(--accent)" : "var(--surface-border)",
                  background: isDragActive ? "var(--accent-light)" : "transparent",
                }}
              >
                <input {...getInputProps()} />
                <Upload size={20} className="mx-auto mb-2" style={{ color: "var(--muted)" }} />
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  {isDragActive ? "Drop to upload" : "Drag PDF or click to browse"}
                </p>
              </div>
            )}

            {/* URL input */}
            {ingestTab === "url" && (
              <div className="space-y-2">
                <input
                  value={urlInput}
                  onChange={e => setUrlInput(e.target.value)}
                  placeholder="https://... or YouTube URL"
                  className="w-full text-sm px-3 py-2 rounded-lg border outline-none transition-all"
                  style={{
                    background: "white", borderColor: "var(--surface-border)",
                    fontFamily: "JetBrains Mono, monospace", fontSize: "0.75rem",
                  }}
                  onKeyDown={e => e.key === "Enter" && handleIngestURL()}
                />
                <button
                  onClick={handleIngestURL}
                  disabled={ingestStatus.type === "loading"}
                  className="w-full text-xs py-2 rounded-lg font-medium transition-all flex items-center justify-center gap-1.5"
                  style={{ background: "var(--accent)", color: "white" }}
                >
                  {ingestStatus.type === "loading" ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  Ingest URL
                </button>
              </div>
            )}

            {/* Text input */}
            {ingestTab === "text" && (
              <div className="space-y-2">
                <input
                  value={textLabel}
                  onChange={e => setTextLabel(e.target.value)}
                  placeholder="Label (optional)"
                  className="w-full text-xs px-3 py-2 rounded-lg border outline-none"
                  style={{ background: "white", borderColor: "var(--surface-border)" }}
                />
                <textarea
                  value={textInput}
                  onChange={e => setTextInput(e.target.value)}
                  placeholder="Paste your text here…"
                  rows={4}
                  className="w-full text-xs px-3 py-2 rounded-lg border outline-none resize-none"
                  style={{ background: "white", borderColor: "var(--surface-border)" }}
                />
                <button
                  onClick={handleIngestText}
                  disabled={ingestStatus.type === "loading"}
                  className="w-full text-xs py-2 rounded-lg font-medium transition-all flex items-center justify-center gap-1.5"
                  style={{ background: "var(--accent)", color: "white" }}
                >
                  {ingestStatus.type === "loading" ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  Store Text
                </button>
              </div>
            )}

            {/* Status badge */}
            {ingestStatus.type !== "idle" && (
              <div
                className="mt-3 flex items-start gap-2 p-2.5 rounded-lg text-xs animate-fade-up"
                style={{
                  background: ingestStatus.type === "success" ? "#F0FDF4" :
                    ingestStatus.type === "error" ? "#FEF2F2" : "var(--surface)",
                  color: ingestStatus.type === "success" ? "#166534" :
                    ingestStatus.type === "error" ? "#991B1B" : "var(--ink)",
                }}
              >
                {ingestStatus.type === "loading" && <Loader2 size={13} className="animate-spin mt-0.5 flex-shrink-0" />}
                {ingestStatus.type === "success" && <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0" />}
                {ingestStatus.type === "error" && <AlertCircle size={13} className="mt-0.5 flex-shrink-0" />}
                <span>{ingestStatus.message}</span>
              </div>
            )}
          </div>

          {/* Sources list */}
          <div className="flex-1 overflow-y-auto p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold uppercase tracking-widest"
                style={{ color: "var(--muted)", fontFamily: "JetBrains Mono, monospace" }}>
                Knowledge Base
              </p>
              <div className="flex items-center gap-1.5">
                <span className="text-xs px-2 py-0.5 rounded-full"
                  style={{ background: "var(--surface-border)", color: "var(--muted)" }}>
                  {sources.length}
                </span>
                {sourcesLoading && <Loader2 size={11} className="animate-spin" style={{ color: "var(--muted)" }} />}
              </div>
            </div>

            {sources.length === 0 ? (
              <div className="text-center py-8">
                <Database size={24} className="mx-auto mb-2" style={{ color: "var(--surface-border)" }} />
                <p className="text-xs" style={{ color: "var(--muted)" }}>No documents yet</p>
                <p className="text-xs mt-1" style={{ color: "var(--surface-border)" }}>Add a PDF, URL, or text above</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {sources.map((src, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 p-2.5 rounded-lg"
                    style={{ background: "var(--surface)" }}
                  >
                    <span className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-xs border flex-shrink-0 ${sourceColor(src.type)}`}>
                      {sourceIcon(src.type)}
                      {src.type}
                    </span>
                    <p className="text-xs truncate flex-1" style={{ color: "var(--ink)" }}
                      title={src.name}>
                      {src.name.length > 35 ? src.name.slice(0, 35) + "…" : src.name}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* ── Main chat area ────────────────────────────────────────────────────── */}
      <div className="flex flex-col flex-1 min-w-0">

        {/* Header */}
        <header className="flex items-center gap-3 px-5 py-4 border-b flex-shrink-0"
          style={{ borderColor: "var(--surface-border)", background: "var(--surface-card)" }}>
          <button
            onClick={() => setSidebarOpen(v => !v)}
            className="p-1.5 rounded-lg transition-all hover:bg-surface-border"
            style={{ color: "var(--muted)" }}
          >
            <BookOpen size={17} />
          </button>
          <div className="flex-1">
            <h1 className="text-sm font-semibold" style={{ fontFamily: "Lora, serif" }}>
              Ask your documents
            </h1>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              {sources.length > 0
                ? `${sources.length} source${sources.length !== 1 ? "s" : ""} in knowledge base`
                : "Add documents in the sidebar to get started"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border"
            style={{ borderColor: "var(--surface-border)", color: "var(--muted)" }}>
            <div className="w-1.5 h-1.5 rounded-full" style={{ background: "#22C55E" }} />
            Gemini Flash
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6 space-y-6">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-8 animate-fade-up">
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4"
                style={{ background: "var(--accent-light)" }}>
                <Sparkles size={26} style={{ color: "var(--accent)" }} />
              </div>
              <h2 className="text-xl font-semibold mb-2" style={{ fontFamily: "Lora, serif" }}>
                What would you like to know?
              </h2>
              <p className="text-sm max-w-sm" style={{ color: "var(--muted)" }}>
                Upload PDFs, paste URLs, add YouTube videos, or write text in the sidebar — then ask anything about them.
              </p>
              <div className="mt-6 grid grid-cols-1 gap-2 w-full max-w-sm">
                {[
                  "Summarize the main points across all documents",
                  "What are the key findings?",
                  "Compare the different sources",
                ].map((q) => (
                  <button
                    key={q}
                    onClick={() => { setInput(q); }}
                    className="text-left text-sm px-4 py-3 rounded-xl border transition-all hover:border-accent"
                    style={{
                      borderColor: "var(--surface-border)",
                      background: "var(--surface-card)",
                      color: "var(--ink)",
                    }}
                  >
                    <ChevronRight size={13} className="inline mr-1.5" style={{ color: "var(--accent)" }} />
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"} animate-fade-up`}
              >
                {msg.role === "assistant" && (
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mr-3 mt-1"
                    style={{ background: "var(--accent)", minWidth: 28 }}>
                    <Sparkles size={13} color="white" />
                  </div>
                )}
                <div
                  className={`max-w-2xl rounded-2xl px-4 py-3 ${msg.streaming ? "typing-cursor" : ""}`}
                  style={
                    msg.role === "user"
                      ? { background: "var(--ink)", color: "white", borderRadius: "18px 18px 4px 18px" }
                      : { background: "var(--surface-card)", color: "var(--ink)", borderRadius: "4px 18px 18px 18px", border: "1px solid var(--surface-border)" }
                  }
                >
                  {msg.role === "user" ? (
                    <p className="text-sm leading-relaxed">{msg.content}</p>
                  ) : (
                    <div className="prose-rag text-sm">
                      {msg.content ? (
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      ) : (
                        <div className="flex gap-1 py-1">
                          {[0, 1, 2].map(i => (
                            <div key={i} className="w-2 h-2 rounded-full animate-pulse-dot"
                              style={{ background: "var(--accent)", animationDelay: `${i * 0.15}s` }} />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input bar */}
        <div className="px-4 pb-4 pt-2 flex-shrink-0">
          <div
            className="flex items-end gap-2 rounded-2xl border p-2 transition-all"
            style={{
              borderColor: "var(--surface-border)",
              background: "white",
              boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
            }}
          >
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={sources.length === 0 ? "Add documents first, then ask…" : "Ask anything about your documents…"}
              disabled={isQuerying || sources.length === 0}
              rows={1}
              className="flex-1 text-sm outline-none resize-none bg-transparent py-1 px-2 leading-relaxed"
              style={{
                color: "var(--ink)",
                maxHeight: 140,
                fontFamily: "DM Sans, sans-serif",
              }}
            />
            <button
              onClick={handleQuery}
              disabled={isQuerying || !input.trim() || sources.length === 0}
              className="flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center transition-all"
              style={{
                background: isQuerying || !input.trim() || sources.length === 0
                  ? "var(--surface-border)"
                  : "var(--accent)",
                color: "white",
              }}
            >
              {isQuerying
                ? <Loader2 size={15} className="animate-spin" />
                : <Send size={15} />
              }
            </button>
          </div>
          <p className="text-center text-xs mt-2" style={{ color: "var(--surface-border)" }}>
            Powered by Gemini Flash · Hybrid RAG · Cross-Encoder Reranking
          </p>
        </div>
      </div>
    </div>
  );
}
