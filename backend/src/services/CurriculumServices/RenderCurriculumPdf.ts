/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import PDFDocument from "pdfkit";
import { CurriculumData, CurriculumEntry } from "./CurriculumData";

const NAVY = "#1c3557";
const ACCENT = "#2f6fb0";
const INK = "#1f2430";
const MUTED = "#6a7180";
const RULE = "#d5dde8";
const SIDE_TEXT = "#ffffff";
const SIDE_SOFT = "#a9c1dc";

// Faixa lateral colorida com contato e listas; o conteúdo principal fica à direita.
const SIDEBAR = 188;
const SIDE_PAD = 22;
const GAP = 30;
const TOP = 46;
const BOTTOM = 46;
const RIGHT = 42;

interface Options {
  // Texto em marca-d'água em todas as páginas (ex.: "PRÉVIA"). Sem ele, sai a versão final.
  watermark?: string;
}

const initialsOf = (name: string): string => {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return `${parts[0][0]}${last}`.toUpperCase();
};

// Telefone digitado só com números vira "(62) 98339-8393"; outros formatos ficam como vieram.
const formatPhone = (phone: string | undefined): string | undefined => {
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec((phone || "").trim());
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : phone;
};

// Gera o currículo em PDF A4, sem depender de navegador. As fontes padrão do
// PDF (Helvetica) cobrem os acentos do português.
const RenderCurriculumPdf = (data: CurriculumData, options: Options = {}): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const mainX = SIDEBAR + GAP;
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: TOP, bottom: BOTTOM, left: mainX, right: RIGHT },
      info: { Title: `Currículo — ${data.nome}` }
    });
    const chunks: Buffer[] = [];
    doc.on("data", chunk => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const { width: pageWidth, height: pageHeight } = doc.page;
    const mainWidth = pageWidth - mainX - RIGHT;
    const sideWidth = SIDEBAR - 2 * SIDE_PAD;
    const maxY = pageHeight - BOTTOM;

    // Fonte em uso, para devolvê-la depois de pintar o fundo de uma página nova
    // aberta no meio de um texto.
    let current = { font: "Helvetica", size: 10.5, color: INK };
    const type = (font: string, size: number, color: string) => {
      current = { font, size, color };
      return doc.font(font).fontSize(size).fillColor(color);
    };

    const paintPage = () => {
      doc.save();
      doc.rect(0, 0, SIDEBAR, pageHeight).fill(NAVY);
      doc.restore();
      if (options.watermark) {
        doc.save();
        doc.fillColor("#b00020").fillOpacity(0.13).font("Helvetica-Bold").fontSize(92);
        doc.rotate(-35, { origin: [pageWidth / 2, pageHeight / 2] });
        [-220, 0, 220].forEach(offset => {
          doc.text(options.watermark, 0, pageHeight / 2 - 46 + offset, {
            width: pageWidth,
            align: "center",
            lineBreak: false
          });
        });
        doc.restore();
      }
      doc.font(current.font).fontSize(current.size).fillColor(current.color);
      doc.x = mainX;
      doc.y = TOP;
    };
    paintPage();
    doc.on("pageAdded", paintPage);

    // Abre página nova se o próximo bloco não couber inteiro nesta.
    const ensure = (height: number) => {
      if (doc.y + height > maxY) doc.addPage();
    };

    // ---- faixa lateral (só na primeira página) ----
    let sideY = TOP;
    const initials = initialsOf(data.nome);
    if (initials) {
      const cx = SIDEBAR / 2;
      const cy = TOP + 36;
      doc.circle(cx, cy, 36).lineWidth(1.5).strokeColor(SIDE_SOFT).stroke();
      type("Helvetica-Bold", 25, SIDE_TEXT).text(initials, 0, cy - 9, {
        width: SIDEBAR,
        align: "center",
        lineBreak: false
      });
      sideY = cy + 36 + 26;
    }

    const sideTitle = (title: string) => {
      type("Helvetica-Bold", 9, SIDE_TEXT).text(title.toUpperCase(), SIDE_PAD, sideY, {
        width: sideWidth,
        characterSpacing: 1.3
      });
      const y = doc.y + 3;
      doc.moveTo(SIDE_PAD, y).lineTo(SIDE_PAD + 26, y).lineWidth(1.5).strokeColor(ACCENT).stroke();
      sideY = y + 10;
    };

    // Reduz a fonte até o texto caber numa linha (e-mail e link longos).
    const fitSize = (text: string, font: string, size: number, width: number, min = 6.5): number => {
      let fitted = size;
      doc.font(font);
      while (fitted > min && doc.fontSize(fitted).widthOfString(text) > width) fitted -= 0.5;
      return fitted;
    };

    const contact = data.contato || {};
    const contactRows = ([
      ["Telefone", formatPhone(contact.telefone)],
      ["E-mail", contact.email],
      ["Cidade", contact.cidade],
      ["LinkedIn", contact.linkedin]
    ] as [string, string | undefined][]).filter(([, value]) => Boolean(value));
    if (contactRows.length) {
      sideTitle("Contato");
      contactRows.forEach(([label, value]) => {
        type("Helvetica-Bold", 7.5, SIDE_SOFT).text(label.toUpperCase(), SIDE_PAD, sideY, {
          width: sideWidth,
          characterSpacing: 0.8
        });
        const breakable = /\s/.test(value);
        const size = breakable ? 9.5 : fitSize(value, "Helvetica", 9.5, sideWidth);
        type("Helvetica", size, SIDE_TEXT).text(value, SIDE_PAD, doc.y + 2, {
          width: sideWidth,
          lineBreak: breakable
        });
        sideY = doc.y + 9;
      });
      sideY += 10;
    }

    // Lista na faixa lateral. Devolve o que não coube, para ir ao corpo.
    const sideList = (title: string, list: string[] | undefined): string[] => {
      const items = (list || []).filter(Boolean);
      if (!items.length) return [];
      const textWidth = sideWidth - 11;
      const heightOf = (item: string) =>
        doc.font("Helvetica").fontSize(9.5).heightOfString(item, { width: textWidth, lineGap: 1.5 }) + 5;
      if (sideY + 26 + heightOf(items[0]) > maxY) return items;

      sideTitle(title);
      let index = 0;
      while (index < items.length && sideY + heightOf(items[index]) <= maxY) {
        doc.circle(SIDE_PAD + 2.5, sideY + 4.8, 1.7).fill(SIDE_SOFT);
        type("Helvetica", 9.5, SIDE_TEXT).text(items[index], SIDE_PAD + 11, sideY, {
          width: textWidth,
          lineGap: 1.5
        });
        sideY = doc.y + 5;
        index += 1;
      }
      sideY += 12;
      return items.slice(index);
    };

    const overflow = ([
      ["Habilidades", data.habilidades],
      ["Cursos", data.cursos],
      ["Idiomas", data.idiomas]
    ] as [string, string[] | undefined][])
      .map(([title, list]) => [title, sideList(title, list)] as [string, string[]])
      .filter(([, rest]) => rest.length);

    // ---- corpo ----
    doc.x = mainX;
    doc.y = TOP;
    // Nome numa linha só sempre que couber sem ficar pequeno.
    const nameSize = fitSize(data.nome, "Helvetica-Bold", 25, mainWidth, 20);
    type("Helvetica-Bold", nameSize, INK).text(data.nome, mainX, TOP, { width: mainWidth, lineGap: 1 });
    if (data.titulo) {
      type("Helvetica-Bold", 10.5, ACCENT).text(data.titulo.toUpperCase(), mainX, doc.y + 5, {
        width: mainWidth,
        characterSpacing: 1.6
      });
    }
    doc.rect(mainX, doc.y + 10, 44, 3).fill(ACCENT);
    doc.y += 22;

    const section = (title: string) => {
      ensure(78);
      const top = doc.y + 14;
      type("Helvetica-Bold", 10.5, NAVY).text(title.toUpperCase(), mainX, top, {
        width: mainWidth,
        characterSpacing: 1.5
      });
      const y = doc.y + 3;
      doc.moveTo(mainX, y).lineTo(mainX + mainWidth, y).lineWidth(0.7).strokeColor(RULE).stroke();
      doc.y = y + 10;
    };

    const paragraph = (text: string) => {
      type("Helvetica", 10.5, INK).text(text, mainX, doc.y, { width: mainWidth, lineGap: 3.2 });
    };

    const entries = (list: CurriculumEntry[], main: "cargo" | "curso", sub: "empresa" | "instituicao") => {
      list.forEach((entry, position) => {
        if (position > 0) doc.y += 11;
        ensure(58);
        const y = doc.y;
        const period = entry.periodo || "";
        const periodWidth = period ? doc.font("Helvetica").fontSize(9.5).widthOfString(period) + 12 : 0;
        type("Helvetica-Bold", 11.5, INK).text(entry[main] || "", mainX, y, { width: mainWidth - periodWidth });
        const afterTitle = doc.y;
        if (period) {
          type("Helvetica", 9.5, MUTED).text(period, mainX, y + 1.5, { width: mainWidth, align: "right" });
        }
        doc.y = afterTitle;
        if (entry[sub]) {
          type("Helvetica", 10.5, ACCENT).text(entry[sub], mainX, doc.y + 1.5, { width: mainWidth });
        }
        doc.y += 4;
        (entry.itens || []).forEach(item => {
          const textWidth = mainWidth - 14;
          ensure(doc.font("Helvetica").fontSize(10.5).heightOfString(item, { width: textWidth, lineGap: 2.5 }));
          doc.circle(mainX + 3.5, doc.y + 5.6, 1.8).fill(ACCENT);
          type("Helvetica", 10.5, INK).text(item, mainX + 14, doc.y, { width: textWidth, lineGap: 2.5 });
          doc.y += 3.5;
        });
      });
    };

    section("Perfil profissional");
    paragraph(data.resumo);

    if (data.experiencias?.length) {
      section("Experiência profissional");
      entries(data.experiencias, "cargo", "empresa");
    }
    if (data.formacao?.length) {
      section("Formação");
      entries(data.formacao, "curso", "instituicao");
    }
    overflow.forEach(([title, rest]) => {
      section(title);
      paragraph(rest.join("  ·  "));
    });

    doc.end();
  });

export default RenderCurriculumPdf;
