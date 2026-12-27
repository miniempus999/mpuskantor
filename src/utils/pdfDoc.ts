import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DOC_COMPONENTS,
  DocComponentId,
  SchoolIdentity,
  TeacherProfile,
  TeacherTask,
} from '../types/school';

type PdfDocWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

type Orientation = 'portrait' | 'landscape';

export interface TaskPdfEntry {
  task: TeacherTask;
  teacher?: TeacherProfile;
}

interface MdBlock {
  type: 'heading' | 'paragraph' | 'list' | 'blockquote' | 'table' | 'hr' | 'image';
  level?: number;
  text?: string;
  items?: string[];
  ordered?: boolean;
  headers?: string[];
  rows?: string[][];
  src?: string;
  alt?: string;
}

function sanitizePdfText(raw: string): string {
  return raw
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '-')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/✓|✔|☑/g, 'v')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
}

function parseMarkdownBlocks(md: string): MdBlock[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks: MdBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      blocks.push({
        type: 'heading',
        level: Math.min(4, hMatch[1].length),
        text: sanitizePdfText(hMatch[2]),
      });
      i++;
      continue;
    }

    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      lines[i + 1].trim().startsWith('|') &&
      lines[i + 1].includes('-')
    ) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => sanitizePdfText(c.trim()));

      const headers = parseCells(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const parsed = parseCells(lines[i]);
        const normalized = headers.map((_, idx) => parsed[idx] ?? '');
        rows.push(normalized);
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(sanitizePdfText(lines[i].trim().replace(/^>\s?/, '')));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join('\n') });
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(sanitizePdfText(lines[i].trim().replace(/^[-*+]\s+/, '')));
        i++;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(sanitizePdfText(lines[i].trim().replace(/^\d+\.\s+/, '')));
        i++;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const alt = sanitizePdfText(imgMatch[1].trim());
      const src = imgMatch[2].trim();
      blocks.push({ type: 'image', alt, src });
      i++;
      continue;
    }

    const paraLines: string[] = [sanitizePdfText(trimmed)];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('|') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('![') &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(sanitizePdfText(lines[i].trim()));
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

