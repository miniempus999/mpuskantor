import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import {
  ExamDifficulty,
  ExamQuestionItem,
  ExamQuestionType,
} from '../types/school';

export interface ImportDefaults {
  subject?: string;
  phase?: string;
  gradeLevel?: string;
  topic?: string;
}

function isSafeImportedImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return (
    trimmed.length <= 110_000 &&
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)
  );
}

function slugifySubject(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'semua-mapel'
  );
}

function normalizeDifficulty(raw?: string): ExamDifficulty | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (/mudah|lots|c1|c2/.test(s)) return 'mudah';
  if (/sedang|mots|c3/.test(s)) return 'sedang';
  if (/sulit|hots|sukar|c4|c5|c6/.test(s)) return 'sulit';
  if (/campur/.test(s)) return 'campuran';
  return undefined;
}

function normalizeQuestionType(raw?: string, hasOptions?: boolean): ExamQuestionType {
  const s = (raw || '').trim().toLowerCase();
  if (/isian|singkat/.test(s)) return 'isian';
  if (/uraian|esai|essay/.test(s)) return 'uraian';
  if (/pg|pilihan\s*ganda|ganda/.test(s)) return 'pg';
  return hasOptions ? 'pg' : 'uraian';
}

function cleanOptionPrefix(opt: string, letter: string): string {
  const trimmed = opt.trim();
  if (!trimmed) return '';
  if (/^[A-E][.)]\s*/i.test(trimmed)) {
    return `${letter}. ${trimmed.replace(/^[A-E][.)]\s*/i, '').trim()}`;
  }
  return `${letter}. ${trimmed}`;
}

function findCellValue(row: Record<string, unknown>, aliases: string[]): string {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const target = alias.toLowerCase();
    for (const [k, v] of entries) {
      if (k.trim().toLowerCase() === target && v !== undefined && v !== null) {
        const s = String(v).trim();
        if (s) return s;
      }
    }
  }
  for (const alias of aliases) {
    const target = alias.toLowerCase();
    for (const [k, v] of entries) {
      if (k.trim().toLowerCase().includes(target) && v !== undefined && v !== null) {
        const s = String(v).trim();
        if (s) return s;
      }
    }
  }
  return '';
}

