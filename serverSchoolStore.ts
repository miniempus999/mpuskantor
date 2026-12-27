import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DEFAULT_CAMPUS_ITEMS,
  DEFAULT_SCHOOL_IDENTITY,
  DEFAULT_SCHOOL_INSTANCES,
  DEFAULT_TEACHERS,
  INITIAL_TASKS,
} from './src/data/defaultSchool';
import { DEFAULT_WEEKLY_ROSTER } from './src/data/defaultRoster';
import type {
  CampusItem,
  ExamPackage,
  ExamQuestionItem,
  SchoolIdentity,
  SchoolInstance,
  TeacherProfile,
  TeacherScheduleSlot,
  TeacherTask,
  WeeklyRosterEntry,
} from './src/types/school';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '.data');
const SCHOOL_STORE_PATH = path.resolve(DATA_DIR, 'school-state.json');

export type AiModelMode = 'auto' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';

export interface PersistedSchoolState {
  schools: SchoolInstance[];
  schoolIdentities: Record<string, SchoolIdentity>;
  activeSchoolId: string;
  campusItems: CampusItem[];
  teachers: TeacherProfile[];
  tasks: TeacherTask[];
  weeklyRoster?: WeeklyRosterEntry[];
  examQuestions?: ExamQuestionItem[];
  examPackages?: ExamPackage[];
  aiModelMode?: AiModelMode;
  updatedAt: string;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

export function getDefaultSchoolState(): PersistedSchoolState {
  const defaultId = DEFAULT_SCHOOL_INSTANCES[0]?.id || 'school-1';
  return {
    schools: DEFAULT_SCHOOL_INSTANCES.map((s) => ({ ...s })),
    schoolIdentities: {
      [defaultId]: { ...DEFAULT_SCHOOL_IDENTITY },
    },
    activeSchoolId: defaultId,
    campusItems: DEFAULT_CAMPUS_ITEMS.map((c) => ({ ...c })),
    teachers: DEFAULT_TEACHERS.map((t) => ({
      ...t,
      schedules: t.schedules ? t.schedules.map((s) => ({ ...s })) : undefined,
    })),
    tasks: INITIAL_TASKS.map((tk) => ({
      ...tk,
      generatedSections: { ...tk.generatedSections },
    })),
    weeklyRoster: DEFAULT_WEEKLY_ROSTER.map((r) => ({ ...r })),
    examQuestions: [],
    examPackages: [],
    aiModelMode: 'auto',
    updatedAt: new Date().toISOString(),
  };
}

export function isSafeAssetUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw.trim()) return true;
  const val = raw.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(val)) {
    return val.length <= 2_500_000;
  }
  if (/^https?:\/\//i.test(val) || val.startsWith('/')) {
    return val.length <= 2048;
  }
  return false;
}

