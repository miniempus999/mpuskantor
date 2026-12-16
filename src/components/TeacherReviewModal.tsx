import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Eye,
  FileText,
  LocateFixed,
  Plus,
  RefreshCw,
  Save,
  Search,
  X,
} from 'lucide-react';
import {
  CampusItem,
  DOC_COMPONENTS,
  DocComponentId,
  SchoolIdentity,
  TeacherProfile,
  TeacherTask,
} from '../types/school';
import { KopHeader } from './KopHeader';
import { markdownToHtml } from '../utils/markdownDoc';

type ReviewFilter = 'all' | 'review' | 'done' | 'empty';

interface TeacherReviewModalProps {
  open: boolean;
  school: SchoolIdentity;
  teachers: TeacherProfile[];
  campusItems: CampusItem[];
  tasks: TeacherTask[];
  reviewerName: string;
  canReview?: boolean;
  canCreateTaskForTeacher?: (teacherId: string) => boolean;
  initialTeacherId?: string | null;
  onClose: () => void;
  onApproveDone: (taskId: string, note?: string) => void;
  onSaveReviewNote: (taskId: string, note: string) => void;
  onRequestRevision: (taskId: string, note: string) => void;
  onOpenDocument: (taskId: string) => void;
  onCreateTaskForTeacher: (teacherId: string) => void;
  onFocusTeacher3D: (teacherId: string) => void;
}

const STATUS_TEXT: Record<TeacherTask['status'], { label: string; tone: string }> = {
  queued: { label: 'Antrean', tone: 'bg-[#eee8dc] text-[#5c554b]' },
  active: { label: 'Menyusun', tone: 'bg-[#fdeee9] text-[#a33b27]' },
  review: { label: 'Menunggu Review', tone: 'bg-[#fff3d6] text-[#8a5708]' },
  done: { label: 'Disetujui', tone: 'bg-[#e6f2eb] text-[#234d36]' },
  error: { label: 'Kendala', tone: 'bg-[#fdeaea] text-[#9b2c2c]' },
};

