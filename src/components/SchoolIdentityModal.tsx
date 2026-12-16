import React, { useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import { LogoPresetId, SchoolIdentity } from '../types/school';
import { KopHeader } from './KopHeader';
import { processLogoFile } from '../utils/imageUpload';

interface SchoolIdentityModalProps {
  open: boolean;
  school: SchoolIdentity;
  onChange: (next: SchoolIdentity) => void;
  onClose: () => void;
}

export function SchoolIdentityModal({
  open,
  school,
  onChange,
  onClose,
}: SchoolIdentityModalProps) {
  const [logoNotice, setLogoNotice] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);

  if (!open) return null;

  const update = (patch: Partial<SchoolIdentity>) => {
    onChange({ ...school, ...patch });
  };

  const handleLogoUpload = async (
    side: 'dinas' | 'tutwuri' | 'sekolah',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    setLogoNotice(null);
    try {
      const dataUrl = await processLogoFile(file);
      if (side === 'dinas') {
        update({ logoDinasUrl: dataUrl });
        setLogoNotice('Logo Dinas (Kiri) berhasil disimpan ke Kop Surat, Gerbang & Papan Nama.');
      } else if (side === 'tutwuri') {
        update({ logoTutWuriUrl: dataUrl });
        setLogoNotice('Logo Tut Wuri Handayani berhasil dipasang di mahkota tengah Gerbang 3D.');
      } else {
        update({
          logoPreset: 'custom',
          customLogoDataUrl: dataUrl,
          logoSekolahUrl: dataUrl,
        });
        setLogoNotice('Logo Sekolah (Kanan) berhasil disimpan ke Kop Surat, Gerbang & Papan Nama.');
      }
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Gagal mengunggah logo.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-0 sm:p-4 no-print">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#1e2230] truncate">
              Kop Surat & Identitas Sekolah
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5c554b] truncate">
              Otomatis tersinkron ke Modul Ajar, LKPD, Prota, Promes, dan ekspor Word/PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1f2433] px-3 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#2c3346] whitespace-nowrap"
          >
            Simpan & Tutup
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Two-column Editor + Live Kop Preview */}
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Form Left */}
          <div className="space-y-4 border-b border-[#e5dfd2] p-4 sm:p-6 lg:col-span-5 lg:border-b-0 lg:border-r">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  Kop Baris 1 (Pemda / Yayasan)
                </label>
                <input
                  type="text"
                  value={school.kopBaris1}
                  onChange={(e) => update({ kopBaris1: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  Kop Baris 2 (Dinas / Kementerian)
                </label>
                <input
                  type="text"
                  value={school.kopBaris2}
                  onChange={(e) => update({ kopBaris2: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  Nama Satuan Pendidikan / Sekolah
                </label>
                <input
                  type="text"
                  value={school.namaSekolah}
                  onChange={(e) => update({ namaSekolah: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  NPSN
                </label>
                <input
                  type="text"
                  value={school.npsn}
                  onChange={(e) => update({ npsn: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  Kota / Kabupaten Tanda Tangan
                </label>
                <input
                  type="text"
                  value={school.kota}
                  onChange={(e) => update({ kota: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  Alamat Lengkap Sekolah
                </label>
                <input
                  type="text"
                  value={school.alamat}
                  onChange={(e) => update({ alamat: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  Telepon / Email / Website
                </label>
                <input
                  type="text"
                  value={school.kontak}
                  onChange={(e) => update({ kontak: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  Nama Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={school.kepalaSekolah}
                  onChange={(e) => update({ kepalaSekolah: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  NIP Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={school.nipKepalaSekolah}
                  onChange={(e) => update({ nipKepalaSekolah: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  Tahun Ajaran
                </label>
                <input
                  type="text"
                  value={school.tahunAjaran}
                  onChange={(e) => update({ tahunAjaran: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                  Tanggal Penetapan
                </label>
                <input
                  type="text"
                  value={school.tanggalPenetapan}
                  onChange={(e) => update({ tanggalPenetapan: e.target.value })}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            {/* Logo Kop Surat & Gerbang (Dinas Kiri · Sekolah Kanan) */}
            <div className="pt-3 border-t border-[#e5dfd2] space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#1e2230]">
                  Logo Kop Surat, Gerbang & Papan Nama 3D
                </label>
                <p className="text-[11px] text-[#5c554b] mt-0.5">
                  Logo Dinas di kiri, Tut Wuri Handayani di tengah atas gerbang, dan Logo Sekolah di kanan.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {/* Logo Dinas (Kiri) */}
                <div className="flex items-center justify-between gap-3 rounded-lg border border-[#dfd8ca] bg-[#faf7f0] p-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#d4a23c] bg-white">
                      {school.logoDinasUrl ? (
                        <img
                          src={school.logoDinasUrl}
                          alt="Logo Dinas"
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <span className="text-[9px] font-bold text-[#5c554b]">DINAS</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1e2230]">Logo Dinas (Kiri)</p>
                      <p className="text-[10px] text-[#5c554b] truncate">Kop kiri, pilar kiri gerbang & papan nama</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f4efe4]">
                      <Upload className="h-3.5 w-3.5" />
                      Unggah
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) => void handleLogoUpload('dinas', e)}
                        className="hidden"
                      />
                    </label>
                    {school.logoDinasUrl && (
                      <button
                        type="button"
                        onClick={() => update({ logoDinasUrl: undefined })}
                        title="Hapus Logo Dinas"
                        className="rounded-lg border border-[#ebd0ca] bg-[#fdeee9] p-1.5 text-[#8b3a2b] hover:bg-[#f9dcd3]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Logo Tut Wuri Handayani (Tengah Gerbang) */}
                <div className="flex items-center justify-between gap-3 rounded-lg border border-[#dfd8ca] bg-[#faf7f0] p-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#1ca0e8] bg-[#e9f6fd]">
                      {school.logoTutWuriUrl ? (
                        <img
                          src={school.logoTutWuriUrl}
                          alt="Logo Tut Wuri Handayani"
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <span className="text-[9px] font-bold text-[#145d8c] text-center leading-tight">TUT WURI</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1e2230]">Tut Wuri Handayani (Tengah)</p>
                      <p className="text-[10px] text-[#5c554b] truncate">Mahkota tengah atas gapura gerbang 3D</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f4efe4]">
                      <Upload className="h-3.5 w-3.5" />
                      Unggah
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) => void handleLogoUpload('tutwuri', e)}
                        className="hidden"
                      />
                    </label>
                    {school.logoTutWuriUrl && (
                      <button
                        type="button"
                        onClick={() => update({ logoTutWuriUrl: undefined })}
                        title="Kembali ke Logo Tut Wuri Bawaan"
                        className="rounded-lg border border-[#ebd0ca] bg-[#fdeee9] p-1.5 text-[#8b3a2b] hover:bg-[#f9dcd3]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Logo Sekolah (Kanan) */}
                <div className="flex items-center justify-between gap-3 rounded-lg border border-[#dfd8ca] bg-[#faf7f0] p-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#d4a23c] bg-white">
                      {school.logoSekolahUrl || school.customLogoDataUrl ? (
                        <img
                          src={school.logoSekolahUrl || school.customLogoDataUrl}
                          alt="Logo Sekolah"
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <span className="text-[9px] font-bold text-[#5c554b]">SEKOLAH</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1e2230]">Logo Sekolah (Kanan)</p>
                      <p className="text-[10px] text-[#5c554b] truncate">Kop kanan, pilar kanan gerbang & papan nama</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f4efe4]">
                      <Upload className="h-3.5 w-3.5" />
                      Unggah
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) => void handleLogoUpload('sekolah', e)}
                        className="hidden"
                      />
                    </label>
                    {(school.logoSekolahUrl || school.customLogoDataUrl) && (
                      <button
                        type="button"
                        onClick={() =>
                          update({
                            logoPreset: 'tutwuri',
                            customLogoDataUrl: undefined,
                            logoSekolahUrl: undefined,
                          })
                        }
                        title="Hapus Logo Sekolah"
                        className="rounded-lg border border-[#ebd0ca] bg-[#fdeee9] p-1.5 text-[#8b3a2b] hover:bg-[#f9dcd3]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {logoNotice && (
                <p className="rounded-lg border border-[#b7dcc3] bg-[#e8f5ec] px-3 py-1.5 text-[11px] font-medium text-[#1f5733]">
                  {logoNotice}
                </p>
              )}
              {logoError && (
                <p className="rounded-lg border border-[#ebd0ca] bg-[#fdeee9] px-3 py-1.5 text-[11px] font-medium text-[#8b3a2b]">
                  {logoError}
                </p>
              )}

              <div>
                <p className="text-[11px] font-medium text-[#5c554b] mb-1.5">
                  Atau pilih ikon bawaan untuk Logo Sekolah (kanan):
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['tutwuri', 'Emblem Pendidikan'],
                      ['buku', 'Logo Literasi'],
                      ['gedung', 'Logo Sekolah'],
                    ] as [LogoPresetId, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        update({
                          logoPreset: id,
                          logoSekolahUrl: undefined,
                          customLogoDataUrl: undefined,
                        })
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                        school.logoPreset === id && !school.logoSekolahUrl && !school.customLogoDataUrl
                          ? 'border-[#385747] bg-[#e8f3ec] text-[#224733]'
                          : 'border-[#cfc8b8] bg-white text-[#5c554b]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Live Preview Right */}
          <div className="bg-[#f3efe6] p-3 sm:p-6 lg:col-span-7">
            <p className="mb-3 text-xs font-semibold text-[#5c554b]">
              Pratinjau Langsung di Dokumen Modul Ajar
            </p>
            <div className="rounded-xl border border-[#d4cdc0] bg-white p-4 sm:p-8 shadow-sm">
              <KopHeader
                school={school}
                meta={{
                  subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
                  phase: 'Fase B',
                  gradeLevel: 'Kelas 4 SD',
                  semester: school.semesterDefault,
                  topic: 'Contoh Sinkronisasi Otomatis',
                  alokasiWaktu: '4 JP (2 Pertemuan)',
                  modelPembelajaran: 'Problem Based Learning (PBL)',
                }}
              />
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6 border-t border-dashed border-[#dfd8ca] pt-6 text-center text-xs text-[#1e2230]">
                <div>
                  <p>Mengetahui,</p>
                  <p>Kepala {school.namaSekolah}</p>
                  <div className="h-12" />
                  <p className="font-bold underline">{school.kepalaSekolah}</p>
                  <p className="font-mono text-[11px]">NIP. {school.nipKepalaSekolah}</p>
                </div>
                <div>
                  <p>
                    {school.kota}, {school.tanggalPenetapan}
                  </p>
                  <p>Guru Kelas / Mata Pelajaran</p>
                  <div className="h-12" />
                  <p className="font-bold underline">(Nama Guru Pengampu)</p>
                  <p className="font-mono text-[11px]">NIP. (Terisi Otomatis)</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
