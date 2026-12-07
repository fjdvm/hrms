import type { CoeSnapshot } from "./coe-terms";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-11-10" as "10 November 2026". */
export function longDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}
const peso = (amount: number) => `PHP ${amount.toLocaleString("en-US")}`;

/** The wording of the certificate, one string per paragraph. It states the position, the dates and, only when chosen, the monthly pay; never why anyone left. */
export function coeParagraphs(snapshot: CoeSnapshot): string[] {
  const current = snapshot.endDate === null;
  const period = `from ${longDate(snapshot.startDate)} ${current ? "to the present" : `to ${longDate(snapshot.endDate as string)}`}`;
  const paragraphs = [
    "To whom it may concern:",
    `This is to certify that ${snapshot.name} ${current ? "is" : "was"} employed by Bren Raphael's as ${snapshot.position} ${period}.`,
  ];
  if (snapshot.monthlyPay !== null) paragraphs.push(`${current ? "The" : "The last"} monthly compensation was ${peso(snapshot.monthlyPay)}.`);
  paragraphs.push("This certificate is issued upon the request of the Employee for whatever lawful purpose it may serve.");
  return paragraphs;
}

/** Wraps text to a line width in characters, never splitting a word. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && line.length + 1 + word.length > width) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  return line ? [...lines, line] : lines;
}

/** Latin-1 safe PDF string: characters outside it become "?", and the three PDF specials are escaped. */
const escape = (text: string) => text.replace(/[^\x20-\xff]/g, "?").replace(/[\\()]/g, (c) => `\\${c}`);

type Line = { text: string; size: number; bold?: boolean; y: number };

/** A one-page A4 certificate as a PDF: standard Helvetica text, no images, no scripts. */
export function renderCoePdf(snapshot: CoeSnapshot): Buffer {
  const lines: Line[] = [];
  let y = 770;
  const add = (text: string, size: number, bold = false, gap = size * 1.6) => { lines.push({ text, size, bold, y }); y -= gap; };
  add("BREN RAPHAEL'S", 20, true, 40);
  add("CERTIFICATE OF EMPLOYMENT", 15, true, 44);
  add(`Issued on ${longDate(snapshot.issuedOn)}`, 10, false, 40);
  for (const paragraph of coeParagraphs(snapshot)) {
    for (const row of wrap(paragraph, 82)) add(row, 12, false, 20);
    y -= 12;
  }
  y -= 40;
  add("Human Resources", 12, true, 18);
  add("Bren Raphael's", 12, false, 18);
  const content = lines.map((l) => `BT /${l.bold ? "F2" : "F1"} ${l.size} Tf 72 ${l.y} Td (${escape(l.text)}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => { offsets.push(Buffer.byteLength(out, "latin1")); out += `${index + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
