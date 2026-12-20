/**
 * MOCK. Draws the paperwork the simulated doctor's office faxes back, as a
 * one-page PDF, so the reading step is real: the model looks at a page, not at
 * JSON. The signature is drawn, not written out: an ink scribble, a rubber
 * stamp, or nothing. Telling those apart is exactly what Medicare checks.
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { OrderFields } from "@/core/facts";

interface Page {
  kind: string;
  text: string;
  /** The world's own record of what is on the page. Used only to draw the signature. */
  truth?: unknown;
}

const INK = rgb(0.08, 0.1, 0.35);
const GREY = rgb(0.35, 0.35, 0.35);

export async function renderFaxPdf(page: Page, header: { from: string; fax: string; sentAt: string }): Promise<string> {
  const pdf = await PDFDocument.create();
  const p = pdf.addPage([612, 792]); // US Letter
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  // Fax machine banner across the top.
  p.drawText(`${header.sentAt}   FROM: ${header.from} ${header.fax}   P.1/1`, { x: 36, y: 770, size: 8, font: mono, color: GREY });
  p.drawLine({ start: { x: 36, y: 762 }, end: { x: 576, y: 762 }, thickness: 0.5, color: GREY });

  const [title, ...lines] = page.text.split("\n");
  p.drawText(header.from.toUpperCase(), { x: 54, y: 730, size: 10, font: bold });
  p.drawText(title, { x: 54, y: 700, size: 16, font: bold });

  let y = 664;
  for (const line of lines) {
    if (line.startsWith("Signature:")) {
      y = drawSignatureLine(p, line, y, font, bold, page.truth as OrderFields | undefined);
      continue;
    }
    for (const chunk of wrap(line, font, 11, 500)) {
      const [label, ...rest] = chunk.split(": ");
      if (rest.length && label.length < 24) {
        p.drawText(`${label}:`, { x: 54, y, size: 11, font: bold });
        p.drawText(rest.join(": "), { x: 54 + bold.widthOfTextAtSize(`${label}: `, 11), y, size: 11, font });
      } else {
        p.drawText(chunk, { x: 54, y, size: 11, font });
      }
      y -= 20;
    }
    y -= 4;
  }
  return Buffer.from(await pdf.save()).toString("base64");
}

/** "Signature: [handwritten signature]  Date: 2027-01-06" → a drawn signature and a date. */
function drawSignatureLine(p: PDFPage, line: string, y: number, font: PDFFont, bold: PDFFont, truth?: OrderFields) {
  y -= 30;
  p.drawText("Practitioner signature:", { x: 54, y, size: 11, font: bold });
  const x0 = 200;
  p.drawLine({ start: { x: x0, y: y - 4 }, end: { x: x0 + 220, y: y - 4 }, thickness: 0.7, color: GREY });

  const kind = truth?.signature ?? (/handwritten/.test(line) ? "handwritten" : /stamp/.test(line) ? "stamp" : "none");
  if (kind === "handwritten") {
    // A cursive-looking scribble: a run of loops with a long tail. SVG paths in
    // pdf-lib are drawn from (x, y) with the y axis pointing down, so "up" is negative.
    let path = "M 10 -2";
    for (let i = 0; i < 9; i++) {
      const x = 18 + i * 16;
      path += ` C ${x} -26, ${x + 8} -26, ${x + 6} -4 S ${x + 12} 6, ${x + 16} -6`;
    }
    path += " L 200 -14";
    p.drawSvgPath(path, { x: x0, y, borderColor: INK, borderWidth: 1.3 });
  } else if (kind === "stamp") {
    // A rubber stamp: boxed capitals in faded ink, slightly crooked.
    p.drawRectangle({ x: x0 + 10, y: y - 2, width: 170, height: 34, borderColor: rgb(0.55, 0.1, 0.12), borderWidth: 2, opacity: 0, borderOpacity: 0.8 });
    p.drawText("SARAH CHEN, M.D.", { x: x0 + 22, y: y + 16, size: 13, font: bold, color: rgb(0.55, 0.1, 0.12), opacity: 0.8 });
    p.drawText("SIGNATURE ON FILE", { x: x0 + 30, y: y + 3, size: 9, font: bold, color: rgb(0.55, 0.1, 0.12), opacity: 0.8 });
  } else if (kind === "electronic") {
    p.drawText("Electronically signed", { x: x0 + 10, y, size: 11, font, color: INK });
  }

  const date = /Date:\s*(\S+)/.exec(line)?.[1] ?? "";
  p.drawText("Date:", { x: 440, y, size: 11, font: bold });
  if (date) p.drawText(date, { x: 474, y, size: 11, font, color: kind === "handwritten" ? INK : rgb(0, 0, 0) });
  p.drawLine({ start: { x: 472, y: y - 4 }, end: { x: 560, y: y - 4 }, thickness: 0.7, color: GREY });
  return y - 34;
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  if (!text) return [""];
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  out.push(line);
  return out;
}
