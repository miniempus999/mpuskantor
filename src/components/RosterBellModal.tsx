import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarDays,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { DEFAULT_WEEKLY_ROSTER, SCHOOL_DAYS } from '../data/defaultRoster';
import {
  CampusItem,
  RosterActivityType,
  SchoolDay,
  SchoolIdentity,
  TeacherProfile,
  WeeklyRosterEntry,
} from '../types/school';
import {
  BELL_LABELS,
  playSchoolBell,
  SchoolBellKind,
  unlockSchoolBellAudio,
} from '../utils/schoolBell';

interface RosterBellModalProps {
  open: boolean;
  school: SchoolIdentity;
  teachers: TeacherProfile[];
  campusItems: CampusItem[];
  roster: WeeklyRosterEntry[];
  activeDay: SchoolDay;
  bellEnabled: boolean;
  canEdit: boolean;
  workStart: string;
  workEnd: string;
  onChangeActiveDay: (day: SchoolDay) => void;
  onToggleBell: (enabled: boolean) => void;
  onUpdateRoster: (nextRoster: WeeklyRosterEntry[]) => void;
  onSyncTeachersSchedules?: (nextRoster: WeeklyRosterEntry[]) => void;
  onClose: () => void;
}

const ACTIVITY_LABELS: Record<RosterActivityType, string> = {
  belajar: 'Belajar di Kelas / Lab',
  upacara: 'Upacara / Apel',
  istirahat: 'Istirahat / Kantin',
  olahraga: 'PJOK / Olahraga',
  ibadah: 'Ibadah / Karakter',
  ekskul: 'Ekstrakurikuler',
  pulang: 'Jam Pulang',
};

const LOCATION_KINDS = new Set([
  'kelas',
  'lab',
  'perpustakaan',
  'lapangan_upacara',
  'lapangan_bola',
  'lapangan_basket',
  'lapangan_voli',
  'musholla',
  'kantin',
  'aula',
  'ruang_guru',
]);

