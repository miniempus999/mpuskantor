import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Pencil,
  Printer,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import {
  DOC_COMPONENTS,
  DocComponentId,
  SchoolIdentity,
  TeacherProfile,
  TeacherTask,
} from '../types/school';
import { KopHeader } from './KopHeader';
import {
  downloadAllTasksAsWordDoc,
  downloadAsWordDoc,
  markdownToHtml,
} from '../utils/markdownDoc';
import { downloadAllTasksAsPdf, downloadAsPdfDoc } from '../utils/pdfDoc';

interface DocumentViewerModalProps {
  open: boolean;
  task: TeacherTask | null;
  school: SchoolIdentity;
  teacher?: TeacherProfile;
  allTasks?: TeacherTask[];
  teachers?: TeacherProfile[];
  canApprove?: boolean;
  canEditContent?: boolean;
  canRegenerate?: boolean;
  onClose: () => void;
  onApproveDone: (taskId: string) => void;
  onRegenerate: (taskId: string) => void;
  onSaveSection?: (taskId: string, componentId: DocComponentId, content: string) => void;
}

export function DocumentViewerModal({
  open,
  task,
  school,
  teacher,
  allTasks = [],
  teachers = [],
  canApprove = true,
  canEditContent = false,
  canRegenerate = true,
  onClose,
  onApproveDone,
  onRegenerate,
  onSaveSection,
}: DocumentViewerModalProps) {
  const [activeTab, setActiveTab] = useState<'all' | DocComponentId>('all');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [editingSectionId, setEditingSectionId] = useState<DocComponentId | null>(null);
  const [sectionDraft, setSectionDraft] = useState('');
  const printSheetRef = React.useRef<HTMLElement | null>(null);

  const availableIds = useMemo(() => {
    if (!task) return [];
    return task.selectedComponents.filter((id) =>
      Boolean(task.generatedSections[id]),
    );
  }, [task]);

  const allReadyEntries = useMemo(
    () =>
      allTasks
        .filter((t) =>
          t.selectedComponents.some((id) => Boolean(t.generatedSections[id])),
        )
        .map((t) => ({
          task: t,
          teacher: teachers.find((g) => g.id === t.teacherId),
        })),
    [allTasks, teachers],
  );

  const allModulEntries = useMemo(
    () =>
      allReadyEntries.filter(({ task: t }) =>
        Boolean(t.generatedSections.modul_ajar),
      ),
    [allReadyEntries],
  );

  if (!open || !task) return null;

  const visibleIds: DocComponentId[] =
    activeTab === 'all'
      ? availableIds
      : availableIds.includes(activeTab)
        ? [activeTab]
        : availableIds;

  const isViewingPromesOnly =
    visibleIds.length === 1 && visibleIds[0] === 'promes';

  const handleDownloadPdf = async (
    scope: 'tab' | 'doc-all' | 'school-all' | 'school-modul',
  ) => {
    if (pdfBusy) return;
    setPdfBusy(true);
    setShowDownloadMenu(false);
    setActionNotice(null);
    try {
      if (scope === 'school-all') {
        await downloadAllTasksAsPdf(
          allReadyEntries,
          school,
          'semua-perangkat-ajar',
        );
        setActionNotice(
          `${allReadyEntries.length} dokumen perangkat ajar berhasil diunduh ke 1 PDF A4.`,
        );
      } else if (scope === 'school-modul') {
        await downloadAllTasksAsPdf(
          allModulEntries,
          school,
          'semua-modul-ajar',
          ['modul_ajar'],
        );
        setActionNotice(
          `${allModulEntries.length} Modul Ajar guru berhasil diunduh ke 1 PDF A4.`,
        );
      } else {
        const compFilter =
          scope === 'tab' && activeTab !== 'all' ? [activeTab] : undefined;
        await downloadAsPdfDoc(task, school, teacher, compFilter);
        setActionNotice(
          scope === 'doc-all'
            ? 'Seluruh komponen dokumen ini berhasil diunduh (PDF A4, Promes Lanskap).'
            : 'PDF ukuran A4 berhasil diunduh (halaman Promes otomatis Lanskap).',
        );
      }
    } catch (err) {
      setActionNotice(
        err instanceof Error ? err.message : 'Gagal membuat file PDF A4.',
      );
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDownloadWord = (
    scope: 'tab' | 'doc-all' | 'school-all' | 'school-modul',
  ) => {
    setShowDownloadMenu(false);
    if (scope === 'school-all') {
      downloadAllTasksAsWordDoc(
        allReadyEntries,
        school,
        'semua-perangkat-ajar',
      );
      setActionNotice(
        `${allReadyEntries.length} dokumen berhasil diunduh ke 1 file Word (.doc A4).`,
      );
    } else if (scope === 'school-modul') {
      downloadAllTasksAsWordDoc(
        allModulEntries,
        school,
        'semua-modul-ajar',
        ['modul_ajar'],
      );
      setActionNotice(
        `${allModulEntries.length} Modul Ajar berhasil diunduh ke 1 file Word (.doc A4).`,
      );
    } else {
      const compFilter =
        scope === 'tab' && activeTab !== 'all' ? [activeTab] : undefined;
      downloadAsWordDoc(task, school, teacher, compFilter);
    }
  };

  const handlePrint = async () => {
    setActionNotice(
      'Membuka dialog cetak A4. Jika pratinjau terblokir browser/iframe, gunakan tombol "Unduh PDF (A4)".',
    );
    const sheet = printSheetRef.current;
    if (sheet) {
      const imgs = Array.from(sheet.querySelectorAll('img'));
      const waitImages = Promise.all(
        imgs.map(async (img) => {
          if (!img.complete) {
            await new Promise<void>((resolve) => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            });
          }
          if (typeof img.decode === 'function') {
            await img.decode().catch(() => {});
          }
        }),
      );
      await Promise.race([
        waitImages,
        new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
      ]);
    }
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/60 p-0 sm:p-4 print-modal-root">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[95vh] w-full max-w-6xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#f3efe6] shadow-2xl print-only-sheet">
        {/* Toolbar (hidden during A4 print) */}
        <div className="no-print flex flex-col gap-2.5 border-b border-[#dfd8ca] bg-[#fffcf5] px-3.5 py-3 sm:px-5 sm:py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#1e2230] truncate">
                {task.title}
              </h2>
              <p className="text-[11px] sm:text-xs text-[#5c554b] truncate">
                {teacher?.name || 'Guru'} · {task.phase} · {task.gradeLevel} ·{' '}
                {availableIds.length} komponen · A4
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup dokumen"
              className="lg:hidden inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f7f3eb]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {task.status === 'review' && canApprove && (
              <button
                type="button"
                onClick={() => onApproveDone(task.id)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#385747] px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-white hover:bg-[#2c4438]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Setujui
              </button>
            )}
            {canRegenerate && (
              <button
                type="button"
                onClick={() => onRegenerate(task.id)}
                disabled={task.status === 'active'}
                className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#f7f3eb] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Buat Ulang</span>
                <span className="sm:hidden">Ulangi</span>
              </button>
            )}
            {school.googleDriveFolderUrl && (
              <a
                href={school.googleDriveFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#385747] bg-[#e8f3ec] px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Buka Google Drive</span>
                <span className="sm:hidden">Drive</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => handleDownloadWord('tab')}
              disabled={availableIds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#f7f3eb] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Word
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf('tab')}
              disabled={availableIds.length === 0 || pdfBusy}
              className="inline-flex items-center gap-1 rounded-lg bg-[#e8634a] px-3 py-1.5 sm:py-2 text-xs font-semibold text-white hover:bg-[#d25139] disabled:opacity-50"
            >
              <FileDown className="h-3.5 w-3.5" />
              {pdfBusy ? 'Menyiapkan...' : 'PDF (A4)'}
            </button>

            {/* Pilihan Download Semua Modul Ajar / Paket */}
            <div className="relative">
              <button
                type="button"
                disabled={availableIds.length === 0 && allReadyEntries.length === 0}
                onClick={() => setShowDownloadMenu((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#1f2433] bg-[#f7f3eb] px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#ebe4d6] disabled:opacity-50"
              >
                <span>Unduh Semua</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {showDownloadMenu && (
                <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-64 rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-2 shadow-xl space-y-1">
                  <p className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wide text-[#7a7266]">
                    Dokumen Ini ({availableIds.length} komponen)
                  </p>
                  <button
                    type="button"
                    disabled={availableIds.length === 0 || pdfBusy}
                    onClick={() => void handleDownloadPdf('doc-all')}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6] disabled:opacity-50"
                  >
                    <span>Semua Komponen (PDF A4)</span>
                    <FileDown className="h-3.5 w-3.5 text-[#e8634a]" />
                  </button>
                  <button
                    type="button"
                    disabled={availableIds.length === 0}
                    onClick={() => handleDownloadWord('doc-all')}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6] disabled:opacity-50"
                  >
                    <span>Semua Komponen (Word .doc)</span>
                    <Download className="h-3.5 w-3.5 text-[#385747]" />
                  </button>

                  {allReadyEntries.length > 0 && (
                    <>
                      <hr className="my-1 border-[#e5dfd2]" />
                      <p className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wide text-[#7a7266]">
                        Semua Tugas Sekolah ({allReadyEntries.length})
                      </p>
                      <button
                        type="button"
                        disabled={allModulEntries.length === 0 || pdfBusy}
                        onClick={() => void handleDownloadPdf('school-modul')}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6] disabled:opacity-50"
                      >
                        <span>Semua Modul Ajar ({allModulEntries.length}) · PDF</span>
                        <FileDown className="h-3.5 w-3.5 text-[#e8634a]" />
                      </button>
                      <button
                        type="button"
                        disabled={pdfBusy}
                        onClick={() => void handleDownloadPdf('school-all')}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6] disabled:opacity-50"
                      >
                        <span>Semua Perangkat Lengkap · PDF</span>
                        <FileDown className="h-3.5 w-3.5 text-[#1f2433]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadWord('school-all')}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                      >
                        <span>Semua Perangkat · Word (.doc)</span>
                        <Download className="h-3.5 w-3.5 text-[#385747]" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handlePrint()}
              disabled={availableIds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1f2433] px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-white hover:bg-[#2c3346] disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Cetak</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup dokumen"
              className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f7f3eb]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Component filter tabs */}
        <div className="no-print flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[#dfd8ca] bg-[#f7f3eb] px-3.5 sm:px-5 py-2">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
              activeTab === 'all'
                ? 'bg-[#1f2433] text-white'
                : 'bg-white text-[#5c554b] border border-[#dfd8ca] hover:text-[#1e2230]'
            }`}
          >
            Semua ({availableIds.length})
          </button>
          {task.selectedComponents.map((id) => {
            const meta = DOC_COMPONENTS.find((c) => c.id === id);
            const hasContent = Boolean(task.generatedSections[id]);
            return (
              <button
                key={id}
                type="button"
                disabled={!hasContent}
                onClick={() => setActiveTab(id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  activeTab === id
                    ? 'bg-[#e8634a] text-white'
                    : hasContent
                      ? 'bg-white text-[#1e2230] border border-[#dfd8ca] hover:bg-[#f4efe4]'
                      : 'bg-[#eee9df] text-[#9c9488] border border-transparent cursor-not-allowed'
                }`}
              >
                {meta?.shortLabel || id}
                {id === 'promes' ? ' (Lanskap)' : ''}
              </button>
            );
          })}
        </div>

        {actionNotice && (
          <div className="no-print border-b border-[#d4cdc0] bg-[#eef5f0] px-4 sm:px-5 py-2 text-xs font-medium text-[#234d36]">
            {actionNotice}
          </div>
        )}

        {/* Scrollable A4 Document Sheet */}
        <div className="flex-1 overflow-y-auto p-2.5 sm:p-8 print-only-sheet">
          <article
            ref={printSheetRef}
            className={`mx-auto rounded-lg sm:rounded-xl border border-[#d4cdc0] bg-white p-3.5 sm:p-10 shadow-sm print-only-sheet ${
              isViewingPromesOnly
                ? 'max-w-[297mm] print-landscape-only'
                : 'max-w-[210mm]'
            }`}
          >
            <KopHeader
              school={school}
              teacher={teacher}
              meta={{
                subject: task.subject,
                phase: task.phase,
                gradeLevel: task.gradeLevel,
                semester: task.semester,
                topic: task.topic,
                alokasiWaktu: task.alokasiWaktu,
                modelPembelajaran: task.modelPembelajaran,
              }}
            />

            {task.status === 'active' && (
              <div className="mb-6 rounded-lg border border-[#e8634a]/40 bg-[#fdeee9] px-4 py-3 text-xs font-semibold text-[#9a3724]">
                {task.activeStepLabel || 'Guru sedang menyusun dokumen di meja kerja...'}
              </div>
            )}

            {task.status === 'error' && (
              <div className="mb-6 rounded-lg border border-[#d97706] bg-[#fff5df] px-4 py-3 text-xs font-medium text-[#7a4d0e]">
                Terjadi kendala saat menyusun perangkat ajar: {task.errorMessage}
              </div>
            )}

            {visibleIds.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#5c554b]">
                <FileText className="mx-auto mb-2 h-8 w-8 text-[#9c9488]" />
                Dokumen belum dibuat atau masih dalam proses penyusunan.
              </div>
            ) : (
              <div className="space-y-6 sm:space-y-8">
                {visibleIds.map((id) => {
                  const meta = DOC_COMPONENTS.find((c) => c.id === id);
                  const md = task.generatedSections[id] || '';
                  const isPromes = id === 'promes';
                  const isEditingThis = editingSectionId === id;
                  return (
                    <section
                      key={id}
                      className={`border-t border-[#e5dfd2] pt-4 sm:pt-5 first:border-t-0 first:pt-0 ${
                        isPromes
                          ? `${isViewingPromesOnly ? '' : 'print-landscape-section '}doc-promes-wrap`
                          : ''
                      }`}
                    >
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f7f3eb] px-3 sm:px-3.5 py-2 border border-[#e5dfd2]">
                        <h2 className="font-display text-sm sm:text-base font-bold text-[#1e2230]">
                          {meta?.label || id.toUpperCase()}
                        </h2>
                        <div className="flex items-center gap-2">
                          {isPromes && (
                            <span className="rounded bg-[#385747] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                              A4 Lanskap
                            </span>
                          )}
                          {canEditContent && onSaveSection && task.status !== 'active' && !isEditingThis && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSectionId(id);
                                setSectionDraft(md);
                              }}
                              className="no-print inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                            >
                              <Pencil className="h-3 w-3 text-[#385747]" />
                              Edit Isi
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditingThis ? (
                        <div className="no-print space-y-2.5 rounded-lg border border-[#385747]/40 bg-[#faf7f0] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5c554b]">
                            <span>
                              Edit teks Markdown untuk <strong>{meta?.shortLabel || id}</strong> (langsung tersinkron ke Cetak, PDF A4, dan Word).
                            </span>
                          </div>
                          <textarea
                            rows={14}
                            value={sectionDraft}
                            onChange={(e) => setSectionDraft(e.target.value)}
                            className="w-full rounded-lg border border-[#cfc8b8] bg-white p-3 font-mono text-xs leading-relaxed text-[#1e2230] focus:border-[#385747] focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSectionId(null);
                                setSectionDraft('');
                              }}
                              className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs font-semibold text-[#5c554b] hover:bg-[#f3efe6]"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!onSaveSection) return;
                                onSaveSection(task.id, id, sectionDraft);
                                setEditingSectionId(null);
                                setActionNotice(
                                  `Perubahan pada "${meta?.shortLabel || id}" disimpan dan siap dicetak / diekspor.`,
                                );
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#385747] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2c4438]"
                            >
                              <Save className="h-3.5 w-3.5" />
                              Simpan Perubahan
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          className="doc-prose"
                          dangerouslySetInnerHTML={{ __html: markdownToHtml(md) }}
                        />
                      )}
                    </section>
                  );
                })}
              </div>
            )}

            {/* Official Signature Block synced with SchoolIdentity */}
            {visibleIds.length > 0 && (
              <div className="mt-8 sm:mt-10 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-6 sm:gap-8 border-t border-[#d4cdc0] pt-6 sm:pt-8 text-center text-[12px] sm:text-[12.5px] text-[#1e2230] break-inside-avoid">
                <div>
                  <p>Mengetahui,</p>
                  <p>Kepala {school.namaSekolah}</p>
                  <div className="h-12 sm:h-16" />
                  <p className="font-bold underline">{school.kepalaSekolah}</p>
                  <p className="font-mono text-[11px]">NIP. {school.nipKepalaSekolah}</p>
                </div>
                <div>
                  <p>
                    {school.kota}, {school.tanggalPenetapan}
                  </p>
                  <p>{teacher?.role || 'Guru Mata Pelajaran'}</p>
                  <div className="h-12 sm:h-16" />
                  <p className="font-bold underline">{teacher?.name || '-'}</p>
                  <p className="font-mono text-[11px]">
                    NIP. {teacher?.nip || '-'}
                  </p>
                </div>
              </div>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}
