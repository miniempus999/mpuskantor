import { SchoolIdentity, TeacherProfile } from '../types/school';

interface KopHeaderProps {
  school: SchoolIdentity;
  teacher?: TeacherProfile;
  meta?: {
    subject: string;
    phase: string;
    gradeLevel: string;
    semester: string;
    topic: string;
    alokasiWaktu: string;
    modelPembelajaran: string;
  };
}

function isSafeLogoSrc(url?: string): url is string {
  if (!url) return false;
  return /^(data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,|https?:\/\/|\/)/i.test(url.trim());
}

export function SchoolLogoSvg({
  preset,
  customUrl,
  className = 'w-16 h-16',
}: {
  preset: SchoolIdentity['logoPreset'];
  customUrl?: string;
  className?: string;
}) {
  if (preset === 'custom' && isSafeLogoSrc(customUrl)) {
    const isData = customUrl.startsWith('data:');
    return (
      <img
        src={customUrl}
        alt="Logo Sekolah"
        width={64}
        height={64}
        loading="eager"
        decoding="sync"
        referrerPolicy={isData ? undefined : 'no-referrer'}
        className={`${className} kop-logo-img object-contain`}
      />
    );
  }

  if (preset === 'buku') {
    return (
      <svg viewBox="0 0 64 64" width={64} height={64} className={`${className} kop-logo-img`} fill="none" aria-hidden="true">
        <circle cx="32" cy="32" r="29" stroke="#1e2230" strokeWidth="2.5" fill="#f7f3eb" />
        <path
          d="M16 22c6-3 12-2 16 2 4-4 10-5 16-2v22c-6-3-12-2-16 2-4-4-10-5-16-2V22z"
          stroke="#1e2230"
          strokeWidth="2.2"
          fill="#ffffff"
        />
        <line x1="32" y1="24" x2="32" y2="46" stroke="#1e2230" strokeWidth="2" />
        <path d="M32 13l3 5-3 2-3-2 3-5z" fill="#e8634a" />
      </svg>
    );
  }

  if (preset === 'gedung') {
    return (
      <svg viewBox="0 0 64 64" width={64} height={64} className={`${className} kop-logo-img`} fill="none" aria-hidden="true">
        <rect x="6" y="6" width="52" height="52" rx="10" stroke="#1e2230" strokeWidth="2.5" fill="#f7f3eb" />
        <path d="M14 48h36M18 48V28l14-10 14 10v20" stroke="#1e2230" strokeWidth="2.4" fill="#ffffff" />
        <rect x="28" y="36" width="8" height="12" fill="#385747" />
        <circle cx="32" cy="26" r="3" fill="#e8634a" />
      </svg>
    );
  }

  // Default: Emblem pendidikan (Tut Wuri style geometric crest)
  return (
    <svg viewBox="0 0 64 64" width={64} height={64} className={`${className} kop-logo-img`} fill="none" aria-hidden="true">
      <polygon
        points="32,4 56,18 56,46 32,60 8,46 8,18"
        fill="#f7f3eb"
        stroke="#1e2230"
        strokeWidth="2.5"
      />
      <polygon
        points="32,10 50,21 50,43 32,54 14,43 14,21"
        fill="#ffffff"
        stroke="#385747"
        strokeWidth="1.5"
      />
      <path d="M22 38c3-7 7-11 10-16 3 5 7 9 10 16-3-2-7-2-10 0-3-2-7-2-10 0z" fill="#385747" />
      <circle cx="32" cy="18" r="3.2" fill="#e8634a" />
      <rect x="23" y="41" width="18" height="3.5" rx="1.5" fill="#1e2230" />
    </svg>
  );
}

export function DinasLogoSvg({
  customUrl,
  className = 'w-16 h-16',
}: {
  customUrl?: string;
  className?: string;
}) {
  if (isSafeLogoSrc(customUrl)) {
    const isData = customUrl.startsWith('data:');
    return (
      <img
        src={customUrl}
        alt="Logo Dinas"
        width={64}
        height={64}
        loading="eager"
        decoding="sync"
        referrerPolicy={isData ? undefined : 'no-referrer'}
        className={`${className} kop-logo-img object-contain`}
      />
    );
  }

  return (
    <svg viewBox="0 0 64 64" width={64} height={64} className={`${className} kop-logo-img`} fill="none" aria-hidden="true">
      <path
        d="M32 5l21 8v17c0 14.5-9 23.8-21 29-12-5.2-21-14.5-21-29V13l21-8z"
        fill="#f7f3eb"
        stroke="#1e2230"
        strokeWidth="2.5"
      />
      <path
        d="M32 10l16 6v14c0 11.4-6.9 18.8-16 23-9.1-4.2-16-11.6-16-23V16l16-6z"
        fill="#ffffff"
        stroke="#385747"
        strokeWidth="1.6"
      />
      <path
        d="M32 16l2.4 4.8 5.3.8-3.8 3.7.9 5.2-4.8-2.5-4.8 2.5.9-5.2-3.8-3.7 5.3-.8L32 16z"
        fill="#e3b242"
        stroke="#1e2230"
        strokeWidth="1.2"
      />
      <path
        d="M20 38c3.5 3.8 7.6 5.6 12 5.6s8.5-1.8 12-5.6"
        stroke="#385747"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <rect x="24" y="45" width="16" height="3.2" rx="1.5" fill="#1e2230" />
    </svg>
  );
}

