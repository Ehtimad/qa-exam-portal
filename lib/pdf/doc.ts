import { jsPDF } from "jspdf";
import { sansRegular, sansSemiBold, sansBold, serifRegular, serifBold } from "./fonts-data";

// jsPDF's built-in Helvetica has no ə, ı, ş, ğ, İ: every PDF uses these embedded fonts.
export const SANS = "SourceSans";
export const SERIF = "NotoSerif";

export function newPdf(orientation: "portrait" | "landscape"): jsPDF {
  const doc = new jsPDF({ orientation, unit: "mm", format: "a4", compress: true });
  const add = (file: string, data: string, family: string, style: string) => {
    doc.addFileToVFS(file, data);
    doc.addFont(file, family, style);
  };
  add("SourceSans-Regular.ttf", sansRegular, SANS, "normal");
  add("SourceSans-SemiBold.ttf", sansSemiBold, SANS, "semibold");
  add("SourceSans-Bold.ttf", sansBold, SANS, "bold");
  add("NotoSerif-Regular.ttf", serifRegular, SERIF, "normal");
  add("NotoSerif-Bold.ttf", serifBold, SERIF, "bold");
  doc.setFont(SANS, "normal");
  doc.setLineHeightFactor(1.25);
  return doc;
}

export type RGB = [number, number, number];
export const C = {
  ink: [17, 24, 39] as RGB,
  text: [55, 65, 81] as RGB,
  muted: [107, 114, 128] as RGB,
  faint: [156, 163, 175] as RGB,
  line: [229, 231, 235] as RGB,
  bg: [249, 250, 251] as RGB,
  blue: [37, 99, 235] as RGB,
  navy: [23, 37, 84] as RGB,
  green: [22, 163, 74] as RGB,
  greenBg: [240, 253, 244] as RGB,
  red: [220, 38, 38] as RGB,
  redBg: [254, 242, 242] as RGB,
  amber: [217, 119, 6] as RGB,
  amberBg: [255, 251, 235] as RGB,
  gold: [180, 138, 54] as RGB,
};

export const fill = (doc: jsPDF, c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
export const stroke = (doc: jsPDF, c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);
export const color = (doc: jsPDF, c: RGB) => doc.setTextColor(c[0], c[1], c[2]);

/** Number without trailing zeros: 26.3 not 26.30, 100 not 100.00. */
export const num = (n: number) => String(Math.round(n * 100) / 100);

export function pdfResponse(doc: jsPDF, filename: string) {
  return new Response(Buffer.from(doc.output("arraybuffer")), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
