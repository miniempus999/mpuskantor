import React from 'react';
import { Shirt, X } from 'lucide-react';
import { UniformPjokOverride, UniformTeacherOverride } from '../types/school';

interface UniformSettingsModalProps {
  open: boolean;
  uniformTeacher: UniformTeacherOverride;
  uniformPjok: UniformPjokOverride;
  onChange: (next: {
    uniformTeacher?: UniformTeacherOverride;
    uniformPjok?: UniformPjokOverride;
  }) => void;
  onClose: () => void;
}

export function UniformSettingsModal({
  open,
  uniformTeacher,
  uniformPjok,
  onChange,
  onClose,
}: UniformSettingsModalProps) {
  if (!open) return null;

  const teacherOptions: { id: UniformTeacherOverride; label: string }[] = [
    { id: 'auto', label: 'Sesuai Profil' },
    { id: 'khaki', label: 'Keki' },
    { id: 'korpri', label: 'Korpri' },
    { id: 'pgri', label: 'PGRI' },
  ];

  const pjokOptions: { id: UniformPjokOverride; label: string }[] = [
    { id: 'pjok', label: 'Seragam PJOK' },
    { id: 'khaki', label: 'Keki' },
    { id: 'korpri', label: 'Korpri' },
    { id: 'pgri', label: 'PGRI' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/45 p-3 sm:p-4 no-print">
      <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#1e2230]">
            <Shirt className="h-4 w-4 text-[#385747]" />
            Pakaian Guru
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pakaian guru"
            className="rounded-lg p-1 text-[#5c554b] hover:bg-[#f3efe6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#5c554b]">
            Guru kelas + Kepala Sekolah
          </p>
          <div className="flex flex-wrap gap-1.5">
            {teacherOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ uniformTeacher: opt.id })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                  uniformTeacher === opt.id
                    ? 'border-[#3b82f6] bg-[#e0ecff] text-[#1e3a8a]'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#5c554b]">Guru PJOK</p>
          <div className="flex flex-wrap gap-1.5">
            {pjokOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ uniformPjok: opt.id })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                  uniformPjok === opt.id
                    ? 'border-[#3b82f6] bg-[#e0ecff] text-[#1e3a8a]'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[#5c554b]">
          Berlaku untuk seluruh guru di sekolah ini. Guru PJOK dikenali dari kolom Tugas / Jabatan.
        </p>

        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[#cfc8b8] bg-white px-4 py-1.5 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
        >
          Tutup
        </button>
      </div>
    </div>
  );
}