export function KopHeader({ school, teacher, meta }: KopHeaderProps) {
  const effectiveSchoolLogo = school.logoSekolahUrl || school.customLogoDataUrl;

  return (
    <div className="mb-6 text-[#1e2230] kop-header-wrap">
      {/* Kop Surat Resmi: Logo Dinas di Kiri, Identitas di Tengah, Logo Sekolah di Kanan */}
      <div className="kop-header-row flex items-center gap-2 sm:gap-4 pb-3 border-b-[3px] border-[#1e2230] relative">
        <div className="shrink-0 kop-logo-slot">
          <DinasLogoSvg customUrl={school.logoDinasUrl} className="w-11 h-11 sm:w-16 sm:h-16 print:w-[60px] print:h-[60px]" />
        </div>
        <div className="flex-1 min-w-0 text-center leading-tight">
          {school.kopBaris1 && (
            <p className="text-[10px] sm:text-[12px] font-semibold tracking-wide uppercase">
              {school.kopBaris1}
            </p>
          )}
          {school.kopBaris2 && (
            <p className="text-[11px] sm:text-[13px] font-bold tracking-wide uppercase">
              {school.kopBaris2}
            </p>
          )}
          <h2 className="font-display text-[14px] sm:text-[18px] font-bold uppercase tracking-tight mt-0.5">
            {school.namaSekolah}
          </h2>
          <p className="text-[10px] sm:text-[11px] text-[#3d4252] mt-0.5">
            {school.alamat}
            {school.npsn ? ` · NPSN: ${school.npsn}` : ''}
          </p>
          {school.kontak && (
            <p className="text-[10px] sm:text-[11px] text-[#3d4252] break-words">{school.kontak}</p>
          )}
        </div>
        <div className="shrink-0 kop-logo-slot">
          <SchoolLogoSvg
            preset={effectiveSchoolLogo ? 'custom' : school.logoPreset}
            customUrl={effectiveSchoolLogo}
            className="w-11 h-11 sm:w-16 sm:h-16 print:w-[60px] print:h-[60px]"
          />
        </div>
      </div>
      <div className="border-t border-[#1e2230] mt-[2px] mb-4 sm:mb-5" />

      {/* Tabel Identitas Tersinkron Otomatis */}
      {meta && (
        <div className="mb-5">
          <h3 className="font-display text-xs sm:text-sm font-bold uppercase tracking-wide mb-2 text-[#1e2230]">
            Identitas Perangkat Ajar
          </h3>
          <div className="overflow-x-auto kop-meta-scroll">
            <table className="w-full min-w-[460px] border-collapse text-[11.5px] sm:text-[12.5px]">
              <tbody>
                <tr>
                  <td className="border border-[#b8b2a6] bg-[#f7f3eb] px-2 sm:px-2.5 py-1.5 font-semibold w-[22%]">
                    Satuan Pendidikan
                  </td>
                  <td className="border border-[#b8b2a6] px-2 sm:px-2.5 py-1.5 w-[28%]">
                    {school.namaSekolah}
                  </td>
                  <td className="border border-[#b8b2a6] bg-[#f7f3eb] px-2 sm:px-2.5 py-1.5 font-semibold w-[22%]">
                    Mata Pelajaran
                  </td>
                  <td className="border border-[#b8b2a6] px-2 sm:px-2.5 py-1.5 w-[28%]">
                    {meta.subject}
                  </td>
                </tr>
                <tr>
                  <td className="border border-[#b8b2a6] bg-[#f7f3eb] px-2 sm:px-2.5 py-1.5 font-semibold">
                    Penyusun / Guru
                  </td>
                  <td className="border border-[#b8b2a6] px-2 sm:px-2.5 py-1.5">
                    {teacher?.name || '-'}
                    {teacher?.nip ? ` (NIP. ${teacher.nip})` : ''}
                    {teacher?.pangkat || teacher?.golongan
                      ? ` · ${[teacher?.pangkat, teacher?.golongan].filter(Boolean).join(' / ')}`
                      : ''}
                  </td>
                  <td className="border border-[#b8b2a6] bg-[#f7f3eb] px-2 sm:px-2.5 py-1.5 font-semibold">
                    Fase / Kelas
                  </td>
                  <td className="border border-[#b8b2a6] px-2 sm:px-2.5 py-1.5">
                    {meta.phase} / {meta.gradeLevel}
                  </td>
                </tr>
                <tr>
                  <td className="border border-[#b8b2a6] bg-[#f7f3eb] px-2 sm:px-2.5 py-1.5 font-semibold">
                    Tahun Ajaran
                  </td>
                  <td className="border border-[#b8b2a6] px-2 sm:px-2.5 py-1.5">
                    {school.tahunAjaran} · {meta.semester}
                  </td>
                  <td className="border border-[#b8b2a6] bg-[#f7f3eb] px-2 sm:px-2.5 py-1.5 font-semibold">
                    Alokasi Waktu
                  </td>
                  <td className="border border-[#b8b2a6] px-2 sm:px-2.5 py-1.5">
                    {meta.alokasiWaktu}
                  </td>
                </tr>
                <tr>
                  <td className="border border-[#b8b2a6] bg-[#f7f3eb] px-2 sm:px-2.5 py-1.5 font-semibold">
                    Materi Pokok
                  </td>
                  <td className="border border-[#b8b2a6] px-2 sm:px-2.5 py-1.5">
                    {meta.topic}
                  </td>
                  <td className="border border-[#b8b2a6] bg-[#f7f3eb] px-2 sm:px-2.5 py-1.5 font-semibold">
                    Model Belajar
                  </td>
                  <td className="border border-[#b8b2a6] px-2 sm:px-2.5 py-1.5">
                    {meta.modelPembelajaran}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
