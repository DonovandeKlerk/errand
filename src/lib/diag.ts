/* Server diagnostics surfaced at /api/health (last chat run: status, chars, ms, error). */
export interface ChatDiag { status: number; mode: string; chars: number; ms: number; model: string; error?: string; at: string }
type DiagStore = { lastChat: ChatDiag | null; chats: number; failures: number };
const g = globalThis as unknown as { __errandDiag?: DiagStore };
if (!g.__errandDiag) g.__errandDiag = { lastChat: null, chats: 0, failures: 0 };
export function recordChat(d: Omit<ChatDiag, "at"> & { at?: string }) {
  const rec: ChatDiag = { ...d, at: d.at || new Date().toISOString() };
  const s = g.__errandDiag!;
  s.lastChat = rec; s.chats += 1;
  if (d.status >= 400 || d.chars === 0) s.failures += 1;
  console.log(`[chat] status=${d.status} mode=${d.mode} chars=${d.chars} ms=${d.ms} model=${d.model}${d.error ? ` error=${d.error}` : ""}`);
}
export function getDiag() { return g.__errandDiag!; }
