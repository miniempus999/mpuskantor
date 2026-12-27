import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  AuthenticatedRequest,
  getEnvSuperadminUsername,
  hashPasswordScrypt,
  isEnvSuperadminEnabled,
  isSuperadminConfigured,
  isValidUsername,
  issueAuthToken,
  normalizeUsername,
  readAuthStore,
  requireAuth,
  StoredUserAccount,
  toPublicUser,
  verifyLoginCredentials,
  writeAuthStore,
} from './serverAuth';
import {
  AiModelMode,
  isSafeAssetUrl,
  readSchoolState,
  sanitizeSchedules,
  sanitizeSchoolIdentity,
  writeSchoolState,
} from './serverSchoolStore';
import {
  buildContextualHumanFallbackSpec,
  IllustrationSpec,
  isCrudeStickFigureSvg,
  renderIllustrationFromSpec,
} from './serverIllustrations';
import { DEFAULT_SCHOOL_IDENTITY } from './src/data/defaultSchool';
import type {
  CampusItem,
  ExamPackage,
  ExamQuestionItem,
  SchoolIdentity,
  SchoolInstance,
  TeacherProfile,
  TeacherTask,
  WeeklyRosterEntry,
} from './src/types/school';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type DocComponentId =
  | 'cp'
  | 'tp'
  | 'atp'
  | 'prota'
  | 'promes'
  | 'modul_ajar'
  | 'bahan_ajar'
  | 'lkpd'
  | 'asesmen';

interface GenerateRequestBody {
  schoolIdentity: {
    namaSekolah: string;
    kota: string;
    kepalaSekolah: string;
    nipKepalaSekolah: string;
    tahunAjaran: string;
  };
  teacher: {
    name: string;
    nip: string;
    pangkat?: string;
    golongan?: string;
    employmentStatus?: string;
    role: string;
    subject: string;
  };
  task: {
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
  };
}

function sanitizeEmploymentStatus(
  raw?: string,
): TeacherProfile['employmentStatus'] | undefined {
  if (raw === 'PNS' || raw === 'PPPK' || raw === 'GTY' || raw === 'GTT / Honorer') {
    return raw;
  }
  return undefined;
}

function sanitizeTeacherProfileExtras(raw: TeacherProfile) {
  return {
    nuptk: typeof raw.nuptk === 'string' && raw.nuptk.trim() ? raw.nuptk.trim().slice(0, 40) : undefined,
    pangkat: typeof raw.pangkat === 'string' && raw.pangkat.trim() ? raw.pangkat.trim().slice(0, 80) : undefined,
    golongan: typeof raw.golongan === 'string' && raw.golongan.trim() ? raw.golongan.trim().slice(0, 40) : undefined,
    employmentStatus: sanitizeEmploymentStatus(raw.employmentStatus),
    education: typeof raw.education === 'string' && raw.education.trim() ? raw.education.trim().slice(0, 80) : undefined,
    phone: typeof raw.phone === 'string' && raw.phone.trim() ? raw.phone.trim().slice(0, 30) : undefined,
    email: typeof raw.email === 'string' && raw.email.trim() ? raw.email.trim().slice(0, 100) : undefined,
  };
}

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'defs',
  'clippath',
  'pattern',
  'marker',
  'lineargradient',
  'radialgradient',
  'stop',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'path',
  'text',
  'tspan',
  'title',
  'desc',
]);

