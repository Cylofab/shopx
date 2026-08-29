// @ts-nocheck
"use client";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";

export type PdfFormat = "80mm" | "A4";

export async function generatePdfFromElement(el: HTMLElement, opts: { format: PdfFormat; filename: string }) {
  const canvas = await html2canvas(el, { scale: 2, useCORS: true });
  const imgData = canvas.toDataURL("image/png");
  let pdf: jsPDF;
  if (opts.format === "80mm") {
    const w = 80;
    const h = canvas.height * 0.26;
    pdf = new jsPDF({ unit: "mm", format: [w, h] });
    pdf.addImage(imgData, "PNG", 0, 0, w, h);
  } else {
    pdf = new jsPDF();
    const pageWidth = 210;
    const pageHeight = 297;
    const imgProps = (pdf as unknown as { getImageProperties: (s:string)=>{width:number;height:number}}).getImageProperties(imgData);
    const imgHeight = (imgProps.height * pageWidth) / imgProps.width;
    let y = 10;
    let heightLeft = imgHeight;
    pdf.addImage(imgData, "PNG", 0, y, pageWidth, imgHeight);
    heightLeft -= pageHeight;
    while (heightLeft > 0) {
      pdf.addPage();
      y = 0;
      pdf.addImage(imgData, "PNG", 0, y, pageWidth, imgHeight);
      heightLeft -= pageHeight;
    }
  }
  pdf.save(opts.filename);
}

export function printElement(el: HTMLElement) {
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(`<html><head><title>Print</title><style>body{font-family: ui-monospace, monospace; margin: 20px;} @media print{body{-webkit-print-color-adjust: exact;}}</style></head><body>${el.innerHTML}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => { w.print(); w.close(); }, 250);
}
