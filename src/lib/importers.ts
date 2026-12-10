/* Real, working connectors (no OAuth secrets needed):
   import your own calendar (.ics), bank statement (CSV) or inbox (.eml / pasted text)
   and Daylight builds screens from YOUR data, in your browser. Nothing leaves the device. */

export interface CalEvent { title: string; when: string }
export interface Txn { desc: string; amount: number; date?: string }
export interface EmailItem { from: string; subject: string }

export interface ImportedData {
  events: CalEvent[];
  txns: Txn[];
  emails: EmailItem[];
}

export const emptyImported: ImportedData = { events: [], txns: [], emails: [] };

export function parseICS(text: string): CalEvent[] {
  const out: CalEvent[] = [];
  for (const block of text.split("BEGIN:VEVENT")) {
    const summary = block.match(/SUMMARY:(.+)/)?.[1]?.trim();
    const dt = block.match(/DTSTART[^:\n]*:(\d{8}T\d{4})/)?.[1];
    if (!summary) continue;
    let when = "Today";
    if (dt) {
      const d = new Date(`${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}T${dt.slice(9, 11)}:${dt.slice(11, 13)}`);
      if (!isNaN(d.getTime())) when = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    out.push({ title: summary.replace(/\\n/g, " "), when });
    if (out.length >= 6) break;
  }
  return out;
}

export function parseBankCSV(text: string): Txn[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const header = lines[0].toLowerCase();
  const amtIdx = header.split(",").findIndex((h) => /amount|value|balance/.test(h));
  const descIdx = header.split(",").findIndex((h) => /desc|name|payee|memo|category/.test(h));
  const dateIdx = header.split(",").findIndex((h) => /date/.test(h));
  const out: Txn[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, "").trim());
    const raw = cells[amtIdx >= 0 ? amtIdx : cells.length - 1] || "";
    const amount = parseFloat(raw.replace(/[$£€,\s]/g, ""));
    if (isNaN(amount)) continue;
    out.push({ desc: cells[descIdx >= 0 ? descIdx : 0] || "Transaction", amount, date: dateIdx >= 0 ? cells[dateIdx] : undefined });
    if (out.length >= 12) break;
  }
  return out;
}

export function parseEmails(text: string): EmailItem[] {
  const out: EmailItem[] = [];
  // .eml blocks or a pasted inbox list: capture From:/Subject: pairs, else "From — Subject" lines.
  const blocks = /from:/i.test(text) ? text.split(/\n(?=From:)/i) : text.split(/\r?\n/);
  for (const b of blocks) {
    const from = b.match(/From:\s*(.+)/i)?.[1]?.trim();
    const subject = b.match(/Subject:\s*(.+)/i)?.[1]?.trim();
    if (from || subject) out.push({ from: from || "Unknown sender", subject: subject || "(no subject)" });
    else {
      const m = b.match(/^(.{2,60}?)\s+[—–-]\s+(.{3,90})$/);
      if (m) out.push({ from: m[1].trim(), subject: m[2].trim() });
    }
    if (out.length >= 6) break;
  }
  return out.filter((e) => e.from && e.subject);
}
