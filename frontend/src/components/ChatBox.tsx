"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Loader2, Send, Sparkles, Trash2 } from "lucide-react";
import ReactMarkdown from "react-markdown";

import {
  API_BASE_URL,
  askQuestion,
  type ChatMessage,
  type Source,
} from "@/lib/api";

type ChatBoxProps = {
  messages: ChatMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  selectedFilename: string | null;
  hasDocuments: boolean;
  onSummarize: (filename: string | null) => void;
  isSummarizing: boolean;
};

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function ChatBox({
  messages,
  onMessagesChange,
  selectedFilename,
  hasDocuments,
  onSummarize,
  isSummarizing,
}: ChatBoxProps) {
  const [query, setQuery] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isAsking]);

  useEffect(() => {
    return () => {
      eventSourceRef.current?.close();
    };
  }, []);

  const busy = isAsking || isSummarizing;

  const sendMessage = async () => {
    const trimmed = query.trim();
    if (!trimmed || busy) return;

    const history = messages
      .filter((msg) => !msg.isError && msg.content.trim())
      .map((msg) => ({ role: msg.role, content: msg.content }));

    const userMsg: ChatMessage = {
      id: makeId(),
      role: "user",
      content: trimmed,
    };

    onMessagesChange((prev) => [...prev, userMsg]);
    setQuery("");
    setIsAsking(true);

    try {
      const data = await askQuestion(trimmed, {
        filename: selectedFilename,
        history,
      });
      onMessagesChange((prev) => [
        ...prev,
        {
          id: makeId(),
          role: "assistant",
          content: data.answer,
          sources: data.sources ?? [],
        },
      ]);
    } catch (error) {
      onMessagesChange((prev) => [
        ...prev,
        {
          id: makeId(),
          role: "assistant",
          content: error instanceof Error ? error.message : "Something went wrong.",
          isError: true,
        },
      ]);
    } finally {
      setIsAsking(false);
    }
  };

  const streamMessage = () => {
    const trimmed = query.trim();
    if (!trimmed || busy) return;

    eventSourceRef.current?.close();

    const userMsg: ChatMessage = {
      id: makeId(),
      role: "user",
      content: trimmed,
    };
    const assistantId = makeId();

    onMessagesChange((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: "assistant", content: "", sources: [] },
    ]);
    setQuery("");
    setIsAsking(true);

    const params = new URLSearchParams({ query: trimmed });
    if (selectedFilename) params.set("filename", selectedFilename);

    const events = new EventSource(`${API_BASE_URL}/chat/stream?${params.toString()}`);
    eventSourceRef.current = events;

    let finished = false;

    const closeStream = () => {
      finished = true;
      events.close();
      if (eventSourceRef.current === events) eventSourceRef.current = null;
      setIsAsking(false);
    };

    events.addEventListener("token", (event) => {
      let token = "";
      try {
        const parsed = JSON.parse(event.data) as { token?: string };
        token = parsed.token ?? "";
      } catch {
        token = event.data;
      }

      if (!token) return;
      onMessagesChange((prev) =>
        prev.map((msg) =>
          msg.id === assistantId
            ? { ...msg, content: `${msg.content}${token}` }
            : msg,
        ),
      );
    });

    events.addEventListener("done", (event) => {
      let sources: Source[] = [];
      try {
        sources = JSON.parse(event.data) as Source[];
      } catch {
        sources = [];
      }

      onMessagesChange((prev) =>
        prev.map((msg) => (msg.id === assistantId ? { ...msg, sources } : msg)),
      );
      closeStream();
    });

    events.addEventListener("error", (event) => {
      const messageEvent = event as MessageEvent<string>;
      let detail = "Streaming failed. Check that the backend is running and GEMINI_API_KEY is valid.";
      if (messageEvent.data) {
        try {
          const parsed = JSON.parse(messageEvent.data) as { detail?: string };
          if (parsed.detail) detail = parsed.detail;
        } catch {
          detail = messageEvent.data;
        }
      }

      onMessagesChange((prev) =>
        prev.map((msg) =>
          msg.id === assistantId
            ? { ...msg, content: detail, isError: true }
            : msg,
        ),
      );
      closeStream();
    });

    events.onerror = () => {
      if (finished) return;
      onMessagesChange((prev) =>
        prev.map((msg) =>
          msg.id === assistantId && !msg.content
            ? {
                ...msg,
                content:
                  "Connection to backend stream lost. Verify the FastAPI server is running.",
                isError: true,
              }
            : msg,
        ),
      );
      closeStream();
    };
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  return (
    <section className="flex flex-col rounded-[2rem] bg-[var(--panel-strong)] p-6 text-white shadow-2xl shadow-stone-950/20">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-orange-200">
            Step 2
          </p>
          <h2 className="mt-2 text-3xl font-black tracking-tight">Ask your PDF</h2>
          <p className="mt-1.5 max-w-xl text-sm leading-6 text-stone-300">
            {selectedFilename
              ? `Searching within "${selectedFilename}".`
              : "Searching across all indexed PDFs with page citations."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSummarize(selectedFilename)}
            disabled={busy || !hasDocuments}
            className="inline-flex items-center gap-1.5 rounded-full border border-orange-300/40 bg-orange-500/15 px-3.5 py-2 text-xs font-bold text-orange-100 transition hover:bg-orange-500/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isSummarizing ? "Summarizing..." : "Summarize"}
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => onMessagesChange([])}
              disabled={busy}
              title="Clear conversation"
              className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-2 text-xs font-semibold text-stone-300 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 flex max-h-[28rem] min-h-[16rem] flex-col gap-4 overflow-y-auto rounded-3xl bg-black/20 p-4">
        {messages.length === 0 ? (
          <div className="m-auto max-w-md text-center text-sm leading-6 text-stone-300">
            Upload a PDF on the left, then ask a question below or click{" "}
            <span className="font-semibold text-orange-200">Summarize</span>.
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col gap-2 ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                  msg.role === "user"
                    ? "bg-[var(--accent)] text-white"
                    : msg.isError
                      ? "border border-red-400/50 bg-red-950/60 text-red-100"
                      : "bg-white text-stone-900"
                }`}
              >
                {msg.role === "assistant" && !msg.isError ? (
                  msg.content ? (
                    <div className="chat-markdown">
                      <ReactMarkdown>{msg.content}</ReactMarkdown>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-stone-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Thinking...
                    </span>
                  )
                ) : (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                )}
              </div>

              {msg.sources && msg.sources.length > 0 && (
                <div className="grid w-full max-w-[92%] gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">
                    Citations ({msg.sources.length})
                  </p>
                  {msg.sources.map((source, index) => (
                    <article
                      key={`${source.source}-${source.page}-${index}`}
                      className="rounded-xl border border-white/10 bg-white/10 p-3 text-xs text-stone-200"
                    >
                      <p className="font-semibold text-white">
                        {source.source}
                        {typeof source.page === "number"
                          ? `, page ${source.page + 1}`
                          : ""}
                      </p>
                      <p className="mt-1 line-clamp-2 text-stone-300">
                        {source.preview}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={scrollEndRef} />
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <textarea
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask something like: What are the main conclusions? (Enter to send, Shift+Enter for newline)"
          className="min-h-24 rounded-3xl border border-white/10 bg-white/10 p-4 text-sm outline-none ring-[var(--ring)] placeholder:text-stone-400 focus:ring-4"
        />

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => void sendMessage()}
            disabled={busy || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-bold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isAsking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {isAsking ? "Thinking..." : "Ask"}
          </button>
          <button
            type="button"
            onClick={streamMessage}
            disabled={busy || !query.trim()}
            className="rounded-full border border-white/20 px-6 py-3 text-sm font-bold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Stream answer
          </button>
        </div>
      </div>
    </section>
  );
}
