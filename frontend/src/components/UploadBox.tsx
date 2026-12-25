"use client";

import { useRef, useState, type DragEvent } from "react";
import { FileText, Loader2, Sparkles, Trash2, UploadCloud } from "lucide-react";

import {
  clearDocuments,
  deleteDocument,
  uploadPdf,
  type DocumentInfo,
} from "@/lib/api";

type UploadBoxProps = {
  documents: DocumentInfo[];
  selectedFilename: string | null;
  onSelectFilename: (filename: string | null) => void;
  onDocumentsChange: () => Promise<void>;
  onSummarize: (filename: string | null) => void;
  isSummarizing: boolean;
};

type StatusKind = "idle" | "success" | "error" | "loading";

export default function UploadBox({
  documents,
  selectedFilename,
  onSelectFilename,
  onDocumentsChange,
  onSummarize,
  isSummarizing,
}: UploadBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("Choose or drop a PDF to build your knowledge base.");
  const [statusKind, setStatusKind] = useState<StatusKind>("idle");
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [deletingName, setDeletingName] = useState<string | null>(null);
  const [isClearing, setIsClearing] = useState(false);

  const handleFile = async (file?: File) => {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setStatus("Only PDF files are supported right now.");
      setStatusKind("error");
      return;
    }

    setIsUploading(true);
    setStatus(`Uploading and embedding "${file.name}"...`);
    setStatusKind("loading");

    try {
      const data = await uploadPdf(file);
      setStatus(
        `Processed "${data.filename}" (${data.pages} pages) into ${data.chunks} searchable chunks.`,
      );
      setStatusKind("success");
      await onDocumentsChange();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Upload failed.");
      setStatusKind("error");
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (!isUploading) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isUploading) return;
    const file = event.dataTransfer.files?.[0];
    void handleFile(file);
  };

  const handleDelete = async (filename: string) => {
    setDeletingName(filename);
    try {
      await deleteDocument(filename);
      if (selectedFilename === filename) onSelectFilename(null);
      setStatus(`Removed "${filename}" from the index.`);
      setStatusKind("idle");
      await onDocumentsChange();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to delete document.");
      setStatusKind("error");
    } finally {
      setDeletingName(null);
    }
  };

  const handleClearAll = async () => {
    setIsClearing(true);
    try {
      await clearDocuments();
      onSelectFilename(null);
      setStatus("Cleared all indexed documents.");
      setStatusKind("idle");
      await onDocumentsChange();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to clear documents.");
      setStatusKind("error");
    } finally {
      setIsClearing(false);
    }
  };

  const statusClasses =
    statusKind === "error"
      ? "bg-red-50 text-red-800 border border-red-200"
      : statusKind === "success"
        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
        : "bg-black/[0.04] text-[var(--muted)] border border-transparent";

  return (
    <section className="rounded-[2rem] border border-black/10 bg-[var(--panel)] p-6 shadow-2xl shadow-orange-950/10">
      <div className="flex flex-col gap-5">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-[var(--accent-dark)]">
            Step 1
          </p>
          <h2 className="mt-2 text-3xl font-black tracking-tight">Upload a PDF</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--muted)]">
            Extracts pages, chunks text, embeds with Gemini, and stores vectors in ChromaDB.
            Re-uploading the same filename replaces its old chunks.
          </p>
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          disabled={isUploading}
          className={`group relative overflow-hidden rounded-3xl border border-dashed px-6 py-9 text-left transition hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-xl disabled:cursor-wait disabled:opacity-70 ${
            isDragging
              ? "border-[var(--accent)] bg-orange-50 shadow-lg"
              : "border-black/20 bg-white/70"
          }`}
        >
          <span className="absolute right-6 top-5 rounded-full bg-[var(--accent)] px-3 py-1 text-xs font-bold text-white">
            PDF
          </span>
          <div className="flex items-center gap-3">
            {isUploading ? (
              <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
            ) : (
              <UploadCloud className="h-6 w-6 text-[var(--accent)]" />
            )}
            <span className="block text-lg font-bold">
              {isUploading
                ? "Processing PDF..."
                : isDragging
                  ? "Drop your PDF here"
                  : "Drop a PDF or click to browse"}
            </span>
          </div>
          <span className="mt-2 block text-sm text-[var(--muted)]">
            Supports text-based PDFs up to 25 MB.
          </span>
        </button>

        <input
          ref={inputRef}
          className="hidden"
          type="file"
          accept=".pdf,application/pdf"
          onChange={(event) => void handleFile(event.target.files?.[0])}
        />

        <p className={`rounded-2xl px-4 py-3 text-sm ${statusClasses}`}>{status}</p>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold uppercase tracking-[0.18em] text-[var(--muted)]">
              Indexed documents ({documents.length})
            </h3>
            {documents.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                disabled={isClearing}
                className="text-xs font-semibold text-red-700 transition hover:underline disabled:opacity-50"
              >
                {isClearing ? "Clearing..." : "Clear all"}
              </button>
            )}
          </div>

          {documents.length === 0 ? (
            <p className="rounded-2xl border border-black/5 bg-white/50 px-4 py-4 text-sm text-[var(--muted)]">
              No PDFs indexed yet.
            </p>
          ) : (
            <ul className="grid gap-2">
              <li>
                <button
                  type="button"
                  onClick={() => onSelectFilename(null)}
                  className={`w-full rounded-2xl border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                    selectedFilename === null
                      ? "border-[var(--accent)] bg-orange-50 text-[var(--accent-dark)]"
                      : "border-black/10 bg-white/60 text-[var(--muted)] hover:bg-white"
                  }`}
                >
                  Search across all uploaded PDFs
                </button>
              </li>
              {documents.map((doc) => {
                const isSelected = selectedFilename === doc.filename;
                return (
                  <li
                    key={doc.filename}
                    className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition ${
                      isSelected
                        ? "border-[var(--accent)] bg-orange-50"
                        : "border-black/10 bg-white/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onSelectFilename(isSelected ? null : doc.filename)
                      }
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-[var(--accent-dark)]" />
                      <span className="truncate text-sm font-semibold text-[var(--foreground)]">
                        {doc.filename}
                      </span>
                      <span className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                        {doc.chunks} chunks
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSummarize(doc.filename)}
                        disabled={isSummarizing}
                        title={`Summarize ${doc.filename}`}
                        className="rounded-lg p-1.5 text-[var(--accent-dark)] transition hover:bg-orange-100 disabled:opacity-40"
                      >
                        <Sparkles className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(doc.filename)}
                        disabled={deletingName === doc.filename}
                        title={`Delete ${doc.filename}`}
                        className="rounded-lg p-1.5 text-stone-500 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                      >
                        {deletingName === doc.filename ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
