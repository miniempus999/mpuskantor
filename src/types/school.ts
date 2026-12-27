export type DocComponentId =
  | 'cp'
  | 'tp'
  | 'atp'
  | 'prota'
  | 'promes'
  | 'modul_ajar'
  | 'bahan_ajar'
  | 'lkpd'
  | 'asesmen';

export interface DocComponentMeta {
  id: DocComponentId;
  shortLabel: string;
  label: string;
  category: 'perencanaan' | 'inti' | 'evaluasi';
  description: string;
}

export const DOC_COMPONENTS: DocComponentMeta[] = [
  {
    id: 'cp',
    shortLabel: 'CP',
    label: 'Capaian Pembelajaran (CP)',
    category: 'perencanaan',
    description: 'Kompetensi & rasional pembelajaran per elemen fase.',
  },
  {
    id: 'tp',
    shortLabel: 'TP',
    label: 'Tujuan Pembelajaran (TP)',
    category: 'perencanaan',
    description: 'Rumusan tujuan terukur berdasarkan CP & materi pokok.',
  },
  {
    id: 'atp',
    shortLabel: 'ATP',
    label: 'Alur Tujuan Pembelajaran (ATP)',
    category: 'perencanaan',
    description: 'Tabel urutan TP, JP, Profil Pelajar Pancasila & sumber.',
  },
  {
    id: 'prota',
    shortLabel: 'Prota',
    label: 'Program Tahunan (Prota)',
    category: 'perencanaan',
    description: 'Distribusi unit/bab & alokasi JP selama 1 tahun ajaran.',
  },
  {
    id: 'promes',
    shortLabel: 'Promes',
    label: 'Program Semester (Promes)',
    category: 'perencanaan',
    description: 'Rincian jadwal mingguan per bulan dalam satu semester.',
  },
  {
    id: 'modul_ajar',
    shortLabel: 'Modul Ajar',
    label: 'Modul Ajar Lengkap',
    category: 'inti',
    description: 'Komponen inti, sintaks pembelajaran detail, diferensiasi & refleksi.',
  },
  {
    id: 'bahan_ajar',
    shortLabel: 'Bahan Ajar',
    label: 'Bahan Ajar / Materi',
    category: 'inti',
    description: 'Uraian materi mendalam, contoh nyata & rangkuman siswa.',
  },
  {
    id: 'lkpd',
    shortLabel: 'LKPD',
    label: 'LKPD Siap Cetak',
    category: 'evaluasi',
    description: 'Lembar kerja peserta didik, petunjuk, eksplorasi & kolom jawab.',
  },
  {
    id: 'asesmen',
    shortLabel: 'Asesmen & Kisi-kisi',
    label: 'Asesmen & Kisi-kisi Soal',
    category: 'evaluasi',
    description: 'Tabel kisi-kisi C1–C6, soal lengkap, kunci jawaban & rubrik.',
  },
];

export type LogoPresetId = 'tutwuri' | 'buku' | 'gedung' | 'custom';

export interface SchoolIdentity {
  kopBaris1: string;
  kopBaris2: string;
  namaSekolah: string;
  npsn: string;
  alamat: string;
  kontak: string;
  kota: string;
  kepalaSekolah: string;
  nipKepalaSekolah: string;
  tahunAjaran: string;
  semesterDefault: 'Ganjil (1)' | 'Genap (2)';
  tanggalPenetapan: string;
  logoPreset: LogoPresetId;
  customLogoDataUrl?: string;
  logoDinasUrl?: string;
  logoTutWuriUrl?: string;
  logoSekolahUrl?: string;
  googleDriveFolderUrl?: string;
}

export type CampusItemKind =
  | 'kelas'
  | 'ruang_guru'
  | 'ruang_kepsek'
  | 'ruang_tu'
  | 'lab'
  | 'pos_satpam'
  | 'perpustakaan'
  | 'uks'
  | 'musholla'
  | 'toilet'
  | 'kantin'
  | 'aula'
  | 'gerbang'
  | 'lapangan_upacara'
  | 'lapangan_bola'
  | 'lapangan_basket'
  | 'lapangan_voli'
  | 'kolam_ikan'
  | 'taman'
  | 'pohon'
  | 'lampu_taman'
  | 'parkir_sepeda'
  | 'gudang'
  | 'bedeng_bunga'
  | 'pagar'
  | 'papan_nama'
  | 'tong_sampah'
  | 'tiang_bendera'
  | 'bangku'
  | 'jalan'
  | 'gorong_gorong'
  | 'air_mancur'
  | 'jembatan_kayu'
  | 'gazebo'
  | 'pergola'
  | 'monumen';