async function loadDiagramPngDataUrl(src?: string): Promise<string | null> {
  if (!src) return null;
  if (
    !/^(https?:\/\/|\/)/i.test(src) &&
    !/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(src)
  ) {
    return null;
  }
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const w = 630;
        const h = 360;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        const natW = img.naturalWidth || 420;
        const natH = img.naturalHeight || 240;
        const scale = Math.min(w / natW, h / natH);
        const dw = natW * scale;
        const dh = natH * scale;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

async function loadImageAsPngDataUrl(src?: string): Promise<string | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 3000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const size = 180;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        const natW = img.naturalWidth || img.width || size;
        const natH = img.naturalHeight || img.height || size;
        const scale = Math.min(size / natW, size / natH);
        const w = natW * scale;
        const h = natH * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function drawDefaultDinasPng(): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const s = 160 / 64;
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(32, 5);
    ctx.lineTo(53, 13);
    ctx.lineTo(53, 30);
    ctx.quadraticCurveTo(53, 46, 32, 59);
    ctx.quadraticCurveTo(11, 46, 11, 30);
    ctx.lineTo(11, 13);
    ctx.closePath();
    ctx.fillStyle = '#f7f3eb';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#1e2230';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(32, 11);
    ctx.lineTo(47, 17);
    ctx.lineTo(47, 30);
    ctx.quadraticCurveTo(47, 42, 32, 52);
    ctx.quadraticCurveTo(17, 42, 17, 30);
    ctx.lineTo(17, 17);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#385747';
    ctx.stroke();

    ctx.fillStyle = '#e3b242';
    ctx.beginPath();
    ctx.arc(32, 24, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e2230';
    ctx.fillRect(24, 44, 16, 3.2);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function drawDefaultSekolahPng(): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const s = 160 / 64;
    ctx.scale(s, s);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 2;
      const px = 32 + Math.cos(a) * 26;
      const py = 32 + Math.sin(a) * 26;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#f7f3eb';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#1e2230';
    ctx.stroke();

    ctx.fillStyle = '#385747';
    ctx.beginPath();
    ctx.moveTo(21, 39);
    ctx.lineTo(32, 21);
    ctx.lineTo(43, 39);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8634a';
    ctx.beginPath();
    ctx.arc(32, 17, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e2230';
    ctx.fillRect(23, 41, 18, 3.5);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function getPageDims(orientation: Orientation) {
  return orientation === 'landscape'
    ? { width: 297, height: 210, marginX: 12, marginTop: 13, marginBottom: 15 }
    : { width: 210, height: 297, marginX: 15, marginTop: 15, marginBottom: 16 };
}

function buildColumnStylesForTable(
  headers: string[],
  contentWidth: number,
  isWideOrPromes: boolean,
): Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }> {
  const styles: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }> = {};
  if (isWideOrPromes && headers.length >= 6) {
    const colCount = headers.length;
    const firstHeader = (headers[0] || '').toLowerCase();
    const hasNoCol = firstHeader === 'no' || firstHeader.startsWith('no.');
    const noWidth = hasNoCol ? 8 : 0;
    const jpIndex = headers.findIndex((h) => /^jp$/i.test(h.trim()) || /alokasi/i.test(h));
    const jpWidth = jpIndex >= 0 ? 11 : 0;
    const materColIndex = hasNoCol ? 1 : 0;
    const materWidth = Math.min(72, Math.max(46, contentWidth * 0.22));
    const fixedUsed = noWidth + jpWidth + materWidth;
    const remainingCols = colCount - (hasNoCol ? 1 : 0) - (jpIndex >= 0 ? 1 : 0) - 1;
    const smallColWidth =
      remainingCols > 0 ? Math.max(6.2, (contentWidth - fixedUsed) / remainingCols) : undefined;

    for (let idx = 0; idx < colCount; idx++) {
      if (hasNoCol && idx === 0) {
        styles[idx] = { cellWidth: noWidth, halign: 'center' };
      } else if (idx === materColIndex) {
        styles[idx] = { cellWidth: materWidth, halign: 'left' };
      } else if (idx === jpIndex) {
        styles[idx] = { cellWidth: jpWidth, halign: 'center' };
      } else if (smallColWidth !== undefined) {
        styles[idx] = { cellWidth: smallColWidth, halign: 'center' };
      }
    }
  }
  return styles;
}

function appendTaskPages(
  doc: PdfDocWithAutoTable,
  entry: TaskPdfEntry,
  school: SchoolIdentity,
  dinasPng: string | null,
  sekolahPng: string | null,
  diagramPngMap: Map<string, string>,
  pageLabels: string[],
  onlyComponents: DocComponentId[] | undefined,
  isFirstEntry: boolean,
) {
  const { task, teacher } = entry;
  const keys = (onlyComponents ?? task.selectedComponents).filter((k) =>
    Boolean(task.generatedSections[k]),
  );
  if (keys.length === 0) return;

  const promesOnly = keys.length === 1 && keys[0] === 'promes';
  let currentOrientation: Orientation = promesOnly ? 'landscape' : 'portrait';

  if (!isFirstEntry) {
    doc.addPage('a4', currentOrientation);
    pageLabels.push(`${school.namaSekolah} · ${task.subject}`);
  }

  let dims = getPageDims(currentOrientation);
  let y = dims.marginTop;

  const addNewPage = (orient: Orientation) => {
    doc.addPage('a4', orient);
    currentOrientation = orient;
    dims = getPageDims(currentOrientation);
    y = dims.marginTop;
    pageLabels.push(`${school.namaSekolah} · ${task.subject}`);
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > dims.height - dims.marginBottom) {
      addNewPage(currentOrientation);
    }
  };

  const drawKopAndIdentitas = () => {
    const contentWidth = dims.width - dims.marginX * 2;
    const logoSize = 17;
    const centerX = dims.width / 2;

    if (dinasPng) {
      doc.addImage(dinasPng, 'PNG', dims.marginX, y, logoSize, logoSize);
    }
    if (sekolahPng) {
      doc.addImage(
        sekolahPng,
        'PNG',
        dims.width - dims.marginX - logoSize,
        y,
        logoSize,
        logoSize,
      );
    }

    const textMaxW = contentWidth - logoSize * 2 - 12;
    let ty = y + 3.5;
    doc.setTextColor(30, 34, 48);

    if (school.kopBaris1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(sanitizePdfText(school.kopBaris1.toUpperCase()), centerX, ty, {
        align: 'center',
        maxWidth: textMaxW,
      });
      ty += 4.2;
    }
    if (school.kopBaris2) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text(sanitizePdfText(school.kopBaris2.toUpperCase()), centerX, ty, {
        align: 'center',
        maxWidth: textMaxW,
      });
      ty += 4.6;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text(sanitizePdfText(school.namaSekolah.toUpperCase()), centerX, ty, {
      align: 'center',
      maxWidth: textMaxW,
    });
    ty += 4.6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const addrText = sanitizePdfText(
      `${school.alamat}${school.npsn ? ` · NPSN: ${school.npsn}` : ''}`,
    );
    doc.text(addrText, centerX, ty, { align: 'center', maxWidth: textMaxW });
    ty += 3.8;

    if (school.kontak) {
      doc.text(sanitizePdfText(school.kontak), centerX, ty, {
        align: 'center',
        maxWidth: textMaxW,
      });
      ty += 3.8;
    }

    y = Math.max(y + logoSize + 2, ty + 1);
    doc.setDrawColor(30, 34, 48);
    doc.setLineWidth(0.8);
    doc.line(dims.marginX, y, dims.width - dims.marginX, y);
    doc.setLineWidth(0.25);
    doc.line(dims.marginX, y + 1.1, dims.width - dims.marginX, y + 1.1);
    y += 6;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('PERANGKAT AJAR KURIKULUM MERDEKA', centerX, y, {
      align: 'center',
    });
    y += 4;

    autoTable(doc, {
      startY: y,
      margin: { left: dims.marginX, right: dims.marginX },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2,
        textColor: [30, 34, 48],
        lineColor: [184, 178, 166],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { fillColor: [247, 243, 235], fontStyle: 'bold', cellWidth: contentWidth * 0.21 },
        1: { cellWidth: contentWidth * 0.29 },
        2: { fillColor: [247, 243, 235], fontStyle: 'bold', cellWidth: contentWidth * 0.21 },
        3: { cellWidth: contentWidth * 0.29 },
      },
      body: [
        [
          'Satuan Pendidikan',
          sanitizePdfText(school.namaSekolah),
          'Mata Pelajaran',
          sanitizePdfText(task.subject),
        ],
        [
          'Penyusun / Guru',
          sanitizePdfText(
            `${teacher?.name || '-'}${teacher?.nip ? ` (NIP. ${teacher.nip})` : ''}${teacher?.pangkat || teacher?.golongan ? ` · ${[teacher?.pangkat, teacher?.golongan].filter(Boolean).join(' / ')}` : ''}`,
          ),
          'Fase / Kelas',
          sanitizePdfText(`${task.phase} / ${task.gradeLevel}`),
        ],
        [
          'Tahun Ajaran',
          sanitizePdfText(`${school.tahunAjaran} · ${task.semester}`),
          'Alokasi Waktu',
          sanitizePdfText(task.alokasiWaktu),
        ],
        [
          'Materi Pokok',
          sanitizePdfText(task.topic),
          'Model Belajar',
          sanitizePdfText(task.modelPembelajaran),
        ],
      ],
    });

    y = (doc.lastAutoTable?.finalY ?? y + 25) + 6;
  };

  drawKopAndIdentitas();

  keys.forEach((compId, idx) => {
    const meta = DOC_COMPONENTS.find((c) => c.id === compId);
    const md = task.generatedSections[compId] ?? '';
    const blocks = parseMarkdownBlocks(md);
    const hasWideTable = blocks.some(
      (b) => b.type === 'table' && (b.headers?.length ?? 0) >= 10,
    );
    const wantsLandscape = compId === 'promes' || hasWideTable;
    const targetOrientation: Orientation = wantsLandscape ? 'landscape' : 'portrait';

    if (idx > 0 && targetOrientation !== currentOrientation) {
      addNewPage(targetOrientation);
    } else if (idx === 0 && targetOrientation === 'landscape' && currentOrientation === 'portrait') {
      addNewPage('landscape');
    }

    const contentWidth = dims.width - dims.marginX * 2;
    ensureSpace(16);

    doc.setFillColor(243, 239, 230);
    doc.setDrawColor(210, 202, 188);
    doc.roundedRect(dims.marginX, y, contentWidth, 8.5, 1.5, 1.5, 'FD');
    doc.setFillColor(30, 34, 48);
    doc.rect(dims.marginX, y, 1.6, 8.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 34, 48);
    const sectionTitle =
      sanitizePdfText(meta?.label || compId.toUpperCase()) +
      (wantsLandscape ? ' (Format A4 Lanskap)' : '');
    doc.text(sectionTitle, dims.marginX + 4, y + 5.7);
    y += 12;

    for (const block of blocks) {
      if (block.type === 'hr') {
        ensureSpace(4);
        doc.setDrawColor(214, 208, 196);
        doc.setLineWidth(0.25);
        doc.line(dims.marginX, y, dims.width - dims.marginX, y);
        y += 4;
        continue;
      }

      if (block.type === 'heading' && block.text) {
        const fontSize = block.level === 1 ? 12.5 : block.level === 2 ? 11 : 10;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(fontSize);
        const lines = doc.splitTextToSize(block.text, contentWidth) as string[];
        ensureSpace(lines.length * 5 + 4);
        doc.setTextColor(30, 34, 48);
        doc.text(lines, dims.marginX, y + 3.5);
        y += lines.length * 4.8 + 2.5;
        continue;
      }

      if (block.type === 'paragraph' && block.text) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        const lines = doc.splitTextToSize(block.text, contentWidth) as string[];
        for (const line of lines) {
          ensureSpace(5);
          doc.setTextColor(37, 41, 54);
          doc.text(line, dims.marginX, y + 3.2);
          y += 4.5;
        }
        y += 1.5;
        continue;
      }

      if (block.type === 'blockquote' && block.text) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        const lines = doc.splitTextToSize(block.text, contentWidth - 8) as string[];
        const boxH = lines.length * 4.4 + 4;
        ensureSpace(boxH + 3);
        doc.setFillColor(247, 244, 236);
        doc.setDrawColor(223, 216, 202);
        doc.roundedRect(dims.marginX, y, contentWidth, boxH, 1.2, 1.2, 'FD');
        doc.setTextColor(45, 50, 62);
        doc.text(lines, dims.marginX + 4, y + 4.5);
        y += boxH + 3;
        continue;
      }

      if (block.type === 'list' && block.items) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(37, 41, 54);
        block.items.forEach((item, idxItem) => {
          const prefix = block.ordered ? `${idxItem + 1}. ` : '- ';
          const lines = doc.splitTextToSize(item, contentWidth - 7) as string[];
          lines.forEach((line, lIdx) => {
            ensureSpace(5);
            if (lIdx === 0) {
              doc.text(prefix, dims.marginX + 1.5, y + 3.2);
            }
            doc.text(line, dims.marginX + 7, y + 3.2);
            y += 4.4;
          });
        });
        y += 1.8;
        continue;
      }

      if (block.type === 'table' && block.headers && block.rows) {
        const colCount = block.headers.length;
        const isWide = wantsLandscape || colCount >= 10;
        const fontSize = colCount >= 18 ? 6.5 : colCount >= 10 ? 7.5 : 8.5;
        const padding = colCount >= 18 ? 1.1 : colCount >= 10 ? 1.5 : 2.1;

        ensureSpace(18);
        const pagesBefore = doc.getNumberOfPages();
        autoTable(doc, {
          startY: y,
          margin: {
            left: dims.marginX,
            right: dims.marginX,
            top: dims.marginTop,
            bottom: dims.marginBottom,
          },
          head: [block.headers],
          body: block.rows,
          theme: 'grid',
          showHead: 'everyPage',
          styles: {
            font: 'helvetica',
            fontSize,
            cellPadding: padding,
            textColor: [30, 34, 48],
            lineColor: [170, 164, 152],
            lineWidth: 0.22,
            overflow: 'linebreak',
            valign: 'top',
          },
          headStyles: {
            fillColor: [243, 239, 230],
            textColor: [30, 34, 48],
            fontStyle: 'bold',
            halign: isWide ? 'center' : 'left',
          },
          columnStyles: buildColumnStylesForTable(block.headers, contentWidth, isWide),
        });
        const pagesAfter = doc.getNumberOfPages();
        for (let added = pagesBefore; added < pagesAfter; added++) {
          pageLabels.push(`${school.namaSekolah} · ${task.subject}`);
        }
        y = (doc.lastAutoTable?.finalY ?? y + 20) + 4;
      }

      if (block.type === 'image' && block.src) {
        const pngData = diagramPngMap.get(block.src);
        if (pngData) {
          const imgW = Math.min(92, contentWidth * 0.65);
          const imgH = (imgW * 240) / 420;
          ensureSpace(imgH + 10);
          const imgX = dims.marginX + (contentWidth - imgW) / 2;
          doc.setDrawColor(212, 205, 192);
          doc.setLineWidth(0.25);
          doc.rect(imgX - 1, y - 1, imgW + 2, imgH + 2);
          doc.addImage(pngData, 'PNG', imgX, y, imgW, imgH);
          y += imgH + 3.5;
          if (block.alt) {
            doc.setFont('helvetica', 'italic');
            doc.setFontSize(8);
            doc.setTextColor(92, 85, 75);
            doc.text(block.alt, dims.width / 2, y, { align: 'center', maxWidth: contentWidth });
            y += 4;
          }
        }
      }
    }
  });

  if (!promesOnly && currentOrientation === 'landscape') {
    addNewPage('portrait');
  }

  ensureSpace(42);
  const contentWidth = dims.width - dims.marginX * 2;
  const leftColX = dims.marginX + contentWidth * 0.25;
  const rightColX = dims.marginX + contentWidth * 0.75;

  y += 6;
  doc.setDrawColor(212, 205, 192);
  doc.setLineWidth(0.3);
  doc.line(dims.marginX, y, dims.width - dims.marginX, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 34, 48);

  doc.text('Mengetahui,', leftColX, y, { align: 'center' });
  doc.text(sanitizePdfText(`Kepala ${school.namaSekolah}`), leftColX, y + 4.5, {
    align: 'center',
    maxWidth: contentWidth * 0.45,
  });

  doc.text(sanitizePdfText(`${school.kota}, ${school.tanggalPenetapan}`), rightColX, y, {
    align: 'center',
    maxWidth: contentWidth * 0.45,
  });
  doc.text(
    sanitizePdfText(teacher?.role || 'Guru Mata Pelajaran / Kelas'),
    rightColX,
    y + 4.5,
    { align: 'center', maxWidth: contentWidth * 0.45 },
  );

  const nameY = y + 23;
  doc.setFont('helvetica', 'bold');
  const kepsekName = sanitizePdfText(school.kepalaSekolah || '-');
  const guruName = sanitizePdfText(teacher?.name || 'Guru Pengampu');
  doc.text(kepsekName, leftColX, nameY, { align: 'center' });
  doc.text(guruName, rightColX, nameY, { align: 'center' });

  const kepsekW = doc.getTextWidth(kepsekName);
  const guruW = doc.getTextWidth(guruName);
  doc.setDrawColor(30, 34, 48);
  doc.setLineWidth(0.25);
  doc.line(leftColX - kepsekW / 2, nameY + 0.8, leftColX + kepsekW / 2, nameY + 0.8);
  doc.line(rightColX - guruW / 2, nameY + 0.8, rightColX + guruW / 2, nameY + 0.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(sanitizePdfText(`NIP. ${school.nipKepalaSekolah || '-'}`), leftColX, nameY + 4.5, {
    align: 'center',
  });
  doc.text(sanitizePdfText(`NIP. ${teacher?.nip || '-'}`), rightColX, nameY + 4.5, {
    align: 'center',
  });
  if (teacher?.pangkat || teacher?.golongan) {
    doc.text(
      sanitizePdfText([teacher?.pangkat, teacher?.golongan].filter(Boolean).join(' / ')),
      rightColX,
      nameY + 8.5,
      { align: 'center' },
    );
  }
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function generateAllTasksPdfBlob(
  entries: TaskPdfEntry[],
  school: SchoolIdentity,
  onlyComponents?: DocComponentId[],
): Promise<Blob> {
  const validEntries = entries.filter(({ task }) => {
    const keys = (onlyComponents ?? task.selectedComponents).filter((k) =>
      Boolean(task.generatedSections[k]),
    );
    return keys.length > 0;
  });

  if (validEntries.length === 0) {
    throw new Error('Belum ada dokumen perangkat ajar yang siap diunduh.');
  }

  const first = validEntries[0];
  const firstKeys = (onlyComponents ?? first.task.selectedComponents).filter((k) =>
    Boolean(first.task.generatedSections[k]),
  );
  const firstPromesOnly = firstKeys.length === 1 && firstKeys[0] === 'promes';

  const doc = new jsPDF({
    orientation: firstPromesOnly ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  }) as PdfDocWithAutoTable;

  const [loadedDinas, loadedSekolah] = await Promise.all([
    loadImageAsPngDataUrl(school.logoDinasUrl),
    loadImageAsPngDataUrl(school.logoSekolahUrl || school.customLogoDataUrl),
  ]);
  const dinasPng = loadedDinas ?? drawDefaultDinasPng();
  const sekolahPng = loadedSekolah ?? drawDefaultSekolahPng();

  const diagramSources = new Set<string>();
  for (const { task } of validEntries) {
    const keys = (onlyComponents ?? task.selectedComponents).filter((k) =>
      Boolean(task.generatedSections[k]),
    );
    for (const k of keys) {
      const md = task.generatedSections[k] ?? '';
      for (const m of md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
        if (m[1]) diagramSources.add(m[1].trim());
      }
    }
  }

  const diagramEntries = await Promise.all(
    Array.from(diagramSources).map(async (src) => [src, await loadDiagramPngDataUrl(src)] as const),
  );
  const diagramPngMap = new Map<string, string>();
  for (const [src, png] of diagramEntries) {
    if (png) diagramPngMap.set(src, png);
  }

  const pageLabels: string[] = [`${school.namaSekolah} · ${first.task.subject}`];

  validEntries.forEach((entry, index) => {
    appendTaskPages(
      doc,
      entry,
      school,
      dinasPng,
      sekolahPng,
      diagramPngMap,
      pageLabels,
      onlyComponents,
      index === 0,
    );
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const pSize = doc.internal.pageSize;
    const pW = pSize.getWidth();
    const pH = pSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 114, 102);
    doc.text(
      sanitizePdfText(pageLabels[p - 1] || school.namaSekolah),
      15,
      pH - 7,
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pW - 15, pH - 7, {
      align: 'right',
    });
  }

  return doc.output('blob');
}

export async function generatePdfBlob(
  task: TeacherTask,
  school: SchoolIdentity,
  teacher?: TeacherProfile,
  onlyComponents?: DocComponentId[],
): Promise<Blob> {
  return generateAllTasksPdfBlob([{ task, teacher }], school, onlyComponents);
}

export async function downloadAsPdfDoc(
  task: TeacherTask,
  school: SchoolIdentity,
  teacher?: TeacherProfile,
  onlyComponents?: DocComponentId[],
): Promise<void> {
  const blob = await generatePdfBlob(task, school, teacher, onlyComponents);
  const suffix =
    onlyComponents && onlyComponents.length === 1 ? `-${onlyComponents[0]}` : '';
  const slug = task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  triggerBlobDownload(blob, `${slug}${suffix}.pdf`);
}

export async function downloadAllTasksAsPdf(
  entries: TaskPdfEntry[],
  school: SchoolIdentity,
  filenameSlug = 'semua-modul-ajar',
  onlyComponents?: DocComponentId[],
): Promise<void> {
  const blob = await generateAllTasksPdfBlob(entries, school, onlyComponents);
  const schoolSlug = school.namaSekolah.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  triggerBlobDownload(blob, `${filenameSlug}-${schoolSlug}.pdf`);
}