export function downloadExcelTemplate(): void {
  const rows = [
    {
      'Jenis (PG/Uraian/Isian)': 'PG',
      'Mata Pelajaran': 'Matematika',
      Kelas: 'Kelas 4 SD',
      Fase: 'Fase B',
      Materi: 'Pecahan Senilai',
      'Tingkat Kesulitan': 'Sedang',
      'Level Kognitif': 'C3',
      Soal: 'Pecahan yang senilai dengan 2/4 adalah ...',
      'Opsi A': '1/2',
      'Opsi B': '1/3',
      'Opsi C': '2/3',
      'Opsi D': '3/4',
      'Opsi E': '',
      'Kunci Jawaban': 'A. 1/2',
      Pembahasan: 'Pembilang dan penyebut 2/4 sama-sama dibagi 2 menghasilkan 1/2.',
    },
    {
      'Jenis (PG/Uraian/Isian)': 'Uraian',
      'Mata Pelajaran': 'Matematika',
      Kelas: 'Kelas 4 SD',
      Fase: 'Fase B',
      Materi: 'Pecahan Senilai',
      'Tingkat Kesulitan': 'Sulit',
      'Level Kognitif': 'C4',
      Soal: 'Siti memotong sebuah kue menjadi 8 bagian sama besar dan memakan 4 potong. Tuliskan dua bentuk pecahan yang senilai dengan bagian kue yang dimakan Siti!',
      'Opsi A': '',
      'Opsi B': '',
      'Opsi C': '',
      'Opsi D': '',
      'Opsi E': '',
      'Kunci Jawaban': '4/8, 2/4, atau 1/2',
      Pembahasan: '4 potong dari 8 bagian = 4/8, yang dapat disederhanakan menjadi 2/4 dan 1/2.',
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 22 },
    { wch: 18 },
    { wch: 14 },
    { wch: 10 },
    { wch: 22 },
    { wch: 16 },
    { wch: 14 },
    { wch: 48 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 16 },
    { wch: 24 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Template Bank Soal');
  XLSX.writeFile(wb, 'template-bank-soal.xlsx');
}

export function exportQuestionsToExcel(
  questions: ExamQuestionItem[],
  targetSubject: string | 'all',
): void {
  const rows = questions.map((q, idx) => {
    const opts = q.options || [];
    const stripOpt = (o?: string) => (o ? o.replace(/^[A-E][.)]\s*/i, '').trim() : '');
    return {
      No: idx + 1,
      'Jenis (PG/Uraian/Isian)':
        q.type === 'pg' ? 'PG' : q.type === 'isian' ? 'Isian' : 'Uraian',
      'Mata Pelajaran': q.subject || 'Umum',
      Kelas: q.gradeLevel || '',
      Fase: q.phase || '',
      Materi: q.topic || '',
      'Tingkat Kesulitan': q.difficulty || '',
      'Level Kognitif': q.cognitiveLevel || 'C3',
      Soal: q.question,
      'Opsi A': stripOpt(opts[0]),
      'Opsi B': stripOpt(opts[1]),
      'Opsi C': stripOpt(opts[2]),
      'Opsi D': stripOpt(opts[3]),
      'Opsi E': stripOpt(opts[4]),
      'Kunci Jawaban': q.answerKey || '',
      Pembahasan: q.explanation || '',
    };
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 20 },
    { wch: 18 },
    { wch: 14 },
    { wch: 10 },
    { wch: 24 },
    { wch: 16 },
    { wch: 14 },
    { wch: 52 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 18 },
    { wch: 28 },
    { wch: 40 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Bank Soal');
  const slug = slugifySubject(targetSubject === 'all' ? 'semua-mapel' : targetSubject);
  XLSX.writeFile(wb, `bank-soal-${slug}.xlsx`);
}

export function exportQuestionsToJson(
  questions: ExamQuestionItem[],
  targetSubject: string | 'all',
): void {
  const payload = {
    format: 'ruang-guru-bank-soal-v1',
    exportedAt: new Date().toISOString(),
    subject: targetSubject === 'all' ? 'Semua Mata Pelajaran' : targetSubject,
    count: questions.length,
    questions,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const slug = slugifySubject(targetSubject === 'all' ? 'semua-mapel' : targetSubject);
  a.download = `bank-soal-${slug}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Parses plain text (from Word .docx, .txt, or copy-paste) into ExamQuestionItem[].
 * Supports numbered questions (1. / 1)), options (A.-E. / a)-e.), inline Kunci/Jawaban/Pembahasan,
 * as well as trailing Kunci Jawaban lists.
 */
export function parsePlainTextQuestions(
  rawText: string,
  defaults: ImportDefaults = {},
): ExamQuestionItem[] {
  const subject = (defaults.subject || '').trim() || 'Umum';
  const phase = (defaults.phase || '').trim() || 'Fase B';
  const gradeLevel = (defaults.gradeLevel || '').trim() || 'Umum';
  const topic = (defaults.topic || '').trim() || subject;

  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\t+/g, ' ')
    // Split inline options like "A. satu   B. dua   C. tiga" onto separate lines
    .replace(/\s+(?=[B-E][.)]\s+\S)/g, '\n');

  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);

  // Extract trailing Kunci Jawaban section if present
  const trailingAnswerMap = new Map<number, string>();
  let inTrailingKeys = false;
  const bodyLines: string[] = [];

  for (const line of lines) {
    if (/^(?:#{1,4}\s*)?(?:kunci\s*jawaban|pedoman\s*jawaban)\s*:?\s*$/i.test(line)) {
      inTrailingKeys = true;
      continue;
    }
    if (inTrailingKeys) {
      const m = line.match(/^(?:No\.?\s*)?(\d+)[.)]\s*(.+)$/i);
      if (m) {
        trailingAnswerMap.set(Number(m[1]), m[2].trim());
      }
      continue;
    }
    bodyLines.push(line);
  }

  interface DraftQ {
    no: number;
    question: string;
    options: string[];
    answerKey: string;
    explanation: string;
    explicitType?: ExamQuestionType;
  }

  const drafts: DraftQ[] = [];
  let cur: DraftQ | null = null;
  let sectionHint: ExamQuestionType | undefined;

  const flush = () => {
    if (!cur) return;
    if (cur.question.trim()) {
      drafts.push(cur);
    }
    cur = null;
  };

  for (const line of bodyLines) {
    if (/^(?:#{1,4}\s*|\*\*)?(?:bagian\s*[a-c]\s*[:.-]?\s*)?(?:pilihan\s*ganda|soal\s*pg)\b/i.test(line)) {
      flush();
      sectionHint = 'pg';
      continue;
    }
    if (/^(?:#{1,4}\s*|\*\*)?(?:bagian\s*[a-c]\s*[:.-]?\s*)?(?:isian\s*singkat|isian)\b/i.test(line)) {
      flush();
      sectionHint = 'isian';
      continue;
    }
    if (/^(?:#{1,4}\s*|\*\*)?(?:bagian\s*[a-c]\s*[:.-]?\s*)?(?:uraian|esai|essay)\b/i.test(line)) {
      flush();
      sectionHint = 'uraian';
      continue;
    }

    const qStart = line.match(/^(?:No\.?\s*)?(\d+)[.)]\s+(.+)$/i);
    if (qStart) {
      flush();
      cur = {
        no: Number(qStart[1]),
        question: qStart[2].trim(),
        options: [],
        answerKey: '',
        explanation: '',
        explicitType: sectionHint,
      };
      continue;
    }

    if (!cur) continue;

    const keyMatch = line.match(/^(?:kunci\s*(?:jawaban)?|jawaban)\s*[:=-]\s*(.+)$/i);
    if (keyMatch) {
      cur.answerKey = keyMatch[1].trim();
      continue;
    }

    const expMatch = line.match(/^(?:pembahasan|penjelasan)\s*[:=-]\s*(.+)$/i);
    if (expMatch) {
      cur.explanation = expMatch[1].trim();
      continue;
    }

    const optMatch = line.match(/^([A-Ea-e])[.)]\s+(.+)$/);
    if (optMatch) {
      const letter = optMatch[1].toUpperCase();
      cur.options.push(`${letter}. ${optMatch[2].trim()}`);
      continue;
    }

    if (cur.options.length === 0) {
      cur.question = `${cur.question} ${line}`.trim();
    } else {
      // Continuation of last option
      const lastIdx = cur.options.length - 1;
      cur.options[lastIdx] = `${cur.options[lastIdx]} ${line}`.trim();
    }
  }
  flush();

  return drafts.map((d, idx) => {
    const qType: ExamQuestionType =
      d.options.length >= 2
        ? 'pg'
        : d.explicitType === 'isian'
          ? 'isian'
          : 'uraian';
    const resolvedKey = d.answerKey || trailingAnswerMap.get(d.no) || '-';
    return {
      id: `q-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      type: qType,
      subject: subject.slice(0, 100),
      phase: phase.slice(0, 30),
      gradeLevel: gradeLevel.slice(0, 60),
      topic: topic.slice(0, 200),
      cognitiveLevel: qType === 'pg' ? 'C3' : 'C4',
      question: d.question.slice(0, 4000),
      options: qType === 'pg' ? d.options.slice(0, 5) : [],
      answerKey: resolvedKey.slice(0, 2000),
      explanation: d.explanation ? d.explanation.slice(0, 2000) : undefined,
      sourceTitle: `Impor · ${subject}`,
      isAiGenerated: false,
    };
  });
}

function parseSpreadsheetRows(
  rows: Record<string, unknown>[],
  defaults: ImportDefaults,
): ExamQuestionItem[] {
  const defaultSubject = (defaults.subject || '').trim() || 'Umum';
  const defaultPhase = (defaults.phase || '').trim() || 'Fase B';
  const defaultGrade = (defaults.gradeLevel || '').trim() || 'Umum';

  const items: ExamQuestionItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const questionText = findCellValue(row, [
      'soal',
      'pertanyaan',
      'butir soal',
      'teks soal',
      'question',
    ]);
    if (!questionText) continue;

    const optA = findCellValue(row, ['opsi a', 'pilihan a', 'a']);
    const optB = findCellValue(row, ['opsi b', 'pilihan b', 'b']);
    const optC = findCellValue(row, ['opsi c', 'pilihan c', 'c']);
    const optD = findCellValue(row, ['opsi d', 'pilihan d', 'd']);
    const optE = findCellValue(row, ['opsi e', 'pilihan e', 'e']);
    const options = [
      cleanOptionPrefix(optA, 'A'),
      cleanOptionPrefix(optB, 'B'),
      cleanOptionPrefix(optC, 'C'),
      cleanOptionPrefix(optD, 'D'),
      cleanOptionPrefix(optE, 'E'),
    ].filter(Boolean);

    const rawType = findCellValue(row, ['jenis', 'tipe', 'bentuk', 'type']);
    const qType = normalizeQuestionType(rawType, options.length >= 2);
    const subj = (
      defaults.subject?.trim() ||
      findCellValue(row, ['mata pelajaran', 'mapel', 'subject']) ||
      defaultSubject
    ).slice(0, 100);
    const grade = (
      findCellValue(row, ['kelas', 'tingkat', 'grade']) ||
      defaults.gradeLevel?.trim() ||
      defaultGrade
    ).slice(0, 60);
    const phase = (
      findCellValue(row, ['fase', 'phase']) ||
      defaults.phase?.trim() ||
      defaultPhase
    ).slice(0, 30);
    const topic = (
      findCellValue(row, ['materi', 'topik', 'bab', 'topic']) ||
      defaults.topic?.trim() ||
      subj
    ).slice(0, 200);
    const answerKey = (
      findCellValue(row, ['kunci jawaban', 'kunci', 'jawaban', 'answerkey', 'answer']) || '-'
    ).slice(0, 2000);
    const explanation = findCellValue(row, ['pembahasan', 'penjelasan', 'explanation']);
    const cognitiveLevel =
      findCellValue(row, ['level kognitif', 'kognitif', 'level', 'taksonomi']) ||
      (qType === 'pg' ? 'C3' : 'C4');
    const difficulty = normalizeDifficulty(
      findCellValue(row, ['tingkat kesulitan', 'kesulitan', 'difficulty']),
    );

    items.push({
      id: `q-imp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      type: qType,
      subject: subj,
      phase,
      gradeLevel: grade,
      topic,
      difficulty,
      cognitiveLevel: cognitiveLevel.slice(0, 12),
      question: questionText.slice(0, 4000),
      options: qType === 'pg' ? options : [],
      answerKey,
      explanation: explanation ? explanation.slice(0, 2000) : undefined,
      sourceTitle: `Impor · ${subj}`,
      isAiGenerated: false,
    });
  }
  return items;
}

export async function parseImportedBankFile(
  file: File,
  defaults: ImportDefaults = {},
): Promise<ExamQuestionItem[]> {
  const lower = file.name.toLowerCase();

  // 1. Excel / CSV (.xlsx, .xls, .csv)
  if (/\.(xlsx|xls|csv)$/i.test(lower)) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('File Excel tidak memiliki sheet yang terbaca.');
    }
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    const items = parseSpreadsheetRows(rows, defaults);
    if (items.length === 0) {
      throw new Error(
        'Tidak ada baris soal yang terbaca dari Excel/CSV. Pastikan ada kolom "Soal" (dan gunakan Template Excel agar rapi).',
      );
    }
    return items;
  }

  // 2. Word .docx
  if (/\.docx$/i.test(lower)) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    const items = parsePlainTextQuestions(result.value || '', defaults);
    if (items.length === 0) {
      throw new Error(
        'Belum ditemukan soal bernomor (mis. "1. ... A. ... B. ...") di file Word (.docx) ini.',
      );
    }
    return items;
  }

  // 3. Legacy HTML-based .doc (like files exported by Word export) or .txt
  if (/\.(doc|txt)$/i.test(lower)) {
    const text = await file.text();
    const stripped = /<html|<body|<p\b/i.test(text)
      ? new DOMParser().parseFromString(text, 'text/html').body.textContent || text
      : text;
    const items = parsePlainTextQuestions(stripped, defaults);
    if (items.length === 0) {
      throw new Error(
        'Belum ditemukan soal bernomor (mis. "1. ... A. ... B. ...") di file ini.',
      );
    }
    return items;
  }

  // 4. Backup JSON (.json)
  if (/\.json$/i.test(lower)) {
    const raw = await file.text();
    const parsed = JSON.parse(raw) as
      | ExamQuestionItem[]
      | { subject?: string; questions?: Partial<ExamQuestionItem>[] };

    const rawArray = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.questions)
        ? parsed.questions
        : null;
    if (!rawArray || rawArray.length === 0) {
      throw new Error('File JSON tidak berisi daftar soal yang valid.');
    }

    const fileDefaultSubject =
      !Array.isArray(parsed) && typeof parsed?.subject === 'string' && parsed.subject.trim()
        ? parsed.subject.trim()
        : '';
    const fallbackSubj = defaults.subject?.trim() || fileDefaultSubject || 'Umum';

    const items: ExamQuestionItem[] = [];
    for (let i = 0; i < rawArray.length; i++) {
      const item = rawArray[i] as Partial<ExamQuestionItem>;
      if (!item || typeof item.question !== 'string' || !item.question.trim()) continue;
      const subj = (
        defaults.subject?.trim() ||
        (typeof item.subject === 'string' && item.subject.trim() ? item.subject.trim() : fallbackSubj)
      ).slice(0, 100);
      const qType: ExamQuestionType =
        item.type === 'uraian' ? 'uraian' : item.type === 'isian' ? 'isian' : 'pg';
      const cleanOpts =
        qType === 'pg' && Array.isArray(item.options)
          ? item.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 5)
          : [];
      const safeImg = isSafeImportedImageUrl(item.imageDataUrl) ? item.imageDataUrl : undefined;

      items.push({
        id: `q-imp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        type: qType,
        subject: subj,
        phase: typeof item.phase === 'string' && item.phase.trim() ? item.phase.trim().slice(0, 30) : defaults.phase || 'Fase B',
        gradeLevel:
          typeof item.gradeLevel === 'string' && item.gradeLevel.trim()
            ? item.gradeLevel.trim().slice(0, 60)
            : defaults.gradeLevel || 'Umum',
        topic:
          typeof item.topic === 'string' && item.topic.trim()
            ? item.topic.trim().slice(0, 200)
            : subj,
        difficulty: normalizeDifficulty(item.difficulty),
        cognitiveLevel:
          typeof item.cognitiveLevel === 'string' && item.cognitiveLevel.trim()
            ? item.cognitiveLevel.trim().slice(0, 12)
            : 'C3',
        indicator:
          typeof item.indicator === 'string' && item.indicator.trim()
            ? item.indicator.trim().slice(0, 220)
            : undefined,
        question: item.question.trim().slice(0, 4000),
        options: cleanOpts,
        answerKey:
          typeof item.answerKey === 'string' && item.answerKey.trim()
            ? item.answerKey.trim().slice(0, 2000)
            : '-',
        explanation:
          typeof item.explanation === 'string' && item.explanation.trim()
            ? item.explanation.trim().slice(0, 2000)
            : undefined,
        imageDataUrl: safeImg,
        imageCaption:
          safeImg && typeof item.imageCaption === 'string' && item.imageCaption.trim()
            ? item.imageCaption.trim().slice(0, 160)
            : undefined,
        sourceTitle: `Impor · ${subj}`,
        isAiGenerated: Boolean(item.isAiGenerated),
      });
    }
    return items;
  }

  throw new Error('Format file belum didukung. Gunakan Excel (.xlsx / .csv), Word (.docx), Teks (.txt), atau JSON.');
}
