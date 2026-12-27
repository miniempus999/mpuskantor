import {
  DOC_COMPONENTS,
  DocComponentId,
  SchoolIdentity,
  TeacherProfile,
  TeacherTask,
} from '../types/school';

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatInline(raw: string): string {
  let out = escapeHtml(raw);
  // Bold **...**
  out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  // Italic *...*
  out = out.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');
  // Inline code `...`
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  return out;
}

/**
 * Clean, deterministic Markdown -> HTML renderer supporting headings,
 * bullet & numbered lists, blockquotes, and multi-column Markdown tables.
 */
export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      html.push('<hr />');
      i++;
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = Math.min(4, hMatch[1].length);
      html.push(`<h${level}>${formatInline(hMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // Markdown table
    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|') && lines[i + 1].includes('-')) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseCells(lines[i]);
      i += 2; // skip header & separator row
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseCells(lines[i]));
        i++;
      }

      html.push('<table><thead><tr>');
      for (const h of headers) {
        html.push(`<th>${formatInline(h)}</th>`);
      }
      html.push('</tr></thead><tbody>');
      for (const r of rows) {
        html.push('<tr>');
        for (let c = 0; c < headers.length; c++) {
          html.push(`<td>${formatInline(r[c] ?? '')}</td>`);
        }
        html.push('</tr>');
      }
      html.push('</tbody></table>');
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      html.push(`<blockquote>${quoteLines.map(formatInline).join('<br />')}</blockquote>`);
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      html.push('<ul>');
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const item = lines[i].trim().replace(/^[-*+]\s+/, '');
        html.push(`<li>${formatInline(item)}</li>`);
        i++;
      }
      html.push('</ul>');
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      html.push('<ol>');
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const item = lines[i].trim().replace(/^\d+\.\s+/, '');
        html.push(`<li>${formatInline(item)}</li>`);
        i++;
      }
      html.push('</ol>');
      continue;
    }

    // Standalone Markdown image: ![caption](src)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const alt = imgMatch[1].trim();
      const src = imgMatch[2].trim();
      const safeSrc =
        /^(https?:\/\/|\/)/i.test(src) ||
        /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[a-zA-Z0-9+/=]+$/i.test(src);
      if (safeSrc) {
        html.push(
          `<figure style="margin:8px 0 10px; text-align:center;">` +
            `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="max-width:360px; max-height:210px; width:auto; height:auto; border:1px solid #d4cdc0; border-radius:6px; background:#ffffff; padding:4px; display:inline-block;" />` +
            (alt ? `<figcaption style="font-size:9pt; color:#5c554b; margin-top:3px;">${escapeHtml(alt)}</figcaption>` : '') +
            `</figure>`,
        );
      }
      i++;
      continue;
    }

    // Paragraph
    const paraLines: string[] = [trimmed];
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
      paraLines.push(lines[i].trim());
      i++;
    }
    html.push(`<p>${paraLines.map(formatInline).join(' ')}</p>`);
  }

  return html.join('\n');
}

export interface TaskWordEntry {
  task: TeacherTask;
  teacher?: TeacherProfile;
}

function buildTaskOrientationChunks(
  task: TeacherTask,
  school: SchoolIdentity,
  teacher: TeacherProfile | undefined,
  onlyComponents: DocComponentId[] | undefined,
): { orientation: 'portrait' | 'landscape'; html: string }[] {
  const keys = (onlyComponents ?? task.selectedComponents).filter((k) =>
    Boolean(task.generatedSections[k]),
  );
  if (keys.length === 0) return [];

  const promesOnly = keys.length === 1 && keys[0] === 'promes';

  const isSafeImg = (src?: string) =>
    Boolean(
      src &&
        (/^(https?:\/\/|\/)/i.test(src) ||
          /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(src)),
    );

  const dinasLogoHtml =
    school.logoDinasUrl && isSafeImg(school.logoDinasUrl)
      ? `<img src="${escapeHtml(school.logoDinasUrl)}" width="64" height="64" style="object-fit:contain;" />`
      : '';
  const sekolahLogoSrc = school.logoSekolahUrl || school.customLogoDataUrl;
  const sekolahLogoHtml =
    sekolahLogoSrc && isSafeImg(sekolahLogoSrc)
      ? `<img src="${escapeHtml(sekolahLogoSrc)}" width="64" height="64" style="object-fit:contain;" />`
      : '';

  const kopAndIdentitasHtml = `
  <table style="border:none; border-bottom:3px solid #111827; margin-bottom:4px;">
    <tr>
      <td style="border:none; width:72px; text-align:center; vertical-align:middle;">${dinasLogoHtml}</td>
      <td style="border:none; text-align:center;">
        <div style="font-size:10.5pt; font-weight:bold;">${escapeHtml(school.kopBaris1)}</div>
        <div style="font-size:11.5pt; font-weight:bold;">${escapeHtml(school.kopBaris2)}</div>
        <div style="font-size:14.5pt; font-weight:bold; margin-top:2px;">${escapeHtml(school.namaSekolah)}</div>
        <div style="font-size:9pt;">${escapeHtml(school.alamat)} ${school.npsn ? `· NPSN: ${escapeHtml(school.npsn)}` : ''}</div>
        <div style="font-size:9pt;">${escapeHtml(school.kontak)}</div>
      </td>
      <td style="border:none; width:72px; text-align:center; vertical-align:middle;">${sekolahLogoHtml}</td>
    </tr>
  </table>
  <hr style="border:none; border-top:1px solid #111827; margin:2px 0 12px;" />

  <h2 style="text-align:center; text-transform:uppercase; margin-bottom:8px;">PERANGKAT AJAR KURIKULUM MERDEKA</h2>
  <table>
    <tr>
      <td style="background:#f3f4f6; font-weight:bold; width:21%;">Satuan Pendidikan</td>
      <td style="width:29%;">${escapeHtml(school.namaSekolah)}</td>
      <td style="background:#f3f4f6; font-weight:bold; width:21%;">Mata Pelajaran</td>
      <td style="width:29%;">${escapeHtml(task.subject)}</td>
    </tr>
    <tr>
      <td style="background:#f3f4f6; font-weight:bold;">Guru Pengampu</td>
      <td>${escapeHtml(teacher?.name || '-')} ${teacher?.nip ? `(NIP. ${escapeHtml(teacher.nip)})` : ''}${teacher?.pangkat || teacher?.golongan ? ` · ${escapeHtml([teacher?.pangkat, teacher?.golongan].filter(Boolean).join(' / '))}` : ''}</td>
      <td style="background:#f3f4f6; font-weight:bold;">Fase / Kelas</td>
      <td>${escapeHtml(task.phase)} / ${escapeHtml(task.gradeLevel)}</td>
    </tr>
    <tr>
      <td style="background:#f3f4f6; font-weight:bold;">Tahun Ajaran</td>
      <td>${escapeHtml(school.tahunAjaran)} · ${escapeHtml(task.semester)}</td>
      <td style="background:#f3f4f6; font-weight:bold;">Alokasi Waktu</td>
      <td>${escapeHtml(task.alokasiWaktu)}</td>
    </tr>
    <tr>
      <td style="background:#f3f4f6; font-weight:bold;">Materi Pokok</td>
      <td>${escapeHtml(task.topic)}</td>
      <td style="background:#f3f4f6; font-weight:bold;">Model Belajar</td>
      <td>${escapeHtml(task.modelPembelajaran)}</td>
    </tr>
  </table>`;

  const signatureHtml = `
  <table style="border:none; margin-top:28px; page-break-inside:avoid;">
    <tr>
      <td style="border:none; width:50%; text-align:center;">
        Mengetahui,<br/>Kepala ${escapeHtml(school.namaSekolah)}
        <br/><br/><br/><br/>
        <strong><u>${escapeHtml(school.kepalaSekolah)}</u></strong><br/>
        NIP. ${escapeHtml(school.nipKepalaSekolah)}
      </td>
      <td style="border:none; width:50%; text-align:center;">
        ${escapeHtml(school.kota)}, ${escapeHtml(school.tanggalPenetapan)}<br/>
        Guru Mata Pelajaran / Kelas
        <br/><br/><br/><br/>
        <strong><u>${escapeHtml(teacher?.name || 'Guru Pengampu')}</u></strong><br/>
        ${teacher?.pangkat || teacher?.golongan ? `${escapeHtml([teacher?.pangkat, teacher?.golongan].filter(Boolean).join(' / '))}<br/>` : ''}NIP. ${escapeHtml(teacher?.nip || '-')}
      </td>
    </tr>
  </table>`;

  const renderSectionHtml = (id: DocComponentId, isLandscape: boolean) => {
    const meta = DOC_COMPONENTS.find((c) => c.id === id);
    const md = task.generatedSections[id] ?? '';
    const innerHtml = isLandscape
      ? markdownToHtml(md).replaceAll('<table>', '<table class="promes-table">')
      : markdownToHtml(md);

    return `
      <div style="margin-top: 14px;">
        <h2 style="background:#f3efe6; padding:6px 10px; border-left:4px solid #1e2230; font-size:12.5pt;">
          ${escapeHtml(meta?.label || id.toUpperCase())}${isLandscape ? ' (Format A4 Lanskap)' : ''}
        </h2>
        ${innerHtml}
      </div>
    `;
  };

  if (promesOnly) {
    return [
      {
        orientation: 'landscape',
        html: `${kopAndIdentitasHtml}${renderSectionHtml('promes', true)}${signatureHtml}`,
      },
    ];
  }

  const chunks: { orientation: 'portrait' | 'landscape'; html: string }[] = [];
  let currentOrient: 'portrait' | 'landscape' = 'portrait';
  let currentHtml = kopAndIdentitasHtml;

  for (const id of keys) {
    const wantsLandscape = id === 'promes';
    const targetOrient = wantsLandscape ? 'landscape' : 'portrait';
    if (targetOrient !== currentOrient) {
      chunks.push({ orientation: currentOrient, html: currentHtml });
      currentOrient = targetOrient;
      currentHtml = '';
    }
    currentHtml += renderSectionHtml(id, wantsLandscape);
  }

  if (currentOrient === 'landscape') {
    chunks.push({ orientation: currentOrient, html: currentHtml });
    chunks.push({ orientation: 'portrait', html: signatureHtml });
  } else {
    currentHtml += signatureHtml;
    chunks.push({ orientation: currentOrient, html: currentHtml });
  }

  return chunks;
}

function wrapWordDocument(title: string, bodyHtml: string): Blob {
  const docHtml = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<!--[if gte mso 9]>
<xml>
  <w:WordDocument>
    <w:View>Print</w:View>
    <w:Zoom>100</w:Zoom>
    <w:DoNotOptimizeForBrowser/>
  </w:WordDocument>
</xml>
<![endif]-->
<style>
  @page {
    size: 210mm 297mm;
    margin: 15mm 15mm 15mm 17mm;
    mso-header-margin: 10mm;
    mso-footer-margin: 10mm;
  }
  @page SectionPortrait {
    size: 210mm 297mm;
    margin: 15mm 15mm 15mm 17mm;
    mso-page-orientation: portrait;
  }
  @page SectionLandscape {
    size: 297mm 210mm;
    margin: 12mm 13mm 12mm 13mm;
    mso-page-orientation: landscape;
  }
  div.SectionPortrait { page: SectionPortrait; }
  div.SectionLandscape { page: SectionLandscape; }
  body { font-family: Calibri, Arial, sans-serif; font-size: 10.5pt; color: #111827; line-height: 1.45; margin: 0; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; table-layout: auto; }
  th, td { border: 1px solid #4b5563; padding: 5px 7px; vertical-align: top; text-align: left; font-size: 10pt; word-wrap: break-word; overflow-wrap: break-word; }
  th { background-color: #f3f4f6; font-weight: bold; }
  tr { page-break-inside: avoid; }
  table.promes-table { table-layout: fixed; width: 100%; font-size: 7.5pt; }
  table.promes-table th, table.promes-table td { padding: 3px 2px; font-size: 7.5pt; text-align: center; }
  table.promes-table th:nth-child(1), table.promes-table td:nth-child(1) { width: 4%; }
  table.promes-table th:nth-child(2), table.promes-table td:nth-child(2) { width: 23%; text-align: left; }
  table.promes-table th:nth-child(3), table.promes-table td:nth-child(3) { width: 4.5%; }
  h1 { font-size: 14pt; margin: 12px 0 6px; }
  h2 { font-size: 12.5pt; margin: 12px 0 6px; }
  h3 { font-size: 11pt; margin: 9px 0 4px; }
  p { margin: 4px 0 6px; }
  ul, ol { margin: 4px 0 9px 20px; }
</style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;

  return new Blob(['\ufeff', docHtml], { type: 'application/msword' });
}

export function generateAllTasksWordBlob(
  entries: TaskWordEntry[],
  school: SchoolIdentity,
  onlyComponents?: DocComponentId[],
): Blob {
  const allChunks: { orientation: 'portrait' | 'landscape'; html: string }[] = [];
  for (const { task, teacher } of entries) {
    const chunks = buildTaskOrientationChunks(task, school, teacher, onlyComponents);
    allChunks.push(...chunks);
  }

  const bodyHtml = allChunks
    .map((chunk, i) => {
      const cls = chunk.orientation === 'landscape' ? 'SectionLandscape' : 'SectionPortrait';
      const sep =
        i === 0
          ? ''
          : '<br clear="all" style="page-break-before:always; mso-break-type:section-break;" />';
      return `${sep}<div class="${cls}">${chunk.html}</div>`;
    })
    .join('\n');

  return wrapWordDocument(`Kumpulan Perangkat Ajar - ${school.namaSekolah}`, bodyHtml);
}

/**
 * Generates an official Word-compatible .doc Blob with A4 page dimensions,
 * Portrait pages for general sections, automatic A4 Landscape sections for Promes
 * and wide tables, synced Kop Surat, Identitas Table, and signature block.
 */
export function generateWordDocBlob(
  task: TeacherTask,
  school: SchoolIdentity,
  teacher?: TeacherProfile,
  onlyComponents?: DocComponentId[],
): Blob {
  const chunks = buildTaskOrientationChunks(task, school, teacher, onlyComponents);
  const bodyHtml = chunks
    .map((chunk, i) => {
      const cls = chunk.orientation === 'landscape' ? 'SectionLandscape' : 'SectionPortrait';
      const sep =
        i === 0
          ? ''
          : '<br clear="all" style="page-break-before:always; mso-break-type:section-break;" />';
      return `${sep}<div class="${cls}">${chunk.html}</div>`;
    })
    .join('\n');

  return wrapWordDocument(task.title, bodyHtml);
}

export function downloadAsWordDoc(
  task: TeacherTask,
  school: SchoolIdentity,
  teacher?: TeacherProfile,
  onlyComponents?: DocComponentId[],
) {
  const blob = generateWordDocBlob(task, school, teacher, onlyComponents);
  const url = URL.createObjectURL(blob);
  const suffix =
    onlyComponents && onlyComponents.length === 1 ? `-${onlyComponents[0]}` : '';
  const a = document.createElement('a');
  a.href = url;
  a.download = `${task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${suffix}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadAllTasksAsWordDoc(
  entries: TaskWordEntry[],
  school: SchoolIdentity,
  filenameSlug = 'semua-modul-ajar',
  onlyComponents?: DocComponentId[],
) {
  const valid = entries.filter(({ task }) =>
    (onlyComponents ?? task.selectedComponents).some((k) => Boolean(task.generatedSections[k])),
  );
  if (valid.length === 0) return;

  const blob = generateAllTasksWordBlob(valid, school, onlyComponents);
  const url = URL.createObjectURL(blob);
  const schoolSlug = school.namaSekolah.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenameSlug}-${schoolSlug}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
