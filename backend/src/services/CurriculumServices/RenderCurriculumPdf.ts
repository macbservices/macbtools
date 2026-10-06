/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import PDFDocument from "pdfkit";
import { CurriculumData, CurriculumEntry } from "./CurriculumData";

const BLUE = "#24507a";
const INK = "#1a1a1a";
const MUTED = "#555555";
const MARGIN = 48;

interface Options {
  // Texto em marca-d'água em todas as páginas (ex.: "PRÉVIA"). Sem ele, sai a versão final.
  watermark?: string;
}

const drawWatermark = (doc: PDFKit.PDFDocument, text: string): void => {
  const { width, height } = doc.page;
  doc.save();
  doc.fillColor("#b00020").fillOpacity(0.13).font("Helvetica-Bold").fontSize(92);
  doc.rotate(-35, { origin: [width / 2, height / 2] });
  [-220, 0, 220].forEach(offset => {
    doc.text(text, 0, height / 2 - 46 + offset, { width, align: "center", lineBreak: false });
  });
  doc.restore();
  // doc.text move o cursor: devolve ao topo para o conteúdo começar no lugar certo
  doc.x = MARGIN;
  doc.y = MARGIN;
};

// Gera o currículo em PDF A4, sem depender de navegador. As fontes padrão do
// PDF (Helvetica) cobrem os acentos do português.
const RenderCurriculumPdf = (data: CurriculumData, options: Options = {}): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: MARGIN, info: { Title: `Currículo — ${data.nome}` } });
    const chunks: Buffer[] = [];
    doc.on("data", chunk => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const contentWidth = doc.page.width - 2 * MARGIN;
    if (options.watermark) {
      drawWatermark(doc, options.watermark);
      doc.on("pageAdded", () => drawWatermark(doc, options.watermark));
    }

    const section = (title: string) => {
      doc.moveDown(0.9);
      doc.font("Helvetica-Bold").fontSize(9.5).fillColor(BLUE).text(title.toUpperCase(), { characterSpacing: 1 });
      const y = doc.y + 2;
      doc.moveTo(MARGIN, y).lineTo(MARGIN + contentWidth, y).lineWidth(0.6).strokeColor("#b9c7d6").stroke();
      doc.moveDown(0.5);
    };

    const entries = (list: CurriculumEntry[], main: "cargo" | "curso", sub: "empresa" | "instituicao") => {
      list.forEach(entry => {
        const y = doc.y;
        const period = entry.periodo || "";
        const periodWidth = period ? doc.font("Helvetica").fontSize(9.5).widthOfString(period) + 8 : 0;
        doc.font("Helvetica-Bold").fontSize(10.5).fillColor(INK)
          .text(entry[main] || "", MARGIN, y, { width: contentWidth - periodWidth, continued: Boolean(entry[sub]) });
        if (entry[sub]) {
          doc.font("Helvetica").text(` — ${entry[sub]}`);
        }
        if (period) {
          doc.font("Helvetica").fontSize(9.5).fillColor(MUTED)
            .text(period, MARGIN, y, { width: contentWidth, align: "right" });
        }
        doc.x = MARGIN;
        (entry.itens || []).forEach(item => {
          doc.font("Helvetica").fontSize(10.5).fillColor(INK)
            .text(`•  ${item}`, MARGIN + 8, doc.y + 2, { width: contentWidth - 8 });
        });
        doc.x = MARGIN;
        doc.moveDown(0.55);
      });
    };

    doc.font("Helvetica-Bold").fontSize(21).fillColor(INK).text(data.nome, MARGIN, MARGIN);
    if (data.titulo) {
      doc.font("Helvetica-Bold").fontSize(11.5).fillColor(BLUE).text(data.titulo);
    }
    const contact = data.contato || {};
    const contactLine = [contact.cidade, contact.telefone, contact.email, contact.linkedin].filter(Boolean).join("  ·  ");
    if (contactLine) {
      doc.moveDown(0.25);
      doc.font("Helvetica").fontSize(9.5).fillColor(MUTED).text(contactLine);
    }

    section("Resumo");
    doc.font("Helvetica").fontSize(10.5).fillColor(INK).text(data.resumo, { width: contentWidth, lineGap: 1.5 });

    if (data.experiencias?.length) {
      section("Experiência profissional");
      entries(data.experiencias, "cargo", "empresa");
    }
    if (data.formacao?.length) {
      section("Formação");
      entries(data.formacao, "curso", "instituicao");
    }
    ([
      ["Habilidades", data.habilidades],
      ["Cursos e certificações", data.cursos],
      ["Idiomas", data.idiomas]
    ] as [string, string[] | undefined][]).forEach(([title, list]) => {
      if (list?.length) {
        section(title);
        doc.font("Helvetica").fontSize(10.5).fillColor(INK).text(list.join("  ·  "), { width: contentWidth, lineGap: 1.5 });
      }
    });

    doc.end();
  });

export default RenderCurriculumPdf;
