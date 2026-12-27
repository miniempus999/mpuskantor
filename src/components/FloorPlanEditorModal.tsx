import React, { useState } from 'react';
import { CalendarClock, Plus, RotateCcw, RotateCw, Trash2, X } from 'lucide-react';
import {
  CAMPUS_CATALOG,
  CampusItem,
  CampusItemKind,
  TeacherProfile,
  TeacherScheduleSlot,
} from '../types/school';

interface FloorPlanEditorModalProps {
  open: boolean;
  campusItems: CampusItem[];
  teachers: TeacherProfile[];
  onClose: () => void;
  onUpdateCampusItems: (items: CampusItem[]) => void;
  onUpdateTeachers: (teachers: TeacherProfile[]) => void;
  onResetDefaults: () => void;
}

export function FloorPlanEditorModal({
  open,
  campusItems,
  teachers,
  onClose,
  onUpdateCampusItems,
  onUpdateTeachers,
  onResetDefaults,
}: FloorPlanEditorModalProps) {
  const [tab, setTab] = useState<'campus' | 'teachers'>('campus');
  const [kindFilter, setKindFilter] = useState<'all' | 'bangunan' | 'lapangan' | 'taman'>('all');

  if (!open) return null;

  const filteredItems = campusItems.filter((item) => {
    if (kindFilter === 'all') return true;
    const cat = CAMPUS_CATALOG.find((c) => c.kind === item.kind)?.category;
    return cat === kindFilter;
  });

  const teacherBuildings = campusItems.filter((c) =>
    ['ruang_guru', 'ruang_kepsek', 'ruang_tu', 'lab', 'pos_satpam', 'kelas', 'perpustakaan', 'uks', 'aula'].includes(c.kind),
  );
  const scheduleLocations = campusItems.filter((c) =>
    [
      'kelas',
      'lab',
      'ruang_guru',
      'ruang_kepsek',
      'ruang_tu',
      'perpustakaan',
      'uks',
      'aula',
      'pos_satpam',
      'lapangan_upacara',
      'lapangan_bola',
      'lapangan_basket',
      'lapangan_voli',
    ].includes(c.kind),
  );

  const handleItemChange = (id: string, patch: Partial<CampusItem>) => {
    onUpdateCampusItems(
      campusItems.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const handleAddItem = (kind: CampusItemKind = 'kelas') => {
    const meta = CAMPUS_CATALOG.find((c) => c.kind === kind) || CAMPUS_CATALOG[0];
    const nextItem: CampusItem = {
      id: `item-${Date.now()}`,
      kind: meta.kind,
      label: meta.label,
      x: 0,
      z: 6,
      rotation: 0,
      width: meta.defaultWidth,
      depth: meta.defaultDepth,
      showLabel: meta.showLabel,
    };
    onUpdateCampusItems([...campusItems, nextItem]);
  };

  const handleDeleteItem = (id: string) => {
    onUpdateCampusItems(campusItems.filter((c) => c.id !== id));
  };

  const handleTeacherChange = (id: string, patch: Partial<TeacherProfile>) => {
    onUpdateTeachers(
      teachers.map((t) => {
        if (t.id !== id) return t;
        const next = { ...t, ...patch };
        if (patch.name !== undefined) {
          const words = patch.name
            .replace(/,.*$/, '')
            .split(/\s+/)
            .filter((w) => w.length > 0 && !/^(Bu|Pak|Ustadzah|Ustadz|Drs\.|H\.)$/i.test(w));
          const initials = words
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase() || '')
            .join('');
          if (initials) next.initials = initials;
        }
        return next;
      }),
    );
  };

  const handleAddTeacher = () => {
    const defaultBuilding =
      campusItems.find((c) => c.kind === 'ruang_guru') || campusItems[0];
    const newTeacher: TeacherProfile = {
      id: `guru-${Date.now()}`,
      name: 'Guru Baru, S.Pd.',
      initials: 'GB',
      nip: '',
      gender: 'female',
      hijab: false,
      role: 'Guru Mata Pelajaran',
      subject: 'Bahasa Indonesia',
      phase: 'Fase B',
      gradeLevel: 'Kelas 4 SD',
      buildingId: defaultBuilding?.id || 'b-ruang-guru',
      deskX: 0,
      deskZ: 0,
      deskFacing: 1,
      outfitColor: '#385747',
      hairColor: '#2a2420',
    };
    onUpdateTeachers([...teachers, newTeacher]);
  };

  const handleDeleteTeacher = (id: string) => {
    onUpdateTeachers(teachers.filter((t) => t.id !== id));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-0 sm:p-4 no-print">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#1e2230] truncate">
              Editor Kampus Sekolah & Daftar Guru
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5c554b] truncate">
              Atur bangunan, taman, lapangan, atau gunakan Mode Geser langsung di layar 3D.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-medium text-[#1e2230] hover:bg-[#f4efe4] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset Sekolah Default</span>
              <span className="sm:hidden">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup editor denah"
              className="inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f4efe4]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Subbar tabs + filter */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#e5dfd2] bg-white px-4 py-2.5 sm:px-6 sm:py-3">
          <div className="flex items-center gap-1 rounded-lg bg-[#f3efe6] p-1 max-w-full overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setTab('campus')}
              className={`rounded-md px-3 sm:px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'campus'
                  ? 'bg-[#1f2433] text-white'
                  : 'text-[#5c554b] hover:text-[#1e2230]'
              }`}
            >
              Bangunan & Taman ({campusItems.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('teachers')}
              className={`rounded-md px-3 sm:px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'teachers'
                  ? 'bg-[#1f2433] text-white'
                  : 'text-[#5c554b] hover:text-[#1e2230]'
              }`}
            >
              Daftar Guru ({teachers.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'campus' && (
              <select
                value={kindFilter}
                onChange={(e) =>
                  setKindFilter(e.target.value as 'all' | 'bangunan' | 'lapangan' | 'taman')
                }
                className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230]"
              >
                <option value="all">Semua Elemen</option>
                <option value="bangunan">Bangunan Sekolah</option>
                <option value="lapangan">Lapangan & Olahraga</option>
                <option value="taman">Taman, Air & Hiasan</option>
              </select>
            )}
            <button
              type="button"
              onClick={() => (tab === 'campus' ? handleAddItem('kelas') : handleAddTeacher())}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#385747] px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold text-white hover:bg-[#2c4438] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {tab === 'campus' ? 'Tambah Ruang Kelas' : 'Tambah Guru'}
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {tab === 'campus' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#dfd8ca] bg-white p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                          Nama / Label
                        </label>
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) => handleItemChange(item.id, { label: e.target.value })}
                          className="w-full rounded-lg border border-[#cfc8b8] px-2.5 py-1.5 text-sm font-semibold text-[#1e2230]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                          Jenis Objek
                        </label>
                        <select
                          value={item.kind}
                          onChange={(e) =>
                            handleItemChange(item.id, {
                              kind: e.target.value as CampusItemKind,
                            })
                          }
                          className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs"
                        >
                          {CAMPUS_CATALOG.map((cat) => (
                            <option key={cat.kind} value={cat.kind}>
                              {cat.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="mt-5 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          handleItemChange(item.id, {
                            rotation: (item.rotation + 90) % 360,
                          })
                        }
                        aria-label={`Putar ${item.label}`}
                        className="rounded-lg border border-[#cfc8b8] p-2 text-[#1e2230] hover:bg-[#f3efe6]"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Hapus ${item.label}`}
                        className="rounded-lg p-2 text-[#8b3a2b] hover:bg-[#fdeee9]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-[11px] text-[#5c554b] sm:grid-cols-3 items-center">
                    <label>
                      Posisi Kiri–Kanan (X: <span className="font-mono">{item.x}</span>)
                      <input
                        type="range"
                        min={-28}
                        max={28}
                        step={0.5}
                        value={item.x}
                        onChange={(e) =>
                          handleItemChange(item.id, { x: Number(e.target.value) })
                        }
                        className="w-full accent-[#385747]"
                      />
                    </label>
                    <label>
                      Posisi Belakang–Depan (Z: <span className="font-mono">{item.z}</span>)
                      <input
                        type="range"
                        min={-20}
                        max={20}
                        step={0.5}
                        value={item.z}
                        onChange={(e) =>
                          handleItemChange(item.id, { z: Number(e.target.value) })
                        }
                        className="w-full accent-[#385747]"
                      />
                    </label>
                    <label className="flex items-center gap-2 pt-3 text-xs text-[#1e2230]">
                      <input
                        type="checkbox"
                        checked={Boolean(item.showLabel)}
                        onChange={(e) =>
                          handleItemChange(item.id, { showLabel: e.target.checked })
                        }
                        className="h-4 w-4 accent-[#385747]"
                      />
                      Tampilkan Label
                    </label>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {teachers.map((teacher) => (
                <div
                  key={teacher.id}
                  className="rounded-xl border border-[#dfd8ca] bg-white p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                          Nama Lengkap & Gelar
                        </label>
                        <input
                          type="text"
                          value={teacher.name}
                          onChange={(e) =>
                            handleTeacherChange(teacher.id, { name: e.target.value })
                          }
                          className="w-full rounded-lg border border-[#cfc8b8] px-2.5 py-1.5 text-sm font-semibold text-[#1e2230]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                          NIP
                        </label>
                        <input
                          type="text"
                          value={teacher.nip}
                          onChange={(e) =>
                            handleTeacherChange(teacher.id, { nip: e.target.value })
                          }
                          placeholder="Opsional"
                          className="w-full rounded-lg border border-[#cfc8b8] px-2.5 py-1.5 text-xs font-mono text-[#1e2230]"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteTeacher(teacher.id)}
                      aria-label={`Hapus ${teacher.name}`}
                      className="mt-5 rounded-lg p-2 text-[#8b3a2b] hover:bg-[#fdeee9]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        NUPTK
                      </label>
                      <input
                        type="text"
                        value={teacher.nuptk || ''}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { nuptk: e.target.value })
                        }
                        placeholder="Opsional"
                        className="w-full rounded-lg border border-[#cfc8b8] px-2 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Status
                      </label>
                      <select
                        value={teacher.employmentStatus || 'PNS'}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, {
                            employmentStatus: e.target.value as
                              | 'PNS'
                              | 'PPPK'
                              | 'GTY'
                              | 'GTT / Honorer',
                          })
                        }
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="PNS">PNS</option>
                        <option value="PPPK">PPPK</option>
                        <option value="GTY">GTY</option>
                        <option value="GTT / Honorer">GTT / Honorer</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Pangkat
                      </label>
                      <input
                        type="text"
                        value={teacher.pangkat || ''}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { pangkat: e.target.value })
                        }
                        placeholder="Penata / Pembina"
                        className="w-full rounded-lg border border-[#cfc8b8] px-2 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Golongan
                      </label>
                      <input
                        type="text"
                        value={teacher.golongan || ''}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { golongan: e.target.value })
                        }
                        placeholder="III/b / IV/a"
                        className="w-full rounded-lg border border-[#cfc8b8] px-2 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Pendidikan
                      </label>
                      <input
                        type="text"
                        value={teacher.education || ''}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { education: e.target.value })
                        }
                        placeholder="S1 PGSD"
                        className="w-full rounded-lg border border-[#cfc8b8] px-2 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Jabatan / Peran
                      </label>
                      <input
                        type="text"
                        value={teacher.role}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { role: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#cfc8b8] px-2 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Mapel Utama
                      </label>
                      <input
                        type="text"
                        value={teacher.subject}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { subject: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#cfc8b8] px-2 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Fase Default
                      </label>
                      <select
                        value={teacher.phase}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { phase: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="Fase A">Fase A (1–2 SD)</option>
                        <option value="Fase B">Fase B (3–4 SD)</option>
                        <option value="Fase C">Fase C (5–6 SD)</option>
                        <option value="Fase D">Fase D (7–9 SMP)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Kelas Default
                      </label>
                      <input
                        type="text"
                        value={teacher.gradeLevel}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { gradeLevel: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#cfc8b8] px-2 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 items-end">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Bangunan / Ruang Kerja
                      </label>
                      <select
                        value={teacher.buildingId}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { buildingId: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs"
                      >
                        {teacherBuildings.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Gender
                      </label>
                      <select
                        value={teacher.gender}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, {
                            gender: e.target.value as 'male' | 'female',
                          })
                        }
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="female">Perempuan</option>
                        <option value="male">Laki-laki</option>
                      </select>
                    </div>
                    <label className="flex items-center gap-2 pb-1.5 text-xs text-[#1e2230]">
                      <input
                        type="checkbox"
                        checked={teacher.hijab}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { hijab: e.target.checked })
                        }
                        className="h-4 w-4 accent-[#385747]"
                      />
                      Berhijab
                    </label>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5c554b] mb-1">
                        Seragam LEGO
                      </label>
                      <select
                        value={teacher.uniformStyle || 'khaki'}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, {
                            uniformStyle: e.target.value as
                              | 'khaki'
                              | 'korpri'
                              | 'pgri'
                              | 'pjok'
                              | 'kepsek'
                              | 'penjaga',
                          })
                        }
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="khaki">PNS Khaki</option>
                        <option value="korpri">Batik KORPRI</option>
                        <option value="pgri">Batik PGRI</option>
                        <option value="pjok">Olahraga PJOK</option>
                        <option value="kepsek">Kepala Sekolah</option>
                        <option value="penjaga">Penjaga Sekolah</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-1 text-[11px] text-[#5c554b]">
                    <label>
                      Meja Lokal X (<span className="font-mono">{teacher.deskX}</span>)
                      <input
                        type="range"
                        min={-2.8}
                        max={2.8}
                        step={0.2}
                        value={teacher.deskX}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { deskX: Number(e.target.value) })
                        }
                        className="w-full accent-[#e8634a]"
                      />
                    </label>
                    <label>
                      Meja Lokal Z (<span className="font-mono">{teacher.deskZ}</span>)
                      <input
                        type="range"
                        min={-1.8}
                        max={1.8}
                        step={0.2}
                        value={teacher.deskZ}
                        onChange={(e) =>
                          handleTeacherChange(teacher.id, { deskZ: Number(e.target.value) })
                        }
                        className="w-full accent-[#e8634a]"
                      />
                    </label>
                      <div>
                        <span className="block mb-1">Hadap Meja</span>
                        <select
                          value={teacher.deskFacing}
                          onChange={(e) =>
                            handleTeacherChange(teacher.id, {
                              deskFacing: Number(e.target.value) as 1 | -1,
                            })
                          }
                          className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1 text-xs"
                        >
                          <option value={1}>Hadap Atas</option>
                          <option value={-1}>Hadap Bawah</option>
                        </select>
                      </div>
                    </div>

                  {/* Jadwal Mengajar & Piket */}
                  <div className="border-t border-[#ece6da] pt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1e2230]">
                        <CalendarClock className="h-3.5 w-3.5 text-[#385747]" />
                        Jadwal Mengajar & Rutinitas ({teacher.schedules?.length || 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextSlot: TeacherScheduleSlot = {
                            id: `sch-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                            day: 'Senin',
                            startTime: '07:30',
                            endTime: '09:30',
                            activity: `Mengajar ${teacher.subject}`,
                            buildingId: teacher.buildingId,
                          };
                          handleTeacherChange(teacher.id, {
                            schedules: [...(teacher.schedules || []), nextSlot],
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[#385747] bg-[#e8f3ec] px-2 py-1 text-[10px] font-semibold text-[#224733] hover:bg-[#d8ebdf]"
                      >
                        <Plus className="h-3 w-3" />
                        Tambah Jadwal
                      </button>
                    </div>
                    {(teacher.schedules || []).length === 0 ? (
                      <p className="text-[11px] text-[#7a7266]">
                        Belum ada jadwal khusus. Klik Tambah Jadwal agar guru otomatis berpindah ke kelas/lab pada simulasi Rutinitas.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {(teacher.schedules || []).map((slot) => (
                          <div
                            key={slot.id}
                            className="grid grid-cols-12 gap-1.5 items-center rounded-lg border border-[#e5dfd2] bg-[#faf7f0] p-1.5 text-[11px]"
                          >
                            <select
                              value={slot.day}
                              onChange={(e) => {
                                const updated = (teacher.schedules || []).map((s) =>
                                  s.id === slot.id
                                    ? { ...s, day: e.target.value as TeacherScheduleSlot['day'] }
                                    : s,
                                );
                                handleTeacherChange(teacher.id, { schedules: updated });
                              }}
                              className="col-span-3 rounded border border-[#cfc8b8] bg-white px-1.5 py-1 text-[11px]"
                            >
                              {(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const).map((d) => (
                                <option key={d} value={d}>
                                  {d}
                                </option>
                              ))}
                            </select>
                            <input
                              type="time"
                              value={slot.startTime}
                              onChange={(e) => {
                                const updated = (teacher.schedules || []).map((s) =>
                                  s.id === slot.id ? { ...s, startTime: e.target.value } : s,
                                );
                                handleTeacherChange(teacher.id, { schedules: updated });
                              }}
                              className="col-span-4 rounded border border-[#cfc8b8] bg-white px-1 py-1 text-[11px] font-mono"
                            />
                            <input
                              type="time"
                              value={slot.endTime}
                              onChange={(e) => {
                                const updated = (teacher.schedules || []).map((s) =>
                                  s.id === slot.id ? { ...s, endTime: e.target.value } : s,
                                );
                                handleTeacherChange(teacher.id, { schedules: updated });
                              }}
                              className="col-span-4 rounded border border-[#cfc8b8] bg-white px-1 py-1 text-[11px] font-mono"
                            />
                            <button
                              type="button"
                              aria-label="Hapus jadwal"
                              onClick={() => {
                                const updated = (teacher.schedules || []).filter(
                                  (s) => s.id !== slot.id,
                                );
                                handleTeacherChange(teacher.id, { schedules: updated });
                              }}
                              className="col-span-1 flex justify-center rounded p-1 text-[#8b3a2b] hover:bg-[#fdeee9]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="text"
                              value={slot.activity}
                              placeholder="Kegiatan (mis. Mengajar IPAS)"
                              onChange={(e) => {
                                const updated = (teacher.schedules || []).map((s) =>
                                  s.id === slot.id ? { ...s, activity: e.target.value } : s,
                                );
                                handleTeacherChange(teacher.id, { schedules: updated });
                              }}
                              className="col-span-7 rounded border border-[#cfc8b8] bg-white px-2 py-1 text-[11px]"
                            />
                            <select
                              value={slot.buildingId || ''}
                              onChange={(e) => {
                                const updated = (teacher.schedules || []).map((s) =>
                                  s.id === slot.id
                                    ? { ...s, buildingId: e.target.value || undefined }
                                    : s,
                                );
                                handleTeacherChange(teacher.id, { schedules: updated });
                              }}
                              className="col-span-5 rounded border border-[#cfc8b8] bg-white px-1.5 py-1 text-[11px]"
                            >
                              <option value="">Ruang Utama</option>
                              {scheduleLocations.map((loc) => (
                                <option key={loc.id} value={loc.id}>
                                  {loc.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