export function sanitizeSchoolIdentity(
  raw: Partial<SchoolIdentity> | undefined,
  fallback: SchoolIdentity,
): SchoolIdentity {
  const s = raw || {};
  const str = (v: unknown, fb: string, max = 200) =>
    typeof v === 'string' ? v.slice(0, max) : fb;
  const logoPreset =
    s.logoPreset === 'tutwuri' ||
    s.logoPreset === 'buku' ||
    s.logoPreset === 'gedung' ||
    s.logoPreset === 'custom'
      ? s.logoPreset
      : fallback.logoPreset;

  return {
    kopBaris1: str(s.kopBaris1, fallback.kopBaris1, 140),
    kopBaris2: str(s.kopBaris2, fallback.kopBaris2, 140),
    namaSekolah: str(s.namaSekolah, fallback.namaSekolah, 140),
    npsn: str(s.npsn, fallback.npsn, 40),
    alamat: str(s.alamat, fallback.alamat, 260),
    kontak: str(s.kontak, fallback.kontak, 200),
    kota: str(s.kota, fallback.kota, 80),
    kepalaSekolah: str(s.kepalaSekolah, fallback.kepalaSekolah, 140),
    nipKepalaSekolah: str(s.nipKepalaSekolah, fallback.nipKepalaSekolah, 60),
    tahunAjaran: str(s.tahunAjaran, fallback.tahunAjaran, 40),
    semesterDefault:
      s.semesterDefault === 'Genap (2)' ? 'Genap (2)' : 'Ganjil (1)',
    tanggalPenetapan: str(s.tanggalPenetapan, fallback.tanggalPenetapan, 80),
    logoPreset,
    customLogoDataUrl:
      typeof s.customLogoDataUrl === 'string' && isSafeAssetUrl(s.customLogoDataUrl)
        ? s.customLogoDataUrl
        : fallback.customLogoDataUrl,
    logoDinasUrl:
      s.logoDinasUrl === undefined
        ? undefined
        : typeof s.logoDinasUrl === 'string' && isSafeAssetUrl(s.logoDinasUrl)
          ? s.logoDinasUrl
          : fallback.logoDinasUrl,
    logoTutWuriUrl:
      s.logoTutWuriUrl === undefined
        ? undefined
        : typeof s.logoTutWuriUrl === 'string' && isSafeAssetUrl(s.logoTutWuriUrl)
          ? s.logoTutWuriUrl
          : fallback.logoTutWuriUrl,
    logoSekolahUrl:
      s.logoSekolahUrl === undefined
        ? undefined
        : typeof s.logoSekolahUrl === 'string' && isSafeAssetUrl(s.logoSekolahUrl)
          ? s.logoSekolahUrl
          : fallback.logoSekolahUrl,
    googleDriveFolderUrl:
      typeof s.googleDriveFolderUrl === 'string' &&
      (!s.googleDriveFolderUrl.trim() || /^https?:\/\//i.test(s.googleDriveFolderUrl.trim()))
        ? s.googleDriveFolderUrl.trim().slice(0, 500) || undefined
        : fallback.googleDriveFolderUrl,
  };
}

export function sanitizeSchedules(raw: unknown): TeacherScheduleSlot[] {
  if (!Array.isArray(raw)) return [];
  const validDays = new Set(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']);
  const out: TeacherScheduleSlot[] = [];
  for (const item of raw.slice(0, 24)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<TeacherScheduleSlot>;
    const day = validDays.has(String(rec.day))
      ? (rec.day as TeacherScheduleSlot['day'])
      : 'Senin';
    const startTime =
      typeof rec.startTime === 'string' && /^\d{2}:\d{2}$/.test(rec.startTime)
        ? rec.startTime
        : '07:30';
    const endTime =
      typeof rec.endTime === 'string' && /^\d{2}:\d{2}$/.test(rec.endTime)
        ? rec.endTime
        : '09:00';
    const activity =
      typeof rec.activity === 'string' ? rec.activity.trim().slice(0, 120) : '';
    if (!activity) continue;
    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 60) : `sch-${out.length + 1}`,
      day,
      startTime,
      endTime,
      activity,
      buildingId:
        typeof rec.buildingId === 'string' && rec.buildingId.trim()
          ? rec.buildingId.trim().slice(0, 80)
          : undefined,
    });
  }
  return out;
}

export function readSchoolState(): { configured: boolean; state: PersistedSchoolState } {
  const defaults = getDefaultSchoolState();
  try {
    if (!fs.existsSync(SCHOOL_STORE_PATH)) {
      return { configured: false, state: defaults };
    }
    const raw = fs.readFileSync(SCHOOL_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedSchoolState>;

    const schools =
      Array.isArray(parsed.schools) && parsed.schools.length > 0
        ? parsed.schools
        : defaults.schools;

    const schoolIdentities: Record<string, SchoolIdentity> = {};
    if (parsed.schoolIdentities && typeof parsed.schoolIdentities === 'object') {
      for (const [k, v] of Object.entries(parsed.schoolIdentities)) {
        schoolIdentities[k] = sanitizeSchoolIdentity(v, DEFAULT_SCHOOL_IDENTITY);
      }
    }
    for (const s of schools) {
      if (!schoolIdentities[s.id]) {
        schoolIdentities[s.id] = {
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

    const activeSchoolId =
      typeof parsed.activeSchoolId === 'string' &&
      schools.some((s) => s.id === parsed.activeSchoolId)
        ? parsed.activeSchoolId
        : schools[0].id;

    return {
      configured: true,
      state: {
        schools,
        schoolIdentities,
        activeSchoolId,
        campusItems: Array.isArray(parsed.campusItems) ? parsed.campusItems : defaults.campusItems,
        teachers: Array.isArray(parsed.teachers) ? parsed.teachers : defaults.teachers,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : defaults.tasks,
        weeklyRoster: Array.isArray(parsed.weeklyRoster)
          ? parsed.weeklyRoster
          : defaults.weeklyRoster,
        examQuestions: Array.isArray(parsed.examQuestions) ? parsed.examQuestions : [],
        examPackages: Array.isArray(parsed.examPackages) ? parsed.examPackages : [],
        aiModelMode:
          parsed.aiModelMode === 'gemini-4-hydrogen' ||
          parsed.aiModelMode === 'gemini-3.5-flash-lite'
            ? parsed.aiModelMode
            : 'auto',
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      },
    };
  } catch {
    return { configured: false, state: defaults };
  }
}

export function writeSchoolState(nextState: PersistedSchoolState): PersistedSchoolState {
  ensureDataDir();
  const stamped: PersistedSchoolState = {
    ...nextState,
    updatedAt: new Date().toISOString(),
  };
  const tmpPath = path.resolve(DATA_DIR, `school-state.${process.pid}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(stamped, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  fs.renameSync(tmpPath, SCHOOL_STORE_PATH);
  return stamped;
}
