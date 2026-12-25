export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export type Source = {
  source: string;
  page?: number | null;
  preview: string;
};

export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  sources?: Source[];
  isError?: boolean;
};

export type ChatResponse = {
  answer: string;
  sources: Source[];
};

export type UploadResponse = {
  message: string;
  filename: string;
  pages: number;
  chunks: number;
};

export type SummaryResponse = {
  summary: string;
  sources: Source[];
};

export type DocumentInfo = {
  filename: string;
  chunks: number;
};

export type HealthResponse = {
  status: string;
  gemini_configured: boolean;
  model: string;
  indexed_chunks: number;
  database: string;
  vector_store?: string;
  vector_store_error?: string;
};

async function parseError(res: Response, fallback: string): Promise<string> {
  const payload = await res.json().catch(() => null);
  return payload?.detail ?? fallback;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE_URL}/health`, { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res, "Backend health check failed."));
  return res.json();
}

export async function fetchDocuments(): Promise<DocumentInfo[]> {
  const res = await fetch(`${API_BASE_URL}/documents`, { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res, "Failed to load documents."));
  const data = (await res.json()) as { documents?: DocumentInfo[] };
  return data.documents ?? [];
}

export async function uploadPdf(file: File): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${API_BASE_URL}/upload`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) throw new Error(await parseError(res, "Upload failed."));
  return res.json();
}

export async function deleteDocument(filename: string): Promise<void> {
  const res = await fetch(
    `${API_BASE_URL}/documents/${encodeURIComponent(filename)}`,
    { method: "DELETE" },
  );
  if (!res.ok) throw new Error(await parseError(res, "Failed to delete document."));
}

export async function clearDocuments(): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/documents`, { method: "DELETE" });
  if (!res.ok) throw new Error(await parseError(res, "Failed to clear documents."));
}

export async function askQuestion(
  query: string,
  options?: {
    filename?: string | null;
    history?: Array<{ role: ChatRole; content: string }>;
  },
): Promise<ChatResponse> {
  const res = await fetch(`${API_BASE_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query,
      filename: options?.filename || undefined,
      history: options?.history ?? [],
    }),
  });

  if (!res.ok) throw new Error(await parseError(res, "Chat request failed."));
  return res.json();
}

export async function summarizeDocuments(
  filename?: string | null,
): Promise<SummaryResponse> {
  const res = await fetch(`${API_BASE_URL}/summarize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename: filename || undefined }),
  });

  if (!res.ok) throw new Error(await parseError(res, "Summary request failed."));
  return res.json();
}