export type SchoolJenjang = 'SD' | 'SMP' | 'SMA' | 'SMK';
export type UniformTeacherOverride = 'auto' | 'khaki' | 'korpri' | 'pgri';
export type UniformPjokOverride = 'pjok' | 'khaki' | 'korpri' | 'pgri';

export interface SchoolInstance {
  id: string;
  namaSekolah: string;
  npsn: string;
  jenjang: SchoolJenjang;
  logoDinasUrl?: string;
  logoTutWuriUrl?: string;
  logoSekolahUrl?: string;
  googleDriveFolderUrl?: string;
  googleDriveEmail?: string;
  kecamatan?: string;
  kabupaten?: string;
  alamat?: string;
  lat?: number;
  lng?: number;
  placeId?: string;
  dioramaSlotId?: string;
  workStart: string;
  workEnd: string;
  showTeachersAfterHours?: boolean;
  studentCount: number;
  uniformTeacher: UniformTeacherOverride;
  uniformPjok: UniformPjokOverride;
}

export type TimeOfDayMode = 'realtime' | 'cycle' | 'pagi' | 'siang' | 'sore' | 'malam';

export interface CampusItem {
  id: string;
  kind: CampusItemKind;
  label: string;
  x: number;
  z: number;
  rotation: number; // degrees: 0, 90, 180, 270
  width: number;
  depth: number;
  accentColor?: string;
  showLabel?: boolean;
  lat?: number;
  lng?: number;
}

export interface CampusCatalogEntry {
  kind: CampusItemKind;
  label: string;
  category: 'bangunan' | 'lapangan' | 'taman';
  defaultWidth: number;
  defaultDepth: number;
  showLabel: boolean;
  description: string;
}

