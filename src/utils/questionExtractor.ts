import {
  ExamPackage,
  ExamQuestionItem,
  SchoolIdentity,
  TeacherProfile,
  TeacherTask,
} from '../types/school';
import { downloadAsWordDoc } from './markdownDoc';
import { downloadAsPdfDoc } from './pdfDoc';

function cleanMd(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function normalizeQuestionFingerprint(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 90);
}

/**
 * Deterministically parses Asesmen / LKPD Markdown sections into structured ExamQuestionItems
 * without consuming any Gemini API quota.
 */
export function extractQuestionsFromTask(task: TeacherTask): ExamQuestionItem[] {
  const md = task.generatedSections.asesmen || '';
  if (!md.trim()) return [];

  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const results: ExamQuestionItem[] = [];

  // 1. Parse Kisi-kisi table rows for cognitive level & indicator hints (indexed by question number if possible)
  const blueprintHints = new Map<number, { level?: string; indicator?: string }>();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || trimmed.includes('---')) continue;
    const cols = trimmed
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => cleanMd(c));
    if (cols.length >= 4) {
      const lastCol = cols[cols.length - 1];
      const numMatches = lastCol.match(/\d+/g);
      const levelCol = cols.find((c) => /\bC[1-6]\b/i.test(c)) || '';
      const indicatorCol =
        cols.find((c) => c.length > 15 && !/\bC[1-6]\b/i.test(c) && !/pilihan|uraian|isian/i.test(c)) || '';
      if (numMatches) {
        for (const nStr of numMatches) {
          const n = Number(nStr);
          if (Number.isFinite(n)) {
            blueprintHints.set(n, {
              level: levelCol || undefined,
              indicator: indicatorCol || undefined,
            });
          }
        }
      }
    }
  }

  // 2. Parse Answer Keys section (looking for lines under "Kunci Jawaban" / "Pembahasan")
  const pgAnswerMap = new Map<number, { key: string; exp?: string }>();
  const uraianAnswerNotes: string[] = [];
  let inKeySection = false;
  for (const rawLine of lines) {
    const t = rawLine.trim();
    if (/^#{1,4}\s*.*(kunci jawaban|pedoman penskoran|pembahasan)/i.test(t)) {
      inKeySection = true;
      continue;
    }
    if (inKeySection && /^#{1,3}\s+/.test(t) && !/kunci|pedoman|uraian|bagian/i.test(t)) {
      inKeySection = false;
    }
    if (!inKeySection) continue;

    const numMatch = t.match(/^(?:[-*]\s*)?(?:No\.?\s*)?(\d+)[.)]\s*(.+)$/i);
    if (numMatch) {
      const qNo = Number(numMatch[1]);
      const rest = cleanMd(numMatch[2]);
      const optMatch = rest.match(/^([A-E])\b(?:\s*[-:.)]|\s+\()/i) || rest.match(/^([A-E])$/i);
      if (optMatch) {
        pgAnswerMap.set(qNo, { key: rest });
      } else {
        uraianAnswerNotes.push(`${qNo}. ${rest}`);
      }
    } else if (/pedoman|uraian|esai|rubrik/i.test(t)) {
      uraianAnswerNotes.push(cleanMd(t.replace(/^[-*]\s*/, '')));
    }
  }

  // 3. Walk through lines tracking active section mode (pg / isian / uraian)
  let sectionMode: 'none' | 'pg' | 'isian' | 'uraian' = 'none';
  let currentPg: {
    no: number;
    question: string;
    options: string[];
  } | null = null;
  let uraianIndex = 0;

  const flushPg = () => {
    if (!currentPg) return;
    if (currentPg.question.trim() && currentPg.options.length >= 2) {
      const hint = blueprintHints.get(currentPg.no);
      const ans = pgAnswerMap.get(currentPg.no);
      results.push({
        id: `q-ext-${task.id}-pg-${currentPg.no}`,
        type: 'pg',
        subject: task.subject,
        phase: task.phase,
        gradeLevel: task.gradeLevel,
        topic: task.topic,
        cognitiveLevel: hint?.level || 'C3',
        indicator: hint?.indicator || `Menyelesaikan soal ${task.topic}`,
        question: cleanMd(currentPg.question),
        options: currentPg.options.map((o) => cleanMd(o)),
        answerKey: ans?.key || 'Lihat kunci jawaban dokumen sumber',
        explanation: ans?.exp || '',
        sourceTaskId: task.id,
        sourceTitle: task.title,
        isAiGenerated: false,
      });
    }
    currentPg = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) continue;

    if (/^#{1,4}\s+/.test(t) || /^\*\*(Bagian|Soal)\s+[AB]/i.test(t)) {
      if (/kunci jawaban|pedoman penskoran|rubrik|asesmen formatif|asesmen diagnostik|kisi-kisi/i.test(t)) {
        flushPg();
        sectionMode = 'none';
        continue;
      }
      if (/pilihan ganda|bagian a/i.test(t)) {
        flushPg();
        sectionMode = 'pg';
        continue;
      }
      if (/isian singkat/i.test(t)) {
        flushPg();
        sectionMode = 'isian';
        continue;
      }
      if (/uraian|esai|bagian b/i.test(t)) {
        flushPg();
        sectionMode = 'uraian';
        continue;
      }
    }

    if (sectionMode === 'pg') {
      const qMatch = t.match(/^(\d+)[.)]\s+(.+)$/);
      const optMatch = t.match(/^([A-E])[.)]\s+(.+)$/);
      if (qMatch) {
        flushPg();
        currentPg = {
          no: Number(qMatch[1]),
          question: qMatch[2],
          options: [],
        };
      } else if (optMatch && currentPg) {
        currentPg.options.push(`${optMatch[1]}. ${optMatch[2]}`);
      } else if (currentPg && currentPg.options.length === 0 && !t.startsWith('|')) {
        currentPg.question += ` ${t}`;
      }
    } else if (sectionMode === 'isian' || sectionMode === 'uraian') {
      const qMatch = t.match(/^(\d+)[.)]\s+(.+)$/);
      if (qMatch && qMatch[2].length > 10) {
        uraianIndex++;
        const qNo = Number(qMatch[1]);
        const hint = blueprintHints.get(qNo) || blueprintHints.get(5 + uraianIndex);
        results.push({
          id: `q-ext-${task.id}-${sectionMode}-${uraianIndex}`,
          type: sectionMode,
          subject: task.subject,
          phase: task.phase,
          gradeLevel: task.gradeLevel,
          topic: task.topic,
          cognitiveLevel: hint?.level || 'C4',
          indicator: hint?.indicator || `Menganalisis masalah ${task.topic}`,
          question: cleanMd(qMatch[2]),
          options: [],
          answerKey:
            uraianAnswerNotes[uraianIndex - 1] ||
            'Penilaian berbasis ketepatan konsep, kelengkapan alasan, dan keruntutan jawaban.',
          sourceTaskId: task.id,
          sourceTitle: task.title,
          isAiGenerated: false,
        });
      }
    }
  }
  flushPg();

  return results;
}

