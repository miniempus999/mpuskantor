import React, { useEffect, useState } from 'react';
import { Copy, Sparkles, X } from 'lucide-react';
import {
  DOC_COMPONENTS,
  DocComponentId,
  TeacherProfile,
  TeacherTask,
} from '../types/school';

interface DuplicateTaskModalProps {
  open: boolean;
  sourceTask: TeacherTask | null;
  teachers: TeacherProfile[];
  lockedTeacherId?: string | null;
  onClose: () => void;
  onConfirmDuplicate: (newTask: TeacherTask) => void;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function adaptText(
  raw: string,
  pairs: Array<{ from: string; to: string }>,
): string {
  let out = raw;
  for (const { from, to } of pairs) {
    const f = from.trim();
    const t = to.trim();
    if (!f || !t || f.toLowerCase() === t.toLowerCase()) continue;
    const re = new RegExp(escapeRegExp(f), 'gi');
    out = out.replace(re, t);
  }
  return out;
}

export function DuplicateTaskModal({
  open,
  sourceTask,
  teachers,
  lockedTeacherId,
  onClose,
  onConfirmDuplicate,
}: DuplicateTaskModalProps) {
  const [teacherId, setTeacherId] = useState('');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [phase, setPhase] = useState('Fase B');
  const [gradeLevel, setGradeLevel] = useState('');
  const [semester, setSemester] = useState('Ganjil (1)');
  const [topic, setTopic] = useState('');
  const [alokasiWaktu, setAlokasiWaktu] = useState('');
  const [replaceKeywords, setReplaceKeywords] = useState(true);
  const [openImmediately, setOpenImmediately] = useState(true);

  useEffect(() => {
    if (!open || !sourceTask) return;
    setTeacherId(lockedTeacherId || sourceTask.teacherId);
    setTitle(`${sourceTask.title} (Salinan)`);
    setSubject(sourceTask.subject);
    setPhase(sourceTask.phase);
    setGradeLevel(sourceTask.gradeLevel);
    setSemester(sourceTask.semester);
    setTopic(sourceTask.topic);
    setAlokasiWaktu(sourceTask.alokasiWaktu);
    setReplaceKeywords(true);
    setOpenImmediately(true);
  }, [open, sourceTask, lockedTeacherId]);

  if (!open || !sourceTask) return null;

  const readyCount = sourceTask.selectedComponents.filter((id) =>
    Boolean(sourceTask.generatedSections[id]),
  ).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nowIso = new Date().toISOString();
    const pairs = replaceKeywords
      ? [
          { from: sourceTask.topic, to: topic },
          { from: sourceTask.subject, to: subject },
          { from: sourceTask.gradeLevel, to: gradeLevel },
          { from: sourceTask.phase, to: phase },
          { from: sourceTask.semester, to: semester },
          { from: sourceTask.alokasiWaktu, to: alokasiWaktu },
        ]
      : [];

    const nextSections: Partial<Record<DocComponentId, string>> = {};
    for (const cid of sourceTask.selectedComponents) {
      const content = sourceTask.generatedSections[cid];
      if (typeof content === 'string' && content.trim()) {
        nextSections[cid] = replaceKeywords ? adaptText(content, pairs) : content;
      }
    }

    const cloned: TeacherTask = {
      ...sourceTask,
      id: `task-${Date.now()}`,
      teacherId: lockedTeacherId || teacherId || sourceTask.teacherId,
      title: title.trim() || `${sourceTask.title} (Salinan)`,
      subject: subject.trim() || sourceTask.subject,
      phase,
      gradeLevel: gradeLevel.trim() || sourceTask.gradeLevel,
      semester,
      topic: topic.trim() || sourceTask.topic,
      alokasiWaktu: alokasiWaktu.trim() || sourceTask.alokasiWaktu,
      status: Object.keys(nextSections).length > 0 ? 'review' : 'queued',
      activeStepLabel: undefined,
      errorMessage: undefined,
      reviewNote: undefined,
      reviewedBy: undefined,
      reviewedAt: undefined,
      generatedSections: nextSections,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onConfirmDuplicate(cloned);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1e2230]/55 p-3 sm:p-4 no-print">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#cfc8b8] bg-[#fffcf5] shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#1e2230] flex items-center gap-2">
              <Copy className="h-4 w-4 text-[#385747]" />
              Duplikat & Sesuaikan Perangkat (0 Kuota AI)
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5c554b]">
              Salin {readyCount} komponen dokumen jadi untuk kelas, semester, atau topik baru tanpa memanggil AI.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal duplikat"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f4efe4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          <div className="rounded-lg border border-[#d6dfd9] bg-[#eef5f0] px-3.5 py-2.5 text-xs text-[#234d36]">
            Sumber salinan: <strong>{sourceTask.title}</strong> ({readyCount}/
            {sourceTask.selectedComponents.length} komponen:{' '}
            {sourceTask.selectedComponents
              .map((id) => DOC_COMPONENTS.find((c) => c.id === id)?.shortLabel || id)
              .join(', ')}
            )
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Guru Tujuan
              </label>
              <select
                value={teacherId}
                disabled={Boolean(lockedTeacherId)}
                onChange={(e) => setTeacherId(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm text-[#1e2230] disabled:bg-[#f7f3eb]"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.gradeLevel})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Mata Pelajaran
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Judul Dokumen Baru
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm font-medium"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Topik / Materi Pokok Baru
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Fase
              </label>
              <select
                value={phase}
                onChange={(e) => setPhase(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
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
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Kelas Tujuan
              </label>
              <input
                type="text"
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                placeholder="Contoh: Kelas 5 SD / Kelas 4B"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Semester
              </label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
              >
                <option value="Ganjil (1)">Ganjil (1)</option>
                <option value="Genap (2)">Genap (2)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Alokasi Waktu
              </label>
              <input
                type="text"
                value={alokasiWaktu}
                onChange={(e) => setAlokasiWaktu(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-[#e5dfd2] bg-white p-3.5 text-xs">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceKeywords}
                onChange={(e) => setReplaceKeywords(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[#385747]"
              />
              <span>
                <strong>Sesuaikan isi teks otomatis:</strong> ganti penyebutan topik, mata pelajaran, kelas, fase, dan semester lama dengan nilai baru di seluruh komponen dokumen.
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer text-[#5c554b]">
              <input
                type="checkbox"
                checked={openImmediately}
                onChange={(e) => setOpenImmediately(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[#385747]"
              />
              <span>
                Tandai siap direview agar bisa langsung disunting manual lewat tombol "Edit Isi".
              </span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#cfc8b8] bg-white px-4 py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
          >
            Batal
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#385747] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2c4438]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Buat Salinan Sekarang (0 Kuota)
          </button>
        </div>
      </form>
    </div>
  );
}