export function RosterBellModal({
  open,
  school,
  teachers,
  campusItems,
  roster,
  activeDay,
  bellEnabled,
  canEdit,
  workStart,
  workEnd,
  onChangeActiveDay,
  onToggleBell,
  onUpdateRoster,
  onSyncTeachersSchedules,
  onClose,
}: RosterBellModalProps) {
  const [selectedDay, setSelectedDay] = useState<SchoolDay>(activeDay);
  const [bellNotice, setBellNotice] = useState<string | null>(null);

  // Quick Add form state
  const [startTime, setStartTime] = useState('07:30');
  const [endTime, setEndTime] = useState('09:00');
  const [gradeLevel, setGradeLevel] = useState('Kelas 4 SD');
  const [subject, setSubject] = useState('');
  const [teacherId, setTeacherId] = useState(teachers[0]?.id || '');
  const [buildingId, setBuildingId] = useState('b-kelas-4');
  const [activityType, setActivityType] = useState<RosterActivityType>('belajar');

  const locations = useMemo(
    () => campusItems.filter((item) => LOCATION_KINDS.has(item.kind)),
    [campusItems],
  );

  const dayEntries = useMemo(
    () =>
      roster
        .filter((r) => r.day === selectedDay)
        .slice()
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [roster, selectedDay],
  );

  const bellTimetable = useMemo(() => {
    const times = new Map<string, { time: string; label: string; kind: SchoolBellKind }>();
    times.set(workStart, {
      time: workStart,
      label: 'Jam Masuk Sekolah',
      kind: 'masuk',
    });
    for (const entry of dayEntries) {
      if (!times.has(entry.startTime)) {
        const kind: SchoolBellKind =
          entry.activityType === 'upacara'
            ? 'upacara'
            : entry.activityType === 'istirahat'
              ? 'istirahat'
              : entry.activityType === 'pulang'
                ? 'pulang'
                : 'ganti_jam';
        times.set(entry.startTime, {
          time: entry.startTime,
          label: entry.subject,
          kind,
        });
      }
    }
    times.set(workEnd, {
      time: workEnd,
      label: 'Bel Pulang Sekolah',
      kind: 'pulang',
    });
    return Array.from(times.values()).sort((a, b) => a.time.localeCompare(b.time));
  }, [dayEntries, workStart, workEnd]);

  if (!open) return null;

  const commitRoster = (next: WeeklyRosterEntry[]) => {
    onUpdateRoster(next);
    onSyncTeachersSchedules?.(next);
  };

  const handleAddSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !subject.trim()) return;
    const newEntry: WeeklyRosterEntry = {
      id: `ros-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      day: selectedDay,
      startTime,
      endTime,
      gradeLevel: gradeLevel.trim() || 'Semua Kelas',
      subject: subject.trim(),
      teacherId: teacherId || undefined,
      buildingId: buildingId || undefined,
      activityType,
    };
    commitRoster([...roster, newEntry]);
    setSubject('');
  };

  const handleDeleteSlot = (id: string) => {
    if (!canEdit) return;
    commitRoster(roster.filter((r) => r.id !== id));
  };

  const handleResetDefault = () => {
    if (!canEdit) return;
    commitRoster(DEFAULT_WEEKLY_ROSTER.map((r) => ({ ...r })));
    setBellNotice('Roster mingguan dikembalikan ke jadwal bawaan sekolah.');
  };

  const handleTestBell = async (kind: SchoolBellKind) => {
    await unlockSchoolBellAudio();
    const ok = await playSchoolBell(kind);
    setBellNotice(
      ok
        ? `Memutar nada ${BELL_LABELS[kind]}.`
        : 'Audio browser menunggu interaksi klik terlebih dahulu.',
    );
  };

  const handlePrintRoster = () => {
    const rowsHtml = dayEntries
      .map((entry, idx) => {
        const teacher = teachers.find((t) => t.id === entry.teacherId);
        const loc = campusItems.find((c) => c.id === entry.buildingId);
        return `<tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="font-family:monospace;">${entry.startTime} - ${entry.endTime}</td>
          <td>${entry.gradeLevel}</td>
          <td><strong>${entry.subject}</strong></td>
          <td>${teacher?.name || '-'}</td>
          <td>${loc?.label || '-'}</td>
        </tr>`;
      })
      .join('');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Roster ${selectedDay} - ${school.namaSekolah}</title>
      <style>
        body{font-family:Calibri,Arial,sans-serif;padding:24px;color:#1e2230;}
        h2,p{margin:0 0 6px;}
        table{width:100%;border-collapse:collapse;margin-top:14px;}
        th,td{border:1px solid #4b5563;padding:7px 9px;font-size:11pt;text-align:left;}
        th{background:#f3efe6;}
      </style></head><body>
      <h2>JADWAL PELAJARAN HARIAN (${selectedDay.toUpperCase()})</h2>
      <p>${school.namaSekolah} · Tahun Ajaran ${school.tahunAjaran}</p>
      <table>
        <thead><tr><th>No</th><th>Waktu</th><th>Kelas</th><th>Mata Pelajaran / Kegiatan</th><th>Guru Pengampu</th><th>Ruang / Lokasi</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      </body></html>`;

    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `roster-${selectedDay.toLowerCase()}-${school.namaSekolah.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.doc`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-0 sm:p-4 no-print">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#1e2230] flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-[#385747] shrink-0" />
              Roster Pelajaran & Bel Sekolah Otomatis
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5c554b]">
              Jadwal mingguan terhubung ke pergerakan guru di kampus 3D serta bunyi bel otomatis sesuai jam simulasi.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrintRoster}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Unduh Word ({selectedDay})
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup roster dan bel"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f4efe4]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Top Control Bar: Active Day in 3D + School Bell Audio */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Bell Switch & Soundboard */}
            <div className="lg:col-span-7 rounded-xl border border-[#dfd8ca] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#1e2230] flex items-center gap-1.5">
                    {bellEnabled ? (
                      <Bell className="h-4 w-4 text-[#16A34A]" />
                    ) : (
                      <BellOff className="h-4 w-4 text-[#5c554b]" />
                    )}
                    Bel Sekolah Otomatis ({bellEnabled ? 'Aktif' : 'Hening'})
                  </h3>
                  <p className="text-[11px] text-[#5c554b]">
                    Berbunyi otomatis saat jam simulasi melewati jam masuk, pergantian jam, istirahat, dan pulang.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = !bellEnabled;
                    if (next) {
                      await unlockSchoolBellAudio();
                      await playSchoolBell('ganti_jam');
                    }
                    onToggleBell(next);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap ${
                    bellEnabled
                      ? 'border-[#385747] bg-[#385747] text-white hover:bg-[#2c4438]'
                      : 'border-[#cfc8b8] bg-[#f7f3eb] text-[#1e2230] hover:bg-[#efe8da]'
                  }`}
                >
                  {bellEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
                  {bellEnabled ? 'Bel Aktif' : 'Aktifkan Bel'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#efe9dc]">
                <span className="text-[11px] font-semibold text-[#5c554b] mr-1">
                  Tes Nada:
                </span>
                {(
                  [
                    { id: 'masuk', label: 'Masuk' },
                    { id: 'upacara', label: 'Upacara' },
                    { id: 'ganti_jam', label: 'Ganti Jam' },
                    { id: 'istirahat', label: 'Istirahat' },
                    { id: 'pulang', label: 'Pulang' },
                  ] as Array<{ id: SchoolBellKind; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleTestBell(item.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-[#fffcf5] px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
                  >
                    <Volume2 className="h-3 w-3 text-[#385747]" />
                    {item.label}
                  </button>
                ))}
              </div>
              {bellNotice && (
                <p className="text-[11px] font-medium text-[#234d36]">{bellNotice}</p>
              )}
            </div>

            {/* Active Day selector synced to 3D Simulation */}
            <div className="lg:col-span-5 rounded-xl border border-[#dfd8ca] bg-white p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[#1e2230]">
                  Hari Aktif di Simulasi 3D
                </h3>
                <span className="font-mono text-xs font-bold text-[#385747] tabular-nums">
                  {activeDay}
                </span>
              </div>
              <p className="text-[11px] text-[#5c554b]">
                Guru & bel sekolah di kampus 3D akan mengikuti jadwal pada hari yang dipilih di bawah ini:
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {SCHOOL_DAYS.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => {
                      onChangeActiveDay(day);
                      setSelectedDay(day);
                    }}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-semibold whitespace-nowrap ${
                      activeDay === day
                        ? 'border-[#e8634a] bg-[#e8634a] text-white'
                        : 'border-[#dfd8ca] bg-[#fffcf5] text-[#1e2230] hover:bg-[#f3efe6]'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Day Filter Tabs for Editing */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5dfd2] pb-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {SCHOOL_DAYS.map((day) => {
                const count = roster.filter((r) => r.day === day).length;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap tabular-nums ${
                      selectedDay === day
                        ? 'border-[#1f2433] bg-[#1f2433] text-white'
                        : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                    }`}
                  >
                    {day} ({count})
                  </button>
                );
              })}
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={handleResetDefault}
                className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5c554b] hover:bg-[#f3efe6] whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Bawaan
              </button>
            )}
          </div>

          {/* Add New Roster Slot (Admin / Kepsek) */}
          {canEdit && (
            <form
              onSubmit={handleAddSlot}
              className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#dfd8ca] bg-[#f7f3eb] p-3.5 sm:grid-cols-12 items-end"
            >
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#1e2230] mb-1">
                  Mulai
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#1e2230] mb-1">
                  Selesai
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#1e2230] mb-1">
                  Kelas / Kelompok
                </label>
                <input
                  type="text"
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(e.target.value)}
                  placeholder="Kelas 4 SD"
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[#1e2230] mb-1">
                  Mapel / Kegiatan ({selectedDay})
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Contoh: Matematika Pecahan"
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[#1e2230] mb-1">
                  Guru Pengampu
                </label>
                <select
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">-- Umum / Semua Guru --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-[#1e2230] mb-1">
                  Lokasi Kampus 3D
                </label>
                <select
                  value={buildingId}
                  onChange={(e) => setBuildingId(e.target.value)}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                >
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-[#1e2230] mb-1">
                  Jenis Kegiatan
                </label>
                <select
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value as RosterActivityType)}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs"
                >
                  {Object.entries(ACTIVITY_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4 flex justify-end">
                <button
                  type="submit"
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-[#385747] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2c4438] whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah ke {selectedDay}
                </button>
              </div>
            </form>
          )}

          {/* High-Density Roster Table + Today's Bell Timeline */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-9 overflow-x-auto rounded-xl border border-[#dfd8ca] bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e5dfd2] bg-[#f7f3eb] text-[11px] font-bold uppercase tracking-wide text-[#5c554b]">
                    <th className="px-3 py-2.5 whitespace-nowrap">Jam</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Kelas</th>
                    <th className="px-3 py-2.5">Mata Pelajaran / Kegiatan</th>
                    <th className="px-3 py-2.5">Guru Pengampu</th>
                    <th className="px-3 py-2.5">Ruang 3D</th>
                    {canEdit && <th className="px-3 py-2.5 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efe9dc]">
                  {dayEntries.length === 0 ? (
                    <tr>
                      <td colSpan={canEdit ? 6 : 5} className="px-4 py-8 text-center text-[#5c554b]">
                        Belum ada jadwal tercatat untuk hari {selectedDay}.
                      </td>
                    </tr>
                  ) : (
                    dayEntries.map((entry) => {
                      const teacher = teachers.find((t) => t.id === entry.teacherId);
                      const loc = campusItems.find((c) => c.id === entry.buildingId);
                      return (
                        <tr key={entry.id} className="hover:bg-[#faf7ef]">
                          <td className="px-3 py-2.5 font-mono text-[11px] font-semibold text-[#1e2230] whitespace-nowrap tabular-nums">
                            {entry.startTime}–{entry.endTime}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#1e2230] whitespace-nowrap">
                            {entry.gradeLevel}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-[#1e2230]">{entry.subject}</p>
                            <p className="text-[11px] text-[#5c554b]">
                              {ACTIVITY_LABELS[entry.activityType]}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-[#1e2230]">
                            {teacher?.name || 'Semua / Umum'}
                          </td>
                          <td className="px-3 py-2.5 text-[#385747] font-medium">
                            {loc?.label || '-'}
                          </td>
                          {canEdit && (
                            <td className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteSlot(entry.id)}
                                aria-label={`Hapus ${entry.subject}`}
                                className="rounded p-1.5 text-[#8b3a2b] hover:bg-[#fdeee9]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Bell Schedule Summary for Selected Day */}
            <div className="lg:col-span-3 rounded-xl border border-[#dfd8ca] bg-white p-3.5 space-y-2.5 h-fit">
              <h3 className="font-display text-xs font-bold uppercase tracking-wide text-[#5c554b]">
                Jadwal Bunyi Bel ({selectedDay})
              </h3>
              <div className="divide-y divide-[#efe9dc]">
                {bellTimetable.map((item) => (
                  <div
                    key={`${item.time}-${item.label}`}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] font-bold text-[#1e2230] tabular-nums">
                        {item.time}
                      </p>
                      <p className="text-[11px] text-[#5c554b] truncate">{item.label}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleTestBell(item.kind)}
                      title={`Putar ${BELL_LABELS[item.kind]}`}
                      className="rounded border border-[#dfd8ca] p-1 text-[#385747] hover:bg-[#f3efe6] shrink-0"
                    >
                      <Volume2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