export const CAMPUS_CATALOG: CampusCatalogEntry[] = [
  {
    kind: 'kelas',
    label: 'Ruang Kelas',
    category: 'bangunan',
    defaultWidth: 5.8,
    defaultDepth: 4.8,
    showLabel: true,
    description: 'Papan tulis hijau, meja guru & bangku siswa',
  },
  {
    kind: 'ruang_guru',
    label: 'Ruang Guru',
    category: 'bangunan',
    defaultWidth: 7.4,
    defaultDepth: 5.6,
    showLabel: true,
    description: 'Ruang kerja guru dengan meja komputer & papan tugas',
  },
  {
    kind: 'ruang_kepsek',
    label: 'Ruang Kepala Sekolah',
    category: 'bangunan',
    defaultWidth: 5.6,
    defaultDepth: 5.0,
    showLabel: true,
    description: 'Ruang pimpinan sekolah, meja kerja & sofa tamu',
  },
  {
    kind: 'ruang_tu',
    label: 'Ruang Tata Usaha (TU)',
    category: 'bangunan',
    defaultWidth: 5.6,
    defaultDepth: 4.8,
    showLabel: true,
    description: 'Loket layanan administrasi sekolah, lemari arsip & meja staf TU',
  },
  {
    kind: 'lab',
    label: 'Lab Komputer / IPA',
    category: 'bangunan',
    defaultWidth: 6.4,
    defaultDepth: 5.0,
    showLabel: true,
    description: 'Deretan meja komputer praktik, papan proyektor & meja eksperimen sains',
  },
  {
    kind: 'pos_satpam',
    label: 'Pos Satpam',
    category: 'bangunan',
    defaultWidth: 3.2,
    defaultDepth: 2.8,
    showLabel: true,
    description: 'Pos penjagaan gerbang depan sekolah lengkap dengan portal keamanan',
  },
  {
    kind: 'perpustakaan',
    label: 'Perpustakaan',
    category: 'bangunan',
    defaultWidth: 6.6,
    defaultDepth: 5.0,
    showLabel: true,
    description: 'Rak buku tinggi & meja baca literasi',
  },
  {
    kind: 'uks',
    label: 'UKS',
    category: 'bangunan',
    defaultWidth: 4.8,
    defaultDepth: 4.8,
    showLabel: true,
    description: 'Unit Kesehatan Sekolah dengan ranjang & tanda palang merah',
  },
  {
    kind: 'musholla',
    label: 'Musholla',
    category: 'bangunan',
    defaultWidth: 5.0,
    defaultDepth: 4.8,
    showLabel: true,
    description: 'Kubah musholla, karpet sajadah hijau & mimbar ibadah',
  },
  {
    kind: 'toilet',
    label: 'Toilet',
    category: 'bangunan',
    defaultWidth: 4.2,
    defaultDepth: 4.8,
    showLabel: true,
    description: 'Bilik toilet & area wastafel sekolah',
  },
  {
    kind: 'kantin',
    label: 'Kantin',
    category: 'bangunan',
    defaultWidth: 6.0,
    defaultDepth: 5.0,
    showLabel: true,
    description: 'Kanopi merah, konter makanan & meja makan siswa',
  },
  {
    kind: 'aula',
    label: 'Aula',
    category: 'bangunan',
    defaultWidth: 10.0,
    defaultDepth: 7.8,
    showLabel: true,
    description: 'Panggung acara & deretan kursi pertemuan',
  },
  {
    kind: 'gerbang',
    label: 'Gerbang Gapura Sekolah',
    category: 'bangunan',
    defaultWidth: 9.4,
    defaultDepth: 2.4,
    showLabel: false,
    description: 'Gapura sekolah bergaya bata & genteng bertingkat dengan logo Dinas, Tut Wuri Handayani & Sekolah',
  },
  {
    kind: 'lapangan_upacara',
    label: 'Lapangan Upacara',
    category: 'lapangan',
    defaultWidth: 12.2,
    defaultDepth: 7.4,
    showLabel: true,
    description: 'Pelataran upacara & tiang bendera Merah Putih',
  },
  {
    kind: 'lapangan_bola',
    label: 'Lapangan Sepak Bola',
    category: 'lapangan',
    defaultWidth: 16.0,
    defaultDepth: 10.2,
    showLabel: true,
    description: 'Rumput bergaris, gawang putih & siswa bermain bola',
  },
  {
    kind: 'lapangan_basket',
    label: 'Lapangan Basket',
    category: 'lapangan',
    defaultWidth: 10.4,
    defaultDepth: 6.6,
    showLabel: true,
    description: 'Lapangan oranye-biru dengan dua ring basket',
  },
  {
    kind: 'lapangan_voli',
    label: 'Lapangan Voli',
    category: 'lapangan',
    defaultWidth: 8.8,
    defaultDepth: 6.2,
    showLabel: true,
    description: 'Lapangan voli lengkap dengan net tengah',
  },
  {
    kind: 'kolam_ikan',
    label: 'Kolam Ikan',
    category: 'taman',
    defaultWidth: 5.2,
    defaultDepth: 3.6,
    showLabel: true,
    description: 'Kolam berbatu dengan air biru, teratai & ikan berenang',
  },
  {
    kind: 'taman',
    label: 'Taman & Semak Bunga',
    category: 'taman',
    defaultWidth: 4.2,
    defaultDepth: 3.8,
    showLabel: false,
    description: 'Taman hijau dengan semak, bunga & batu hias',
  },
  {
    kind: 'pohon',
    label: 'Pohon Peneduh',
    category: 'taman',
    defaultWidth: 2.6,
    defaultDepth: 2.6,
    showLabel: false,
    description: 'Pohon rindang untuk halaman sekolah',
  },
  {
    kind: 'lampu_taman',
    label: 'Lampu Taman',
    category: 'taman',
    defaultWidth: 1.0,
    defaultDepth: 1.0,
    showLabel: false,
    description: 'Tiang lampu taman yang menyala hangat di sore dan malam hari',
  },
  {
    kind: 'parkir_sepeda',
    label: 'Parkir Sepeda',
    category: 'bangunan',
    defaultWidth: 6.4,
    defaultDepth: 3.6,
    showLabel: true,
    description: 'Kanopi parkir siswa dengan rak dan deretan sepeda LEGO',
  },
  {
    kind: 'gudang',
    label: 'Gudang Sekolah',
    category: 'bangunan',
    defaultWidth: 4.4,
    defaultDepth: 4.0,
    showLabel: true,
    description: 'Gudang penyimpanan peralatan olahraga dan sarana sekolah',
  },
  {
    kind: 'bedeng_bunga',
    label: 'Bedeng Bunga',
    category: 'taman',
    defaultWidth: 2.6,
    defaultDepth: 1.0,
    showLabel: false,
    description: 'Pot bata memanjang berisi bunga warna-warni di depan ruang kelas',
  },
  {
    kind: 'pagar',
    label: 'Pagar Sekolah',
    category: 'taman',
    defaultWidth: 5.0,
    defaultDepth: 0.4,
    showLabel: false,
    description: 'Pagar pembatas halaman sekolah bergaya LEGO',
  },
  {
    kind: 'papan_nama',
    label: 'Papan Nama Sekolah',
    category: 'taman',
    defaultWidth: 5.4,
    defaultDepth: 1.0,
    showLabel: false,
    description: 'Papan nama depan sekolah lebar dengan logo Dinas di kiri dan logo Sekolah di kanan',
  },
  {
    kind: 'tong_sampah',
    label: 'Tong Sampah',
    category: 'taman',
    defaultWidth: 0.8,
    defaultDepth: 0.8,
    showLabel: false,
    description: 'Tempat sampah kebersihan di sudut halaman sekolah',
  },
  {
    kind: 'tiang_bendera',
    label: 'Tiang Bendera',
    category: 'lapangan',
    defaultWidth: 1.2,
    defaultDepth: 1.2,
    showLabel: false,
    description: 'Tiang bendera Merah Putih berkibar mandiri',
  },
  {
    kind: 'bangku',
    label: 'Bangku Taman',
    category: 'taman',
    defaultWidth: 2.4,
    defaultDepth: 1.2,
    showLabel: false,
    description: 'Bangku kayu santai di pinggir lapangan',
  },
  {
    kind: 'jalan',
    label: 'Jalan Setapak',
    category: 'taman',
    defaultWidth: 3.0,
    defaultDepth: 8.0,
    showLabel: false,
    description: 'Jalur paving penghubung antar bangunan',
  },
  {
    kind: 'gorong_gorong',
    label: 'Gorong-Gorong Air Jernih',
    category: 'taman',
    defaultWidth: 8.4,
    defaultDepth: 1.8,
    showLabel: true,
    description: 'Saluran drainase berbatu dengan air jernih mengalir, terowongan gorong-gorong berteralis & jembatan batu kecil',
  },
  {
    kind: 'air_mancur',
    label: 'Air Mancur Taman',
    category: 'taman',
    defaultWidth: 3.8,
    defaultDepth: 3.8,
    showLabel: true,
    description: 'Air mancur bertingkat dengan kolam biru jernih, pancuran air hidup & lampu taman lembut',
  },
  {
    kind: 'jembatan_kayu',
    label: 'Jembatan Kayu Lengkung',
    category: 'taman',
    defaultWidth: 3.2,
    defaultDepth: 2.2,
    showLabel: false,
    description: 'Jembatan papan kayu lengkung dengan pagar pengaman & lentera sudut',
  },
  {
    kind: 'gazebo',
    label: 'Gazebo / Saung Baca',
    category: 'taman',
    defaultWidth: 4.0,
    defaultDepth: 4.0,
    showLabel: true,
    description: 'Saung kayu beratap joglo lengkap dengan bangku literasi, meja baca & lampu gantung',
  },
  {
    kind: 'pergola',
    label: 'Pergola Bunga Rambat',
    category: 'taman',
    defaultWidth: 4.4,
    defaultDepth: 2.2,
    showLabel: false,
    description: 'Kanopi taman berbalut tanaman rambat hijau & bunga bugenvil warna-warni',
  },
  {
    kind: 'monumen',
    label: 'Tugu / Monumen Prestasi',
    category: 'taman',
    defaultWidth: 2.6,
    defaultDepth: 2.6,
    showLabel: true,
    description: 'Tugu marmer berhias buku & bola dunia kuningan dengan taman bunga melingkar',
  },
];

