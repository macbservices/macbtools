/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import PDFDocument from "pdfkit";
import { MealPlanData } from "./MealPlanData";

const GREEN = "#14532d";
const LEAF = "#2f8f5b";
const SOFT = "#eef6f0";
const INK = "#1f2430";
const MUTED = "#6a7180";
const RULE = "#d8e3da";
const AMBER = "#b45309";

const MARGIN = 40;
const HEADER = 96;
const BOTTOM = 44;
const COLUMNS = 3;
const COLUMN_GAP = 18;

// Gera o cardápio da semana com a lista de compras em PDF A4.
const RenderMealPlanPdf = (data: MealPlanData): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: MARGIN, bottom: BOTTOM, left: MARGIN, right: MARGIN },
      info: { Title: "Cardápio da semana e lista de compras" }
    });
    const chunks: Buffer[] = [];
    doc.on("data", chunk => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const { width: pageWidth, height: pageHeight } = doc.page;
    const width = pageWidth - 2 * MARGIN;
    const maxY = pageHeight - BOTTOM;
    const type = (font: string, size: number, color: string) => doc.font(font).fontSize(size).fillColor(color);

    // ---- cabeçalho ----
    doc.rect(0, 0, pageWidth, HEADER).fill(GREEN);
    type("Helvetica-Bold", 24, "#ffffff").text("Cardápio da semana", MARGIN, 26, { width, lineBreak: false });
    const facts = [
      data.pessoas ? `Para ${data.pessoas}` : "",
      data.orcamento ? `Mercado de até ${data.orcamento}` : "",
      data.restricoes ? `Restrições: ${data.restricoes}` : ""
    ].filter(Boolean).join("   ·   ");
    type("Helvetica", 10.5, "#cdebd8").text(facts || "Com lista de compras", MARGIN, 60, { width, height: 26, ellipsis: true });
    doc.y = HEADER + 20;

    const section = (title: string) => {
      type("Helvetica-Bold", 10.5, GREEN).text(title.toUpperCase(), MARGIN, doc.y, { width, characterSpacing: 1.5 });
      const y = doc.y + 3;
      doc.moveTo(MARGIN, y).lineTo(MARGIN + 30, y).lineWidth(2).strokeColor(LEAF).stroke();
      doc.y = y + 10;
    };

    // ---- cardápio: uma linha por dia ----
    section("O que fazer em cada dia");
    const dayWidth = 68;
    const mealWidth = (width - dayWidth - 2 * 12) / 2;
    const lunchX = MARGIN + dayWidth + 12;
    const dinnerX = lunchX + mealWidth + 12;
    const labelsY = doc.y;
    type("Helvetica-Bold", 8, MUTED);
    doc.text("ALMOÇO", lunchX, labelsY, { width: mealWidth, characterSpacing: 1, lineBreak: false });
    doc.text("JANTAR", dinnerX, labelsY, { width: mealWidth, characterSpacing: 1, lineBreak: false });
    doc.y = labelsY + 15;

    data.dias.forEach((day, index) => {
      const options = { width: mealWidth, lineGap: 1.5 };
      doc.font("Helvetica").fontSize(10);
      const rowHeight = Math.max(doc.heightOfString(day.almoco, options), doc.heightOfString(day.jantar, options)) + 12;
      if (doc.y + rowHeight > maxY) doc.addPage();
      const y = doc.y;
      if (index % 2 === 0) doc.rect(MARGIN, y, width, rowHeight).fill(SOFT);
      type("Helvetica-Bold", 10, AMBER).text(day.dia, MARGIN + 8, y + 6, { width: dayWidth - 8, lineBreak: false });
      type("Helvetica", 10, INK).text(day.almoco, lunchX, y + 6, options);
      type("Helvetica", 10, INK).text(day.jantar, dinnerX, y + 6, options);
      doc.y = y + rowHeight;
    });

    // ---- lista de compras: seções distribuídas em colunas ----
    doc.y += 18;
    if (doc.y + 90 > maxY) doc.addPage();
    section("Lista de compras da semana");

    const columnWidth = (width - (COLUMNS - 1) * COLUMN_GAP) / COLUMNS;
    const itemOptions = { width: columnWidth - 16, lineGap: 1 };
    const itemHeight = (item: string) => doc.font("Helvetica").fontSize(9.5).heightOfString(item, itemOptions) + 4;
    let column = 0;
    let top = doc.y;
    let y = top;
    let lowest = top;
    // Altura-alvo de cada coluna, para a lista ocupar as três por igual em vez
    // de encher a primeira até o pé da página.
    const total = data.compras.reduce(
      (sum, group) => sum + 27 + group.itens.reduce((inner, item) => inner + itemHeight(item), 0),
      0
    );
    let balanced = Math.min(maxY, top + total / COLUMNS + 26);
    const limit = () => (column === COLUMNS - 1 ? maxY : balanced);

    // Passa para a coluna seguinte; depois da última, para uma página nova.
    const nextColumn = () => {
      lowest = Math.max(lowest, y);
      column += 1;
      if (column === COLUMNS) {
        doc.addPage();
        column = 0;
        top = MARGIN;
        lowest = top;
        balanced = maxY;
      }
      y = top;
    };

    data.compras.forEach(group => {
      // O título não pode ficar sozinho no pé da coluna.
      if (y + 20 + itemHeight(group.itens[0]) > limit()) nextColumn();
      const x = () => MARGIN + column * (columnWidth + COLUMN_GAP);
      type("Helvetica-Bold", 10, LEAF).text(group.secao, x(), y, { width: columnWidth, lineBreak: false });
      y += 17;
      group.itens.forEach(item => {
        const height = itemHeight(item);
        if (y + height > limit()) nextColumn();
        doc.rect(x() + 1, y + 1, 7.5, 7.5).lineWidth(0.8).strokeColor(MUTED).stroke();
        type("Helvetica", 9.5, INK).text(item, x() + 16, y, itemOptions);
        y += height;
      });
      y += 10;
    });
    doc.y = Math.max(lowest, y) + 8;

    // ---- dicas e observação ----
    const tips = (data.dicas || []).filter(Boolean);
    if (tips.length) {
      if (doc.y + 70 > maxY) doc.addPage();
      section("Para render mais");
      tips.forEach(tip => {
        const options = { width: width - 14, lineGap: 2 };
        if (doc.y + doc.font("Helvetica").fontSize(10).heightOfString(tip, options) > maxY) doc.addPage();
        doc.circle(MARGIN + 3.5, doc.y + 5.2, 1.8).fill(LEAF);
        type("Helvetica", 10, INK).text(tip, MARGIN + 14, doc.y, options);
        doc.y += 4;
      });
    }

    const note = "As quantidades são estimativas para a semana. Os preços variam de mercado para mercado.";
    // No rodapé da última página, dentro da margem inferior, para nunca abrir
    // uma página só para a observação.
    const noteY = pageHeight - BOTTOM + 14;
    doc.page.margins.bottom = 0;
    doc.moveTo(MARGIN, noteY - 7).lineTo(MARGIN + width, noteY - 7).lineWidth(0.6).strokeColor(RULE).stroke();
    type("Helvetica", 8.5, MUTED).text(note, MARGIN, noteY, { width, lineBreak: false });

    doc.end();
  });

export default RenderMealPlanPdf;
