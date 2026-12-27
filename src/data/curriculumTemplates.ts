import {
  DocComponentId,
  SchoolIdentity,
  TeacherProfile,
  TeacherTask,
} from '../types/school';

export interface CurriculumTemplate {
  id: string;
  jenjangTag: 'SD' | 'SMP' | 'SMA/SMK';
  title: string;
  subject: string;
  phase: string;
  gradeLevel: string;
  topic: string;
  alokasiWaktu: string;
  modelPembelajaran: string;
  summary: string;
  recommendedComponents: DocComponentId[];
}

export const CURRICULUM_TEMPLATES: CurriculumTemplate[] = [
  {
    id: 'tpl-sd-mtk-pecahan',
    jenjangTag: 'SD',
    title: 'Pecahan Senilai & Operasi Pecahan Kontekstual',
    subject: 'Matematika',
    phase: 'Fase B',
    gradeLevel: 'Kelas 4 SD',
    topic: 'Pecahan Senilai, Membandingkan & Penjumlahan Pecahan',
    alokasiWaktu: '4 JP (2 x 35 menit per pertemuan)',
    modelPembelajaran: 'Problem Based Learning (PBL)',
    summary: 'Lengkap modul PBL, LKPD membagi kue/buah, serta soal PG & uraian HOTS.',
    recommendedComponents: ['cp', 'tp', 'atp', 'modul_ajar', 'bahan_ajar', 'lkpd', 'asesmen'],
  },
  {
    id: 'tpl-sd-ipas-energi',
    jenjangTag: 'SD',
    title: 'Transformasi Energi di Lingkungan Sekitar',
    subject: 'IPAS',
    phase: 'Fase B',
    gradeLevel: 'Kelas 4 SD',
    topic: 'Bentuk dan Perubahan Energi dalam Kehidupan Sehari-hari',
    alokasiWaktu: '4 JP (2 x 35 menit per pertemuan)',
    modelPembelajaran: 'Discovery Learning',
    summary: 'Eksperimen sederhana perubahan energi panas, gerak, listrik, dan cahaya.',
    recommendedComponents: ['cp', 'tp', 'atp', 'modul_ajar', 'bahan_ajar', 'lkpd', 'asesmen'],
  },
  {
    id: 'tpl-sd-bindo-teks',
    jenjangTag: 'SD',
    title: 'Membaca Kritis & Menulis Teks Prosedur/Narasi',
    subject: 'Bahasa Indonesia',
    phase: 'Fase C',
    gradeLevel: 'Kelas 5 SD',
    topic: 'Ide Pokok Paragraf & Penulisan Teks Informatif',
    alokasiWaktu: '4 JP (2 x 35 menit)',
    modelPembelajaran: 'Cooperative Learning (STAD/Jigsaw)',
    summary: 'Kegiatan literasi berdiferensiasi, rubrik menulis, dan soal pemahaman bacaan.',
    recommendedComponents: ['cp', 'tp', 'modul_ajar', 'bahan_ajar', 'lkpd', 'asesmen'],
  },
  {
    id: 'tpl-sd-pjok-gerak',
    jenjangTag: 'SD',
    title: 'Gerak Dasar Lokomotor & Kebugaran Jasmani',
    subject: 'PJOK',
    phase: 'Fase B',
    gradeLevel: 'Kelas 4 SD',
    topic: 'Kombinasi Lari, Lompat, dan Permainan Bola Kecil',
    alokasiWaktu: '3 JP (3 x 35 menit)',
    modelPembelajaran: 'Project Based Learning (PjBL)',
    summary: 'Panduan pemanasan, pos latihan lapangan, rubrik praktik & asesmen sikap.',
    recommendedComponents: ['cp', 'tp', 'modul_ajar', 'lkpd', 'asesmen'],
  },
  {
    id: 'tpl-sd-koding-logika',
    jenjangTag: 'SD',
    title: 'Berpikir Komputasional & Pengenalan AI Dasar',
    subject: 'Koding & Kecerdasan Artifisial',
    phase: 'Fase B',
    gradeLevel: 'Kelas 3 SD',
    topic: 'Dekomposisi Masalah, Pola & Algoritma Unplugged',
    alokasiWaktu: '2 JP (2 x 35 menit)',
    modelPembelajaran: 'Inquiry Learning',
    summary: 'Aktivitas logika algoritma tanpa komputer maupun di lab komputer sekolah.',
    recommendedComponents: ['cp', 'tp', 'modul_ajar', 'bahan_ajar', 'lkpd', 'asesmen'],
  },
  {
    id: 'tpl-smp-ipa-ekosistem',
    jenjangTag: 'SMP',
    title: 'Interaksi Ekosistem & Pelestarian Lingkungan',
    subject: 'IPA',
    phase: 'Fase D',
    gradeLevel: 'Kelas 7 SMP',
    topic: 'Komponen Biotik-Abiotik, Rantai Makanan & Konservasi',
    alokasiWaktu: '5 JP (2 Pertemuan)',
    modelPembelajaran: 'Inquiry Learning',
    summary: 'Observasi halaman sekolah, jaring-jaring makanan, dan asesmen sumatif C4.',
    recommendedComponents: ['cp', 'tp', 'atp', 'prota', 'promes', 'modul_ajar', 'bahan_ajar', 'lkpd', 'asesmen'],
  },
  {
    id: 'tpl-sma-pancasila-demokrasi',
    jenjangTag: 'SMA/SMK',
    title: 'Demokrasi Pancasila & Partisipasi Warga Negara',
    subject: 'Pendidikan Pancasila',
    phase: 'Fase E',
    gradeLevel: 'Kelas 10 SMA/SMK',
    topic: 'Implementasi Nilai Demokrasi di Sekolah & Masyarakat',
    alokasiWaktu: '4 JP (2 x 45 menit)',
    modelPembelajaran: 'Pembelajaran Berdiferensiasi',
    summary: 'Studi kasus musyawarah mufakat, proyek mini literasi sipil, dan esai analitis.',
    recommendedComponents: ['cp', 'tp', 'atp', 'modul_ajar', 'bahan_ajar', 'lkpd', 'asesmen'],
  },
];