function sanitizeExamSvgToDataUrl(rawSvg?: string): string | undefined {
  if (!rawSvg || typeof rawSvg !== 'string') return undefined;
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return undefined;
  let svg = match[0].replace(/<!--[\s\S]*?-->/g, '');

  if (
    /<(script|foreignObject|iframe|object|embed|image|use|style)\b/i.test(svg) ||
    /\bon[a-z]+\s*=/i.test(svg) ||
    /javascript\s*:/i.test(svg) ||
    /xlink:href\s*=/i.test(svg)
  ) {
    svg = svg
      .replace(/<(script|foreignObject|iframe|object|embed|image|use|style)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<(script|foreignObject|iframe|object|embed|image|use|style)\b[^>]*\/?>/gi, '')
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript\s*:/gi, '')
      .replace(/\s+(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  }

  // Strip any unexpected HTML/SVG elements not in allowlist
  const tagMatches = svg.matchAll(/<\/?([a-zA-Z0-9:-]+)/g);
  for (const m of tagMatches) {
    const tag = m[1].toLowerCase();
    if (!ALLOWED_SVG_TAGS.has(tag)) {
      return undefined;
    }
  }

  // Ensure xmlns and clean dimensions (automatically adapting if omitted)
  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg viewBox="0 0 560 320"');
  }
  const openingTag = svg.split('>')[0] || '';
  if (!/\bwidth\s*=/i.test(openingTag)) {
    svg = svg.replace(/<svg\b/i, '<svg width="560" height="320"');
  }

  // Add clean white card backdrop right after opening <svg ...>
  svg = svg.replace(
    /(<svg\b[^>]*>)/i,
    '$1<rect x="0" y="0" width="100%" height="100%" fill="#ffffff"/>',
  );

  if (svg.length > 80_000) return undefined;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

function isSafeExamImageUrl(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return (
    raw.length <= 110_000 &&
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[a-zA-Z0-9+/=]+$/i.test(raw.trim())
  );
}

const COMPONENT_PROMPTS: Record<DocComponentId, { label: string; spec: string }> = {
  cp: {
    label: 'Capaian Pembelajaran (CP)',
    spec: `Susun dokumen **Capaian Pembelajaran (CP)** secara lengkap dan mendalam (bukan ringkas):
- Cantumkan Rasional Mata Pelajaran & Karakteristik Fase.
- Uraikan Capaian Pembelajaran Umum pada Fase tersebut sesuai Kurikulum Merdeka (BSKAP terbaru).
- Buat tabel pemetaan CP per Elemen (Elemen, Deskripsi Capaian Pembelajaran, Kompetensi Kunci, Lingkup Materi Esensial).`,
  },
  tp: {
    label: 'Tujuan Pembelajaran (TP)',
    spec: `Susun **Tujuan Pembelajaran (TP)** yang rinci dan operasional:
- Rumuskan minimal 6–10 butir Tujuan Pembelajaran bernomor kode (TP.1, TP.2, dst.) yang memuat unsur Kompetensi + Lingkup Materi + Konteks.
- Sertakan tabel pemetaan Elemen -> Kode TP -> Tujuan Pembelajaran -> Indikator Ketercapaian Tujuan Pembelajaran (IKTP) dengan kriteria ketercapaian konkret.`,
  },
  atp: {
    label: 'Alur Tujuan Pembelajaran (ATP)',
    spec: `Susun **Alur Tujuan Pembelajaran (ATP)** secara lengkap dan sistematis:
- Jelaskan prinsip penyusunan alur (dari konkret ke abstrak / sederhana ke kompleks).
- Buat **Tabel ATP lengkap** dengan kolom: No | Kode ATP | Elemen | Tujuan Pembelajaran | Materi Pokok | Alokasi Waktu (JP) | Dimensi Profil Pelajar Pancasila | Media/Sumber Belajar.
- Sertakan catatan penyesuaian alur untuk semester Ganjil & Genap.`,
  },
  prota: {
    label: 'Program Tahunan (Prota)',
    spec: `Susun **Program Tahunan (Prota)** lengkap untuk 1 Tahun Ajaran penuh:
- Cantumkan perhitungan minggu efektif (Semester 1 & Semester 2) serta jam tatap muka per minggu.
- Buat **Tabel Prota lengkap** Semester 1 & Semester 2 dengan kolom: No | Semester | Unit / Bab / Lingkup Materi | Tujuan Pembelajaran Terkait | Alokasi Waktu (JP) | Keterangan / Bulan Pelaksanaan.
- Tampilkan rekapitulasi total JP intrakurikuler dan asesmen sumatif.`,
  },
  promes: {
    label: 'Program Semester (Promes)',
    spec: `Susun **Program Semester (Promes)** rinci per bulan dan minggu efektif:
- Buat daftar perhitungan minggu efektif & minggu tidak efektif (STS, SAS, libur semester, kegiatan sekolah).
- Buat **Tabel Distribusi Mingguan Promes** lengkap (kolom: No | Materi / Tujuan Pembelajaran | JP | Bulan 1 [M1-M4] | Bulan 2 [M1-M4] | Bulan 3 [M1-M4] | Bulan 4 [M1-M4] | Bulan 5 [M1-M4] | Bulan 6 [M1-M4]) dengan penandaan JP di minggu terkait dan jadwal STS/SAS.`,
  },
  modul_ajar: {
    label: 'Modul Ajar Lengkap',
    spec: `Susun **Modul Ajar Kurikulum Merdeka LENGKAP DAN MENDALAM (multi-bagian siap mengajar beberapa pertemuan, jangan disingkat menjadi 1 lembar)**:
1. **Informasi Umum**: Kompetensi Awal, Dimensi Profil Pelajar Pancasila (jelaskan implementasi nyatanya), Sarana dan Prasarana, Target Peserta Didik (reguler, kesulitan belajar, pencapaian tinggi), Model & Metode Pembelajaran, Moda Pembelajaran.
2. **Komponen Inti**: Tujuan Pembelajaran, Pemahaman Bermakna (minimal 2 poin kontekstual), Pertanyaan Pemantik (3–5 pertanyaan kritis), Persiapan Pembelajaran guru sebelum masuk kelas.
3. **Kegiatan Pembelajaran Terperinci per Pertemuan** (buat rincian Pertemuan 1, Pertemuan 2, dan jika perlu Pertemuan 3 sesuai alokasi waktu!):
   - Setiap pertemuan wajib punya **Pendahuluan**, **Kegiatan Inti** (ikuti langkah sintaks model pembelajaran yang dipilih, sebutkan dialog/instruksi guru dan aktivitas siswa, plus **Pembelajaran Berdiferensiasi** konten/proses/produk), dan **Penutup**, lengkap dengan estimasi menit dalam tabel rapi.
4. **Asesmen Ringkas & Tindak Lanjut**: Jenis asesmen (diagnostik, formatif, sumatif), **Pengayaan** konkret untuk siswa cepat, dan **Remedial** konkret untuk siswa butuh bimbingan.
5. **Refleksi Pendidik & Refleksi Peserta Didik** (pertanyaan reflektif terstruktur), **Glosarium** (minimal 6 istilah penting), dan **Daftar Pustaka**.`,
  },
  bahan_ajar: {
    label: 'Bahan Ajar / Materi Mendalam',
    spec: `Susun **Bahan Ajar / Handout Siswa & Pegangan Guru yang LENGKAP (siap cetak banyak halaman, bukan ringkasan)**:
- Pendahuluan & Peta Konsep materi dalam format struktur teks jelas.
- Uraian materi mendalam yang terbagi menjadi beberapa sub-bab (Konsep Dasar, Penjelasan Mendalam, Contoh Nyata dalam Kehidupan Sehari-hari di Indonesia, Studi Kasus Mini / Ilustrasi Konkret).
- Kotak "Tahukah Kamu?" / Fakta Penting & Tips Belajar.
- Rangkuman Materi poin per poin serta daftar istilah kunci.`,
  },
  lkpd: {
    label: 'Lembar Kerja Peserta Didik (LKPD)',
    spec: `Susun **LKPD (Lembar Kerja Peserta Didik) SIAP CETAK** yang lengkap dan aplikatif:
- Kolom pengisian Identitas Siswa (Nama/Kelompok, Kelas, Tanggal).
- Judul LKPD yang menarik, Tujuan Kegiatan, Alat dan Bahan (jika praktik/eksplorasi), serta Petunjuk Pengerjaan yang jelas bagi siswa.
- **Aktivitas 1 (Stimulasi / Pengamatan)**: Stimulus bacaan/kasus nyata + pertanyaan pemandu.
- **Aktivitas 2 (Eksplorasi / Percobaan / Pemecahan Masalah Terbimbing)**: Langkah kerja berurutan, tabel pengamatan/data kosong untuk diisi siswa.
- **Aktivitas 3 (Analisis, Diskusi & Proyek Mini)**: Soal latihan bertingkat (mudah → menantang) beserta ruang/garis panduan jawaban dan bagian **Kesimpulan Siswa** serta **Penilaian Diri Siswa**.`,
  },
  asesmen: {
    label: 'Asesmen & Kisi-kisi Soal',
    spec: `Susun **Paket Asesmen Lengkap beserta Kisi-kisi, Soal, Kunci Jawaban & Rubrik Penilaian**:
1. **Asesmen Diagnostik Awal** (3–5 pertanyaan pemetaan kesiapan belajar non-kognitif & kognitif).
2. **Asesmen Formatif** (Lembar Observasi Sikap Profil Pelajar Pancasila & Rubrik Penilaian Keterampilan/Presentasi dalam tabel skala 1–4 lengkap dengan deskriptor).
3. **Kisi-Kisi Soal Asesmen Sumatif** dalam **Tabel Kisi-Kisi Lengkap** (kolom: No | Tujuan Pembelajaran | Lingkup Materi | Indikator Soal | Level Kognitif [C1–C6] | Bentuk Soal | Nomor Soal).
4. **Naskah Soal Asesmen Sumatif Lengkap**:
   - Bagian A: 10 Soal Pilihan Ganda (opsi A, B, C, D lengkap, kontekstual, sebagian HOTS).
   - Bagian B: 5 Soal Uraian/Esai HOTS berbasis kasus.
5. **Kunci Jawaban, Pembahasan Singkat & Pedoman Penskoran** (rumus nilai akhir & kriteria ketuntasan KKTP).`,
  },
};

const VALID_IDS: DocComponentId[] = [
  'cp',
  'tp',
  'atp',
  'prota',
  'promes',
  'modul_ajar',
  'bahan_ajar',
  'lkpd',
  'asesmen',
];

function sendSse(res: Response, payload: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function resolveCandidateModels(
  mode?: AiModelMode,
): readonly ('gemini-4-hydrogen' | 'gemini-3.5-flash-lite')[] {
  if (mode === 'gemini-3.5-flash-lite') {
    return ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
  }
  return ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
}

async function generateBatch(
  ai: GoogleGenAI,
  body: GenerateRequestBody,
  batchIds: DocComponentId[],
): Promise<Partial<Record<DocComponentId, string>>> {
  const { schoolIdentity, teacher, task } = body;

  const properties: Record<string, { type: Type; description: string }> = {};
  for (const id of batchIds) {
    properties[id] = {
      type: Type.STRING,
      description: `Konten Markdown lengkap untuk komponen ${COMPONENT_PROMPTS[id].label}. Gunakan heading ## / ###, daftar bernomor, dan tabel Markdown yang rapi.`,
    };
  }

  const componentSpecs = batchIds
    .map((id, idx) => `### ${idx + 1}. Kunci JSON: "${id}" (${COMPONENT_PROMPTS[id].label})\n${COMPONENT_PROMPTS[id].spec}`)
    .join('\n\n');

  const prompt = `Anda adalah pakar kurikulum pendidikan Indonesia dan guru profesional senior (${teacher.role} — ${teacher.name}).
Buatlah perangkat ajar Kurikulum Merdeka yang LENGKAP, MENDALAM, SIAP PAKAI DI KELAS, dan BUKAN ringkasan singkat 1 halaman.

KONTEKS SEKOLAH & GURU (JANGAN mengulang kop surat/tabel identitas panjang di awal tiap bagian karena kop & tabel identitas sudah otomatis disinkronkan oleh sistem aplikasi):
- Sekolah: ${schoolIdentity.namaSekolah} (${schoolIdentity.kota})
- Tahun Ajaran: ${schoolIdentity.tahunAjaran} · Semester: ${task.semester}
- Guru Pengampu: ${teacher.name} (NIP: ${teacher.nip || '-'}${teacher.pangkat || teacher.golongan ? `, Pangkat/Gol: ${[teacher.pangkat, teacher.golongan].filter(Boolean).join(' / ')}` : ''})
- Mata Pelajaran: ${task.subject}
- Fase / Kelas: ${task.phase} / ${task.gradeLevel}
- Topik / Materi Pokok: ${task.topic}
- Judul Penugasan: ${task.title}
- Alokasi Waktu: ${task.alokasiWaktu}
- Model Pembelajaran: ${task.modelPembelajaran}
- Catatan Tambahan Guru: ${task.extraInstructions || 'Tidak ada catatan khusus; buat sedetail mungkin agar siap langsung dicetak dan digunakan mengajar.'}

KOMPONEN YANG HARUS DIBUAT PADA BATCH INI:
${componentSpecs}

ATURAN FORMAT OUTPUT:
- Tulis seluruh isi dalam Bahasa Indonesia baku pendidikan yang jelas, terstruktur, dan kaya materi.
- Gunakan Markdown murni yang rapi (heading \`##\`, \`###\`, bold, bullet/numbered list, dan tabel Markdown standar \`| ... |\`).
- Jangan menulis "sesuai dengan kebijakan masing-masing" atau memotong materi dengan "...dst". Berikan isi konkret yang lengkap dan siap pakai.
- Kembalikan HANYA JSON sesuai skema dengan kunci persis: ${batchIds.join(', ')}.`;

  let response;
  const candidateModels = resolveCandidateModels(readSchoolState().state.aiModelMode);
  let lastErr: unknown;
  for (const modelName of candidateModels) {
    try {
      response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          systemInstruction:
            'Anda adalah asisten perancang perangkat ajar Kurikulum Merdeka Indonesia yang menghasilkan dokumen pendidikan komprehensif, mendalam, dan siap cetak dengan tabel dan rubrik lengkap.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties,
            required: batchIds,
          },
          ...(modelName === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } }
            : {}),
        },
      });
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/(429|503|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|quota|rate)/i.test(msg)) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        continue;
      }
      throw err;
    }
  }
  if (lastErr) throw lastErr;

  const rawText = (response?.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Record<string, string>;
  const result: Partial<Record<DocComponentId, string>> = {};
  for (const id of batchIds) {
    if (typeof parsed[id] === 'string' && parsed[id].trim()) {
      result[id] = parsed[id].trim();
    }
  }
  return result;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const store = readAuthStore();
    res.json({
      superadminConfigured: isSuperadminConfigured(store),
      superadminViaEnv: isEnvSuperadminEnabled(),
    });
  });

  app.post('/api/auth/bootstrap-superadmin', (req: Request, res: Response) => {
    const store = readAuthStore();
    if (isSuperadminConfigured(store)) {
      res.status(409).json({
        error: 'Akun Superadmin sudah aktif atau dikonfigurasi melalui Secrets server.',
      });
      return;
    }

    const body = req.body as {
      username?: string;
      password?: string;
      displayName?: string;
    };
    const username = normalizeUsername(body?.username || 'superadmin');
    const password = typeof body?.password === 'string' ? body.password : '';
    const displayName =
      typeof body?.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 80)
        : 'Superadmin Pusat';

    if (!isValidUsername(username)) {
      res.status(400).json({
        error: 'Username Superadmin minimal 3 karakter (huruf kecil, angka, titik, atau garis bawah).',
      });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({
        error: 'Password Superadmin minimal 8 karakter.',
      });
      return;
    }
    if (store.users.some((u) => u.username === username)) {
      res.status(409).json({
        error: 'Username tersebut sudah dipakai akun pengguna sekolah.',
      });
      return;
    }

    store.superadmin = {
      username,
      passwordHash: hashPasswordScrypt(password),
      displayName,
      claimedAt: new Date().toISOString(),
    };
    writeAuthStore(store);

    const user = {
      id: 'superadmin',
      username,
      role: 'superadmin' as const,
      displayName,
      roleLabel: 'Superadmin Semua Sekolah',
    };
    const token = issueAuthToken(user);
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = req.body as { username?: string; password?: string };
    const username = typeof body?.username === 'string' ? body.username : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    const result = verifyLoginCredentials(username, password);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const token = issueAuthToken(result.user);
    res.json({ token, user: result.user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  app.get('/api/users', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin') {
      res.status(403).json({
        error: 'Hanya Superadmin atau Admin Sekolah yang dapat melihat daftar akun.',
      });
      return;
    }

    const store = readAuthStore();
    const filterSchoolId =
      typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';

    const visible = store.users.filter((u) => {
      if (actor.role === 'admin') {
        return u.schoolId === actor.schoolId;
      }
      if (filterSchoolId) {
        return u.schoolId === filterSchoolId;
      }
      return true;
    });

    res.json({ users: visible.map(toPublicUser) });
  });

  app.post('/api/users', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin') {
      res.status(403).json({
        error: 'Hanya Superadmin atau Admin Sekolah yang dapat membuat akun pengguna.',
      });
      return;
    }

    const body = req.body as {
      username?: string;
      password?: string;
      displayName?: string;
      role?: string;
      roleLabel?: string;
      schoolId?: string;
      teacherId?: string;
    };

    const username = normalizeUsername(body?.username);
    const password = typeof body?.password === 'string' ? body.password : '';
    const displayName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
    const requestedRole = body?.role;
    const requestedSchoolId =
      typeof body?.schoolId === 'string' ? body.schoolId.trim() : '';
    const roleLabel =
      typeof body?.roleLabel === 'string' && body.roleLabel.trim()
        ? body.roleLabel.trim().slice(0, 80)
        : requestedRole === 'admin'
          ? 'Admin Sekolah'
          : requestedRole === 'kepsek'
            ? 'Kepala Sekolah'
            : 'Guru';

    if (!isValidUsername(username)) {
      res.status(400).json({
        error: 'Username minimal 3 karakter (huruf kecil, angka, titik, garis bawah, atau strip).',
      });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password minimal 8 karakter.' });
      return;
    }
    if (!displayName) {
      res.status(400).json({ error: 'Nama lengkap pengguna wajib diisi.' });
      return;
    }
    if (requestedRole !== 'admin' && requestedRole !== 'kepsek' && requestedRole !== 'guru') {
      res.status(400).json({ error: 'Peran pengguna harus admin, kepsek, atau guru.' });
      return;
    }

    const targetSchoolId =
      actor.role === 'admin' ? actor.schoolId || '' : requestedSchoolId;
    if (!targetSchoolId) {
      res.status(400).json({ error: 'Pilih sekolah tujuan akun pengguna terlebih dahulu.' });
      return;
    }

    if (actor.role === 'admin') {
      if (requestedRole === 'admin') {
        res.status(403).json({
          error: 'Hanya Superadmin yang berhak membuat akun Admin Sekolah.',
        });
        return;
      }
      if (requestedSchoolId && requestedSchoolId !== actor.schoolId) {
        res.status(403).json({
          error: 'Admin Sekolah hanya dapat mengelola akun di sekolahnya sendiri.',
        });
        return;
      }
    }

    const store = readAuthStore();
    const reservedSuperadmin = isEnvSuperadminEnabled()
      ? getEnvSuperadminUsername()
      : store.superadmin?.username || 'superadmin';
    if (username === reservedSuperadmin) {
      res.status(409).json({ error: 'Username tersebut khusus untuk Superadmin.' });
      return;
    }
    if (store.users.some((u) => u.username === username)) {
      res.status(409).json({ error: 'Username sudah terdaftar. Gunakan username lain.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const created: StoredUserAccount = {
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      username,
      passwordHash: hashPasswordScrypt(password),
      role: requestedRole,
      schoolId: targetSchoolId,
      teacherId: typeof body?.teacherId === 'string' && body.teacherId.trim() ? body.teacherId.trim() : undefined,
      displayName: displayName.slice(0, 100),
      roleLabel,
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.users.push(created);
    writeAuthStore(store);

    res.status(201).json({ user: toPublicUser(created) });
  });

  app.patch('/api/users/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin') {
      res.status(403).json({ error: 'Tidak memiliki izin memperbarui akun.' });
      return;
    }

    const store = readAuthStore();
    const idx = store.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      return;
    }

    const target = store.users[idx];
    if (actor.role === 'admin') {
      if (target.schoolId !== actor.schoolId) {
        res.status(403).json({ error: 'Tidak dapat mengubah akun sekolah lain.' });
        return;
      }
      if (target.role === 'admin') {
        res.status(403).json({ error: 'Hanya Superadmin yang dapat mengubah akun Admin Sekolah.' });
        return;
      }
    }

    const body = req.body as {
      username?: string;
      password?: string;
      displayName?: string;
      role?: string;
      roleLabel?: string;
      schoolId?: string;
      teacherId?: string;
      active?: boolean;
    };

    const nextUsername =
      body.username !== undefined ? normalizeUsername(body.username) : target.username;
    if (!isValidUsername(nextUsername)) {
      res.status(400).json({ error: 'Format username tidak valid (minimal 3 karakter).' });
      return;
    }
    const reservedSuperadmin = isEnvSuperadminEnabled()
      ? getEnvSuperadminUsername()
      : store.superadmin?.username || 'superadmin';
    if (nextUsername === reservedSuperadmin) {
      res.status(409).json({ error: 'Username tersebut khusus untuk Superadmin.' });
      return;
    }
    if (store.users.some((u) => u.id !== target.id && u.username === nextUsername)) {
      res.status(409).json({ error: 'Username sudah dipakai akun lain.' });
      return;
    }

    let nextPasswordHash = target.passwordHash;
    if (typeof body.password === 'string' && body.password.length > 0) {
      if (body.password.length < 8) {
        res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
        return;
      }
      nextPasswordHash = hashPasswordScrypt(body.password);
    }

    const nextRole =
      body.role === 'admin' || body.role === 'kepsek' || body.role === 'guru'
        ? body.role
        : target.role;
    if (actor.role === 'admin' && nextRole === 'admin') {
      res.status(403).json({ error: 'Hanya Superadmin yang dapat menetapkan peran Admin Sekolah.' });
      return;
    }

    const nextSchoolId =
      actor.role === 'superadmin' && typeof body.schoolId === 'string' && body.schoolId.trim()
        ? body.schoolId.trim()
        : target.schoolId;

    const updated: StoredUserAccount = {
      ...target,
      username: nextUsername,
      passwordHash: nextPasswordHash,
      displayName:
        typeof body.displayName === 'string' && body.displayName.trim()
          ? body.displayName.trim().slice(0, 100)
          : target.displayName,
      role: nextRole,
      roleLabel:
        typeof body.roleLabel === 'string' && body.roleLabel.trim()
          ? body.roleLabel.trim().slice(0, 80)
          : target.roleLabel,
      schoolId: nextSchoolId,
      teacherId:
        typeof body.teacherId === 'string'
          ? body.teacherId.trim() || undefined
          : target.teacherId,
      active: typeof body.active === 'boolean' ? body.active : target.active,
      updatedAt: new Date().toISOString(),
    };

    store.users[idx] = updated;
    writeAuthStore(store);
    res.json({ user: toPublicUser(updated) });
  });

  app.delete('/api/users/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin') {
      res.status(403).json({ error: 'Tidak memiliki izin menghapus akun.' });
      return;
    }

    const store = readAuthStore();
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      return;
    }
    if (target.id === actor.id) {
      res.status(400).json({ error: 'Anda tidak dapat menghapus akun yang sedang digunakan.' });
      return;
    }
    if (actor.role === 'admin') {
      if (target.schoolId !== actor.schoolId) {
        res.status(403).json({ error: 'Tidak dapat menghapus akun dari sekolah lain.' });
        return;
      }
      if (target.role === 'admin') {
        res.status(403).json({ error: 'Hanya Superadmin yang dapat menghapus akun Admin Sekolah.' });
        return;
      }
    }

    store.users = store.users.filter((u) => u.id !== target.id);
    writeAuthStore(store);
    res.json({ ok: true });
  });

  app.get('/api/ai-config', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin') {
      res.status(403).json({
        error: 'Hanya Superadmin yang dapat melihat dan mengatur mode mesin AI.',
      });
      return;
    }
    const { state } = readSchoolState();
    res.json({
      aiModelMode: state.aiModelMode || 'auto',
      hasServerKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.put('/api/ai-config', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin') {
      res.status(403).json({
        error: 'Hanya Superadmin yang dapat mengubah mode mesin AI.',
      });
      return;
    }
    const body = (req.body || {}) as { aiModelMode?: unknown };
    const nextMode: AiModelMode | null =
      body.aiModelMode === 'auto' ||
      body.aiModelMode === 'gemini-4-hydrogen' ||
      body.aiModelMode === 'gemini-3.5-flash-lite'
        ? body.aiModelMode
        : null;
    if (!nextMode) {
      res.status(400).json({ error: 'Pilihan model Gemini tidak valid.' });
      return;
    }
    const { state } = readSchoolState();
    const saved = writeSchoolState({ ...state, aiModelMode: nextMode });
    res.json({ aiModelMode: saved.aiModelMode });
  });

  app.get('/api/school-state', (_req: Request, res: Response) => {
    const { configured, state } = readSchoolState();
    const { aiModelMode: _hiddenAiMode, ...publicState } = state;
    res.json({ configured, state: publicState });
  });

  app.put('/api/school-state/bootstrap', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Superadmin atau Admin Sekolah yang dapat menginisialisasi data sekolah.' });
      return;
    }
    const current = readSchoolState();
    if (current.configured) {
      res.json({ state: current.state, skipped: true });
      return;
    }

    const body = (req.body || {}) as {
      schools?: SchoolInstance[];
      schoolIdentities?: Record<string, SchoolIdentity>;
      activeSchoolId?: string;
      campusItems?: CampusItem[];
      teachers?: TeacherProfile[];
      tasks?: TeacherTask[];
    };

    const nextSchools =
      Array.isArray(body.schools) && body.schools.length > 0
        ? body.schools
        : current.state.schools;
    const nextIdentities: Record<string, SchoolIdentity> = {};
    for (const s of nextSchools) {
      nextIdentities[s.id] = sanitizeSchoolIdentity(
        body.schoolIdentities?.[s.id],
        DEFAULT_SCHOOL_IDENTITY,
      );
    }

    const saved = writeSchoolState({
      schools: nextSchools,
      schoolIdentities: nextIdentities,
      activeSchoolId:
        typeof body.activeSchoolId === 'string' &&
        nextSchools.some((s) => s.id === body.activeSchoolId)
          ? body.activeSchoolId
          : nextSchools[0].id,
      campusItems: Array.isArray(body.campusItems) ? body.campusItems : current.state.campusItems,
      teachers: Array.isArray(body.teachers)
        ? body.teachers.map((t) => ({
            ...t,
            schedules: t.schedules ? sanitizeSchedules(t.schedules) : undefined,
          }))
        : current.state.teachers,
      tasks: Array.isArray(body.tasks) ? body.tasks : current.state.tasks,
      aiModelMode: current.state.aiModelMode || 'auto',
      updatedAt: new Date().toISOString(),
    });
    res.json({ state: saved });
  });

  app.post('/api/school-state/restore', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin') {
      res.status(403).json({
        error: 'Hanya Superadmin atau Admin Sekolah yang dapat memulihkan cadangan data.',
      });
      return;
    }

    const body = (req.body || {}) as {
      schools?: SchoolInstance[];
      schoolIdentities?: Record<string, SchoolIdentity>;
      activeSchoolId?: string;
      campusItems?: CampusItem[];
      teachers?: TeacherProfile[];
      tasks?: TeacherTask[];
      weeklyRoster?: WeeklyRosterEntry[];
      examQuestions?: ExamQuestionItem[];
      examPackages?: ExamPackage[];
    };

    if (!Array.isArray(body.schools) || body.schools.length === 0) {
      res.status(400).json({ error: 'File cadangan tidak memiliki daftar sekolah yang valid.' });
      return;
    }

    const { state } = readSchoolState();

    const sanitizeSchoolObj = (raw: SchoolInstance, fallback?: SchoolInstance): SchoolInstance | null => {
      if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
      if (
        !isSafeAssetUrl(raw.logoDinasUrl) ||
        !isSafeAssetUrl(raw.logoTutWuriUrl) ||
        !isSafeAssetUrl(raw.logoSekolahUrl)
      ) {
        return null;
      }
      const count = Number(raw.studentCount);
      return {
        id: raw.id.trim().slice(0, 60),
        namaSekolah:
          typeof raw.namaSekolah === 'string' && raw.namaSekolah.trim()
            ? raw.namaSekolah.trim().slice(0, 140)
            : fallback?.namaSekolah || 'Sekolah',
        npsn: typeof raw.npsn === 'string' ? raw.npsn.trim().slice(0, 40) : fallback?.npsn || '',
        jenjang:
          raw.jenjang === 'SMP' || raw.jenjang === 'SMA' || raw.jenjang === 'SMK'
            ? raw.jenjang
            : 'SD',
        logoDinasUrl: raw.logoDinasUrl || undefined,
        logoTutWuriUrl: raw.logoTutWuriUrl || undefined,
        logoSekolahUrl: raw.logoSekolahUrl || undefined,
        googleDriveFolderUrl:
          typeof raw.googleDriveFolderUrl === 'string' &&
          /^https?:\/\//i.test(raw.googleDriveFolderUrl.trim())
            ? raw.googleDriveFolderUrl.trim().slice(0, 500)
            : undefined,
        googleDriveEmail:
          typeof raw.googleDriveEmail === 'string' &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.googleDriveEmail.trim())
            ? raw.googleDriveEmail.trim().slice(0, 120)
            : undefined,
        kecamatan:
          typeof raw.kecamatan === 'string' && raw.kecamatan.trim()
            ? raw.kecamatan.trim().slice(0, 100)
            : undefined,
        kabupaten:
          typeof raw.kabupaten === 'string' && raw.kabupaten.trim()
            ? raw.kabupaten.trim().slice(0, 100)
            : undefined,
        alamat:
          typeof raw.alamat === 'string' && raw.alamat.trim()
            ? raw.alamat.trim().slice(0, 260)
            : undefined,
        lat:
          typeof raw.lat === 'number' && Number.isFinite(raw.lat) && raw.lat >= -90 && raw.lat <= 90
            ? raw.lat
            : undefined,
        lng:
          typeof raw.lng === 'number' && Number.isFinite(raw.lng) && raw.lng >= -180 && raw.lng <= 180
            ? raw.lng
            : undefined,
        placeId:
          typeof raw.placeId === 'string' && raw.placeId.trim()
            ? raw.placeId.trim().slice(0, 160)
            : undefined,
        dioramaSlotId:
          typeof raw.dioramaSlotId === 'string' &&
          /^[a-zA-Z0-9_\-]{1,60}$/.test(raw.dioramaSlotId.trim())
            ? raw.dioramaSlotId.trim()
            : undefined,
        workStart:
          typeof raw.workStart === 'string' && /^\d{2}:\d{2}$/.test(raw.workStart)
            ? raw.workStart
            : fallback?.workStart || '06:30',
        workEnd:
          typeof raw.workEnd === 'string' && /^\d{2}:\d{2}$/.test(raw.workEnd)
            ? raw.workEnd
            : fallback?.workEnd || '16:00',
        showTeachersAfterHours:
          typeof raw.showTeachersAfterHours === 'boolean'
            ? raw.showTeachersAfterHours
            : fallback?.showTeachersAfterHours ?? true,
        studentCount: Number.isFinite(count) ? Math.max(0, Math.min(60, Math.round(count))) : 24,
        uniformTeacher:
          raw.uniformTeacher === 'khaki' ||
          raw.uniformTeacher === 'korpri' ||
          raw.uniformTeacher === 'pgri'
            ? raw.uniformTeacher
            : 'auto',
        uniformPjok:
          raw.uniformPjok === 'khaki' ||
          raw.uniformPjok === 'korpri' ||
          raw.uniformPjok === 'pgri'
            ? raw.uniformPjok
            : 'pjok',
      };
    };

    const sanitizeCampusArr = (rawList: unknown): CampusItem[] => {
      if (!Array.isArray(rawList)) return state.campusItems;
      const out: CampusItem[] = [];
      for (const raw of rawList.slice(0, 200)) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as CampusItem;
        if (typeof item.id !== 'string' || typeof item.kind !== 'string') continue;
        const x = Number(item.x);
        const z = Number(item.z);
        const width = Number(item.width);
        const depth = Number(item.depth);
        const rotation = Number(item.rotation) || 0;
        if (![x, z, width, depth].every((n) => Number.isFinite(n))) continue;
        out.push({
          id: item.id.trim().slice(0, 80),
          kind: item.kind,
          label: typeof item.label === 'string' ? item.label.trim().slice(0, 80) : item.kind,
          x: Math.max(-60, Math.min(60, x)),
          z: Math.max(-60, Math.min(60, z)),
          rotation: ((rotation % 360) + 360) % 360,
          width: Math.max(0.4, Math.min(30, width)),
          depth: Math.max(0.4, Math.min(30, depth)),
          accentColor: typeof item.accentColor === 'string' ? item.accentColor.slice(0, 20) : undefined,
          showLabel: Boolean(item.showLabel),
          ...(typeof item.lat === 'number' && Number.isFinite(item.lat) && item.lat >= -90 && item.lat <= 90
            ? { lat: item.lat }
            : {}),
          ...(typeof item.lng === 'number' && Number.isFinite(item.lng) && item.lng >= -180 && item.lng <= 180
            ? { lng: item.lng }
            : {}),
        });
      }
      return out.length > 0 ? out : state.campusItems;
    };

    const sanitizeTeacherObj = (raw: TeacherProfile, forcedSchoolId?: string): TeacherProfile | null => {
      if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
      return {
        id: raw.id.trim().slice(0, 60),
        name: typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : 'Guru',
        initials: typeof raw.initials === 'string' ? raw.initials.trim().slice(0, 4) : 'GR',
        nip: typeof raw.nip === 'string' ? raw.nip.trim().slice(0, 50) : '',
        ...sanitizeTeacherProfileExtras(raw),
        gender: raw.gender === 'male' ? 'male' : 'female',
        hijab: Boolean(raw.hijab),
        role: typeof raw.role === 'string' ? raw.role.trim().slice(0, 80) : 'Guru',
        subject: typeof raw.subject === 'string' ? raw.subject.trim().slice(0, 100) : '',
        phase: typeof raw.phase === 'string' ? raw.phase.trim().slice(0, 30) : 'Fase B',
        gradeLevel: typeof raw.gradeLevel === 'string' ? raw.gradeLevel.trim().slice(0, 50) : '',
        buildingId: typeof raw.buildingId === 'string' ? raw.buildingId.trim().slice(0, 80) : 'b-ruang-guru',
        deskX: Number.isFinite(Number(raw.deskX)) ? Number(raw.deskX) : 0,
        deskZ: Number.isFinite(Number(raw.deskZ)) ? Number(raw.deskZ) : 0,
        deskFacing: raw.deskFacing === -1 ? -1 : 1,
        outfitColor: typeof raw.outfitColor === 'string' ? raw.outfitColor.slice(0, 20) : '#385747',
        hairColor: typeof raw.hairColor === 'string' ? raw.hairColor.slice(0, 20) : '#2a2420',
        uniformStyle: raw.uniformStyle,
        hasGlasses: Boolean(raw.hasGlasses),
        schoolId:
          forcedSchoolId ??
          (typeof raw.schoolId === 'string' ? raw.schoolId.trim().slice(0, 60) : undefined),
        username: typeof raw.username === 'string' ? raw.username.trim().slice(0, 50) : undefined,
        accountRole: raw.accountRole,
        schedules: raw.schedules ? sanitizeSchedules(raw.schedules) : undefined,
      };
    };

    const sanitizeTaskObj = (raw: TeacherTask): TeacherTask | null => {
      if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
      const safeSections: Partial<Record<DocComponentId, string>> = {};
      for (const cid of VALID_IDS) {
        const val = raw.generatedSections?.[cid];
        if (typeof val === 'string') safeSections[cid] = val.slice(0, 120_000);
      }
      return {
        id: raw.id.trim().slice(0, 80),
        teacherId: String(raw.teacherId || '').trim().slice(0, 60),
        title: String(raw.title || 'Perangkat Ajar').slice(0, 160),
        subject: String(raw.subject || '').slice(0, 100),
        phase: String(raw.phase || '').slice(0, 30),
        gradeLevel: String(raw.gradeLevel || '').slice(0, 50),
        semester: String(raw.semester || '').slice(0, 30),
        topic: String(raw.topic || '').slice(0, 200),
        alokasiWaktu: String(raw.alokasiWaktu || '').slice(0, 80),
        modelPembelajaran: String(raw.modelPembelajaran || '').slice(0, 100),
        selectedComponents: Array.isArray(raw.selectedComponents)
          ? raw.selectedComponents.filter((c): c is DocComponentId => VALID_IDS.includes(c))
          : ['modul_ajar'],
        extraInstructions: String(raw.extraInstructions || '').slice(0, 2000),
        status:
          raw.status === 'queued' ||
          raw.status === 'active' ||
          raw.status === 'review' ||
          raw.status === 'done' ||
          raw.status === 'error'
            ? raw.status
            : 'review',
        generatedSections: safeSections,
        reviewNote: typeof raw.reviewNote === 'string' ? raw.reviewNote.slice(0, 2000) : undefined,
        reviewedBy: typeof raw.reviewedBy === 'string' ? raw.reviewedBy.slice(0, 100) : undefined,
        reviewedAt: typeof raw.reviewedAt === 'string' ? raw.reviewedAt.slice(0, 60) : undefined,
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt.slice(0, 60) : new Date().toISOString(),
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 60) : new Date().toISOString(),
      };
    };

    if (actor.role === 'admin') {
      const sid = actor.schoolId;
      if (!sid) {
        res.status(403).json({ error: 'Akun Admin tidak terikat ke sekolah.' });
        return;
      }
      const incomingSchool = body.schools.find((s) => s.id === sid) || body.schools[0];
      const nextSchools = state.schools.map((s) => {
        if (s.id !== sid) return s;
        return sanitizeSchoolObj({ ...incomingSchool, id: sid }, s) || s;
      });
      const nextIdentities = { ...state.schoolIdentities };
      const incomingIdentity = body.schoolIdentities?.[incomingSchool.id] || body.schoolIdentities?.[sid];
      if (incomingIdentity) {
        nextIdentities[sid] = sanitizeSchoolIdentity(
          incomingIdentity,
          nextIdentities[sid] || DEFAULT_SCHOOL_IDENTITY,
        );
      }
      const nextTeachers = Array.isArray(body.teachers)
        ? [
            ...state.teachers.filter((t) => t.schoolId && t.schoolId !== sid),
            ...body.teachers
              .filter((t) => !t.schoolId || t.schoolId === incomingSchool.id || t.schoolId === sid)
              .map((t) => sanitizeTeacherObj(t, sid))
              .filter((t): t is TeacherProfile => Boolean(t)),
          ]
        : state.teachers;
      const ownTeacherIds = new Set(
        nextTeachers.filter((t) => !t.schoolId || t.schoolId === sid).map((t) => t.id),
      );
      const nextTasks = Array.isArray(body.tasks)
        ? [
            ...state.tasks.filter((tk) => !ownTeacherIds.has(tk.teacherId)),
            ...body.tasks
              .filter((tk) => ownTeacherIds.has(tk.teacherId))
              .map(sanitizeTaskObj)
              .filter((tk): tk is TeacherTask => Boolean(tk)),
          ]
        : state.tasks;

      const saved = writeSchoolState({
        ...state,
        schools: nextSchools,
        schoolIdentities: nextIdentities,
        campusItems: sanitizeCampusArr(body.campusItems),
        teachers: nextTeachers,
        tasks: nextTasks,
      });
      res.json({ state: saved });
      return;
    }

    // Superadmin full restore
    const nextSchools = body.schools
      .slice(0, 30)
      .map((s) => sanitizeSchoolObj(s))
      .filter((s): s is SchoolInstance => Boolean(s));
    if (nextSchools.length === 0) {
      res.status(400).json({ error: 'Tidak ada data sekolah valid untuk dipulihkan.' });
      return;
    }
    const nextIdentities: Record<string, SchoolIdentity> = {};
    for (const s of nextSchools) {
      nextIdentities[s.id] = sanitizeSchoolIdentity(
        body.schoolIdentities?.[s.id],
        DEFAULT_SCHOOL_IDENTITY,
      );
    }
    const nextActiveId =
      typeof body.activeSchoolId === 'string' && nextSchools.some((s) => s.id === body.activeSchoolId)
        ? body.activeSchoolId
        : nextSchools[0].id;
    const nextTeachers = Array.isArray(body.teachers)
      ? body.teachers
          .slice(0, 150)
          .map((t) => sanitizeTeacherObj(t))
          .filter((t): t is TeacherProfile => Boolean(t))
      : state.teachers;
    const nextTasks = Array.isArray(body.tasks)
      ? body.tasks
          .slice(0, 200)
          .map(sanitizeTaskObj)
          .filter((tk): tk is TeacherTask => Boolean(tk))
      : state.tasks;

    const saved = writeSchoolState({
      schools: nextSchools,
      schoolIdentities: nextIdentities,
      activeSchoolId: nextActiveId,
      campusItems: sanitizeCampusArr(body.campusItems),
      teachers: nextTeachers,
      tasks: nextTasks,
      weeklyRoster: Array.isArray(body.weeklyRoster) ? body.weeklyRoster.slice(0, 300) : state.weeklyRoster,
      examQuestions: Array.isArray(body.examQuestions) ? body.examQuestions.slice(0, 500) : state.examQuestions,
      examPackages: Array.isArray(body.examPackages) ? body.examPackages.slice(0, 120) : state.examPackages,
      aiModelMode: state.aiModelMode || 'auto',
      updatedAt: new Date().toISOString(),
    });
    res.json({ state: saved });
  });

  app.put('/api/school-state/schools', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Superadmin atau Admin Sekolah yang dapat mengubah identitas sekolah.' });
      return;
    }

    const body = (req.body || {}) as {
      schools?: SchoolInstance[];
      schoolIdentities?: Record<string, SchoolIdentity>;
      activeSchoolId?: string;
    };

    const { state } = readSchoolState();

    const sanitizeSchoolInstance = (raw: SchoolInstance, fallback?: SchoolInstance): SchoolInstance | null => {
      if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
      if (
        !isSafeAssetUrl(raw.logoDinasUrl) ||
        !isSafeAssetUrl(raw.logoTutWuriUrl) ||
        !isSafeAssetUrl(raw.logoSekolahUrl)
      ) {
        return null;
      }
      const studentCount = Number(raw.studentCount);
      return {
        id: raw.id.trim().slice(0, 60),
        namaSekolah:
          typeof raw.namaSekolah === 'string' && raw.namaSekolah.trim()
            ? raw.namaSekolah.trim().slice(0, 140)
            : fallback?.namaSekolah || 'Sekolah',
        npsn: typeof raw.npsn === 'string' ? raw.npsn.trim().slice(0, 40) : fallback?.npsn || '',
        jenjang:
          raw.jenjang === 'SMP' || raw.jenjang === 'SMA' || raw.jenjang === 'SMK'
            ? raw.jenjang
            : 'SD',
        logoDinasUrl: raw.logoDinasUrl || undefined,
        logoTutWuriUrl: raw.logoTutWuriUrl || undefined,
        logoSekolahUrl: raw.logoSekolahUrl || undefined,
        googleDriveFolderUrl:
          typeof raw.googleDriveFolderUrl === 'string' &&
          /^https?:\/\//i.test(raw.googleDriveFolderUrl.trim())
            ? raw.googleDriveFolderUrl.trim().slice(0, 500)
            : undefined,
        googleDriveEmail:
          typeof raw.googleDriveEmail === 'string' &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.googleDriveEmail.trim())
            ? raw.googleDriveEmail.trim().slice(0, 120)
            : undefined,
        kecamatan:
          typeof raw.kecamatan === 'string' && raw.kecamatan.trim()
            ? raw.kecamatan.trim().slice(0, 100)
            : undefined,
        kabupaten:
          typeof raw.kabupaten === 'string' && raw.kabupaten.trim()
            ? raw.kabupaten.trim().slice(0, 100)
            : undefined,
        alamat:
          typeof raw.alamat === 'string' && raw.alamat.trim()
            ? raw.alamat.trim().slice(0, 260)
            : undefined,
        lat:
          typeof raw.lat === 'number' && Number.isFinite(raw.lat) && raw.lat >= -90 && raw.lat <= 90
            ? raw.lat
            : undefined,
        lng:
          typeof raw.lng === 'number' && Number.isFinite(raw.lng) && raw.lng >= -180 && raw.lng <= 180
            ? raw.lng
            : undefined,
        placeId:
          typeof raw.placeId === 'string' && raw.placeId.trim()
            ? raw.placeId.trim().slice(0, 160)
            : undefined,
        dioramaSlotId:
          typeof raw.dioramaSlotId === 'string' &&
          /^[a-zA-Z0-9_\-]{1,60}$/.test(raw.dioramaSlotId.trim())
            ? raw.dioramaSlotId.trim()
            : undefined,
        workStart:
          typeof raw.workStart === 'string' && /^\d{2}:\d{2}$/.test(raw.workStart)
            ? raw.workStart
            : fallback?.workStart || '06:30',
        workEnd:
          typeof raw.workEnd === 'string' && /^\d{2}:\d{2}$/.test(raw.workEnd)
            ? raw.workEnd
            : fallback?.workEnd || '16:00',
        showTeachersAfterHours:
          typeof raw.showTeachersAfterHours === 'boolean'
            ? raw.showTeachersAfterHours
            : fallback?.showTeachersAfterHours ?? true,
        studentCount: Number.isFinite(studentCount)
          ? Math.max(0, Math.min(60, Math.round(studentCount)))
          : fallback?.studentCount ?? 24,
        uniformTeacher:
          raw.uniformTeacher === 'khaki' ||
          raw.uniformTeacher === 'korpri' ||
          raw.uniformTeacher === 'pgri'
            ? raw.uniformTeacher
            : 'auto',
        uniformPjok:
          raw.uniformPjok === 'khaki' ||
          raw.uniformPjok === 'korpri' ||
          raw.uniformPjok === 'pgri'
            ? raw.uniformPjok
            : 'pjok',
      };
    };

    if (actor.role === 'admin') {
      const targetId = actor.schoolId;
      if (!targetId) {
        res.status(403).json({ error: 'Akun Admin tidak terikat ke instansi sekolah.' });
        return;
      }
      const incomingInstance = Array.isArray(body.schools)
        ? body.schools.find((s) => s.id === targetId)
        : undefined;
      const existingInstance = state.schools.find((s) => s.id === targetId);
      const nextSchools = state.schools.map((s) => {
        if (s.id !== targetId || !incomingInstance) return s;
        return sanitizeSchoolInstance(incomingInstance, existingInstance) || s;
      });
      const nextIdentities = { ...state.schoolIdentities };
      if (body.schoolIdentities?.[targetId]) {
        nextIdentities[targetId] = sanitizeSchoolIdentity(
          body.schoolIdentities[targetId],
          state.schoolIdentities[targetId] || DEFAULT_SCHOOL_IDENTITY,
        );
      }
      const saved = writeSchoolState({
        ...state,
        schools: nextSchools,
        schoolIdentities: nextIdentities,
      });
      res.json({ state: saved });
      return;
    }

    // Superadmin update
    const nextSchools = Array.isArray(body.schools) && body.schools.length > 0
      ? body.schools
          .map((s) => sanitizeSchoolInstance(s, state.schools.find((old) => old.id === s.id)))
          .filter((s): s is SchoolInstance => Boolean(s))
      : state.schools;

    if (nextSchools.length === 0) {
      res.status(400).json({ error: 'Minimal harus ada satu instansi sekolah.' });
      return;
    }

    const nextIdentities: Record<string, SchoolIdentity> = { ...state.schoolIdentities };
    for (const s of nextSchools) {
      const incoming = body.schoolIdentities?.[s.id];
      if (incoming) {
        nextIdentities[s.id] = sanitizeSchoolIdentity(
          incoming,
          nextIdentities[s.id] || DEFAULT_SCHOOL_IDENTITY,
        );
      } else if (!nextIdentities[s.id]) {
        nextIdentities[s.id] = {
          ...DEFAULT_SCHOOL_IDENTITY,
          namaSekolah: s.namaSekolah,
          npsn: s.npsn,
          logoDinasUrl: s.logoDinasUrl,
          logoTutWuriUrl: s.logoTutWuriUrl,
          logoSekolahUrl: s.logoSekolahUrl,
          googleDriveFolderUrl: s.googleDriveFolderUrl,
        };
      }
    }

    const nextActiveId =
      typeof body.activeSchoolId === 'string' &&
      nextSchools.some((s) => s.id === body.activeSchoolId)
        ? body.activeSchoolId
        : state.activeSchoolId;

    const saved = writeSchoolState({
      ...state,
      schools: nextSchools,
      schoolIdentities: nextIdentities,
      activeSchoolId: nextActiveId,
    });
    res.json({ state: saved });
  });

  app.put('/api/school-state/campus', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Superadmin atau Admin Sekolah yang dapat mengubah tata letak kampus.' });
      return;
    }

    const body = (req.body || {}) as { campusItems?: CampusItem[] };
    if (!Array.isArray(body.campusItems)) {
      res.status(400).json({ error: 'Format data tata letak kampus tidak valid.' });
      return;
    }

    const sanitized: CampusItem[] = [];
    for (const raw of body.campusItems.slice(0, 200)) {
      if (!raw || typeof raw.id !== 'string' || typeof raw.kind !== 'string') continue;
      const x = Number(raw.x);
      const z = Number(raw.z);
      const width = Number(raw.width);
      const depth = Number(raw.depth);
      const rotation = Number(raw.rotation) || 0;
      if (![x, z, width, depth].every((n) => Number.isFinite(n))) continue;
      sanitized.push({
        id: raw.id.trim().slice(0, 80),
        kind: raw.kind,
        label: typeof raw.label === 'string' ? raw.label.trim().slice(0, 80) : raw.kind,
        x: Math.max(-60, Math.min(60, x)),
        z: Math.max(-60, Math.min(60, z)),
        rotation: ((rotation % 360) + 360) % 360,
        width: Math.max(0.4, Math.min(30, width)),
        depth: Math.max(0.4, Math.min(30, depth)),
        accentColor: typeof raw.accentColor === 'string' ? raw.accentColor.slice(0, 20) : undefined,
        showLabel: Boolean(raw.showLabel),
        ...(typeof raw.lat === 'number' && Number.isFinite(raw.lat) && raw.lat >= -90 && raw.lat <= 90
          ? { lat: raw.lat }
          : {}),
        ...(typeof raw.lng === 'number' && Number.isFinite(raw.lng) && raw.lng >= -180 && raw.lng <= 180
          ? { lng: raw.lng }
          : {}),
      });
    }

    const { state } = readSchoolState();
    const saved = writeSchoolState({ ...state, campusItems: sanitized });
    res.json({ state: saved });
  });

  app.put('/api/school-state/teachers', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Superadmin atau Admin Sekolah yang dapat mengelola daftar guru.' });
      return;
    }

    const body = (req.body || {}) as { teachers?: TeacherProfile[] };
    if (!Array.isArray(body.teachers)) {
      res.status(400).json({ error: 'Format data guru tidak valid.' });
      return;
    }

    const sanitizeTeacher = (raw: TeacherProfile, forcedSchoolId?: string): TeacherProfile | null => {
      if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
      return {
        id: raw.id.trim().slice(0, 60),
        name: typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : 'Guru',
        initials: typeof raw.initials === 'string' ? raw.initials.trim().slice(0, 4) : 'GR',
        nip: typeof raw.nip === 'string' ? raw.nip.trim().slice(0, 50) : '',
        ...sanitizeTeacherProfileExtras(raw),
        gender: raw.gender === 'male' ? 'male' : 'female',
        hijab: Boolean(raw.hijab),
        role: typeof raw.role === 'string' ? raw.role.trim().slice(0, 80) : 'Guru',
        subject: typeof raw.subject === 'string' ? raw.subject.trim().slice(0, 100) : '',
        phase: typeof raw.phase === 'string' ? raw.phase.trim().slice(0, 30) : 'Fase B',
        gradeLevel: typeof raw.gradeLevel === 'string' ? raw.gradeLevel.trim().slice(0, 50) : '',
        buildingId: typeof raw.buildingId === 'string' ? raw.buildingId.trim().slice(0, 80) : 'b-ruang-guru',
        deskX: Number.isFinite(Number(raw.deskX)) ? Number(raw.deskX) : 0,
        deskZ: Number.isFinite(Number(raw.deskZ)) ? Number(raw.deskZ) : 0,
        deskFacing: raw.deskFacing === -1 ? -1 : 1,
        outfitColor: typeof raw.outfitColor === 'string' ? raw.outfitColor.slice(0, 20) : '#385747',
        hairColor: typeof raw.hairColor === 'string' ? raw.hairColor.slice(0, 20) : '#2a2420',
        uniformStyle: raw.uniformStyle,
        hasGlasses: Boolean(raw.hasGlasses),
        schoolId: forcedSchoolId ?? (typeof raw.schoolId === 'string' ? raw.schoolId.trim().slice(0, 60) : undefined),
        username: typeof raw.username === 'string' ? raw.username.trim().slice(0, 50) : undefined,
        accountRole: raw.accountRole,
        schedules: raw.schedules ? sanitizeSchedules(raw.schedules) : undefined,
      };
    };

    const { state } = readSchoolState();
    let nextTeachers: TeacherProfile[];

    if (actor.role === 'admin') {
      const sid = actor.schoolId;
      if (!sid) {
        res.status(403).json({ error: 'Akun Admin tidak terikat ke sekolah.' });
        return;
      }
      const otherTeachers = state.teachers.filter((t) => t.schoolId && t.schoolId !== sid);
      const ownUpdated = body.teachers
        .filter((t) => !t.schoolId || t.schoolId === sid)
        .map((t) => sanitizeTeacher(t, sid))
        .filter((t): t is TeacherProfile => Boolean(t));
      nextTeachers = [...otherTeachers, ...ownUpdated];
    } else {
      nextTeachers = body.teachers
        .map((t) => sanitizeTeacher(t))
        .filter((t): t is TeacherProfile => Boolean(t));
    }

    const saved = writeSchoolState({ ...state, teachers: nextTeachers });
    res.json({ state: saved });
  });

  app.patch('/api/school-state/teachers/:id/schedule', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const targetId = req.params.id;
    const { state } = readSchoolState();
    const targetTeacher = state.teachers.find((t) => t.id === targetId);
    if (!targetTeacher) {
      res.status(404).json({ error: 'Profil guru tidak ditemukan.' });
      return;
    }

    const canEdit =
      actor.role === 'superadmin' ||
      ((actor.role === 'admin' || actor.role === 'kepsek') &&
        (!targetTeacher.schoolId || targetTeacher.schoolId === actor.schoolId)) ||
      (actor.role === 'guru' && actor.teacherId === targetId);

    if (!canEdit) {
      res.status(403).json({ error: 'Anda tidak memiliki izin mengubah jadwal guru ini.' });
      return;
    }

    const body = (req.body || {}) as { schedules?: unknown };
    const nextSchedules = sanitizeSchedules(body.schedules);
    const nextTeachers = state.teachers.map((t) =>
      t.id === targetId ? { ...t, schedules: nextSchedules } : t,
    );
    const saved = writeSchoolState({ ...state, teachers: nextTeachers });
    res.json({ state: saved });
  });

  app.put('/api/school-state/tasks/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const taskId = req.params.id;
    const body = (req.body || {}) as { task?: TeacherTask };
    const incoming = body.task;
    if (!incoming || incoming.id !== taskId) {
      res.status(400).json({ error: 'Data tugas tidak lengkap.' });
      return;
    }

    const { state } = readSchoolState();
    const existing = state.tasks.find((t) => t.id === taskId);
    const targetTeacher = state.teachers.find((t) => t.id === incoming.teacherId);

    if (actor.role === 'guru') {
      if (!actor.teacherId || incoming.teacherId !== actor.teacherId) {
        res.status(403).json({ error: 'Akun Guru hanya dapat membuat atau mengedit tugas miliknya sendiri.' });
        return;
      }
      if (existing && existing.teacherId !== actor.teacherId) {
        res.status(403).json({ error: 'Tidak dapat mengubah perangkat ajar milik guru lain.' });
        return;
      }
    } else if (actor.role === 'admin' || actor.role === 'kepsek') {
      if (targetTeacher?.schoolId && actor.schoolId && targetTeacher.schoolId !== actor.schoolId) {
        res.status(403).json({ error: 'Tidak dapat mengubah tugas guru dari sekolah lain.' });
        return;
      }
    }

    const safeSections: Partial<Record<DocComponentId, string>> = {};
    for (const cid of VALID_IDS) {
      const val = incoming.generatedSections?.[cid];
      if (typeof val === 'string') {
        safeSections[cid] = val.slice(0, 120_000);
      }
    }

    const isReviewer =
      actor.role === 'superadmin' || actor.role === 'admin' || actor.role === 'kepsek';

    const sanitizedTask: TeacherTask = {
      id: taskId.slice(0, 80),
      teacherId: String(incoming.teacherId || '').slice(0, 60),
      title: String(incoming.title || 'Perangkat Ajar').slice(0, 160),
      subject: String(incoming.subject || '').slice(0, 100),
      phase: String(incoming.phase || '').slice(0, 30),
      gradeLevel: String(incoming.gradeLevel || '').slice(0, 50),
      semester: String(incoming.semester || '').slice(0, 30),
      topic: String(incoming.topic || '').slice(0, 200),
      alokasiWaktu: String(incoming.alokasiWaktu || '').slice(0, 80),
      modelPembelajaran: String(incoming.modelPembelajaran || '').slice(0, 100),
      selectedComponents: Array.isArray(incoming.selectedComponents)
        ? incoming.selectedComponents.filter((c): c is DocComponentId => VALID_IDS.includes(c))
        : [],
      extraInstructions: String(incoming.extraInstructions || '').slice(0, 2000),
      status:
        !isReviewer && incoming.status === 'done'
          ? existing?.status === 'done'
            ? 'done'
            : 'review'
          : incoming.status === 'queued' ||
              incoming.status === 'active' ||
              incoming.status === 'review' ||
              incoming.status === 'done' ||
              incoming.status === 'error'
            ? incoming.status
            : 'queued',
      activeStepLabel:
        typeof incoming.activeStepLabel === 'string'
          ? incoming.activeStepLabel.slice(0, 140)
          : undefined,
      errorMessage:
        typeof incoming.errorMessage === 'string'
          ? incoming.errorMessage.slice(0, 300)
          : undefined,
      generatedSections: safeSections,
      reviewNote: isReviewer
        ? typeof incoming.reviewNote === 'string'
          ? incoming.reviewNote.slice(0, 2000)
          : undefined
        : existing?.reviewNote,
      reviewedBy: isReviewer
        ? typeof incoming.reviewedBy === 'string'
          ? incoming.reviewedBy.slice(0, 100)
          : existing?.reviewedBy
        : existing?.reviewedBy,
      reviewedAt: isReviewer
        ? typeof incoming.reviewedAt === 'string'
          ? incoming.reviewedAt.slice(0, 60)
          : existing?.reviewedAt
        : existing?.reviewedAt,
      createdAt:
        typeof incoming.createdAt === 'string'
          ? incoming.createdAt.slice(0, 60)
          : existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const nextTasks = existing
      ? state.tasks.map((t) => (t.id === taskId ? sanitizedTask : t))
      : [sanitizedTask, ...state.tasks];

    const saved = writeSchoolState({ ...state, tasks: nextTasks });
    res.json({ state: saved, task: sanitizedTask });
  });

  app.delete('/api/school-state/tasks/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const taskId = req.params.id;
    const { state } = readSchoolState();
    const existing = state.tasks.find((t) => t.id === taskId);
    if (!existing) {
      res.status(404).json({ error: 'Tugas tidak ditemukan.' });
      return;
    }

    const teacher = state.teachers.find((t) => t.id === existing.teacherId);
    const allowed =
      actor.role === 'superadmin' ||
      (actor.role === 'admin' && (!teacher?.schoolId || teacher.schoolId === actor.schoolId)) ||
      (actor.role === 'guru' && actor.teacherId === existing.teacherId);

    if (!allowed) {
      res.status(403).json({ error: 'Anda tidak memiliki izin menghapus perangkat ajar ini.' });
      return;
    }

    const saved = writeSchoolState({
      ...state,
      tasks: state.tasks.filter((t) => t.id !== taskId),
    });
    res.json({ state: saved });
  });

  app.post('/api/generate-perangkat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as GenerateRequestBody;
    const selected = Array.isArray(body?.task?.selectedComponents)
      ? body.task.selectedComponents.filter((c): c is DocComponentId => VALID_IDS.includes(c))
      : [];

    if (!selected.length) {
      res.status(400).json({ error: 'Pilih minimal satu komponen perangkat ajar yang ingin dibuat.' });
      return;
    }

    if (!body?.task?.topic?.trim() || !body?.task?.subject?.trim()) {
      res.status(400).json({ error: 'Mata pelajaran dan topik materi wajib diisi.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'GEMINI_API_KEY belum terkonfigurasi di panel Settings > Secrets.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    try {
      // Group into focused batches so selecting all 9 items generates rich, un-truncated content
      const groups: { label: string; ids: DocComponentId[] }[] = [
        {
          label: 'Menyusun Perencanaan (CP, TP, ATP, Prota, Promes)...',
          ids: selected.filter((id) => ['cp', 'tp', 'atp', 'prota', 'promes'].includes(id)),
        },
        {
          label: 'Menyusun Modul Ajar & Bahan Ajar Lengkap...',
          ids: selected.filter((id) => ['modul_ajar', 'bahan_ajar'].includes(id)),
        },
        {
          label: 'Menyusun LKPD, Kisi-Kisi & Asesmen...',
          ids: selected.filter((id) => ['lkpd', 'asesmen'].includes(id)),
        },
      ].filter((g) => g.ids.length > 0);

      for (const group of groups) {
        sendSse(res, {
          type: 'progress',
          label: group.label,
          components: group.ids,
        });

        const sections = await generateBatch(ai, body, group.ids);
        for (const id of group.ids) {
          if (sections[id]) {
            sendSse(res, {
              type: 'section',
              component: id,
              content: sections[id],
            });
          }
        }
      }

      sendSse(res, { type: 'done' });
      res.end();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      sendSse(res, { type: 'error', error: msg });
      res.end();
    }
  });

  app.put('/api/school-state/roster', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'superadmin' && actor.role !== 'admin' && actor.role !== 'kepsek') {
      res.status(403).json({
        error: 'Hanya Superadmin, Admin Sekolah, atau Kepala Sekolah yang dapat menyimpan roster sekolah.',
      });
      return;
    }

    const body = (req.body || {}) as { weeklyRoster?: WeeklyRosterEntry[] };
    if (!Array.isArray(body.weeklyRoster)) {
      res.status(400).json({ error: 'Format data roster tidak valid.' });
      return;
    }

    const validDays = new Set(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']);
    const validTypes = new Set(['belajar', 'upacara', 'istirahat', 'olahraga', 'ibadah', 'ekskul', 'pulang']);
    const cleaned: WeeklyRosterEntry[] = body.weeklyRoster
      .slice(0, 300)
      .filter((r) => r && typeof r.id === 'string' && typeof r.subject === 'string')
      .map((r, i) => ({
        id: r.id.trim().slice(0, 80) || `ros-${i + 1}`,
        schoolId: typeof r.schoolId === 'string' ? r.schoolId.trim().slice(0, 60) : undefined,
        day: validDays.has(String(r.day)) ? r.day : 'Senin',
        startTime: /^\d{2}:\d{2}$/.test(String(r.startTime)) ? r.startTime : '07:30',
        endTime: /^\d{2}:\d{2}$/.test(String(r.endTime)) ? r.endTime : '09:00',
        gradeLevel: String(r.gradeLevel || 'Semua Kelas').slice(0, 60),
        subject: String(r.subject || '').trim().slice(0, 140),
        teacherId: typeof r.teacherId === 'string' && r.teacherId.trim() ? r.teacherId.trim().slice(0, 60) : undefined,
        buildingId: typeof r.buildingId === 'string' && r.buildingId.trim() ? r.buildingId.trim().slice(0, 80) : undefined,
        activityType: validTypes.has(String(r.activityType)) ? r.activityType : 'belajar',
      }))
      .filter((r) => r.subject.length > 0);

    const { state } = readSchoolState();
    const saved = writeSchoolState({ ...state, weeklyRoster: cleaned });
    res.json({ state: saved });
  });

  app.put('/api/school-state/question-bank', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      examQuestions?: ExamQuestionItem[];
      examPackages?: ExamPackage[];
    };
    const { state } = readSchoolState();
    const nextQuestions = Array.isArray(body.examQuestions)
      ? body.examQuestions
          .slice(0, 500)
          .filter((q) => q && typeof q.id === 'string' && typeof q.question === 'string')
          .map((q) => ({
            ...q,
            id: q.id.slice(0, 80),
            subject: String(q.subject || '').slice(0, 100),
            phase: String(q.phase || '').slice(0, 30),
            gradeLevel: String(q.gradeLevel || '').slice(0, 60),
            topic: String(q.topic || '').slice(0, 200),
            question: String(q.question || '').slice(0, 4000),
            answerKey: String(q.answerKey || '').slice(0, 2000),
            explanation: typeof q.explanation === 'string' ? q.explanation.slice(0, 2000) : undefined,
            imageDataUrl: isSafeExamImageUrl(q.imageDataUrl) ? q.imageDataUrl : undefined,
            imageCaption: typeof q.imageCaption === 'string' ? q.imageCaption.slice(0, 160) : undefined,
          }))
      : state.examQuestions || [];
    const nextPackages = Array.isArray(body.examPackages)
      ? body.examPackages.slice(0, 120)
      : state.examPackages || [];

    const saved = writeSchoolState({
      ...state,
      examQuestions: nextQuestions,
      examPackages: nextPackages,
    });
    res.json({ state: saved });
  });

  app.post('/api/generate-bank-soal', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      subject?: string;
      phase?: string;
      gradeLevel?: string;
      topic?: string;
      pgCount?: number;
      uraianCount?: number;
      difficulty?: 'mudah' | 'sedang' | 'sulit' | 'campuran';
      optionCount?: number;
      imageQuestionCount?: number;
      hotsFocus?: boolean;
      extraNotes?: string;
    };

    const subject = String(body.subject || '').trim();
    const topic = String(body.topic || '').trim();
    const phase = String(body.phase || 'Fase B').trim();
    const gradeLevel = String(body.gradeLevel || 'Kelas 4 SD').trim();
    const pgCount = Math.max(0, Math.min(20, Number(body.pgCount ?? 5) || 0));
    const uraianCount = Math.max(0, Math.min(10, Number(body.uraianCount ?? 2) || 0));
    const totalCount = pgCount + uraianCount;
    const optionCount = Number(body.optionCount) === 5 ? 5 : 4;
    const optionLabels = optionCount === 5 ? 'A, B, C, D, dan E (tepat 5 opsi)' : 'A, B, C, dan D (tepat 4 opsi)';
    const difficulty: 'mudah' | 'sedang' | 'sulit' | 'campuran' =
      body.difficulty === 'mudah' ||
      body.difficulty === 'sedang' ||
      body.difficulty === 'sulit' ||
      body.difficulty === 'campuran'
        ? body.difficulty
        : body.hotsFocus === false
          ? 'campuran'
          : 'sulit';
    const imageQuestionCount = Math.max(
      0,
      Math.min(totalCount, Math.min(8, Number(body.imageQuestionCount ?? 0) || 0)),
    );

    const difficultyDesc =
      difficulty === 'mudah'
        ? 'Mudah / LOTS (Level Kognitif C1–C2: mengingat, memahami konsep dasar, lugas)'
        : difficulty === 'sedang'
          ? 'Sedang / MOTS (Level Kognitif C3: menerapkan konsep/rumus ke masalah rutin)'
          : difficulty === 'sulit'
            ? 'Sulit / HOTS (Level Kognitif C4–C5: menganalisis, mengevaluasi, studi kasus kontekstual)'
            : 'Campuran Proporsional (30% Mudah C1-C2, 40% Sedang C3, 30% Sulit HOTS C4-C5)';

    if (!subject || !topic || totalCount === 0) {
      res.status(400).json({
        error: 'Mata pelajaran, topik materi, dan jumlah soal (PG atau Uraian) wajib diisi.',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'GEMINI_API_KEY belum terkonfigurasi di panel Settings > Secrets.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const extraNotes = String(body.extraNotes || '').trim();
    const mentionsImageIntent = /(gambar|ilustrasi|diagram|grafik|bagan|peta|denah|foto|peraga)/i.test(
      `${topic} ${extraNotes}`,
    );
    const requestedImgCount = Number(body.imageQuestionCount ?? 0) || 0;
    const effectiveImageCount = Math.max(
      0,
      Math.min(
        totalCount,
        Math.min(8, requestedImgCount > 0 ? requestedImgCount : mentionsImageIntent ? 1 : 0),
      ),
    );

    const diagramRule =
      effectiveImageCount > 0
        ? `- Jumlah Soal Bergambar: tepat ${effectiveImageCount} butir soal dari total ${totalCount} soal WAJIB berupa SOAL BERGAMBAR dengan gaya **Ilustrasi Buku Paket Kurikulum Merdeka** yang jelas, rapi, dan proporsional.
  ATURAN KETAT PEMBUATAN GAMBAR OTOMATIS:
  1) Guru TIDAK perlu menentukan ukuran gambar — ukuran kanvas 560x320 otomatis disesuaikan sistem.
  2) DILARANG KERAS menggambar *stick figure* (orang dari garis tipis dan kepala bulat kosong)!
  3) Pilih \`illustrationSpec.kind\` sesuai topik soal:
     - **Gerak / PJOK / Senam Irama / Olahraga / Kebugaran / Tari** (contoh: "gerak dasar senam irama", "gerak lokomotor"): WAJIB gunakan \`illustrationSpec.kind = "human_sequence"\` dan isi \`steps\` (2–3 tahap gerakan berbeda, mis. Sikap Awal -> Langkah Kaki -> Ayunan Lengan). Sistem akan merender siswa berseragam olahraga lengkap, bersepatu, berbayangan, dengan panah arah gerak dan notasi musik (set \`rhythmNotes: true\` untuk senam irama). Pilihan \`pose\`: \`standing\`, \`step_forward\`, \`step_side\`, \`march\`, \`lunge\`, \`arm_front\`, \`arm_side\`, \`arm_up\`, \`arm_swing_both\`, \`run\`, \`jump\`, \`squat\`, \`stretch_up\`, \`balance_one_leg\`, \`bend_forward\`. Pilihan \`view\`: \`front\` atau \`side\`. Pilihan \`arrow\`: \`none\`, \`step_forward\`, \`step_side\`, \`arm_up\`, \`arm_swing\`, \`jump_arc\`, \`bend\`. Isi \`svgDiagram\` dengan \`""\`.
     - **Pecahan**: \`kind = "fraction"\` (\`fractionShape\`, \`numerator\`, \`denominator\`, \`fractionLabel\`), \`svgDiagram = ""\`.
     - **Jam Analog**: \`kind = "clock"\` (\`clockHour\`, \`clockMinute\`, \`clockLabel\`), \`svgDiagram = ""\`.
     - **Diagram Batang**: \`kind = "bar_chart"\` (\`chartBars\`, \`chartYLabel\`), \`svgDiagram = ""\`.
     - **Bangun Datar**: \`kind = "geometry"\` (\`shape\`: \`triangle|right_triangle|rectangle|square|trapezoid|parallelogram|circle\`, \`dimensions\`), \`svgDiagram = ""\`.
     - **Rangkaian Listrik**: \`kind = "circuit"\` (\`circuitType\`: \`series|parallel\`, \`switchClosed\`, \`bulbCount\`), \`svgDiagram = ""\`.
     - **Topik IPA/IPAS/IPS/Bahasa lain** (mis. siklus air, bagian tumbuhan, rantai makanan, organ): gunakan \`kind = "custom_svg"\` dan tulis kode vektor flat-vector berwarna penuh di \`svgDiagram\` (<svg viewBox="0 0 560 320" width="560" height="320" xmlns="http://www.w3.org/2000/svg">...</svg>) menggunakan elemen \`<rect>\`, \`<circle>\`, \`<ellipse>\`, \`<polygon>\`, \`<path>\`, \`<text>\` berlabel bahasa Indonesia rapi (dilarang \`<script>\`, \`<image>\`, \`<use>\`, \`<style>\`, \`<foreignObject>\`).
  4) Untuk soal lain yang tidak bergambar, set \`illustrationSpec.kind = "none"\`, \`svgDiagram = ""\`, dan \`imageCaption = ""\`.`
        : `- Jangan membuat diagram gambar; set \`illustrationSpec.kind = "none"\`, \`svgDiagram = ""\`, dan \`imageCaption = ""\`.`;

    const prompt = `Buatlah butir soal evaluasi Kurikulum Merdeka Indonesia dalam format JSON terstruktur.
Konteks:
- Mata Pelajaran: ${subject}
- Fase / Kelas: ${phase} / ${gradeLevel}
- Topik / Materi: ${topic}
- Jumlah Pilihan Ganda (type: "pg"): tepat ${pgCount} butir. Setiap soal PG WAJIB memiliki ${optionLabels} di dalam array \`options\` (format \`"A. ..."\`, \`"B. ..."\`, dst.) tanpa duplikasi huruf.
- Jumlah Uraian/Esai (type: "uraian"): tepat ${uraianCount} butir (isi \`options\` dengan \`[]\`).
- Tingkat Kesulitan: ${difficultyDesc}
${diagramRule}
- Arahan / Catatan Tambahan Guru: ${extraNotes || 'Sesuaikan otomatis konteks dan ilustrasi dengan kehidupan nyata siswa di Indonesia.'}

Setiap item soal WAJIB memiliki:
- type ("pg" atau "uraian")
- cognitiveLevel (misalnya "C1", "C2", "C3", "C4", "C5")
- indicator (indikator soal singkat untuk tabel kisi-kisi)
- question (teks soal lengkap, jangan kosong; jika soal bergambar, rujuk gambarnya mis. "Perhatikan gambar di bawah ini!")
- options (array string opsi jawaban untuk PG, kosongkan [] untuk uraian)
- answerKey (huruf jawaban dan teks kunci untuk PG, atau pedoman jawaban lengkap untuk uraian)
- explanation (pembahasan singkat & jelas, termasuk langkah hitung jika ada)
- illustrationSpec (objek spesifikasi ilustrasi terstruktur; gunakan kind="none" jika soal tidak bergambar)
- svgDiagram (hanya diisi jika illustrationSpec.kind="custom_svg", selain itu isi "")
- imageCaption (keterangan singkat gambar jika ada gambar, atau "")`;

    const responseSchema = {
      type: 'object',
      properties: {
        questions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['pg', 'uraian'] },
              cognitiveLevel: { type: 'string' },
              indicator: { type: 'string' },
              question: { type: 'string' },
              options: { type: 'array', items: { type: 'string' } },
              answerKey: { type: 'string' },
              explanation: { type: 'string' },
              illustrationSpec: {
                type: 'object',
                properties: {
                  kind: {
                    type: 'string',
                    enum: [
                      'none',
                      'human_sequence',
                      'fraction',
                      'clock',
                      'bar_chart',
                      'geometry',
                      'circuit',
                      'custom_svg',
                    ],
                  },
                  title: { type: 'string' },
                  rhythmNotes: { type: 'boolean' },
                  steps: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        label: { type: 'string' },
                        caption: { type: 'string' },
                        pose: { type: 'string' },
                        view: { type: 'string', enum: ['front', 'side'] },
                        arrow: { type: 'string' },
                        prop: { type: 'string' },
                      },
                      required: ['label', 'caption', 'pose', 'view', 'arrow'],
                    },
                  },
                  fractionShape: { type: 'string', enum: ['circle', 'rect'] },
                  numerator: { type: 'integer' },
                  denominator: { type: 'integer' },
                  fractionLabel: { type: 'string' },
                  clockHour: { type: 'integer' },
                  clockMinute: { type: 'integer' },
                  clockLabel: { type: 'string' },
                  chartBars: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        label: { type: 'string' },
                        value: { type: 'number' },
                      },
                      required: ['label', 'value'],
                    },
                  },
                  chartYLabel: { type: 'string' },
                  shape: {
                    type: 'string',
                    enum: [
                      'triangle',
                      'right_triangle',
                      'rectangle',
                      'square',
                      'trapezoid',
                      'parallelogram',
                      'circle',
                    ],
                  },
                  dimensions: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        text: { type: 'string' },
                        position: { type: 'string' },
                      },
                      required: ['text', 'position'],
                    },
                  },
                  circuitType: { type: 'string', enum: ['series', 'parallel'] },
                  switchClosed: { type: 'boolean' },
                  bulbCount: { type: 'integer' },
                  circuitNote: { type: 'string' },
                },
                required: ['kind'],
              },
              svgDiagram: { type: 'string' },
              imageCaption: { type: 'string' },
            },
            required: [
              'type',
              'cognitiveLevel',
              'indicator',
              'question',
              'options',
              'answerKey',
              'explanation',
              'illustrationSpec',
              'svgDiagram',
              'imageCaption',
            ],
          },
        },
      },
      required: ['questions'],
    };

    try {
      let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | undefined;
      const candidateModels = resolveCandidateModels(readSchoolState().state.aiModelMode);
      let lastErr: unknown;

      for (let i = 0; i < candidateModels.length; i++) {
        const modelName = candidateModels[i];
        const isFirst = i === 0;
        try {
          const callPromise = ai.interactions.create({
            model: modelName,
            input: prompt,
            system_instruction:
              'Anda adalah pembuat bank soal profesional Kurikulum Merdeka Indonesia yang menghasilkan soal akurat, bebas ambigu, dengan kisi-kisi level kognitif C1-C6, kunci jawaban lengkap, serta spesifikasi ilustrasi buku ajar terstruktur (bukan stick figure).',
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: responseSchema,
            },
          });
          void callPromise.catch(() => {});

          interaction = isFirst
            ? await Promise.race([
                callPromise,
                new Promise<never>((_, reject) =>
                  setTimeout(() => reject(new Error('503 Upstream timeout')), 20_000),
                ),
              ])
            : await callPromise;
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          if (/(429|503|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|quota|rate|timeout)/i.test(msg)) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            continue;
          }
          throw err;
        }
      }
      if (lastErr) throw lastErr;

      const rawOutputText =
        (interaction && 'output_text' in interaction ? interaction.output_text : undefined) ??
        (
          (interaction as unknown as { outputs?: Array<{ type?: string; text?: string }> })
            ?.outputs || []
        ).find((o) => o.type === 'text')?.text ??
        '{}';
      const cleanedJson = rawOutputText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      const parsed = JSON.parse(cleanedJson || '{}') as {
        questions?: Array<{
          type?: string;
          cognitiveLevel?: string;
          indicator?: string;
          question?: string;
          options?: string[];
          answerKey?: string;
          explanation?: string;
          illustrationSpec?: IllustrationSpec;
          svgDiagram?: string;
          imageCaption?: string;
        }>;
      };

      const isHumanMovementSubject =
        /(pjok|penjas|olahraga|senam|irama|ritmik|lokomotor|lari|lompat|jalan|langkah|ayun|kebugaran|tari)/i.test(
          `${subject} ${topic} ${extraNotes}`,
        );

      const items: ExamQuestionItem[] = (parsed.questions || [])
        .filter((q) => q && typeof q.question === 'string' && q.question.trim())
        .map((q, idx) => {
          let renderedSvg = renderIllustrationFromSpec(q.illustrationSpec);
          if (!renderedSvg && q.svgDiagram) {
            if (isCrudeStickFigureSvg(q.svgDiagram) && isHumanMovementSubject) {
              renderedSvg = renderIllustrationFromSpec(
                buildContextualHumanFallbackSpec(topic, q.question || '', q.imageCaption),
              );
            } else {
              renderedSvg = q.svgDiagram;
            }
          } else if (
            !renderedSvg &&
            effectiveImageCount > 0 &&
            idx < effectiveImageCount &&
            isHumanMovementSubject &&
            /(gambar|perhatikan|ilustrasi|gerakan)/i.test(q.question || '')
          ) {
            renderedSvg = renderIllustrationFromSpec(
              buildContextualHumanFallbackSpec(topic, q.question || '', q.imageCaption),
            );
          }

          const imageDataUrl = sanitizeExamSvgToDataUrl(renderedSvg);
          const cleanOptions =
            q.type === 'uraian'
              ? []
              : Array.isArray(q.options)
                ? q.options.map((o) => String(o).trim()).filter(Boolean).slice(0, optionCount)
                : [];
          return {
            id: `q-ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            type: q.type === 'uraian' ? 'uraian' : 'pg',
            subject,
            phase,
            gradeLevel,
            topic,
            difficulty,
            cognitiveLevel: String(q.cognitiveLevel || 'C3').slice(0, 12),
            indicator: String(q.indicator || `Menyelesaikan soal ${topic}`).slice(0, 220),
            question: String(q.question || '').trim(),
            options: cleanOptions,
            answerKey: String(q.answerKey || '-').trim(),
            explanation: String(q.explanation || '').trim(),
            imageDataUrl,
            imageCaption: imageDataUrl && q.imageCaption ? String(q.imageCaption).trim().slice(0, 140) : undefined,
            sourceTitle: `AI Bank Soal · ${topic}`,
            isAiGenerated: true,
          };
        });

      res.json({ questions: items });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat soal dengan AI.';
      const isBusy = /(429|503|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|quota)/i.test(msg);
      const status = isBusy ? 503 : 500;
      res.status(status).json({
        error: isBusy
          ? 'Server AI sedang padat sementara. Silakan klik Buat Soal sekali lagi beberapa detik lagi, atau gunakan tombol Ambil dari Arsip (0 Kuota).'
          : msg,
      });
    }
  });

  // Server-side Google Maps Geocoding REST API proxy (avoids browser CORS trap)
  type GeocodeComponent = { long_name?: string; short_name?: string; types?: string[] };
  type GeocodeApiResult = {
    formatted_address?: string;
    place_id?: string;
    geometry?: {
      location?: { lat?: number; lng?: number };
      viewport?: {
        northeast?: { lat?: number; lng?: number };
        southwest?: { lat?: number; lng?: number };
      };
    };
    address_components?: GeocodeComponent[];
  };

  function extractAdminAreas(components?: GeocodeComponent[]) {
    let kecamatan = '';
    let kabupaten = '';
    if (Array.isArray(components)) {
      for (const comp of components) {
        const types = comp.types || [];
        if (!kecamatan && types.includes('administrative_area_level_3')) {
          kecamatan = String(comp.long_name || '').trim();
        }
        if (!kabupaten && types.includes('administrative_area_level_2')) {
          kabupaten = String(comp.long_name || '').trim();
        }
      }
    }
    return { kecamatan, kabupaten };
  }

  app.get('/api/maps/geocode', async (req: Request, res: Response) => {
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : '';
    if (!address) {
      res.status(400).json({ error: 'Parameter alamat/kecamatan wajib diisi.' });
      return;
    }
    const mapsKey = (
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      ''
    ).trim();
    if (!mapsKey) {
      res.status(500).json({ error: 'Kunci API Google Maps belum tersedia di server.' });
      return;
    }
    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('address', address.slice(0, 200));
      url.searchParams.set('language', 'id');
      url.searchParams.set('region', 'ID');
      url.searchParams.set('key', mapsKey);

      const upstream = await fetch(url.toString());
      const payload = (await upstream.json().catch(() => ({}))) as {
        status?: string;
        error_message?: string;
        results?: GeocodeApiResult[];
      };

      if (upstream.status === 429 || payload.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({
          quotaExceeded: true,
          error: payload.error_message || 'Kuota Google Maps Geocoding API tercapai.',
        });
        return;
      }
      if (!upstream.ok || (payload.status && payload.status !== 'OK' && payload.status !== 'ZERO_RESULTS')) {
        res.status(upstream.ok ? 400 : upstream.status).json({
          error: payload.error_message || `Geocoding gagal (${payload.status || upstream.status}).`,
        });
        return;
      }

      const mapped = (payload.results || [])
        .filter((r) => typeof r.geometry?.location?.lat === 'number' && typeof r.geometry?.location?.lng === 'number')
        .slice(0, 5)
        .map((r) => {
          const { kecamatan, kabupaten } = extractAdminAreas(r.address_components);
          return {
            formattedAddress: r.formatted_address || '',
            placeId: r.place_id || '',
            lat: r.geometry!.location!.lat!,
            lng: r.geometry!.location!.lng!,
            viewport: r.geometry?.viewport,
            kecamatan,
            kabupaten,
          };
        });

      res.json({ results: mapped });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menghubungi layanan Geocoding Google Maps.',
      });
    }
  });

  app.get('/api/maps/reverse', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Koordinat lat/lng tidak valid.' });
      return;
    }
    const mapsKey = (
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      ''
    ).trim();
    if (!mapsKey) {
      res.status(500).json({ error: 'Kunci API Google Maps belum tersedia di server.' });
      return;
    }
    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('latlng', `${lat},${lng}`);
      url.searchParams.set('language', 'id');
      url.searchParams.set('key', mapsKey);

      const upstream = await fetch(url.toString());
      const payload = (await upstream.json().catch(() => ({}))) as {
        status?: string;
        error_message?: string;
        results?: GeocodeApiResult[];
      };

      if (upstream.status === 429 || payload.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({
          quotaExceeded: true,
          error: payload.error_message || 'Kuota Google Maps Geocoding API tercapai.',
        });
        return;
      }
      if (!upstream.ok || (payload.status && payload.status !== 'OK' && payload.status !== 'ZERO_RESULTS')) {
        res.status(upstream.ok ? 400 : upstream.status).json({
          error: payload.error_message || `Reverse geocoding gagal (${payload.status || upstream.status}).`,
        });
        return;
      }

      const first = payload.results?.[0];
      const { kecamatan, kabupaten } = extractAdminAreas(first?.address_components);
      res.json({
        formattedAddress: first?.formatted_address || '',
        placeId: first?.place_id || '',
        kecamatan,
        kabupaten,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menghubungi layanan Reverse Geocoding.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