export interface TeacherScheduleSlot {
  id: string;
  day: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';
  startTime: string;
  endTime: string;
  activity: string;
  buildingId?: string;
}

export interface TeacherProfile {
  id: string;
  name: string;
  initials: string;
  nip: string;
  nuptk?: string;
  pangkat?: string;
  golongan?: string;
  employmentStatus?: 'PNS' | 'PPPK' | 'GTY' | 'GTT / Honorer';
  education?: string;
  phone?: string;
  email?: string;
  gender: 'male' | 'female';
  hijab: boolean;
  role: string;
  subject: string;
  phase: string;
  gradeLevel: string;
  buildingId: string;
  deskX: number; // local X inside building
  deskZ: number; // local Z inside building
  deskFacing: 1 | -1;
  outfitColor: string;
  hairColor: string;
  uniformStyle?: 'khaki' | 'korpri' | 'pgri' | 'pjok' | 'kepsek' | 'penjaga';
  hasGlasses?: boolean;
  schoolId?: string;
  username?: string;
  accountRole?: 'admin' | 'guru' | 'kepsek';
  schedules?: TeacherScheduleSlot[];
}

export type UserRole = 'superadmin' | 'admin' | 'kepsek' | 'guru';

export interface AuthSessionUser {
  id: string;
  username: string;
  role: UserRole;
  schoolId?: string;
  teacherId?: string;
  displayName: string;
  roleLabel: string;
}