export function extractQuestionsFromTasks(
  tasks: TeacherTask[],
  existingQuestions: ExamQuestionItem[] = [],
): ExamQuestionItem[] {
  const seen = new Set(
    existingQuestions.map((q) => normalizeQuestionFingerprint(q.question)),
  );
  const extracted: ExamQuestionItem[] = [];

  for (const task of tasks) {
    const items = extractQuestionsFromTask(task);
    for (const item of items) {
      const fp = normalizeQuestionFingerprint(item.question);
      if (!fp || seen.has(fp)) continue;
      seen.add(fp);
      extracted.push(item);
    }
  }

  return extracted;
}

export function buildExamPackageMarkdown(
  pkg: ExamPackage,
  questions: ExamQuestionItem[],
  school: SchoolIdentity,
): { naskahMd: string; infoSubtitle: string } {
  const pgList = questions.filter((q) => q.type === 'pg');
  const isianList = questions.filter((q) => q.type === 'isian');
  const uraianList = questions.filter((q) => q.type === 'uraian');

  const lines: string[] = [];
  lines.push(`## ${pkg.title.toUpperCase()}`);
  lines.push(
    `- **Jenis Penilaian**: ${pkg.examKind} · **Semester**: ${pkg.semester} · **Tahun Ajaran**: ${school.tahunAjaran}`,
  );
  lines.push(
    `- **Mata Pelajaran**: ${pkg.subject} · **Kelas / Fase**: ${pkg.gradeLevel} (${pkg.phase}) · **Waktu**: ${pkg.durationMinutes} Menit`,
  );
  lines.push('');
  lines.push(
    '> **Petunjuk Umum:** Berdoalah sebelum mengerjakan, tuliskan nama & nomor absen pada lembar jawab, dan periksa kembali jawaban sebelum dikumpulkan.',
  );

  if (pkg.includeBlueprint && questions.length > 0) {
    lines.push('');
    lines.push('### Kisi-Kisi Paket Soal');
    lines.push('| No | Topik / Materi | Indikator Soal | Level | Bentuk | No. Soal |');
    lines.push('| :---: | :--- | :--- | :---: | :--- | :---: |');
    let pgNo = 0;
    let isNo = 0;
    let urNo = 0;
    questions.forEach((q, idx) => {
      const numLabel =
        q.type === 'pg'
          ? `PG ${++pgNo}`
          : q.type === 'isian'
            ? `Isian ${++isNo}`
            : `Uraian ${++urNo}`;
      const bentuk =
        q.type === 'pg' ? 'Pilihan Ganda' : q.type === 'isian' ? 'Isian' : 'Uraian';
      lines.push(
        `| ${idx + 1} | ${q.topic.replace(/\|/g, '/')} | ${(q.indicator || q.topic).replace(/\|/g, '/')} | ${q.cognitiveLevel || 'C3'} | ${bentuk} | ${numLabel} |`,
      );
    });
  }

  if (pgList.length > 0) {
    const hasFiveOptions = pgList.some((q) => (q.options?.length || 0) >= 5);
    lines.push('');
    lines.push('### A. Pilihan Ganda');
    lines.push(
      hasFiveOptions
        ? '*Pilihlah satu jawaban yang paling tepat (A, B, C, D, atau E)!*'
        : '*Pilihlah satu jawaban yang paling tepat (A, B, C, atau D)!*',
    );
    lines.push('');
    pgList.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.question}`);
      if (q.imageDataUrl) {
        lines.push('');
        lines.push(`![${(q.imageCaption || `Gambar Soal PG ${i + 1}`).replace(/[\[\]]/g, '')}](${q.imageDataUrl})`);
        lines.push('');
      }
      const opts = q.options && q.options.length > 0 ? q.options : [];
      for (const opt of opts) {
        lines.push(`   ${opt}`);
      }
      lines.push('');
    });
  }

  if (isianList.length > 0) {
    lines.push('');
    lines.push('### B. Isian Singkat');
    lines.push('*Isilah titik-titik di bawah ini dengan jawaban yang singkat dan tepat!*');
    lines.push('');
    isianList.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.question}`);
      if (q.imageDataUrl) {
        lines.push('');
        lines.push(`![${(q.imageCaption || `Gambar Soal Isian ${i + 1}`).replace(/[\[\]]/g, '')}](${q.imageDataUrl})`);
        lines.push('');
      }
    });
  }

  if (uraianList.length > 0) {
    lines.push('');
    lines.push(`### ${isianList.length > 0 ? 'C' : 'B'}. Uraian / Esai`);
    lines.push('*Jawablah pertanyaan berikut secara jelas dan runtut!*');
    lines.push('');
    uraianList.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.question}`);
      if (q.imageDataUrl) {
        lines.push('');
        lines.push(`![${(q.imageCaption || `Gambar Soal Uraian ${i + 1}`).replace(/[\[\]]/g, '')}](${q.imageDataUrl})`);
        lines.push('');
      }
    });
  }

  if (pkg.includeAnswerKey && questions.length > 0) {
    lines.push('');
    lines.push('---');
    lines.push('### Kunci Jawaban & Pedoman Penskoran (Pegangan Guru)');
    if (pgList.length > 0) {
      lines.push('**Kunci Jawaban Pilihan Ganda:**');
      pgList.forEach((q, i) => {
        lines.push(
          `${i + 1}. ${q.answerKey}${q.explanation ? ` — *${q.explanation}*` : ''}`,
        );
      });
    }
    if (isianList.length > 0) {
      lines.push('');
      lines.push('**Kunci Jawaban Isian:**');
      isianList.forEach((q, i) => {
        lines.push(`${i + 1}. ${q.answerKey}`);
      });
    }
    if (uraianList.length > 0) {
      lines.push('');
      lines.push('**Pedoman Jawaban Uraian:**');
      uraianList.forEach((q, i) => {
        lines.push(`${i + 1}. ${q.answerKey}`);
      });
    }
  }

  return {
    naskahMd: lines.join('\n'),
    infoSubtitle: `${pkg.examKind} · ${questions.length} butir soal (${pgList.length} PG, ${isianList.length + uraianList.length} Isian/Uraian)`,
  };
}

function buildSyntheticExamTask(
  pkg: ExamPackage,
  questions: ExamQuestionItem[],
  school: SchoolIdentity,
): TeacherTask {
  const { naskahMd } = buildExamPackageMarkdown(pkg, questions, school);
  const nowIso = new Date().toISOString();
  return {
    id: pkg.id,
    teacherId: 'exam-package',
    title: pkg.title,
    subject: pkg.subject,
    phase: pkg.phase,
    gradeLevel: pkg.gradeLevel,
    semester: pkg.semester,
    topic: `${pkg.examKind} (${questions.length} Soal)`,
    alokasiWaktu: `${pkg.durationMinutes} Menit`,
    modelPembelajaran: pkg.examKind,
    selectedComponents: ['asesmen'],
    extraInstructions: '',
    status: 'done',
    generatedSections: {
      asesmen: naskahMd,
    },
    createdAt: pkg.createdAt || nowIso,
    updatedAt: pkg.updatedAt || nowIso,
  };
}

export function downloadExamPackageWord(
  pkg: ExamPackage,
  questions: ExamQuestionItem[],
  school: SchoolIdentity,
  teacher?: TeacherProfile,
) {
  const synthetic = buildSyntheticExamTask(pkg, questions, school);
  downloadAsWordDoc(synthetic, school, teacher, ['asesmen']);
}

export async function downloadExamPackagePdf(
  pkg: ExamPackage,
  questions: ExamQuestionItem[],
  school: SchoolIdentity,
  teacher?: TeacherProfile,
) {
  const synthetic = buildSyntheticExamTask(pkg, questions, school);
  await downloadAsPdfDoc(synthetic, school, teacher, ['asesmen']);
}
