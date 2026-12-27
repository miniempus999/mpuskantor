import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  DOC_COMPONENTS,
  SchoolIdentity,
  TaskStatus,
  TeacherProfile,
  TeacherTask,
} from '../types/school';
import { downloadAllTasksAsWordDoc, downloadAsWordDoc } from '../utils/markdownDoc';
import { downloadAllTasksAsPdf, downloadAsPdfDoc } from '../utils/pdfDoc';

interface TaskArchiveModalProps {
  open: boolean;
  tasks: TeacherTask[];
  teachers: TeacherProfile[];
  school: SchoolIdentity;
  googleDriveFolderUrl?: string;
  canCreateTask?: boolean;
  canManageTask?: (task: TeacherTask) => boolean;
  onClose: () => void;
  onCreateNew: () => void;
  onStartTask: (taskId: string) => void;
  onViewDocument: (taskId: string) => void;
  onDuplicateTask?: (task: TeacherTask) => void;
  onDeleteTask: (taskId: string) => void;
}

const STATUS_LABELS: Record<TaskStatus, { label: string; style: string }> = {
  queued: { label: 'Antrean', style: 'text-[#5c554b]' },
  active: { label: 'Sedang Menyusun', style: 'text-[#c24129] font-bold' },
  review: { label: 'Siap Direview', style: 'text-[#2c5e42] font-bold' },
  done: { label: 'Selesai', style: 'text-[#2f4a6b] font-semibold' },
  error: { label: 'Perlu Ulangi', style: 'text-[#9a5b13] font-semibold' },
};