export function TeacherReviewModal({
  open,
  school,
  teachers,
  campusItems,
  tasks,
  reviewerName,
  canReview = true,
  canCreateTaskForTeacher,
  initialTeacherId,
  onClose,
  onApproveDone,
  onSaveReviewNote,
  onRequestRevision,
  onOpenDocument,
  onCreateTaskForTeacher,
  onFocusTeacher3D,
}: TeacherReviewModalProps) {
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [activeComp, setActiveComp] = useState<DocComponentId>('modul_ajar');
  const [noteDraft, setNoteDraft] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [mobilePane, setMobilePane] = useState<'list' | 'detail'>('list');

  const buildingMap = useMemo(() => {
    const map = new Map<string, CampusItem>();
    for (const item of campusItems) map.set(item.id, item);
    return map;
  }, [campusItems]);

  const tasksByTeacher = useMemo(() => {
    const map = new Map<string, TeacherTask[]>();
    for (const t of tasks) {
      const arr = map.get(t.teacherId) || [];
      arr.push(t);
      map.set(t.teacherId, arr);
    }
    return map;
  }, [tasks]);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((teacher) => {
      const list = tasksByTeacher.get(teacher.id) || [];
      if (filter === 'review' && !list.some((t) => t.status === 'review')) return false;
      if (filter === 'done' && !list.some((t) => t.status === 'done')) return false;
      if (filter === 'empty' && list.length > 0) return false;
      if (!q) return true;
      const inTeacher =
        teacher.name.toLowerCase().includes(q) ||
        teacher.subject.toLowerCase().includes(q) ||
        teacher.role.toLowerCase().includes(q);
      const inTask = list.some(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.topic.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q),
      );
      return inTeacher || inTask;
    });
  }, [teachers, tasksByTeacher, filter, search]);

  // Sync default selected teacher when opening
  useEffect(() => {
    if (!open) return;
    if (initialTeacherId && teachers.some((t) => t.id === initialTeacherId)) {
      setSelectedTeacherId(initialTeacherId);
      setMobilePane('detail');
      return;
    }
    setMobilePane('list');
    const firstWithReview = teachers.find((t) =>
      (tasksByTeacher.get(t.id) || []).some((tk) => tk.status === 'review'),
    );
    setSelectedTeacherId((prev) => {
      if (prev && teachers.some((t) => t.id === prev)) return prev;
      return firstWithReview?.id || teachers[0]?.id || null;
    });
  }, [open, initialTeacherId, teachers, tasksByTeacher]);

  // Ensure selectedTeacherId remains valid within filtered list if user switches filter
  useEffect(() => {
    if (!open) return;
    if (filteredTeachers.length === 0) {
      setSelectedTeacherId(null);
      return;
    }
    if (!selectedTeacherId || !filteredTeachers.some((t) => t.id === selectedTeacherId)) {
      setSelectedTeacherId(filteredTeachers[0].id);
    }
  }, [open, filteredTeachers, selectedTeacherId]);

  const activeTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedTeacherId) || null,
    [teachers, selectedTeacherId],
  );

  const teacherTasks = useMemo(
    () => (activeTeacher ? tasksByTeacher.get(activeTeacher.id) || [] : []),
    [activeTeacher, tasksByTeacher],
  );

  // Sync selected task for active teacher
  useEffect(() => {
    if (teacherTasks.length === 0) {
      setSelectedTaskId(null);
      return;
    }
    if (!selectedTaskId || !teacherTasks.some((t) => t.id === selectedTaskId)) {
      const prioritized =
        teacherTasks.find((t) => t.status === 'review') ||
        teacherTasks.find((t) => t.status === 'active') ||
        teacherTasks[0];
      setSelectedTaskId(prioritized.id);
    }
  }, [teacherTasks, selectedTaskId]);

  const activeTask = useMemo(
    () => teacherTasks.find((t) => t.id === selectedTaskId) || null,
    [teacherTasks, selectedTaskId],
  );

  // Sync active component tab & note draft when activeTask changes
  useEffect(() => {
    if (!activeTask) {
      setNoteDraft('');
      return;
    }
    setNoteDraft(activeTask.reviewNote || '');
    setSavedNotice(false);
    const available = activeTask.selectedComponents.filter((id) =>
      Boolean(activeTask.generatedSections[id]),
    );
    if (available.length > 0 && !available.includes(activeComp)) {
      setActiveComp(available[0]);
    } else if (
      available.length === 0 &&
      activeTask.selectedComponents.length > 0 &&
      !activeTask.selectedComponents.includes(activeComp)
    ) {
      setActiveComp(activeTask.selectedComponents[0]);
    }
  }, [activeTask?.id]);

  if (!open) return null;

  const totalReview = tasks.filter((t) => t.status === 'review').length;
  const totalDone = tasks.filter((t) => t.status === 'done').length;
  const totalActive = tasks.filter((t) => t.status === 'active').length;

  const activeBuilding = activeTeacher ? buildingMap.get(activeTeacher.buildingId) : undefined;
  const availableSectionIds = activeTask
    ? activeTask.selectedComponents.filter((id) => Boolean(activeTask.generatedSections[id]))
    : [];
  const activeMarkdown = activeTask?.generatedSections[activeComp] || '';
  const activeCompMeta = DOC_COMPONENTS.find((c) => c.id === activeComp);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-0 sm:p-4">
      <div className="flex h-[100dvh] sm:h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2.5 border-b border-[#dfd8ca] bg-[#f7f3eb] px-3.5 sm:px-5 py-2.5 sm:py-3.5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-[#385747] text-white">
              <ClipboardCheck className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-lg font-bold text-[#1e2230] truncate">
                Review Guru & Perangkat Ajar
              </h2>
              <p className="text-[11px] sm:text-xs text-[#5c554b] truncate">
                {school.namaSekolah} · {teachers.length} guru · {totalReview} review · {totalDone} disetujui
                {totalActive > 0 ? ` · ${totalActive} disusun` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup tampilan review guru"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mobile Pane Switcher */}
        <div className="flex md:hidden border-b border-[#e5dfd2] bg-[#f7f3eb] px-3.5 py-1.5 gap-2">
          <button
            type="button"
            onClick={() => setMobilePane('list')}
            className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              mobilePane === 'list'
                ? 'bg-[#1f2433] text-white'
                : 'border border-[#dfd8ca] bg-white text-[#5c554b]'
            }`}
          >
            Daftar Guru ({filteredTeachers.length})
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('detail')}
            className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors truncate ${
              mobilePane === 'detail'
                ? 'bg-[#385747] text-white'
                : 'border border-[#dfd8ca] bg-white text-[#5c554b]'
            }`}
          >
            Tinjau: {activeTeacher ? activeTeacher.name.split(',')[0] : 'Dokumen'}
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div
          className={`${
            mobilePane === 'detail' ? 'hidden md:flex' : 'flex'
          } flex-wrap items-center justify-between gap-2 border-b border-[#e5dfd2] bg-[#fffcf5] px-3.5 sm:px-5 py-2`}
        >
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'all', label: `Semua Guru (${teachers.length})` },
                {
                  id: 'review',
                  label: `Perlu Review (${
                    teachers.filter((t) =>
                      (tasksByTeacher.get(t.id) || []).some((tk) => tk.status === 'review'),
                    ).length
                  })`,
                },
                {
                  id: 'done',
                  label: `Sudah Disetujui (${
                    teachers.filter((t) =>
                      (tasksByTeacher.get(t.id) || []).some((tk) => tk.status === 'done'),
                    ).length
                  })`,
                },
                {
                  id: 'empty',
                  label: `Belum Ada Tugas (${
                    teachers.filter((t) => (tasksByTeacher.get(t.id) || []).length === 0).length
                  })`,
                },
              ] as { id: ReviewFilter; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === opt.id
                    ? 'border-[#385747] bg-[#385747] text-white'
                    : 'border-[#dfd8ca] bg-white text-[#5c554b] hover:bg-[#f3efe6] hover:text-[#1e2230]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8c8478]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari guru, mapel, topik..."
              className="w-full rounded-lg border border-[#cfc8b8] bg-white py-1.5 pl-8 pr-3 text-xs text-[#1e2230] placeholder:text-[#8c8478] focus:border-[#385747] focus:outline-none"
            />
          </div>
        </div>

        {/* 2-Pane Body */}
        <div className="flex flex-1 min-h-0 flex-col md:flex-row overflow-hidden">
          {/* Left Pane: Teacher List */}
          <aside
            className={`${
              mobilePane === 'detail' ? 'hidden md:block' : 'flex-1 md:flex-none'
            } w-full md:w-80 lg:w-[340px] shrink-0 overflow-y-auto border-b md:border-b-0 md:border-r border-[#dfd8ca] bg-[#f7f3eb]/65 p-3 space-y-2`}
          >
            {filteredTeachers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#cfc8b8] bg-white p-6 text-center text-xs text-[#5c554b]">
                Tidak ada guru yang cocok dengan filter ini.
              </div>
            ) : (
              filteredTeachers.map((teacher) => {
                const list = tasksByTeacher.get(teacher.id) || [];
                const revCount = list.filter((t) => t.status === 'review').length;
                const doneCount = list.filter((t) => t.status === 'done').length;
                const actCount = list.filter((t) => t.status === 'active').length;
                const isSelected = teacher.id === activeTeacher?.id;
                const bldg = buildingMap.get(teacher.buildingId);

                return (
                  <button
                    key={teacher.id}
                    type="button"
                    onClick={() => {
                      setSelectedTeacherId(teacher.id);
                      setMobilePane('detail');
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-[#385747] bg-white shadow-sm'
                        : 'border-[#e2dbcd] bg-[#fffcf5] hover:border-[#cfc8b8] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                        style={{ backgroundColor: teacher.outfitColor || '#385747' }}
                      >
                        {teacher.initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#1e2230] truncate">
                            {teacher.name}
                          </p>
                          {revCount > 0 && (
                            <span className="shrink-0 rounded bg-[#fff3d6] px-1.5 py-0.5 text-[10px] font-bold text-[#8a5708]">
                              {revCount} review
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#5c554b] truncate">
                          {teacher.role} · {teacher.subject}
                        </p>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-[#7a7266]">
                          <span className="truncate">{bldg?.label || 'Kampus Sekolah'}</span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {actCount > 0
                              ? `${actCount} menyusun`
                              : list.length === 0
                                ? '0 tugas'
                                : `${doneCount}/${list.length} selesai`}
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </aside>

          {/* Right Pane: Selected Teacher Review Workspace */}
          <section
            className={`${
              mobilePane === 'list' ? 'hidden md:flex' : 'flex'
            } flex-1 min-w-0 flex-col overflow-hidden bg-[#f3efe6]/45`}
          >
            {!activeTeacher ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-sm text-[#5c554b]">
                <ClipboardCheck className="mb-2 h-10 w-10 text-[#9c9488]" />
                Pilih guru dari daftar untuk meninjau perangkat ajarnya.
              </div>
            ) : (
              <>
                {/* Teacher Profile Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#dfd8ca] bg-[#fffcf5] px-3.5 sm:px-5 py-2.5 sm:py-3">
                  <div className="min-w-0 flex items-start gap-2">
                    <button
                      type="button"
                      onClick={() => setMobilePane('list')}
                      className="md:hidden mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2 py-1 text-[11px] font-semibold text-[#1e2230]"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      Guru
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <h3 className="font-display text-sm sm:text-base font-bold text-[#1e2230]">
                          {activeTeacher.name}
                        </h3>
                        <span className="rounded bg-[#efe9dc] px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-[#4e483f]">
                          {activeTeacher.role}
                        </span>
                      </div>
                      <p className="text-[11px] sm:text-xs text-[#5c554b] truncate">
                        NIP. {activeTeacher.nip || '-'} · {activeTeacher.subject} ·{' '}
                        {activeTeacher.phase} ({activeTeacher.gradeLevel})
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onFocusTeacher3D(activeTeacher.id);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                    >
                      <LocateFixed className="h-3.5 w-3.5 text-[#385747]" />
                      <span className="hidden sm:inline">Lihat di 3D</span>
                      <span className="sm:hidden">3D</span>
                    </button>
                    {(!canCreateTaskForTeacher || canCreateTaskForTeacher(activeTeacher.id)) && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onCreateTaskForTeacher(activeTeacher.id);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#e8634a] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d25139]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Tugas Baru
                      </button>
                    )}
                  </div>
                </div>

                {(activeTeacher.schedules || []).length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-[#e5dfd2] bg-[#faf7f0] px-3.5 sm:px-5 py-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#385747] shrink-0">
                      <CalendarClock className="h-3.5 w-3.5" />
                      Jadwal:
                    </span>
                    {(activeTeacher.schedules || []).map((slot) => {
                      const loc = slot.buildingId ? buildingMap.get(slot.buildingId) : activeBuilding;
                      return (
                        <span
                          key={slot.id}
                          className="shrink-0 rounded-md border border-[#e2dbcd] bg-white px-2 py-0.5 text-[#1e2230]"
                        >
                          <strong>{slot.day}</strong> {slot.startTime}–{slot.endTime} · {slot.activity}
                          {loc ? ` (${loc.label})` : ''}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Task Picker Strip */}
                {teacherTasks.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                    <FileText className="mb-2 h-10 w-10 text-[#a8a093]" />
                    <p className="text-sm font-semibold text-[#1e2230]">
                      {activeTeacher.name} belum memiliki perangkat ajar.
                    </p>
                    <p className="mt-1 max-w-md text-xs text-[#5c554b]">
                      Buat tugas CP, TP, ATP, Prota, Promes, Modul Ajar, Bahan Ajar, LKPD, atau
                      Asesmen agar guru segera menyusunnya di ruang kerja 3D.
                    </p>
                    {(!canCreateTaskForTeacher || canCreateTaskForTeacher(activeTeacher.id)) && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onCreateTaskForTeacher(activeTeacher.id);
                        }}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#e8634a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d25139]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Buat Perangkat Ajar untuk Guru Ini
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-[#e5dfd2] bg-[#f7f3eb] px-3.5 sm:px-5 py-2">
                      {teacherTasks.map((tk) => {
                        const st = STATUS_TEXT[tk.status];
                        const isCur = tk.id === activeTask?.id;
                        return (
                          <button
                            key={tk.id}
                            type="button"
                            onClick={() => setSelectedTaskId(tk.id)}
                            className={`flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs whitespace-nowrap transition-colors ${
                              isCur
                                ? 'border-[#1f2433] bg-[#1f2433] text-white'
                                : 'border-[#dfd8ca] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                            }`}
                          >
                            <span className="font-semibold max-w-[160px] sm:max-w-[200px] truncate">{tk.title}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                isCur ? 'bg-white/20 text-white' : st.tone
                              }`}
                            >
                              {st.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {activeTask && (
                      <>
                        {/* Component Tabs */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5dfd2] bg-[#fffcf5] px-3.5 sm:px-5 py-2">
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
                            {activeTask.selectedComponents.map((id) => {
                              const meta = DOC_COMPONENTS.find((c) => c.id === id);
                              const hasData = Boolean(activeTask.generatedSections[id]);
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  disabled={!hasData}
                                  onClick={() => setActiveComp(id)}
                                  className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                                    activeComp === id
                                      ? 'bg-[#e8634a] text-white'
                                      : hasData
                                        ? 'border border-[#dfd8ca] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                                        : 'bg-[#eee9df] text-[#9c9488] cursor-not-allowed'
                                  }`}
                                >
                                  {meta?.shortLabel || id}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex items-center gap-2">
                            {school.googleDriveFolderUrl && (
                              <a
                                href={school.googleDriveFolderUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#385747] bg-[#e8f3ec] px-3 py-1 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf] whitespace-nowrap"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Buka Drive
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenDocument(activeTask.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-3 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Buka Cetak / PDF / Word
                            </button>
                          </div>
                        </div>

                        {/* Preview Paper */}
                        <div className="flex-1 overflow-y-auto p-2.5 sm:p-5">
                          <div className="mx-auto max-w-4xl rounded-xl border border-[#d4cdc0] bg-white p-3.5 sm:p-7 shadow-sm">
                            <KopHeader
                              school={school}
                              teacher={activeTeacher}
                              meta={{
                                subject: activeTask.subject,
                                phase: activeTask.phase,
                                gradeLevel: activeTask.gradeLevel,
                                semester: activeTask.semester,
                                topic: activeTask.topic,
                                alokasiWaktu: activeTask.alokasiWaktu,
                                modelPembelajaran: activeTask.modelPembelajaran,
                              }}
                            />

                            {activeTask.status === 'active' && (
                              <div className="mb-4 rounded-lg border border-[#e8634a]/40 bg-[#fdeee9] px-4 py-2.5 text-xs font-semibold text-[#9a3724]">
                                {activeTask.activeStepLabel ||
                                  'Guru sedang menyusun dokumen di ruang kerja 3D...'}
                              </div>
                            )}

                            {availableSectionIds.length === 0 ? (
                              <div className="py-10 text-center text-xs text-[#5c554b]">
                                Komponen dokumen belum selesai disusun. Klik{' '}
                                <strong>Revisi / Buat Ulang AI</strong> di bawah untuk menyusun.
                              </div>
                            ) : activeMarkdown ? (
                              <div className={activeComp === 'promes' ? 'doc-promes-wrap' : ''}>
                                <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-[#e5dfd2] bg-[#f7f3eb] px-3.5 py-2">
                                  <h4 className="font-display text-sm font-bold text-[#1e2230]">
                                    {activeCompMeta?.label || activeComp.toUpperCase()}
                                  </h4>
                                  {activeComp === 'promes' && (
                                    <span className="rounded bg-[#385747] px-2 py-0.5 text-[10px] font-bold text-white">
                                      A4 Lanskap
                                    </span>
                                  )}
                                </div>
                                <div
                                  className="doc-prose"
                                  dangerouslySetInnerHTML={{
                                    __html: markdownToHtml(activeMarkdown),
                                  }}
                                />
                              </div>
                            ) : (
                              <div className="py-8 text-center text-xs text-[#5c554b]">
                                Pilih tab komponen di atas yang sudah tersedia.
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Review Decision Footer */}
                        <div className="border-t border-[#dfd8ca] bg-[#fffcf5] px-3.5 sm:px-5 py-2.5 sm:py-3.5">
                          {canReview ? (
                            <div className="flex flex-col gap-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label
                                  htmlFor="review-note-input"
                                  className="text-xs font-bold text-[#1e2230]"
                                >
                                  Catatan Review Kepala Sekolah / Penilai
                                </label>
                                {activeTask.reviewedAt && (
                                  <span className="text-[11px] text-[#5c554b]">
                                    Terakhir direview oleh{' '}
                                    <strong className="text-[#1e2230]">
                                      {activeTask.reviewedBy || reviewerName}
                                    </strong>{' '}
                                    ({new Date(activeTask.reviewedAt).toLocaleString('id-ID')})
                                  </span>
                                )}
                              </div>

                              <textarea
                                id="review-note-input"
                                rows={2}
                                value={noteDraft}
                                onChange={(e) => {
                                  setNoteDraft(e.target.value);
                                  setSavedNotice(false);
                                }}
                                placeholder="Tulis catatan evaluasi, saran perbaikan LKPD/asesmen, atau apresiasi untuk guru..."
                                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-xs text-[#1e2230] placeholder:text-[#8c8478] focus:border-[#385747] focus:outline-none"
                              />

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-[11px] text-[#385747] font-semibold">
                                  {savedNotice
                                    ? 'Catatan review tersimpan.'
                                    : `Penilai aktif: ${reviewerName}`}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSaveReviewNote(activeTask.id, noteDraft.trim());
                                      setSavedNotice(true);
                                    }}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                                  >
                                    <Save className="h-3.5 w-3.5" />
                                    Simpan Catatan
                                  </button>
                                  <button
                                    type="button"
                                    disabled={activeTask.status === 'active'}
                                    onClick={() => {
                                      onRequestRevision(activeTask.id, noteDraft.trim());
                                      onClose();
                                    }}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6b8ad] bg-[#fdeee9] px-3 py-2 text-xs font-semibold text-[#9a3724] hover:bg-[#fbdcd3] disabled:opacity-50"
                                  >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    Revisi & Susun Ulang AI
                                  </button>
                                  <button
                                    type="button"
                                    disabled={activeTask.status === 'active'}
                                    onClick={() => {
                                      onApproveDone(activeTask.id, noteDraft.trim());
                                      setSavedNotice(true);
                                    }}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#385747] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2c4438] disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    {activeTask.status === 'done'
                                      ? 'Perbarui Persetujuan'
                                      : 'Setujui & Selesai'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1.5 text-xs text-[#5c554b]">
                              {activeTask.reviewNote && (
                                <div className="rounded-lg border border-[#e2dbcd] bg-white px-3 py-2 text-[#1e2230]">
                                  <p className="text-[11px] font-bold text-[#385747]">
                                    Catatan Penilai ({activeTask.reviewedBy || 'Kepala Sekolah'}):
                                  </p>
                                  <p className="mt-0.5">{activeTask.reviewNote}</p>
                                </div>
                              )}
                              <p className="text-[11px]">
                                Masuk sebagai <strong>Kepala Sekolah</strong>, <strong>Admin Sekolah</strong>, atau <strong>Superadmin</strong> untuk menyetujui atau memberi revisi perangkat ajar.
                              </p>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
