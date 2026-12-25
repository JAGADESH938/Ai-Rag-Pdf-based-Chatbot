"use client";

import { useCallback, useEffect, useState } from "react";

import ChatBox from "@/components/ChatBox";
import UploadBox from "@/components/UploadBox";
import {
  fetchDocuments,
  fetchHealth,
  summarizeDocuments,
  type ChatMessage,
  type DocumentInfo,
  type HealthResponse,
} from "@/lib/api";

export default function Home() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSummarizing, setIsSummarizing] = useState(false);

  const refreshDocuments = useCallback(async () => {
    try {
      const docs = await fetchDocuments();
      setDocuments(docs);
    } catch {
      // Handled via health badge when backend is offline.
    }
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const info = await fetchHealth();
      setHealth(info);
      setHealthError(false);
    } catch {
      setHealth(null);
      setHealthError(true);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    void refreshDocuments();
  }, [refreshHealth, refreshDocuments]);

  const handleDocumentsChange = useCallback(async () => {
    await Promise.all([refreshDocuments(), refreshHealth()]);
  }, [refreshDocuments, refreshHealth]);

  const handleSummarize = useCallback(
    async (filename: string | null) => {
      if (isSummarizing) return;
      setIsSummarizing(true);

      const label = filename
        ? `Summarize "${filename}"`
        : "Summarize all uploaded PDFs";

      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-u`, role: "user", content: label },
      ]);

      try {
        const result = await summarizeDocuments(filename);
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-a`,
            role: "assistant",
            content: result.summary,
            sources: result.sources,
          },
        ]);
      } catch (error) {
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-e`,
            role: "assistant",
            content:
              error instanceof Error ? error.message : "Failed to summarize PDF.",
            isError: true,
          },
        ]);
      } finally {
        setIsSummarizing(false);
      }
    },
    [isSummarizing],
  );

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-5 py-8 sm:px-8 lg:py-12">
      <section className="overflow-hidden rounded-[2.5rem] border border-black/10 bg-white/45 p-8 shadow-2xl shadow-orange-950/10 backdrop-blur">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-sm font-black uppercase tracking-[0.32em] text-[var(--accent-dark)]">
              AI PDF RAG Chatbot
            </p>
            <h1 className="mt-4 text-4xl font-black tracking-[-0.04em] text-[var(--foreground)] sm:text-6xl">
              Turn dense PDFs into a grounded conversation.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-[var(--muted)] sm:text-lg">
              Upload documents, index them with ChromaDB and Gemini embeddings, then ask
              questions or generate summaries with source citations.
            </p>
          </div>

          <div className="rounded-full border border-black/10 bg-white/80 px-4 py-2 text-xs font-semibold">
            {healthError ? (
              <span className="text-red-700">Backend offline (start FastAPI on :8000)</span>
            ) : !health ? (
              <span className="text-[var(--muted)]">Checking backend...</span>
            ) : !health.gemini_configured ? (
              <span className="text-amber-700">
                API online · Add GEMINI_API_KEY in backend/.env
              </span>
            ) : (
              <span className="text-emerald-700">
                API online · {health.model} · {health.indexed_chunks} chunks
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <UploadBox
          documents={documents}
          selectedFilename={selectedFilename}
          onSelectFilename={setSelectedFilename}
          onDocumentsChange={handleDocumentsChange}
          onSummarize={(filename) => void handleSummarize(filename)}
          isSummarizing={isSummarizing}
        />
        <ChatBox
          messages={messages}
          onMessagesChange={setMessages}
          selectedFilename={selectedFilename}
          hasDocuments={documents.length > 0}
          onSummarize={(filename) => void handleSummarize(filename)}
          isSummarizing={isSummarizing}
        />
      </div>
    </main>
  );
}