export function TaskArchiveModal({
  open,
  tasks,
  teachers,
  school,
  googleDriveFolderUrl,
  canCreateTask = true,
  canManageTask,
  onClose,
  onCreateNew,
  onStartTask,
  onViewDocument,
  onDuplicateTask,
  onDeleteTask,
}: TaskArchiveModalProps) {
  const [teacherFilter, setTeacherFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [batchBusy, setBatchBusy] = useState<'all-pdf' | 'modul-pdf' | string | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      tasks.filter((t) => {
        if (teacherFilter !== 'all' && t.teacherId !== teacherFilter) return false;
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        return true;
      }),
    [tasks, teacherFilter, statusFilter],
  );

  const readyEntries = useMemo(
    () =>
      filtered
        .filter((t) =>
          t.selectedComponents.some((id) => Boolean(t.generatedSections[id])),
        )
        .map((task) => ({
          task,
          teacher: teachers.find((g) => g.id === task.teacherId),
        })),
    [filtered, teachers],
  );

  const modulAjarEntries = useMemo(
    () => readyEntries.filter(({ task }) => Boolean(task.generatedSections.modul_ajar)),
    [readyEntries],
  );

  if (!open) return null;

  const handleBatchPdf = async (onlyModulAjar: boolean) => {
    const source = onlyModulAjar ? modulAjarEntries : readyEntries;
    if (source.length === 0 || batchBusy) return;
    setBatchBusy(onlyModulAjar ? 'modul-pdf' : 'all-pdf');
    setBatchNotice(null);
    try {
      await downloadAllTasksAsPdf(
        source,
        school,
        onlyModulAjar ? 'semua-modul-ajar' : 'semua-perangkat-ajar',
        onlyModulAjar ? ['modul_ajar'] : undefined,
      );
      setBatchNotice(
        `${source.length} dokumen berhasil digabung ke 1 file PDF ukuran A4.`,
      );
    } catch (err) {
      setBatchNotice(
        err instanceof Error ? err.message : 'Gagal mengunduh PDF gabungan.',
      );
    } finally {
      setBatchBusy(null);
    }
  };

  const handleBatchWord = (onlyModulAjar: boolean) => {
    const source = onlyModulAjar ? modulAjarEntries : readyEntries;
    if (source.length === 0) return;
    downloadAllTasksAsWordDoc(
      source,
      school,
      onlyModulAjar ? 'semua-modul-ajar' : 'semua-perangkat-ajar',
      onlyModulAjar ? ['modul_ajar'] : undefined,
    );
    setBatchNotice(
      `${source.length} dokumen berhasil digabung ke 1 file Word (.doc) ukuran A4.`,
    );
  };

  const handleSinglePdf = async (task: TeacherTask, teacher?: TeacherProfile) => {
    if (batchBusy) return;
    setBatchBusy(task.id);
    setBatchNotice(null);
    try {
      await downloadAsPdfDoc(task, school, teacher);
    } catch (err) {
      setBatchNotice(
        err instanceof Error ? err.message : 'Gagal mengunduh PDF A4.',
      );
    } finally {
      setBatchBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-0 sm:p-4 no-print">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-xl">
        {/* Header */}
        <div className="flex items-start sm:items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#1e2230] truncate">
              Arsip Modul & Tugas Guru
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5c554b] line-clamp-2">
              Kelola penugasan guru, unduh satuan, atau unduh semua modul ajar sekaligus (A4).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            {googleDriveFolderUrl && (
              <a
                href={googleDriveFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#385747] bg-[#e8f3ec] px-2.5 py-2 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf] whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Buka Google Drive</span>
                <span className="sm:hidden">Drive</span>
              </a>
            )}
            {canCreateTask && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCreateNew();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#e8634a] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d25139] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Tugas Baru</span>
                <span className="sm:hidden">Baru</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup arsip"
              className="inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f4efe4]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filters + Batch Download Semua Modul Ajar */}
        <div className="flex flex-col gap-2.5 border-b border-[#e5dfd2] bg-white px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex flex-1 min-w-[140px] items-center gap-1.5">
              <label className="text-xs font-semibold text-[#5c554b] shrink-0">Guru:</label>
              <select
                value={teacherFilter}
                onChange={(e) => setTeacherFilter(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230]"
              >
                <option value="all">Semua Guru ({teachers.length})</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-1 min-w-[130px] items-center gap-1.5">
              <label className="text-xs font-semibold text-[#5c554b] shrink-0">Status:</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230]"
              >
                <option value="all">Semua Status</option>
                <option value="queued">Antrean</option>
                <option value="active">Sedang Menyusun</option>
                <option value="review">Siap Direview</option>
                <option value="done">Selesai</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#efe9dc]">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#5c554b]">
              Unduh Semua ({readyEntries.length} siap):
            </span>
            <button
              type="button"
              disabled={readyEntries.length === 0 || Boolean(batchBusy)}
              onClick={() => void handleBatchPdf(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1f2433] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2c3346] disabled:opacity-45"
            >
              <FileDown className="h-3.5 w-3.5" />
              {batchBusy === 'all-pdf'
                ? 'Menyiapkan...'
                : 'Semua Perangkat (PDF A4)'}
            </button>
            <button
              type="button"
              disabled={modulAjarEntries.length === 0 || Boolean(batchBusy)}
              onClick={() => void handleBatchPdf(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#e8634a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d25139] disabled:opacity-45"
            >
              <FileDown className="h-3.5 w-3.5" />
              {batchBusy === 'modul-pdf'
                ? 'Menyiapkan...'
                : `Semua Modul Ajar (${modulAjarEntries.length})`}
            </button>
            <button
              type="button"
              disabled={readyEntries.length === 0}
              onClick={() => handleBatchWord(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs font-semibold text-[#1e2230] hover:bg-[#f7f3eb] disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              Semua (.doc Word)
            </button>
          </div>
          {batchNotice && (
            <p className="rounded-lg border border-[#b7dcc3] bg-[#eef5f0] px-3 py-1.5 text-xs font-medium text-[#234d36]">
              {batchNotice}
            </p>
          )}
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#cfc8b8] bg-white p-8 sm:p-10 text-center">
              <p className="font-display text-base font-bold text-[#1e2230]">
                Belum ada tugas sesuai filter
              </p>
              <p className="mt-1 text-xs text-[#5c554b]">
                Buat penugasan perangkat ajar untuk salah satu guru agar langsung dikerjakan di ruang kerjanya.
              </p>
            </div>
          ) : (
            filtered.map((task) => {
              const teacher = teachers.find((g) => g.id === task.teacherId);
              const statusMeta = STATUS_LABELS[task.status];
              const readyCount = task.selectedComponents.filter((id) =>
                Boolean(task.generatedSections[id]),
              ).length;
              const selectedLabels = task.selectedComponents
                .map((id) => DOC_COMPONENTS.find((c) => c.id === id)?.shortLabel || id)
                .join(' · ');

              return (
                <div
                  key={task.id}
                  className="flex flex-col justify-between gap-3 sm:gap-4 rounded-xl border border-[#dfd8ca] bg-white p-3.5 sm:p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className={statusMeta.style}>{statusMeta.label}</span>
                      <span className="text-[#9c9488]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-semibold text-[#1e2230]">
                        {teacher?.name || 'Guru'}
                      </span>
                      <span className="text-[#9c9488]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#5c554b]">
                        {task.phase} / {task.gradeLevel}
                      </span>
                    </div>
                    <h3 className="font-display text-sm sm:text-base font-bold text-[#1e2230]">
                      {task.title}
                    </h3>
                    <p className="text-xs text-[#5c554b]">
                      Komponen ({readyCount}/{task.selectedComponents.length} siap):{' '}
                      <span className="font-medium text-[#1e2230]">
                        {selectedLabels}
                      </span>
                    </p>
                    {task.status === 'active' && task.activeStepLabel && (
                      <p className="text-xs font-medium text-[#e8634a]">
                        {task.activeStepLabel}
                      </p>
                    )}
                    {task.status === 'error' && task.errorMessage && (
                      <p className="text-xs text-[#9a5b13]">{task.errorMessage}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2">
                    {(task.status === 'queued' || task.status === 'error') &&
                      (!canManageTask || canManageTask(task)) && (
                      <button
                        type="button"
                        onClick={() => {
                          onStartTask(task.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#e8634a] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d25139]"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Kerjakan Sekarang
                      </button>
                    )}
                    {readyCount > 0 && (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(batchBusy)}
                          onClick={() => void handleSinglePdf(task, teacher)}
                          title="Unduh PDF (A4)"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#f7f3eb] disabled:opacity-50"
                        >
                          <FileDown className="h-3.5 w-3.5 text-[#e8634a]" />
                          {batchBusy === task.id ? '...' : 'PDF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadAsWordDoc(task, school, teacher)}
                          title="Unduh Word (.doc A4)"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#f7f3eb]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Word
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onViewDocument(task.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1f2433] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2c3346]"
                        >
                          {task.status === 'done' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                          Buka
                        </button>
                      </>
                    )}
                    {canCreateTask && onDuplicateTask && (
                      <button
                        type="button"
                        onClick={() => onDuplicateTask(task)}
                        title="Duplikat & Sesuaikan untuk kelas/semester lain (0 kuota AI)"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#385747] bg-[#e8f3ec] px-2.5 py-2 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf] whitespace-nowrap"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Duplikat
                      </button>
                    )}
                    {(!canManageTask || canManageTask(task)) && (
                      confirmDeleteId === task.id ? (
                        <div className="inline-flex items-center gap-1 rounded-lg border border-[#e3b5ab] bg-[#fdeee9] px-2 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteTask(task.id);
                            }}
                            className="rounded bg-[#b91c1c] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#991b1b] whitespace-nowrap"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded px-1.5 py-1 text-[11px] font-medium text-[#5c554b] hover:bg-white"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(task.id)}
                          aria-label={`Hapus ${task.title}`}
                          title="Hapus perangkat ajar dari arsip"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#e5c9c2] bg-[#fff7f5] px-2.5 py-2 text-xs font-semibold text-[#8b3a2b] hover:bg-[#fdeee9] whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
