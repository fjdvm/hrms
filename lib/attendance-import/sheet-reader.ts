import * as XLSX from "@e965/xlsx";

/** One sheet of a spreadsheet as plain text cells, rows then columns; an empty cell is "". */
export type Sheet = { name: string; cells: string[][] };

/** Larger than any real monthly report; stops a crafted file from using the server's memory. */
export const MAX_SHEETS = 40;
export const MAX_CELLS = 1_500_000;

export class UnreadableFile extends Error {
  constructor() { super("The file could not be read as a spreadsheet."); }
}

/**
 * Reads a legacy .xls, a .xlsx or a .csv into text cells. Cells are taken as the spreadsheet shows them (so a time stays "08:01"),
 * and nothing in the file is run or followed: no macros, links or formulas are evaluated. Throws UnreadableFile when it is not a
 * spreadsheet, or is too large to read safely.
 */
export function readSheets(bytes: Uint8Array): Sheet[] {
  let book: XLSX.WorkBook;
  try {
    book = XLSX.read(bytes, { type: "array", cellFormula: false, cellHTML: false, cellStyles: false, bookVBA: false });
  } catch {
    throw new UnreadableFile();
  }
  if (book.SheetNames.length === 0 || book.SheetNames.length > MAX_SHEETS) throw new UnreadableFile();
  let total = 0;
  let filled = 0;
  const sheets = book.SheetNames.map((name) => {
    const sheet = book.Sheets[name];
    const cells = (XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "", blankrows: true }))
      .map((row) => row.map((cell) => (typeof cell === "string" ? cell : String(cell ?? ""))));
    total += cells.reduce((sum, row) => sum + row.length, 0);
    if (total > MAX_CELLS) throw new UnreadableFile();
    filled += cells.reduce((sum, row) => sum + row.filter((cell) => cell.trim() !== "").length, 0);
    return { name, cells };
  });
  if (filled === 0) throw new UnreadableFile();
  return sheets;
}
