import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  LocateFixed,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  DOC_COMPONENTS,
  DocComponentId,
  SchoolIdentity,
  TeacherProfile,
  TeacherTask,
} from '../types/school';

interface ComplianceDashboardModalProps {
  open: boolean;
  school: SchoolIdentity;
  teachers: TeacherProfile[];
  tasks: TeacherTask[];
  canCreateTaskForTeacher?: (teacherId: string) => boolean;
  onCreateTaskForTeacher: (teacherId: string) => void;
  onOpenReviewTeacher: (teacherId: string) => void;
  onOpenDocument: (taskId: string) => void;
  onFocusTeacher3D: (teacherId: string) => void;
  onClose: () => void;
}

type StatusFilter = 'all' | 'complete' | 'review' | 'incomplete';

export function ComplianceDashboardModal({
  open,
  school,
  teachers,
  tasks,
  canCreateTaskForTeacher,
  onCreateTaskForTeacher,
  onOpenReviewTeacher,
  onOpenDocument,
  onFocusTeacher3D,
  onClose,
}: ComplianceDashboardModalProps) {
  const [semesterFilter, setSemesterFilter] = useState<'all' | 'Ganjil (1)' | 'Genap (2)'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  const teacherStats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers
      .map((teacher) => {
        const ownTasks = tasks.filter(
          (t) =>
            t.teacherId === teacher.id &&
            (semesterFilter === 'all' || t.semester === semesterFilter),
        );

        const compStatus: Record<DocComponentId, 'done' | 'review' | 'active' | 'none'> = {
          cp: 'none',
          tp: 'none',
          atp: 'none',
          prota: 'none',
          promes: 'none',
          modul_ajar: 'none',
          bahan_ajar: 'none',
          lkpd: 'none',
          asesmen: 'none',
        };

        const priority = { none: 0, active: 1, review: 2, done: 3 };
        let latestReadyTask: TeacherTask | null = null;

        for (const t of ownTasks) {
          for (const cid of DOC_COMPONENTS.map((c) => c.id)) {
            const hasContent = Boolean(t.generatedSections[cid]);
            const candidate: 'done' | 'review' | 'active' | 'none' =
              hasContent && t.status === 'done'
                ? 'done'
                : hasContent
                  ? 'review'
                  : t.status === 'active'
                    ? 'active'
                    : 'none';
            if (priority[candidate] > priority[compStatus[cid]]) {
              compStatus[cid] = candidate;
            }
          }
          if (
            !latestReadyTask &&
            t.selectedComponents.some((cid) => Boolean(t.generatedSections[cid]))
          ) {
            latestReadyTask = t;
          }
        }

        const readyCount = Object.values(compStatus).filter(
          (s) => s === 'done' || s === 'review',
        ).length;
        const doneCount = Object.values(compStatus).filter((s) => s === 'done').length;
        const reviewTasksCount = ownTasks.filter((t) => t.status === 'review').length;
        const pct = Math.round((readyCount / DOC_COMPONENTS.length) * 100);

        return {
          teacher,
          ownTasks,
          compStatus,
          readyCount,
          doneCount,
          reviewTasksCount,
          pct,
          latestReadyTask,
        };
      })
      .filter((row) => {
        if (statusFilter === 'complete' && row.pct < 100) return false;
        if (statusFilter === 'review' && row.reviewTasksCount === 0) return false;
        if (statusFilter === 'incomplete' && row.pct === 100) return false;
        if (!q) return true;
        return (
          row.teacher.name.toLowerCase().includes(q) ||
          row.teacher.subject.toLowerCase().includes(q) ||
          row.teacher.gradeLevel.toLowerCase().includes(q)
        );
      });
  }, [teachers, tasks, semesterFilter, statusFilter, search]);

  const schoolSummary = useMemo(() => {
    const totalTeachers = teachers.length;
    const allTasksFiltered = tasks.filter(
      (t) => semesterFilter === 'all' || t.semester === semesterFilter,
    );
    const doneTasks = allTasksFiltered.filter((t) => t.status === 'done').length;
    const reviewTasks = allTasksFiltered.filter((t) => t.status === 'review').length;
    const avgPct =
      teacherStats.length > 0
        ? Math.round(
            teacherStats.reduce((sum, r) => sum + r.pct, 0) / teacherStats.length,
          )
        : 0;
    return {
      totalTeachers,
      totalTasks: allTasksFiltered.length,
      doneTasks,
      reviewTasks,
      avgPct,
    };
  }, [teachers.length, tasks, semesterFilter, teacherStats]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-0 sm:p-4 no-print">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#1e2230] flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-[#385747] shrink-0" />
              Rekap Kelengkapan Perangkat Guru — {school.namaSekolah}
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5c554b]">
              Pantau persentase kelengkapan 9 komponen Kurikulum Merdeka, status persetujuan Kepala Sekolah, dan tindak lanjutnya.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dashboard kelengkapan"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f4efe4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Flat Single-Elevation KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#dfd8ca] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5c554b]">
                Rata-rata Kelengkapan
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#385747] tabular-nums">
                {schoolSummary.avgPct}%
              </p>
              <p className="mt-0.5 text-[11px] text-[#5c554b]">
                dari 9 komponen wajib
              </p>
            </div>
            <div className="rounded-xl border border-[#dfd8ca] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5c554b]">
                Dokumen Disetujui
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#16A34A] tabular-nums">
                {schoolSummary.doneTasks}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5c554b] tabular-nums">
                total {schoolSummary.totalTasks} tugas tersimpan
              </p>
            </div>
            <div className="rounded-xl border border-[#dfd8ca] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5c554b]">
                Menunggu Review
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#D97706] tabular-nums">
                {schoolSummary.reviewTasks}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5c554b]">
                perlu pemeriksaan Kepsek
              </p>
            </div>
            <div className="rounded-xl border border-[#dfd8ca] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5c554b]">
                Tenaga Pendidik
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#1e2230] tabular-nums">
                {schoolSummary.totalTeachers}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5c554b]">
                {school.tahunAjaran}
              </p>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#dfd8ca] bg-white p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7a7266]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama guru, mata pelajaran, atau kelas..."
                className="w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] pl-8 pr-3 py-1.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={semesterFilter}
                onChange={(e) =>
                  setSemesterFilter(e.target.value as 'all' | 'Ganjil (1)' | 'Genap (2)')
                }
                className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="all">Semua Semester</option>
                <option value="Ganjil (1)">Ganjil (1)</option>
                <option value="Genap (2)">Genap (2)</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="all">Semua Guru</option>
                <option value="complete">Lengkap (100%)</option>
                <option value="review">Ada Menunggu Review</option>
                <option value="incomplete">Belum Lengkap</option>
              </select>
            </div>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#5c554b]">
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono font-bold text-[#16A34A]">✓</span> Disetujui Kepsek
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono font-bold text-[#D97706]">●</span> Siap Direview
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono font-bold text-[#DC2626]">⋯</span> Sedang Disusun
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono text-[#9c9488]">—</span> Belum Dibuat
            </span>
          </div>

          {/* Matrix Table */}
          <div className="overflow-x-auto rounded-xl border border-[#dfd8ca] bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e5dfd2] bg-[#f7f3eb] text-[11px] font-bold uppercase tracking-wide text-[#5c554b]">
                  <th className="px-3 py-2.5">Guru & Mapel</th>
                  {DOC_COMPONENTS.map((comp) => (
                    <th
                      key={comp.id}
                      title={comp.label}
                      className="px-2 py-2.5 text-center whitespace-nowrap"
                    >
                      {comp.shortLabel}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Lengkap</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Tindak Lanjut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe9dc]">
                {teacherStats.length === 0 ? (
                  <tr>
                    <td
                      colSpan={DOC_COMPONENTS.length + 3}
                      className="px-4 py-8 text-center text-[#5c554b]"
                    >
                      Tidak ada guru yang cocok dengan filter pencarian.
                    </td>
                  </tr>
                ) : (
                  teacherStats.map((row) => {
                    const canCreate = canCreateTaskForTeacher?.(row.teacher.id) ?? false;
                    return (
                      <tr key={row.teacher.id} className="hover:bg-[#faf7ef]">
                        <td className="px-3 py-2.5 min-w-[200px]">
                          <p className="font-semibold text-[#1e2230]">{row.teacher.name}</p>
                          <p className="text-[11px] text-[#5c554b]">
                            {row.teacher.subject} · {row.teacher.gradeLevel}
                          </p>
                        </td>
                        {DOC_COMPONENTS.map((comp) => {
                          const st = row.compStatus[comp.id];
                          return (
                            <td
                              key={comp.id}
                              className="px-2 py-2.5 text-center font-mono text-sm"
                              title={`${comp.label}: ${
                                st === 'done'
                                  ? 'Disetujui'
                                  : st === 'review'
                                    ? 'Siap Direview'
                                    : st === 'active'
                                      ? 'Sedang Disusun'
                                      : 'Belum Ada'
                              }`}
                            >
                              {st === 'done' ? (
                                <span className="font-bold text-[#16A34A]">✓</span>
                              ) : st === 'review' ? (
                                <span className="font-bold text-[#D97706]">●</span>
                              ) : st === 'active' ? (
                                <span className="font-bold text-[#DC2626]">⋯</span>
                              ) : (
                                <span className="text-[#b8b1a5]">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                          <span
                            className={
                              row.pct >= 85
                                ? 'text-[#16A34A]'
                                : row.pct >= 45
                                  ? 'text-[#D97706]'
                                  : 'text-[#5c554b]'
                            }
                          >
                            {row.readyCount}/9 ({row.pct}%)
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onFocusTeacher3D(row.teacher.id);
                              }}
                              title="Lihat di Kampus 3D"
                              className="rounded border border-[#cfc8b8] bg-white p-1.5 text-[#1e2230] hover:bg-[#f3efe6]"
                            >
                              <LocateFixed className="h-3.5 w-3.5" />
                            </button>
                            {row.latestReadyTask && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenDocument(row.latestReadyTask!.id);
                                }}
                                title="Buka dokumen terbaru"
                                className="inline-flex items-center gap-1 rounded border border-[#cfc8b8] bg-white px-2 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                              >
                                <CheckCircle2 className="h-3 w-3 text-[#385747]" />
                                Buka
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenReviewTeacher(row.teacher.id);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[#385747] bg-[#e8f3ec] px-2 py-1 text-[11px] font-semibold text-[#224733] hover:bg-[#d8ebdf]"
                            >
                              <ClipboardCheck className="h-3 w-3" />
                              Review
                            </button>
                            {canCreate && row.pct < 100 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onCreateTaskForTeacher(row.teacher.id);
                                }}
                                title="Lengkapi perangkat guru ini"
                                className="inline-flex items-center gap-1 rounded bg-[#e8634a] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#d25139]"
                              >
                                <Plus className="h-3 w-3" />
                                Lengkapi
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
