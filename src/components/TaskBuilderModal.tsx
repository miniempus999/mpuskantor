import React, { useEffect, useState } from 'react';
import { CheckSquare, Sparkles, Square, X } from 'lucide-react';
import {
  DOC_COMPONENTS,
  DocComponentId,
  SchoolIdentity,
  TeacherProfile,
} from '../types/school';

export interface NewTaskPayload {
  teacherId: string;
  title: string;
  subject: string;
  phase: string;
  gradeLevel: string;
  semester: string;
  topic: string;
  alokasiWaktu: string;
  modelPembelajaran: string;
  selectedComponents: DocComponentId[];
  extraInstructions: string;
  runNow: boolean;
}

interface TaskBuilderModalProps {
  open: boolean;
  teachers: TeacherProfile[];
  school: SchoolIdentity;
  initialTeacherId?: string | null;
  lockedTeacherId?: string | null;
  onClose: () => void;
  onSubmit: (payload: NewTaskPayload) => void;
}

const MODELS = [
  'Problem Based Learning (PBL)',
  'Project Based Learning (PjBL)',
  'Discovery Learning',
  'Inquiry Learning',
  'Cooperative Learning (STAD/Jigsaw)',
  'Pembelajaran Berdiferensiasi',
];

export function TaskBuilderModal({
  open,
  teachers,
  school,
  initialTeacherId,
  lockedTeacherId,
  onClose,
  onSubmit,
}: TaskBuilderModalProps) {
  const defaultTeacher =
    teachers.find((t) => t.id === (lockedTeacherId || initialTeacherId)) || teachers[0];

  const [teacherId, setTeacherId] = useState(defaultTeacher?.id || '');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(defaultTeacher?.subject || 'Matematika');
  const [phase, setPhase] = useState(defaultTeacher?.phase || 'Fase B');
  const [gradeLevel, setGradeLevel] = useState(defaultTeacher?.gradeLevel || 'Kelas 4 SD');
  const [semester, setSemester] = useState<string>(school.semesterDefault);
  const [topic, setTopic] = useState('');
  const [alokasiWaktu, setAlokasiWaktu] = useState('4 JP (2 x 35 menit per pertemuan)');
  const [modelPembelajaran, setModelPembelajaran] = useState(MODELS[0]);
  const [selectedComponents, setSelectedComponents] = useState<DocComponentId[]>([
    'cp',
    'tp',
    'modul_ajar',
    'lkpd',
    'asesmen',
  ]);
  const [extraInstructions, setExtraInstructions] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    const t =
      teachers.find((g) => g.id === (lockedTeacherId || initialTeacherId || teacherId)) ||
      teachers[0];
    if (t) {
      setTeacherId(t.id);
      setSubject(t.subject);
      setPhase(t.phase);
      setGradeLevel(t.gradeLevel);
    }
    setSemester(school.semesterDefault);
    setFormError('');
  }, [open, initialTeacherId, lockedTeacherId]);

  if (!open) return null;

  const handleTeacherSwitch = (nextId: string) => {
    setTeacherId(nextId);
    const t = teachers.find((g) => g.id === nextId);
    if (t) {
      setSubject(t.subject);
      setPhase(t.phase);
      setGradeLevel(t.gradeLevel);
    }
  };

  const toggleComponent = (id: DocComponentId) => {
    setSelectedComponents((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const applyPreset = (ids: DocComponentId[]) => {
    setSelectedComponents(ids);
  };

  const handleSubmit = (runNow: boolean) => {
    if (!topic.trim()) {
      setFormError('Isi Topik / Materi Pokok terlebih dahulu.');
      return;
    }
    if (selectedComponents.length === 0) {
      setFormError('Pilih minimal satu komponen perangkat ajar yang ingin dibuat.');
      return;
    }
    const cleanTitle =
      title.trim() || `Perangkat Ajar ${subject} — ${topic.trim()}`;

    onSubmit({
      teacherId,
      title: cleanTitle,
      subject: subject.trim(),
      phase,
      gradeLevel: gradeLevel.trim(),
      semester,
      topic: topic.trim(),
      alokasiWaktu: alokasiWaktu.trim(),
      modelPembelajaran,
      selectedComponents,
      extraInstructions: extraInstructions.trim(),
      runNow,
    });
    setTitle('');
    setTopic('');
    setExtraInstructions('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-0 sm:p-4 no-print">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#1e2230]">
              Tugaskan Guru & Buat Perangkat Ajar
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5c554b]">
              Kop & Identitas dari <span className="font-semibold">{school.namaSekolah}</span> otomatis disinkronkan ke dokumen hasil.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pembuat modul"
            className="inline-flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f4efe4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {formError && (
            <div className="rounded-lg border border-[#e0a23a] bg-[#fff5df] px-4 py-2.5 text-xs font-medium text-[#7a4d0e]">
              {formError}
            </div>
          )}

          {/* Teacher & Lesson Details */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Guru Penanggung Jawab (di Kantor 3D)
              </label>
              <select
                value={teacherId}
                disabled={Boolean(lockedTeacherId)}
                onChange={(e) => handleTeacherSwitch(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm font-medium text-[#1e2230] disabled:bg-[#f7f3eb] disabled:text-[#5c554b]"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} — {t.role} ({t.subject})
                  </option>
                ))}
              </select>
              {lockedTeacherId && (
                <p className="mt-1 text-[11px] text-[#5c554b]">
                  Terkunci ke akun Guru aktif.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Mata Pelajaran
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Contoh: Matematika / IPAS / Bahasa Indonesia"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Topik / Materi Pokok
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Contoh: Pecahan Senilai & Operasi Penjumlahan Pecahan"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Judul Penugasan (opsional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Otomatis mengikuti mata pelajaran & topik"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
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
                  Kelas
                </label>
                <input
                  type="text"
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(e.target.value)}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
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
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Model Pembelajaran
              </label>
              <select
                value={modelPembelajaran}
                onChange={(e) => setModelPembelajaran(e.target.value)}
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
              >
                {MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Checklist of 9 Selectable Components */}
          <div className="rounded-xl border border-[#dfd8ca] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-[#1e2230]">
                  Pilih Komponen Perangkat Ajar yang Akan Dibuat ({selectedComponents.length}/9)
                </h3>
                <p className="text-xs text-[#5c554b]">
                  Bisa centang sebagian saja atau pilih seluruh paket sekaligus.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset(DOC_COMPONENTS.map((c) => c.id))}
                  className="rounded-md border border-[#cfc8b8] bg-[#f7f3eb] px-2.5 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#ebe4d6]"
                >
                  Pilih Semua (9)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyPreset(['modul_ajar', 'bahan_ajar', 'lkpd', 'asesmen'])
                  }
                  className="rounded-md border border-[#cfc8b8] bg-[#f7f3eb] px-2.5 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#ebe4d6]"
                >
                  Paket Mengajar
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyPreset(['cp', 'tp', 'atp', 'prota', 'promes'])
                  }
                  className="rounded-md border border-[#cfc8b8] bg-[#f7f3eb] px-2.5 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#ebe4d6]"
                >
                  Paket Perencanaan
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset([])}
                  className="rounded-md border border-[#cfc8b8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#5c554b] hover:bg-[#f7f3eb]"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {DOC_COMPONENTS.map((comp) => {
                const checked = selectedComponents.includes(comp.id);
                return (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => toggleComponent(comp.id)}
                    className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                      checked
                        ? 'border-[#385747] bg-[#eff7f2]'
                        : 'border-[#e5dfd2] bg-[#fffcf5] hover:bg-[#f7f3eb]'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#385747]" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 shrink-0 text-[#9c9488]" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1e2230]">
                        {comp.label}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#5c554b]">
                        {comp.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1e2230] mb-1">
              Instruksi Tambahan / Konteks Sekolah (opsional)
            </label>
            <textarea
              rows={3}
              value={extraInstructions}
              onChange={(e) => setExtraInstructions(e.target.value)}
              placeholder="Contoh: Gunakan konteks lingkungan sawah/pasar sekitar sekolah, sertakan kegiatan praktik berkelompok dan soal HOTS berbasis cerita."
              className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <button
            type="button"
            onClick={() => handleSubmit(false)}
            className="rounded-lg border border-[#cfc8b8] bg-white px-4 py-2.5 text-xs font-semibold text-[#1e2230] hover:bg-[#f4efe4]"
          >
            Simpan ke Antrean
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#e8634a] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#d25139]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Tugaskan & Kerjakan Sekarang
          </button>
        </div>
      </div>
    </div>
  );
}
