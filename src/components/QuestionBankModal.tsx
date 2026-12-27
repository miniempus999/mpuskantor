import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  CheckSquare,
  Download,
  FileDown,
  FolderOpen,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ExamDifficulty,
  ExamPackage,
  ExamQuestionItem,
  ExamQuestionType,
  SchoolIdentity,
  TeacherProfile,
  TeacherTask,
} from '../types/school';
import { KopHeader } from './KopHeader';
import { markdownToHtml } from '../utils/markdownDoc';
import {
  buildExamPackageMarkdown,
  downloadExamPackagePdf,
  downloadExamPackageWord,
} from '../utils/questionExtractor';
import {
  downloadExcelTemplate,
  exportQuestionsToExcel,
  exportQuestionsToJson,
  parseImportedBankFile,
  parsePlainTextQuestions,
} from '../utils/questionBankIo';

interface QuestionBankModalProps {
  open: boolean;
  school: SchoolIdentity;
  tasks: TeacherTask[];
  teachers: TeacherProfile[];
  questions: ExamQuestionItem[];
  packages: ExamPackage[];
  isAuthenticated: boolean;
  authToken: string | null;
  onRefreshFromArchive: () => number;
  onAddQuestions: (items: ExamQuestionItem[]) => void;
  onDeleteQuestion: (id: string) => void;
  onSavePackage: (pkg: ExamPackage) => void;
  onRequireLogin: (msg: string) => void;
  onClose: () => void;
}

function getQuestionSourceKind(q: ExamQuestionItem): 'ai' | 'import' | 'archive' {
  if (q.sourceTitle && /^Impor/i.test(q.sourceTitle)) return 'import';
  if (q.isAiGenerated) return 'ai';
  return 'archive';
}