export interface OfflineInstantiateOptions {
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
  extraInstructions?: string;
  school: SchoolIdentity;
  teacher?: TeacherProfile;
}

export function buildOfflineTemplateSections(
  opts: OfflineInstantiateOptions,
): Partial<Record<DocComponentId, string>> {
  const {
    subject,
    phase,
    gradeLevel,
    semester,
    topic,
    alokasiWaktu,
    modelPembelajaran,
    selectedComponents,
    extraInstructions,
    school,
  } = opts;

  const extraNote = extraInstructions?.trim()
    ? `\n> **Konteks Lokal / Catatan Guru:** ${extraInstructions.trim()}\n`
    : '';

  const fullMap: Record<DocComponentId, string> = {
    cp: `## Capaian Pembelajaran (CP) ${subject} — ${phase}

Pada akhir **${phase}** (${gradeLevel}), peserta didik menunjukkan pemahaman bermakna dan keterampilan aplikatif pada mata pelajaran **${subject}**, khususnya dalam menguasai konsep **${topic}** secara kontekstual sesuai lingkungan ${school.namaSekolah}.

| Elemen | Deskripsi Capaian Pembelajaran | Kompetensi Kunci | Lingkup Materi Esensial |
| :--- | :--- | :--- | :--- |
| Pemahaman Konsep | Mengidentifikasi, menjelaskan, dan menghubungkan prinsip utama **${topic}** dengan fenomena nyata di sekitar siswa. | Mengamati, menganalisis, menyimpulkan | Konsep inti ${topic} |
| Keterampilan Proses | Menerapkan langkah kerja ilmiah/sistematis melalui **${modelPembelajaran}** dalam kelompok maupun mandiri. | Kolaborasi, komunikasi, pemecahan masalah | Eksplorasi & proyek mini ${topic} |`,

    tp: `## Tujuan Pembelajaran (TP)

Berikut rumusan Tujuan Pembelajaran untuk **${subject} (${gradeLevel} — ${semester})**:

1. **TP.1**: Peserta didik mampu menjelaskan pengertian dan karakteristik dasar **${topic}** dengan bahasa sendiri secara tepat.
2. **TP.2**: Peserta didik mampu mengklasifikasikan contoh nyata terkait **${topic}** di lingkungan sekolah dan rumah.
3. **TP.3**: Peserta didik mampu menerapkan konsep **${topic}** untuk memecahkan persoalan kontekstual sederhana secara berkelompok.
4. **TP.4**: Peserta didik mampu mempresentasikan hasil eksplorasi/karya **${topic}** dengan percaya diri dan santun.

| Kode TP | Tujuan Pembelajaran | Indikator Ketercapaian (IKTP) | Kriteria Ketuntasan |
| :--- | :--- | :--- | :--- |
| TP.1 | Menjelaskan konsep dasar ${topic} | Menyebutkan minimal 3 ciri/unsur utama dengan benar | Cakap (75–85) |
| TP.2 | Menganalisis contoh kontekstual | Mengelompokkan contoh & bukan contoh secara tepat | Cakap (75–85) |
| TP.3 | Memecahkan masalah berbasis ${topic} | Menyelesaikan 80% tantangan pada LKPD dengan runtut | Mahir (>85) |
| TP.4 | Mengomunikasikan hasil belajar | Menyampaikan kesimpulan runtut dan menjawab tanggapan | Cakap (75–85) |`,

    atp: `## Alur Tujuan Pembelajaran (ATP) — ${semester}

Penyusunan alur pembelajaran mengikuti prinsip **konkret ke abstrak** serta **mudah ke menantang** pada ${gradeLevel}.

| No | Kode ATP | Elemen | Tujuan Pembelajaran | Materi Pokok | Alokasi | Dimensi Profil Pelajar Pancasila |
| :---: | :---: | :--- | :--- | :--- | :---: | :--- |
| 1 | ATP-1 | Pemahaman | Mengenal & memahami konsep dasar (TP.1) | Pengantar ${topic} | 2 JP | Bernalar Kritis, Mandiri |
| 2 | ATP-2 | Eksplorasi | Mengklasifikasi & menguji contoh nyata (TP.2) | Penerapan ${topic} | 2 JP | Bergotong Royong |
| 3 | ATP-3 | Aplikasi | Memecahkan kasus & evaluasi (TP.3–TP.4) | Proyek & Sumatif ${topic} | 2 JP | Kreatif, Bernalar Kritis |`,

    prota: `## Program Tahunan (Prota) ${subject}

- **Satuan Pendidikan**: ${school.namaSekolah}
- **Kelas / Fase**: ${gradeLevel} (${phase})
- **Tahun Ajaran**: ${school.tahunAjaran}

| No | Semester | Unit / Lingkup Materi | TP Terkait | Alokasi Waktu | Perkiraan Bulan |
| :---: | :--- | :--- | :--- | :---: | :--- |
| 1 | Ganjil (1) | Unit 1: Fondasi & Konsep Dasar ${topic} | TP.1 – TP.2 | 12 JP | Juli – Agustus |
| 2 | Ganjil (1) | Unit 2: Aplikasi & Proyek Kontekstual ${topic} | TP.3 – TP.4 | 14 JP | September – November |
| 3 | Ganjil (1) | Asesmen Sumatif Akhir Semester Ganjil | Semua TP | 4 JP | Desember |
| 4 | Genap (2) | Unit 3: Pendalaman & Analisis Lanjutan ${subject} | TP lanjutan | 16 JP | Januari – Maret |
| 5 | Genap (2) | Proyek Penguatan & Asesmen Sumatif Akhir Tahun | Semua TP | 14 JP | April – Juni |`,

    promes: `## Program Semester (Promes) — ${semester}

| No | Materi / Tujuan Pembelajaran | JP | Bln 1 M1 | Bln 1 M2 | Bln 1 M3 | Bln 1 M4 | Bln 2 M1 | Bln 2 M2 | Bln 2 M3 | Bln 2 M4 | Bln 3 M1 | Bln 3 M2 |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Pengenalan Konsep ${topic} | 4 | 2 | 2 | - | - | - | - | - | - | - | - |
| 2 | Eksplorasi & Diskusi Kelompok ${topic} | 4 | - | - | 2 | 2 | - | - | - | - | - | - |
| 3 | Pemecahan Masalah Kontekstual | 4 | - | - | - | - | 2 | 2 | - | - | - | - |
| 4 | Sumatif Tengah Semester (STS) | 2 | - | - | - | - | - | - | 2 | - | - | - |
| 5 | Proyek & Presentasi Hasil | 4 | - | - | - | - | - | - | - | 2 | 2 | - |
| 6 | Review & Sumatif Akhir | 2 | - | - | - | - | - | - | - | - | - | 2 |`,

    modul_ajar: `## Modul Ajar Kurikulum Merdeka — ${topic}
${extraNote}
### 1. Informasi Umum
- **Model Pembelajaran**: ${modelPembelajaran}
- **Alokasi Waktu**: ${alokasiWaktu}
- **Target Peserta Didik**: Peserta didik reguler, peserta didik perlu bimbingan, dan peserta didik pencapaian tinggi (${gradeLevel}).
- **Sarana & Prasarana**: Papan tulis, kartu konsep/alat peraga sederhana, LKPD cetak, serta lingkungan sekitar ${school.namaSekolah}.

### 2. Komponen Inti
- **Pemahaman Bermakna**: Memahami **${topic}** membantu peserta didik mengambil keputusan tepat dan bernalar logis saat menghadapi persoalan sehari-hari.
- **Pertanyaan Pemantik**:
  1. Pernahkah kalian menjumpai peristiwa terkait **${topic}** di sekitar rumah atau sekolah?
  2. Mengapa pemahaman tentang **${topic}** penting bagi kehidupan kita?
  3. Bagaimana cara membuktikan solusi yang paling tepat?

### 3. Skenario Kegiatan Pembelajaran

| Tahap | Kegiatan Guru & Peserta Didik (${modelPembelajaran}) | Waktu |
| :--- | :--- | :---: |
| **Pendahuluan** | Salam, doa, cek kehadiran, apersepsi mengaitkan pengalaman siswa dengan **${topic}**, serta penyampaian tujuan belajar. | 15 menit |
| **Kegiatan Inti** | 1. **Orientasi Masalah**: Guru menyajikan stimulus kontekstual.<br/>2. **Organisasi Belajar**: Siswa berkelompok 3–4 orang mengerjakan LKPD (diferensiasi proses).<br/>3. **Penyelidikan**: Siswa berdiskusi, mengumpulkan data, dan mencoba contoh nyata.<br/>4. **Presentasi**: Perwakilan kelompok memaparkan hasil & mendapat umpan balik.<br/>5. **Refleksi**: Guru menguatkan konsep inti **${topic}**. | 45 menit |
| **Penutup** | Siswa menyimpulkan poin penting, mengerjakan kuis singkat (asesmen formatif), refleksi perasaan belajar, dan doa penutup. | 10 menit |

### 4. Tindak Lanjut (Pengayaan & Remedial)
- **Pengayaan**: Peserta didik yang tuntas cepat diberi tantangan membuat soal cerita sendiri terkait **${topic}**.
- **Remedial**: Bimbingan kelompok kecil menggunakan alat peraga konkret dan latihan bertahap.`,

    bahan_ajar: `## Bahan Ajar Ringkas: ${topic}

### Mengapa Kita Mempelajari ${topic}?
Materi **${topic}** pada mata pelajaran **${subject}** (${gradeLevel}) dirancang agar peserta didik tidak hanya menghafal definisi, melainkan mampu memaknai dan menerapkannya secara langsung.

### Poin-Poin Materi Inti
1. **Konsep Dasar**: **${topic}** merupakan bagian fundamental dari ${subject} yang menjelaskan hubungan antara unsur, aturan, dan manfaat praktisnya.
2. **Contoh Nyata di Sekitar Kita**: Di lingkungan ${school.namaSekolah}, konsep ini dapat diamati saat kegiatan belajar kelompok, pengukuran di halaman, maupun pembagian tugas kelas.
3. **Langkah Praktis Menerapkan**:
   - Amati situasi atau data awal dengan teliti.
   - Identifikasi komponen yang diketahui dan ditanyakan.
   - Terapkan prinsip **${topic}** langkah demi langkah, lalu periksa kembali hasilnya.

> **Tahukah Kamu?** Mengaitkan konsep pelajaran dengan pengalaman harian membuat daya ingat dan pemahaman bertahan jauh lebih lama!`,

    lkpd: `## Lembar Kerja Peserta Didik (LKPD)

- **Nama / Kelompok**: ......................................................
- **Kelas / Semester**: ${gradeLevel} / ${semester}
- **Topik**: ${topic}

### Petunjuk Pengerjaan
1. Berdoalah sebelum memulai kegiatan kelompok.
2. Bacalah setiap instruksi pada aktivitas di bawah ini dengan cermat.
3. Diskusikan bersama anggota kelompok dan tuliskan hasil pengamatan pada kolom yang tersedia.

### Aktivitas 1 — Pengamatan Awal
Amati contoh kasus tentang **${topic}** yang ditunjukkan oleh guru, lalu jawab pertanyaan berikut:
1. Apa hal utama yang kalian temukan dari pengamatan tersebut?
2. Masalah apa yang perlu diselesaikan pada kegiatan hari ini?

### Aktivitas 2 — Eksplorasi Kelompok
| No | Objek / Kasus yang Diamati | Hasil Pengamatan Kelompok | Keterangan / Alasan |
| :---: | :--- | :--- | :--- |
| 1 | Contoh kasus 1 | ...................................... | ...................................... |
| 2 | Contoh kasus 2 | ...................................... | ...................................... |
| 3 | Contoh kasus 3 | ...................................... | ...................................... |

### Kesimpulan Kelompok
Tuliskan simpulan hasil belajar kelompok kalian mengenai **${topic}** dalam 2–3 kalimat:`,

    asesmen: `## Asesmen, Kisi-Kisi & Kunci Jawaban — ${topic}

### 1. Tabel Kisi-Kisi Soal Sumatif
| No | Indikator Soal | Level Kognitif | Bentuk Soal | Nomor Soal |
| :---: | :--- | :---: | :--- | :---: |
| 1 | Mengidentifikasi pengertian dasar ${topic} | C1–C2 | Pilihan Ganda | 1 |
| 2 | Menentukan contoh penerapan ${topic} di sekolah | C2 | Pilihan Ganda | 2 |
| 3 | Menganalisis kasus sederhana terkait ${topic} | C3–C4 | Pilihan Ganda | 3–4 |
| 4 | Mengevaluasi solusi terbaik berbasis ${topic} | C4–C5 | Pilihan Ganda & Uraian | 5, 6–7 |

### 2. Naskah Soal Bagian A — Pilihan Ganda
1. Tujuan utama mempelajari materi **${topic}** dalam kehidupan sehari-hari pada mata pelajaran ${subject} adalah...
A. Sekadar menghafal istilah tanpa memahami manfaatnya
B. Memahami konsep secara benar dan mampu menerapkannya dalam pemecahan masalah nyata
C. Menyelesaikan tugas tanpa berdiskusi dengan teman kelompok
D. Menghindari kegiatan praktik langsung di kelas

2. Saat melakukan diskusi kelompok tentang **${topic}**, sikap yang mencerminkan Profil Pelajar Pancasila adalah...
A. Memaksakan pendapat pribadi kepada seluruh anggota
B. Menghargai pendapat teman, berbagi peran, dan bernalar kritis saat menguji jawaban
C. Membiarkan satu orang saja yang mengerjakan seluruh LKPD
D. Menyalin hasil kelompok lain tanpa memahami prosesnya

3. Langkah pertama yang tepat sebelum menarik kesimpulan dalam penyelidikan materi **${topic}** adalah...
A. Langsung menebak hasil akhir tanpa membaca data
B. Mengamati fakta, mencatat informasi penting, lalu menganalisis keterkaitannya
C. Mengabaikan petunjuk kerja yang ada pada LKPD
D. Menunggu jawaban dari guru tanpa mencoba

4. Ketika ditemukan hasil pengamatan yang berbeda antar kelompok pada topik **${topic}**, tindakan terbaik yang dilakukan kelas adalah...
A. Membandingkan langkah kerja dan data masing-masing untuk menemukan alasan perbedaan secara objektif
B. Menganggap seluruh hasil pengamatan tidak berguna
C. Menilai kelompok lain pasti salah tanpa memeriksa bukti
D. Menghentikan kegiatan belajar sebelum waktunya

5. Manfaat paling nyata dari penggunaan model **${modelPembelajaran}** saat mempelajari **${topic}** bagi siswa ${gradeLevel} adalah...
A. Siswa hanya duduk diam mendengar penjelasan satu arah
B. Siswa aktif berpikir kritis, berkolaborasi, dan menemukan pemahaman bermakna sendiri
C. Kegiatan belajar menjadi tanpa arah dan tanpa tujuan
D. Materi pelajaran tidak perlu dihubungkan dengan konteks nyata

### 3. Naskah Soal Bagian B — Uraian
1. Jelaskan dengan bahasamu sendiri pengertian **${topic}** dan berikan 2 (dua) contoh penerapannya di lingkungan ${school.namaSekolah} atau di rumah!
2. Analisislah satu permasalahan sehari-hari yang dapat diselesaikan menggunakan pemahaman tentang **${topic}**, lalu tuliskan langkah penyelesaiannya secara runtut!

### 4. Kunci Jawaban & Pedoman Penskoran
1. **B** (Memahami konsep secara benar dan mampu menerapkannya dalam pemecahan masalah nyata)
2. **B** (Menghargai pendapat teman, berbagi peran, dan bernalar kritis)
3. **B** (Mengamati fakta, mencatat informasi penting, lalu menganalisis keterkaitannya)
4. **A** (Membandingkan langkah kerja dan data secara objektif)
5. **B** (Siswa aktif berpikir kritis, berkolaborasi, dan menemukan pemahaman bermakna)
- **Pedoman Uraian**: Nomor 1 (skor maksimal 15 jika definisi tepat + 2 contoh relevan); Nomor 2 (skor maksimal 20 jika analisis masalah logis & langkah penyelesaian runtut). Nilai Akhir = (Total Skor Diperoleh / Skor Maksimal) x 100.`,
  };

  const generatedSections: Partial<Record<DocComponentId, string>> = {};
  for (const id of selectedComponents) {
    generatedSections[id] = fullMap[id];
  }
  return generatedSections;
}

export function createOfflineTemplateTask(opts: OfflineInstantiateOptions): TeacherTask {
  const nowIso = new Date().toISOString();
  return {
    id: `task-${Date.now()}`,
    teacherId: opts.teacherId,
    title: opts.title.trim() || `Perangkat Ajar ${opts.subject} — ${opts.topic}`,
    subject: opts.subject.trim(),
    phase: opts.phase,
    gradeLevel: opts.gradeLevel.trim(),
    semester: opts.semester,
    topic: opts.topic.trim(),
    alokasiWaktu: opts.alokasiWaktu.trim(),
    modelPembelajaran: opts.modelPembelajaran,
    selectedComponents: opts.selectedComponents,
    extraInstructions: (opts.extraInstructions || '').trim(),
    status: 'review',
    generatedSections: buildOfflineTemplateSections(opts),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