export interface PublicUserAccount {
  id: string;
  username: string;
  role: Exclude<UserRole, 'superadmin'>;
  schoolId: string;
  teacherId?: string;
  displayName: string;
  roleLabel: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type TaskStatus = 'queued' | 'active' | 'review' | 'done' | 'error';

export interface TeacherTask {
  id: string;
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
  status: TaskStatus;
  activeStepLabel?: string;
  errorMessage?: string;
  generatedSections: Partial<Record<DocComponentId, string>>;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogEntry {
  id: string;
  time: string;
  teacherName: string;
  accentColor: string;
  message: string;
}

export type CameraMode = 'free' | 'eyes' | 'chase';

export type SchoolDay = 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';

export type RosterActivityType =
  | 'belajar'
  | 'upacara'
  | 'istirahat'
  | 'olahraga'
  | 'ibadah'
  | 'ekskul'
  | 'pulang';

export interface WeeklyRosterEntry {
  id: string;
  schoolId?: string;
  day: SchoolDay;
  startTime: string;
  endTime: string;
  gradeLevel: string;
  subject: string;
  teacherId?: string;
  buildingId?: string;
  activityType: RosterActivityType;
}

export type ExamQuestionType = 'pg' | 'isian' | 'uraian';
export type ExamDifficulty = 'mudah' | 'sedang' | 'sulit' | 'campuran';

export interface ExamQuestionItem {
  id: string;
  type: ExamQuestionType;
  subject: string;
  phase: string;
  gradeLevel: string;
  topic: string;
  difficulty?: ExamDifficulty;
  cognitiveLevel?: string;
  indicator?: string;
  question: string;
  options?: string[];
  answerKey: string;
  explanation?: string;
  imageDataUrl?: string;
  imageCaption?: string;
  sourceTaskId?: string;
  sourceTitle?: string;
  isAiGenerated?: boolean;
}

export interface ExamPackage {
  id: string;
  schoolId?: string;
  title: string;
  examKind: 'PTS / STS' | 'PAS / SAS' | 'Sumatif Harian' | 'Ujian Sekolah';
  subject: string;
  phase: string;
  gradeLevel: string;
  semester: string;
  durationMinutes: number;
  questionIds: string[];
  includeAnswerKey: boolean;
  includeBlueprint: boolean;
  createdAt: string;
  updatedAt: string;
}