export function QuestionBankModal({
  open,
  school,
  teachers,
  questions,
  packages,
  isAuthenticated,
  authToken,
  onRefreshFromArchive,
  onAddQuestions,
  onDeleteQuestion,
  onSavePackage,
  onRequireLogin,
  onClose,
}: QuestionBankModalProps) {
  const [tab, setTab] = useState<'bank' | 'paket'>('bank');
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | ExamQuestionType>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'ai' | 'import' | 'archive'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [expandedAnswerIds, setExpandedAnswerIds] = useState<Record<string, boolean>>({});
  const [importTargetSubject, setImportTargetSubject] = useState<string>('');
  const [showPastePanel, setShowPastePanel] = useState(false);
  const [pasteSubject, setPasteSubject] = useState('');
  const [pasteGrade, setPasteGrade] = useState('Kelas 4 SD');
  const [pastePhase, setPastePhase] = useState('Fase B');
  const [pasteText, setPasteText] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Optional AI Question Generator state (Mapel dikosongkan agar guru isi manual)
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiSubject, setAiSubject] = useState('');
  const [aiPhase, setAiPhase] = useState('Fase B');
  const [aiGrade, setAiGrade] = useState('Kelas 4 SD');
  const [aiTopic, setAiTopic] = useState('');
  const [aiPgCount, setAiPgCount] = useState(5);
  const [aiOptionCount, setAiOptionCount] = useState<4 | 5>(4);
  const [aiUraianCount, setAiUraianCount] = useState(2);
  const [aiDifficulty, setAiDifficulty] = useState<ExamDifficulty>('campuran');
  const [aiImageCount, setAiImageCount] = useState(1);
  const [aiExtraNotes, setAiExtraNotes] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Exam Package builder state (Mapel dikosongkan sampai guru mengisi / memilih soal)
  const [examTitle, setExamTitle] = useState('Penilaian Tengah Semester (PTS) Ganjil');
  const [examKind, setExamKind] = useState<ExamPackage['examKind']>('PTS / STS');
  const [examSubject, setExamSubject] = useState('');
  const [examPhase, setExamPhase] = useState('Fase B');
  const [examGrade, setExamGrade] = useState('Kelas 4 SD');
  const [examSemester, setExamSemester] = useState<string>(school.semesterDefault);
  const [examDuration, setExamDuration] = useState(90);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [includeBlueprint, setIncludeBlueprint] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);

  const uniqueSubjects = useMemo(
    () => Array.from(new Set(questions.map((q) => q.subject).filter(Boolean))).sort(),
    [questions],
  );

  const subjectBuckets = useMemo(() => {
    const map = new Map<
      string,
      {
        subject: string;
        total: number;
        pgCount: number;
        uraianCount: number;
        aiCount: number;
        importCount: number;
        archiveCount: number;
      }
    >();
    for (const q of questions) {
      const subj = q.subject.trim() || 'Umum';
      const existing = map.get(subj) || {
        subject: subj,
        total: 0,
        pgCount: 0,
        uraianCount: 0,
        aiCount: 0,
        importCount: 0,
        archiveCount: 0,
      };
      existing.total += 1;
      if (q.type === 'pg') existing.pgCount += 1;
      else existing.uraianCount += 1;
      const src = getQuestionSourceKind(q);
      if (src === 'ai') existing.aiCount += 1;
      else if (src === 'import') existing.importCount += 1;
      else existing.archiveCount += 1;
      map.set(subj, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.subject.localeCompare(b.subject));
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return questions.filter((item) => {
      if (subjectFilter !== 'all' && (item.subject.trim() || 'Umum') !== subjectFilter) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (sourceFilter !== 'all' && getQuestionSourceKind(item) !== sourceFilter) return false;
      if (!qLower) return true;
      return (
        item.question.toLowerCase().includes(qLower) ||
        item.topic.toLowerCase().includes(qLower) ||
        item.subject.toLowerCase().includes(qLower) ||
        item.gradeLevel.toLowerCase().includes(qLower)
      );
    });
  }, [questions, search, subjectFilter, typeFilter, sourceFilter]);

  const selectedQuestions = useMemo(() => {
    const map = new Map(questions.map((q) => [q.id, q]));
    return selectedIds
      .map((id) => map.get(id))
      .filter((q): q is ExamQuestionItem => Boolean(q));
  }, [questions, selectedIds]);

  const currentPackage: ExamPackage = useMemo(
    () => ({
      id: `pkg-${Date.now()}`,
      title: examTitle.trim() || `${examKind} ${examSubject}`,
      examKind,
      subject: examSubject.trim() || 'Umum',
      phase: examPhase,
      gradeLevel: examGrade.trim() || 'Semua Kelas',
      semester: examSemester,
      durationMinutes: Math.max(15, Number(examDuration) || 90),
      questionIds: selectedIds,
      includeAnswerKey,
      includeBlueprint,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [
      examTitle,
      examKind,
      examSubject,
      examPhase,
      examGrade,
      examSemester,
      examDuration,
      selectedIds,
      includeAnswerKey,
      includeBlueprint,
    ],
  );

  const previewMd = useMemo(
    () => buildExamPackageMarkdown(currentPackage, selectedQuestions, school),
    [currentPackage, selectedQuestions, school],
  );

  if (!open) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const selectAllFiltered = () => {
    const next = new Set(selectedIds);
    for (const q of filteredQuestions) next.add(q.id);
    setSelectedIds(Array.from(next));
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= selectedIds.length) return;
    setSelectedIds((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const addDeduplicatedImports = (rawItems: ExamQuestionItem[], successLabel: string) => {
    const existingFp = new Set(
      questions.map(
        (q) =>
          `${(q.subject || '').trim().toLowerCase()}::${q.question.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 90)}`,
      ),
    );
    const fresh: ExamQuestionItem[] = [];
    for (const item of rawItems) {
      const fp = `${(item.subject || '').trim().toLowerCase()}::${item.question.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 90)}`;
      if (!item.question.trim() || existingFp.has(fp)) continue;
      existingFp.add(fp);
      fresh.push(item);
    }

    if (fresh.length === 0) {
      setNotice('Tidak ada soal baru yang ditambahkan (semua soal sudah ada di Bank Soal).');
      return;
    }
    onAddQuestions(fresh);
    const importedSubjects = Array.from(new Set(fresh.map((q) => q.subject)));
    if (importedSubjects.length === 1) {
      setSubjectFilter(importedSubjects[0]);
    }
    setNotice(
      `Berhasil mengimpor ${fresh.length} butir soal ${successLabel}${importedSubjects.length === 1 ? ` ke mata pelajaran ${importedSubjects[0]}` : ''}.`,
    );
  };

  const handleExportSubjectExcel = (targetSubject: string | 'all') => {
    const list =
      targetSubject === 'all'
        ? questions
        : questions.filter((q) => (q.subject.trim() || 'Umum') === targetSubject);
    if (list.length === 0) {
      setNotice('Belum ada butir soal untuk diekspor pada mata pelajaran ini.');
      return;
    }
    exportQuestionsToExcel(list, targetSubject);
    setNotice(
      `Berhasil mengekspor ${list.length} soal${targetSubject === 'all' ? ' (semua mapel)' : ` (${targetSubject})`} ke file Excel (.xlsx).`,
    );
  };

  const handleExportSubjectJson = (targetSubject: string | 'all') => {
    const list =
      targetSubject === 'all'
        ? questions
        : questions.filter((q) => (q.subject.trim() || 'Umum') === targetSubject);
    if (list.length === 0) {
      setNotice('Belum ada butir soal untuk dicadangkan.');
      return;
    }
    exportQuestionsToJson(list, targetSubject);
    setNotice(
      `Cadangan lengkap ${list.length} soal${targetSubject === 'all' ? '' : ` (${targetSubject})`} disimpan ke JSON.`,
    );
  };

  const handleTriggerImport = (targetSubject?: string) => {
    setImportTargetSubject(targetSubject || '');
    if (importInputRef.current) {
      importInputRef.current.value = '';
      importInputRef.current.click();
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsedItems = await parseImportedBankFile(file, {
        subject: importTargetSubject.trim() || (subjectFilter !== 'all' ? subjectFilter : undefined),
        phase: aiPhase,
        gradeLevel: aiGrade,
      });
      addDeduplicatedImports(parsedItems, `dari ${file.name}`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal membaca file soal.');
    } finally {
      setImportTargetSubject('');
    }
  };

  const handlePasteImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) {
      setNotice('Tempelkan teks soal terlebih dahulu.');
      return;
    }
    const items = parsePlainTextQuestions(pasteText, {
      subject: pasteSubject.trim() || (subjectFilter !== 'all' ? subjectFilter : 'Umum'),
      gradeLevel: pasteGrade.trim() || 'Umum',
      phase: pastePhase,
    });
    if (items.length === 0) {
      setNotice(
        'Soal belum terbaca. Pastikan tiap soal diawali nomor seperti "1. ..." dan opsi "A. ... B. ...".',
      );
      return;
    }
    addDeduplicatedImports(items, 'dari tempelan teks');
    setPasteText('');
    setShowPastePanel(false);
  };

  const handleGenerateAiQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiError(null);
    if (!isAuthenticated || !authToken) {
      setAiError('Silakan masuk akun Guru, Admin Sekolah, atau Superadmin terlebih dahulu.');
      onRequireLogin('Masuk akun Guru, Admin, atau Superadmin untuk membuat butir soal baru dengan AI.');
      return;
    }
    if (!aiSubject.trim() || !aiTopic.trim()) {
      setAiError('Mata pelajaran dan topik/materi soal wajib diisi.');
      return;
    }

    setAiBusy(true);
    setNotice(null);
    try {
      const totalRequested = Math.max(0, aiPgCount) + Math.max(0, aiUraianCount);
      if (totalRequested === 0) {
        setAiError('Isi minimal 1 jumlah soal PG atau Uraian.');
        setAiBusy(false);
        return;
      }
      const res = await fetch('/api/generate-bank-soal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          subject: aiSubject.trim(),
          phase: aiPhase,
          gradeLevel: aiGrade.trim(),
          topic: aiTopic.trim(),
          pgCount: aiPgCount,
          uraianCount: aiUraianCount,
          optionCount: aiOptionCount,
          difficulty: aiDifficulty,
          imageQuestionCount: Math.min(totalRequested, Math.max(0, aiImageCount)),
          extraNotes: aiExtraNotes.trim() || undefined,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        questions?: ExamQuestionItem[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || 'Gagal membuat soal dengan AI.');
      }
      const created = payload.questions || [];
      if (created.length > 0) {
        onAddQuestions(created);
        setSelectedIds((prev) => [...prev, ...created.map((c) => c.id)]);
        setExamSubject(aiSubject.trim());
        setExamPhase(aiPhase);
        setExamGrade(aiGrade.trim());
        const withImg = created.filter((c) => Boolean(c.imageDataUrl)).length;
        setNotice(
          `${created.length} butir soal AI${withImg > 0 ? ` (${withImg} soal bergambar otomatis)` : ''} berhasil ditambahkan ke Bank Soal & dipilih ke keranjang Paket Ujian.`,
        );
        setAiTopic('');
        setAiExtraNotes('');
        setShowAiPanel(false);
      } else {
        setAiError('AI tidak mengembalikan butir soal. Coba ulangi dengan materi yang lebih spesifik.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi generator soal AI.';
      setAiError(msg);
      setNotice(msg);
    } finally {
      setAiBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (selectedQuestions.length === 0 || pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadExamPackagePdf(
        currentPackage,
        selectedQuestions,
        school,
        teachers[0],
      );
      setNotice('Paket ujian A4 berhasil diunduh dalam format PDF.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal membuat PDF paket ujian.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleLoadSavedPackage = (pkg: ExamPackage) => {
    setExamTitle(pkg.title);
    setExamKind(pkg.examKind);
    setExamSubject(pkg.subject);
    setExamPhase(pkg.phase);
    setExamGrade(pkg.gradeLevel);
    setExamSemester(pkg.semester);
    setExamDuration(pkg.durationMinutes);
    setIncludeAnswerKey(pkg.includeAnswerKey);
    setIncludeBlueprint(pkg.includeBlueprint);
    const validSet = new Set(questions.map((q) => q.id));
    setSelectedIds(pkg.questionIds.filter((id) => validSet.has(id)));
    setTab('paket');
    setNotice(`Paket "${pkg.title}" dimuat kembali.`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/60 p-0 sm:p-4 print-modal-root">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-2xl print-only-sheet">
        {/* Header */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#1e2230] flex items-center gap-2">
              <BookOpenCheck className="h-5 w-5 text-[#385747] shrink-0" />
              Bank Soal & Paket Ujian (PTS / PAS)
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5c554b]">
              Otomatis menarik soal dari Arsip Perangkat Guru (0 Kuota AI) atau buat baru dengan AI, lalu gabung jadi naskah ujian siap cetak.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTab('bank')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap tabular-nums ${
                tab === 'bank'
                  ? 'border-[#1f2433] bg-[#1f2433] text-white'
                  : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
              }`}
            >
              Bank Soal ({questions.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('paket')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap tabular-nums ${
                tab === 'paket'
                  ? 'border-[#e8634a] bg-[#e8634a] text-white'
                  : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
              }`}
            >
              Paket Ujian ({selectedQuestions.length} dipilih)
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup bank soal"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f4efe4]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {notice && (
          <div className="no-print border-b border-[#d4cdc0] bg-[#eef5f0] px-4 sm:px-6 py-2 text-xs font-medium text-[#234d36]">
            {notice}
          </div>
        )}

        {tab === 'bank' ? (
          <div className="no-print flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#dfd8ca] bg-white p-3.5">
              <div className="flex flex-wrap flex-1 items-center gap-2 min-w-[240px]">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7a7266]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari soal, topik, atau kelas..."
                    className="w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="all">Semua Mapel ({uniqueSubjects.length})</option>
                  {uniqueSubjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as 'all' | ExamQuestionType)}
                  className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="all">Semua Tipe</option>
                  <option value="pg">Pilihan Ganda</option>
                  <option value="isian">Isian</option>
                  <option value="uraian">Uraian / Esai</option>
                </select>
                <select
                  value={sourceFilter}
                  onChange={(e) =>
                    setSourceFilter(e.target.value as 'all' | 'ai' | 'import' | 'archive')
                  }
                  className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="all">Semua Sumber</option>
                  <option value="ai">Hasil Generate AI</option>
                  <option value="import">Hasil Impor</option>
                  <option value="archive">Ekstrak Arsip</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const added = onRefreshFromArchive();
                    setNotice(
                      added > 0
                        ? `${added} butir soal baru berhasil diekstrak otomatis dari Arsip Perangkat (0 Kuota AI).`
                        : 'Seluruh soal dari arsip perangkat ajar sudah ada di Bank Soal.',
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#385747] bg-[#e8f3ec] px-3 py-1.5 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf] whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Ambil dari Arsip (0 Kuota)
                </button>
                <button
                  type="button"
                  onClick={() => setShowAiPanel((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#e8634a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d25139] whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {showAiPanel ? 'Tutup Form AI' : 'Buat Soal AI'}
                </button>
              </div>
            </div>

            {/* Optional AI Generator Panel */}
            {showAiPanel && (
              <form
                onSubmit={(e) => void handleGenerateAiQuestions(e)}
                className="rounded-xl border border-[#e8634a]/40 bg-[#fff8f4] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#1e2230]">
                    Generator Butir Soal &amp; Soal Bergambar AI
                  </h3>
                  <span className="text-[11px] font-medium text-[#7a4d0e]">
                    Mapel isi manual · Mendukung PG ABCD/ABCDE, Uraian, Tingkat Kesulitan &amp; Diagram Akurat
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      Mata Pelajaran (Isi Manual)
                    </label>
                    <input
                      type="text"
                      value={aiSubject}
                      onChange={(e) => setAiSubject(e.target.value)}
                      placeholder="Contoh: Matematika, IPAS, B. Indonesia"
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Kelas</label>
                    <input
                      type="text"
                      value={aiGrade}
                      onChange={(e) => setAiGrade(e.target.value)}
                      placeholder="Contoh: Kelas 4 SD / VII SMP"
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Fase</label>
                    <select
                      value={aiPhase}
                      onChange={(e) => setAiPhase(e.target.value)}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="Fase A">Fase A</option>
                      <option value="Fase B">Fase B</option>
                      <option value="Fase C">Fase C</option>
                      <option value="Fase D">Fase D</option>
                      <option value="Fase E">Fase E</option>
                      <option value="Fase F">Fase F</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Tingkat Kesulitan</label>
                    <select
                      value={aiDifficulty}
                      onChange={(e) => setAiDifficulty(e.target.value as ExamDifficulty)}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="mudah">Mudah / LOTS (C1–C2)</option>
                      <option value="sedang">Sedang / MOTS (C3)</option>
                      <option value="sulit">Sulit / HOTS (C4–C5)</option>
                      <option value="campuran">Campuran Proporsional</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold mb-1">
                      Materi / Topik Soal
                    </label>
                    <input
                      type="text"
                      value={aiTopic}
                      onChange={(e) => setAiTopic(e.target.value)}
                      placeholder="Contoh: Bangun Datar, Pecahan, Rangkaian Listrik, Grafik Data"
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      Jumlah Soal PG &amp; Format
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={aiPgCount}
                        onChange={(e) => setAiPgCount(Number(e.target.value))}
                        title="Jumlah Pilihan Ganda"
                        className="w-1/2 rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs font-mono tabular-nums"
                      />
                      <select
                        value={aiOptionCount}
                        onChange={(e) => setAiOptionCount(Number(e.target.value) === 5 ? 5 : 4)}
                        title="Jumlah Pilihan Opsi PG"
                        className="w-1/2 rounded-lg border border-[#cfc8b8] bg-white px-1.5 py-1.5 text-xs"
                      >
                        <option value={4}>ABCD</option>
                        <option value={5}>ABCDE</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      Jumlah Uraian / Bergambar
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={aiUraianCount}
                        onChange={(e) => setAiUraianCount(Number(e.target.value))}
                        title="Jumlah Soal Uraian / Esai"
                        className="w-1/2 rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs font-mono tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        max={Math.max(0, Math.min(8, aiPgCount + aiUraianCount))}
                        value={aiImageCount}
                        onChange={(e) => setAiImageCount(Number(e.target.value))}
                        title="Jumlah Soal Bergambar (Diagram/Ilustrasi AI Akurat)"
                        className="w-1/2 rounded-lg border border-[#385747] bg-[#f4f8f5] px-2 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <p className="mt-0.5 text-[10px] text-[#5c554b]">
                      Kiri: Uraian · Kanan: Soal bergambar
                    </p>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold mb-1">
                      Arahan Gambar / Catatan Soal (Opsional — Ukuran &amp; Bentuk Otomatis Menyesuaikan)
                    </label>
                    <input
                      type="text"
                      value={aiExtraNotes}
                      onChange={(e) => setAiExtraNotes(e.target.value)}
                      placeholder='Cukup tulis simpel, mis. "gambar gerak lokomotor", "siklus air", atau kosongkan agar otomatis sesuai materi'
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex items-end justify-end">
                    <button
                      type="submit"
                      disabled={aiBusy}
                      className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-[#385747] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2c4438] disabled:opacity-50 whitespace-nowrap"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {aiBusy ? 'Menyusun Soal...' : 'Buat Soal'}
                    </button>
                  </div>
                </div>
                {aiError && (
                  <div className="rounded-lg border border-[#ebd0ca] bg-[#fdeee9] px-3 py-2 text-xs font-medium text-[#8b3a2b]">
                    {aiError}
                  </div>
                )}
              </form>
            )}

            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.docx,.doc,.txt,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />

            {showPastePanel && (
              <form
                onSubmit={handlePasteImportSubmit}
                className="rounded-xl border border-[#385747]/40 bg-[#f4f8f5] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#1e2230]">
                      Tempel Soal Langsung dari Word / Google Docs / WhatsApp
                    </h3>
                    <p className="text-[11px] text-[#455a4c]">
                      Cukup salin &amp; tempel daftar soal bernomor (mis. 1. ... A. ... B. ... Kunci: A). Soal tanpa pilihan otomatis jadi Uraian.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPastePanel(false)}
                    className="rounded-md px-2 py-1 text-xs font-semibold text-[#5c554b] hover:bg-white"
                  >
                    Tutup
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Mata Pelajaran</label>
                    <input
                      type="text"
                      value={pasteSubject}
                      onChange={(e) => setPasteSubject(e.target.value)}
                      placeholder="Contoh: Bahasa Indonesia"
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Kelas</label>
                    <input
                      type="text"
                      value={pasteGrade}
                      onChange={(e) => setPasteGrade(e.target.value)}
                      placeholder="Contoh: Kelas 4 SD"
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Fase</label>
                    <select
                      value={pastePhase}
                      onChange={(e) => setPastePhase(e.target.value)}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="Fase A">Fase A</option>
                      <option value="Fase B">Fase B</option>
                      <option value="Fase C">Fase C</option>
                      <option value="Fase D">Fase D</option>
                      <option value="Fase E">Fase E</option>
                      <option value="Fase F">Fase F</option>
                    </select>
                  </div>
                </div>
                <textarea
                  rows={6}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`Contoh tempel langsung:\n1. Ibu kota Provinsi Jawa Tengah adalah...\nA. Bandung\nB. Semarang\nC. Surabaya\nD. Yogyakarta\nKunci: B\n\n2. Jelaskan manfaat menjaga kebersihan lingkungan sekolah!`}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white p-3 text-xs leading-relaxed"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#385747] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2c4438]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Proses &amp; Masukkan ke Bank Soal
                  </button>
                </div>
              </form>
            )}

            {/* Two-Column Bank Soal: Subject Folder/Import-Export Column + Questions List */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Column: Soal per Mata Pelajaran (Generate & Impor/Ekspor) */}
              <aside className="lg:col-span-4 rounded-xl border border-[#dfd8ca] bg-white p-3.5 space-y-3">
                <div className="border-b border-[#efe9dc] pb-2.5 space-y-2">
                  <div>
                    <h3 className="font-display text-xs sm:text-sm font-bold text-[#1e2230] flex items-center gap-1.5">
                      <FolderOpen className="h-4 w-4 text-[#385747] shrink-0" />
                      Bank Soal per Mapel
                    </h3>
                    <p className="text-[11px] text-[#5c554b]">
                      Mendukung Excel (.xlsx/.csv), Word (.docx), Tempel Teks, &amp; JSON
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleTriggerImport(subjectFilter !== 'all' ? subjectFilter : undefined)}
                      title="Unggah soal dari Excel (.xlsx/.csv), Word (.docx), Teks (.txt), atau JSON"
                      className="inline-flex items-center gap-1 rounded-md border border-[#385747] bg-[#e8f3ec] px-2 py-1 text-[11px] font-semibold text-[#224733] hover:bg-[#d8ebdf] whitespace-nowrap"
                    >
                      <Upload className="h-3 w-3" />
                      Impor Excel/Word
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!pasteSubject && subjectFilter !== 'all') setPasteSubject(subjectFilter);
                        setShowPastePanel((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
                    >
                      Tempel Teks
                    </button>
                    <button
                      type="button"
                      onClick={downloadExcelTemplate}
                      title="Unduh contoh file Excel siap isi untuk Bank Soal"
                      className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-[#faf6ed] px-2 py-1 text-[11px] font-medium text-[#5c554b] hover:bg-[#efe8da] whitespace-nowrap"
                    >
                      Template Excel
                    </button>
                    <button
                      type="button"
                      disabled={questions.length === 0}
                      onClick={() => handleExportSubjectExcel('all')}
                      title="Ekspor seluruh Bank Soal ke file Excel (.xlsx)"
                      className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-[#faf6ed] px-2 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#efe8da] disabled:opacity-45 whitespace-nowrap"
                    >
                      <Download className="h-3 w-3" />
                      Ekspor Excel
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 max-h-[52vh] overflow-y-auto pr-0.5">
                  <button
                    type="button"
                    onClick={() => setSubjectFilter('all')}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                      subjectFilter === 'all'
                        ? 'border-[#1f2433] bg-[#1f2433] text-white'
                        : 'border-[#e5dfd2] bg-[#fffcf5] text-[#1e2230] hover:bg-[#f7f3eb]'
                    }`}
                  >
                    <span className="font-semibold">Semua Mata Pelajaran</span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {questions.length} soal
                    </span>
                  </button>

                  {subjectBuckets.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#d6cfc0] p-4 text-center text-[11px] text-[#5c554b]">
                      Belum ada soal. Klik Buat Soal AI, Ambil dari Arsip, Impor Excel/Word, atau Tempel Teks.
                    </p>
                  ) : (
                    subjectBuckets.map((bucket) => {
                      const active = subjectFilter === bucket.subject;
                      return (
                        <div
                          key={bucket.subject}
                          className={`rounded-lg border p-2.5 transition-colors ${
                            active
                              ? 'border-[#385747] bg-[#eef7f1]'
                              : 'border-[#e5dfd2] bg-[#fffcf5] hover:bg-[#f7f3eb]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSubjectFilter(bucket.subject);
                              if (!aiSubject.trim()) setAiSubject(bucket.subject);
                              if (!examSubject.trim()) setExamSubject(bucket.subject);
                            }}
                            className="w-full text-left"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-xs text-[#1e2230] truncate">
                                {bucket.subject}
                              </span>
                              <span className="font-mono text-[11px] font-bold text-[#385747] shrink-0 tabular-nums">
                                {bucket.total} soal
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-[#5c554b] tabular-nums">
                              PG {bucket.pgCount} · Uraian {bucket.uraianCount}
                              {bucket.aiCount > 0 ? ` · AI ${bucket.aiCount}` : ''}
                              {bucket.importCount > 0 ? ` · Impor ${bucket.importCount}` : ''}
                              {bucket.archiveCount > 0 ? ` · Arsip ${bucket.archiveCount}` : ''}
                            </p>
                          </button>
                          <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 border-t border-[#e5dfd2]/80 pt-1.5">
                            <button
                              type="button"
                              onClick={() => handleTriggerImport(bucket.subject)}
                              title={`Impor file Excel/Word ke ${bucket.subject}`}
                              className="inline-flex items-center gap-1 rounded border border-[#cfc8b8] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#224733] hover:bg-[#e8f3ec]"
                            >
                              <Upload className="h-2.5 w-2.5" />
                              Impor
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportSubjectExcel(bucket.subject)}
                              title={`Ekspor soal ${bucket.subject} ke Excel (.xlsx)`}
                              className="inline-flex items-center gap-1 rounded border border-[#cfc8b8] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                            >
                              <Download className="h-2.5 w-2.5" />
                              Excel (.xlsx)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportSubjectJson(bucket.subject)}
                              title={`Cadangan JSON (beserta gambar diagram) untuk ${bucket.subject}`}
                              className="rounded border border-[#e2dbcd] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#5c554b] hover:bg-[#f3efe6]"
                            >
                              JSON
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </aside>

              {/* Right Column: Question List & Selection */}
              <div className="lg:col-span-8 space-y-3">
                {/* Selection Helper Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dfd8ca] bg-white px-3.5 py-2.5 text-xs">
                  <span className="text-[#5c554b] tabular-nums">
                    {subjectFilter !== 'all' && (
                      <>
                        Mapel: <strong className="text-[#1e2230]">{subjectFilter}</strong> ·{' '}
                      </>
                    )}
                    Menampilkan <strong>{filteredQuestions.length}</strong> soal ·{' '}
                    <strong>{selectedIds.length}</strong> dipilih masuk Paket Ujian
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={selectAllFiltered}
                      disabled={filteredQuestions.length === 0}
                      className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6] disabled:opacity-45 whitespace-nowrap"
                    >
                      Pilih Semua Hasil Filter
                    </button>
                    {selectedIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTab('paket')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#385747] px-3 py-1 text-xs font-semibold text-white hover:bg-[#2c4438] whitespace-nowrap"
                      >
                        <Layers className="h-3.5 w-3.5" />
                        Susun Paket Ujian ({selectedIds.length})
                      </button>
                    )}
                  </div>
                </div>

                {/* Question List */}
                {filteredQuestions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#cfc8b8] bg-white p-10 text-center space-y-2">
                    <p className="font-display text-base font-bold text-[#1e2230]">
                      Bank Soal belum berisi butir soal sesuai filter
                    </p>
                    <p className="text-xs text-[#5c554b] max-w-lg mx-auto">
                      Klik "Ambil dari Arsip (0 Kuota)", gunakan "Buat Soal AI", atau klik "Impor" di kolom Bank Soal per Mapel.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredQuestions.map((q) => {
                      const chosen = selectedIds.includes(q.id);
                      const showAns = Boolean(expandedAnswerIds[q.id]);
                      const srcKind = getQuestionSourceKind(q);
                      return (
                        <div
                          key={q.id}
                          className={`rounded-xl border p-3.5 transition-colors ${
                            chosen
                              ? 'border-[#385747] bg-[#f4faf6]'
                              : 'border-[#dfd8ca] bg-white'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => toggleSelect(q.id)}
                              aria-label={`Pilih soal ${q.id}`}
                              className="mt-0.5 text-[#385747] shrink-0"
                            >
                              {chosen ? (
                                <CheckSquare className="h-4 w-4" />
                              ) : (
                                <Square className="h-4 w-4 text-[#9c9488]" />
                              )}
                            </button>
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <div className="flex flex-wrap items-center gap-1.5 text-[#5c554b]">
                                  <span className="font-bold text-[#1e2230] uppercase">
                                    {q.type === 'pg' ? 'Pilihan Ganda' : q.type === 'isian' ? 'Isian' : 'Uraian'}
                                  </span>
                                  <span>·</span>
                                  <span className="font-semibold text-[#385747]">{q.subject}</span>
                                  <span>·</span>
                                  <span>{q.gradeLevel}</span>
                                  {q.cognitiveLevel && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono">{q.cognitiveLevel}</span>
                                    </>
                                  )}
                                  {q.difficulty && (
                                    <>
                                      <span>·</span>
                                      <span className="capitalize">{q.difficulty}</span>
                                    </>
                                  )}
                                  {q.imageDataUrl && (
                                    <>
                                      <span>·</span>
                                      <span className="font-semibold text-[#b45309]">Bergambar</span>
                                    </>
                                  )}
                                  <span>·</span>
                                  <span className="font-medium text-[#1e2230]">
                                    {srcKind === 'import'
                                      ? 'Impor'
                                      : srcKind === 'ai'
                                        ? 'Generate AI'
                                        : 'Ekstrak Arsip'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedAnswerIds((prev) => ({
                                        ...prev,
                                        [q.id]: !prev[q.id],
                                      }))
                                    }
                                    className="text-[11px] font-semibold text-[#2f4a6b] hover:underline"
                                  >
                                    {showAns ? 'Sembunyikan Kunci' : 'Lihat Kunci'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteQuestion(q.id)}
                                    aria-label="Hapus butir soal"
                                    className="text-[#8b3a2b] hover:text-[#66261a]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              <p className="text-xs sm:text-sm font-medium text-[#1e2230] leading-relaxed">
                                {q.question}
                              </p>

                              {q.imageDataUrl && (
                                <div className="my-2 inline-block rounded-lg border border-[#d4cdc0] bg-white p-2">
                                  <img
                                    src={q.imageDataUrl}
                                    alt={q.imageCaption || 'Ilustrasi soal'}
                                    className="max-h-56 w-auto object-contain"
                                  />
                                  {q.imageCaption && (
                                    <p className="mt-1 text-center text-[11px] text-[#5c554b]">
                                      {q.imageCaption}
                                    </p>
                                  )}
                                </div>
                              )}

                              {q.options && q.options.length > 0 && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs text-[#3b3f4c] pt-1">
                                  {q.options.map((opt, idx) => (
                                    <p key={idx} className="leading-snug">
                                      {opt}
                                    </p>
                                  ))}
                                </div>
                              )}

                              {showAns && (
                                <div className="mt-2 rounded-lg border border-[#d6dfd9] bg-[#eef5f0] px-3 py-2 text-xs text-[#234d36]">
                                  <p>
                                    <strong>Kunci / Pedoman:</strong> {q.answerKey}
                                  </p>
                                  {q.explanation && (
                                    <p className="mt-0.5 text-[11px]">
                                      <strong>Pembahasan:</strong> {q.explanation}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* TAB 2: EXAM PACKAGE ASSEMBLY & A4 PREVIEW */
          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 print-only-sheet">
            {/* Left Settings & Order Panel (no-print) */}
            <div className="no-print lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#e5dfd2] bg-[#f7f3eb] p-4 sm:p-5 space-y-4 overflow-y-auto">
              <div className="space-y-3 rounded-xl border border-[#dfd8ca] bg-white p-3.5">
                <h3 className="font-display text-sm font-bold text-[#1e2230]">
                  Identitas Paket Ujian
                </h3>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="col-span-2">
                    <label className="block font-semibold mb-1">Judul Naskah Ujian</label>
                    <input
                      type="text"
                      value={examTitle}
                      onChange={(e) => setExamTitle(e.target.value)}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Jenis Ujian</label>
                    <select
                      value={examKind}
                      onChange={(e) => setExamKind(e.target.value as ExamPackage['examKind'])}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="PTS / STS">PTS / STS</option>
                      <option value="PAS / SAS">PAS / SAS</option>
                      <option value="Sumatif Harian">Sumatif Harian</option>
                      <option value="Ujian Sekolah">Ujian Sekolah</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Durasi (Menit)</label>
                    <input
                      type="number"
                      min={15}
                      max={240}
                      value={examDuration}
                      onChange={(e) => setExamDuration(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Mata Pelajaran</label>
                    <input
                      type="text"
                      value={examSubject}
                      onChange={(e) => setExamSubject(e.target.value)}
                      placeholder="Isi mata pelajaran"
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Kelas</label>
                    <input
                      type="text"
                      value={examGrade}
                      onChange={(e) => setExamGrade(e.target.value)}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Fase</label>
                    <select
                      value={examPhase}
                      onChange={(e) => setExamPhase(e.target.value)}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="Fase A">Fase A</option>
                      <option value="Fase B">Fase B</option>
                      <option value="Fase C">Fase C</option>
                      <option value="Fase D">Fase D</option>
                      <option value="Fase E">Fase E</option>
                      <option value="Fase F">Fase F</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Semester</label>
                    <select
                      value={examSemester}
                      onChange={(e) => setExamSemester(e.target.value)}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="Ganjil (1)">Ganjil (1)</option>
                      <option value="Genap (2)">Genap (2)</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 pt-1 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeBlueprint}
                      onChange={(e) => setIncludeBlueprint(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#385747]"
                    />
                    Sertakan Tabel Kisi-Kisi di halaman awal
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeAnswerKey}
                      onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#385747]"
                    />
                    Sertakan Kunci Jawaban & Pembahasan (Pegangan Guru)
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#efe9dc]">
                  <button
                    type="button"
                    disabled={selectedQuestions.length === 0}
                    onClick={() => {
                      onSavePackage(currentPackage);
                      setNotice(`Paket "${currentPackage.title}" disimpan ke daftar arsip paket.`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#385747] bg-[#e8f3ec] px-2.5 py-1.5 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf] disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Simpan Paket
                  </button>
                  <button
                    type="button"
                    disabled={selectedQuestions.length === 0}
                    onClick={() =>
                      downloadExamPackageWord(
                        currentPackage,
                        selectedQuestions,
                        school,
                        teachers[0],
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6] disabled:opacity-45"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Word (.doc)
                  </button>
                  <button
                    type="button"
                    disabled={selectedQuestions.length === 0 || pdfBusy}
                    onClick={() => void handleDownloadPdf()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#e8634a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d25139] disabled:opacity-45"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    {pdfBusy ? 'Menyiapkan...' : 'PDF A4'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedQuestions.length === 0}
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1f2433] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2c3346] disabled:opacity-45"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Cetak
                  </button>
                </div>
              </div>

              {/* Saved Exam Packages */}
              {packages.length > 0 && (
                <div className="rounded-xl border border-[#dfd8ca] bg-white p-3.5 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#5c554b]">
                    Paket Tersimpan ({packages.length})
                  </p>
                  <div className="space-y-1.5">
                    {packages.map((pkg) => (
                      <button
                        key={pkg.id}
                        type="button"
                        onClick={() => handleLoadSavedPackage(pkg)}
                        className="flex w-full items-center justify-between rounded-lg border border-[#e5dfd2] bg-[#fffcf5] px-2.5 py-1.5 text-left text-xs hover:bg-[#f3efe6]"
                      >
                        <span className="font-semibold text-[#1e2230] truncate">{pkg.title}</span>
                        <span className="font-mono text-[11px] text-[#5c554b] shrink-0 tabular-nums">
                          {pkg.questionIds.length} soal
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Ordered Question Items */}
              <div className="rounded-xl border border-[#dfd8ca] bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#5c554b]">
                    Urutan Soal Terpilih ({selectedQuestions.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('bank')}
                    className="text-xs font-semibold text-[#385747] hover:underline"
                  >
                    + Tambah Soal
                  </button>
                </div>
                {selectedQuestions.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#5c554b]">
                    Belum ada soal dipilih. Kembali ke tab Bank Soal untuk mencentang butir soal.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto">
                    {selectedQuestions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#efe9dc] bg-[#fffcf5] px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate">
                          <strong className="font-mono tabular-nums">{idx + 1}.</strong>{' '}
                          [{q.type.toUpperCase()}] {q.question}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 text-[#5c554b] hover:text-[#1e2230] disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, 1)}
                            disabled={idx === selectedQuestions.length - 1}
                            className="p-1 text-[#5c554b] hover:text-[#1e2230] disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSelect(q.id)}
                            className="p-1 text-[#8b3a2b] hover:text-[#66261a]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Live A4 Exam Preview Sheet */}
            <div className="lg:col-span-7 overflow-y-auto bg-[#f3efe6] p-3 sm:p-6 print-only-sheet">
              <article className="mx-auto max-w-[210mm] rounded-xl border border-[#d4cdc0] bg-white p-5 sm:p-8 shadow-sm print-only-sheet">
                <KopHeader
                  school={school}
                  teacher={teachers[0]}
                  meta={{
                    subject: currentPackage.subject,
                    phase: currentPackage.phase,
                    gradeLevel: currentPackage.gradeLevel,
                    semester: currentPackage.semester,
                    topic: `${currentPackage.examKind} — ${currentPackage.title}`,
                    alokasiWaktu: `${currentPackage.durationMinutes} Menit`,
                    modelPembelajaran: previewMd.infoSubtitle,
                  }}
                />
                {selectedQuestions.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#5c554b]">
                    Pilih minimal 1 soal dari Bank Soal untuk melihat pratinjau naskah ujian siap cetak.
                  </div>
                ) : (
                  <div
                    className="doc-prose"
                    dangerouslySetInnerHTML={{ __html: markdownToHtml(previewMd.naskahMd) }}
                  />
                )}
              </article>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
