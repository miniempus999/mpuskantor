import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  BellOff,
  BookOpen,
  BookOpenCheck,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FastForward,
  FileText,
  FolderOpen,
  IdCard,
  Layers,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Moon,
  Move,
  Pause,
  Play,
  Plus,
  RotateCw,
  ShieldCheck,
  Shirt,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Sunset,
  Tag,
  Trash2,
  Trees,
  UserCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_CAMPUS_ITEMS,
  DEFAULT_SCHOOL_IDENTITY,
  DEFAULT_SCHOOL_INSTANCES,
  DEFAULT_TEACHERS,
  INITIAL_LOGS,
  INITIAL_TASKS,
} from './data/defaultSchool';
import { DEFAULT_WEEKLY_ROSTER, SCHOOL_DAYS } from './data/defaultRoster';
import { createOfflineTemplateTask } from './data/curriculumTemplates';
import {
  ActivityLogEntry,
  AuthSessionUser,
  CameraMode,
  CampusCatalogEntry,
  CampusItem,
  DOC_COMPONENTS,
  DocComponentId,
  ExamPackage,
  ExamQuestionItem,
  SchoolDay,
  SchoolIdentity,
  SchoolInstance,
  TeacherProfile,
  TeacherTask,
  TimeOfDayMode,
  WeeklyRosterEntry,
} from './types/school';
import {
  SchoolOffice3D,
  SchoolOffice3DHandle,
  SimulationCommand,
  TourStateInfo,
} from './components/SchoolOffice3D';
import { SchoolIdentityModal } from './components/SchoolIdentityModal';
import { FloorPlanEditorModal } from './components/FloorPlanEditorModal';
import { CampusPaletteModal } from './components/CampusPaletteModal';
import { NewTaskPayload, TaskBuilderModal } from './components/TaskBuilderModal';
import { DocumentViewerModal } from './components/DocumentViewerModal';
import { TaskArchiveModal } from './components/TaskArchiveModal';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { SchoolAdminModal, CloudSyncAccountView } from './components/SchoolAdminModal';
import { UniformSettingsModal } from './components/UniformSettingsModal';
import {
  AccountLoginModal,
  ActiveSession,
  AuthServerStatus,
} from './components/AccountLoginModal';
import { TeacherReviewModal } from './components/TeacherReviewModal';
import { DuplicateTaskModal } from './components/DuplicateTaskModal';
import { RosterBellModal } from './components/RosterBellModal';
import { QuestionBankModal } from './components/QuestionBankModal';
import { ComplianceDashboardModal } from './components/ComplianceDashboardModal';
import { EmployeeFilesModal } from './components/EmployeeFilesModal';
import { DistrictMapModal } from './components/DistrictMapModal';
import {
  deleteCloudTaskDoc,
  isQuotaExceededError,
  loadFullCloudBundle,
  saveCloudSchoolDoc,
  saveCloudTaskDoc,
  saveCloudWorkspaceDoc,
  saveFullCloudBundle,
  signInCloudGoogle,
  signOutCloudGoogle,
} from './services/cloudSync';
import { exportSchoolBackupJson, parseSchoolBackupFile } from './utils/backupJson';
import {
  BELL_LABELS,
  playSchoolBell,
  SchoolBellKind,
  unlockSchoolBellAudio,
} from './utils/schoolBell';
import { extractQuestionsFromTasks } from './utils/questionExtractor';

const STORAGE_KEYS = {
  school: 'sekolah_ai_identity_v1',
  schoolIdentities: 'sekolah_ai_identities_v1',
  schools: 'sekolah_ai_schools_v1',
  activeSchoolId: 'sekolah_ai_active_school_v1',
  campus: 'sekolah_ai_campus_v5',
  campusBySchool: 'sekolah_ai_campus_by_school_v1',
  teachers: 'sekolah_ai_teachers_v6',
  tasks: 'sekolah_ai_tasks_v1',
  weeklyRoster: 'sekolah_ai_roster_v1',
  activeDay: 'sekolah_ai_active_day_v1',
  bellEnabled: 'sekolah_ai_bell_v1',
  examQuestions: 'sekolah_ai_qbank_v1',
  examPackages: 'sekolah_ai_exampkg_v1',
};

function getDefaultSchoolDay(): SchoolDay {
  const dow = new Date().getDay();
  if (dow >= 1 && dow <= 6) {
    return SCHOOL_DAYS[dow - 1];
  }
  return 'Senin';
}

const GUEST_SESSION: ActiveSession = {
  authenticated: true,
  role: 'superadmin',
  schoolId: DEFAULT_SCHOOL_INSTANCES[0].id,
  displayName: 'Pengelola Sekolah',
  roleLabel: 'Mode Tanpa Login',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getPeriodMeta(hour: number): {
  label: 'Pagi' | 'Siang' | 'Sore' | 'Malam';
  isNight: boolean;
} {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 11) return { label: 'Pagi', isNight: false };
  if (h >= 11 && h < 15.5) return { label: 'Siang', isNight: false };
  if (h >= 15.5 && h < 18.5) return { label: 'Sore', isNight: false };
  return { label: 'Malam', isNight: true };
}

function formatClockHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function parseHourString(hhmm: string | undefined, fallback: number): number {
  if (!hhmm) return fallback;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  return h + m / 60;
}

function isWithinSchoolHours(hour: number, workStart?: string, workEnd?: string): boolean {
  const h = ((hour % 24) + 24) % 24;
  const start = parseHourString(workStart, 6.5);
  const end = parseHourString(workEnd, 16.0);
  if (start <= end) {
    return h >= start && h < end;
  }
  return h >= start || h < end;
}

export default function App() {
  const [schools, setSchools] = useState<SchoolInstance[]>(() =>
    loadJson(STORAGE_KEYS.schools, DEFAULT_SCHOOL_INSTANCES),
  );
  const [activeSchoolId, setActiveSchoolId] = useState<string>(() =>
    loadJson(STORAGE_KEYS.activeSchoolId, DEFAULT_SCHOOL_INSTANCES[0].id),
  );
  const [schoolIdentities, setSchoolIdentities] = useState<Record<string, SchoolIdentity>>(() => {
    const legacy = loadJson(STORAGE_KEYS.school, DEFAULT_SCHOOL_IDENTITY);
    const savedMap = loadJson<Record<string, SchoolIdentity>>(STORAGE_KEYS.schoolIdentities, {});
    const defaultId = DEFAULT_SCHOOL_INSTANCES[0].id;
    return {
      [defaultId]: legacy,
      ...savedMap,
    };
  });
  const [school, setSchool] = useState<SchoolIdentity>(() => {
    const legacy = loadJson(STORAGE_KEYS.school, DEFAULT_SCHOOL_IDENTITY);
    const savedMap = loadJson<Record<string, SchoolIdentity>>(STORAGE_KEYS.schoolIdentities, {});
    const actId = loadJson(STORAGE_KEYS.activeSchoolId, DEFAULT_SCHOOL_INSTANCES[0].id);
    return savedMap[actId] || legacy;
  });
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [session, setSession] = useState<ActiveSession>(GUEST_SESSION);
  const [authStatus, setAuthStatus] = useState<AuthServerStatus>({
    loaded: false,
    superadminConfigured: true,
    superadminViaEnv: false,
  });
  const [loginPromptNotice, setLoginPromptNotice] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [campusItems, setCampusItems] = useState<CampusItem[]>(() => {
    const actId = loadJson(STORAGE_KEYS.activeSchoolId, DEFAULT_SCHOOL_INSTANCES[0].id);
    const savedMap = loadJson<Record<string, CampusItem[]>>(STORAGE_KEYS.campusBySchool, {});
    const rawForActive = Array.isArray(savedMap[actId]) && savedMap[actId].length > 0
      ? savedMap[actId]
      : loadJson(STORAGE_KEYS.campus, DEFAULT_CAMPUS_ITEMS);
    const migrated = rawForActive.map((item) => {
      if (item.id === 'b-gerbang' && item.width <= 7.2) {
        return { ...item, width: 9.4, depth: Math.max(item.depth, 2.4) };
      }
      if (item.id === 'b-papan-nama' && item.width <= 4.0) {
        return {
          ...item,
          x: item.x === 6.4 ? 8.2 : item.x,
          width: 5.4,
          depth: Math.max(item.depth, 1.0),
        };
      }
      if (item.id === 'b-parkir-sepeda' && item.x === -7.5) {
        return { ...item, x: -8.8, width: 6.2 };
      }
      return item;
    });
    for (const extraKind of ['ruang_tu', 'lab', 'pos_satpam'] as const) {
      if (!migrated.some((c) => c.kind === extraKind)) {
        const def = DEFAULT_CAMPUS_ITEMS.find((d) => d.kind === extraKind);
        if (def) migrated.push(def);
      }
    }
    // One-time showcase seed for water & garden decorations when migrating legacy layouts
    if (!savedMap[actId]) {
      for (const decorId of ['b-air-mancur', 'b-gorong-1', 'b-gazebo-1', 'b-pergola-1'] as const) {
        const def = DEFAULT_CAMPUS_ITEMS.find((d) => d.id === decorId);
        if (def && !migrated.some((c) => c.id === decorId || c.kind === def.kind)) {
          migrated.push(def);
        }
      }
    }
    return migrated;
  });
  const [campusBySchool, setCampusBySchool] = useState<Record<string, CampusItem[]>>(() => {
    const savedMap = loadJson<Record<string, CampusItem[]>>(STORAGE_KEYS.campusBySchool, {});
    return savedMap && typeof savedMap === 'object' ? savedMap : {};
  });
  const [visitingSchoolId, setVisitingSchoolId] = useState<string | null>(null);
  const [teachers, setTeachers] = useState<TeacherProfile[]>(() => {
    const loaded = loadJson<Array<TeacherProfile & { passwordHash?: unknown }>>(
      STORAGE_KEYS.teachers,
      DEFAULT_TEACHERS,
    );
    const cleaned = loaded.map(({ passwordHash: _removed, ...rest }) => rest);
    const hasPenjaga = cleaned.some(
      (t) =>
        t.uniformStyle === 'penjaga' ||
        /penjaga|kebersihan|tukang\s*kebun|pesuruh|caraka/i.test(t.role || ''),
    );
    if (!hasPenjaga) {
      const defPenjaga = DEFAULT_TEACHERS.find((t) => t.id === 'penjaga-1');
      if (defPenjaga) cleaned.push(defPenjaga);
    }
    return cleaned;
  });
  const [tasks, setTasks] = useState<TeacherTask[]>(() =>
    loadJson(STORAGE_KEYS.tasks, INITIAL_TASKS),
  );
  const [weeklyRoster, setWeeklyRoster] = useState<WeeklyRosterEntry[]>(() =>
    loadJson(STORAGE_KEYS.weeklyRoster, DEFAULT_WEEKLY_ROSTER),
  );
  const [activeDay, setActiveDay] = useState<SchoolDay>(() =>
    loadJson(STORAGE_KEYS.activeDay, getDefaultSchoolDay()),
  );
  const [bellEnabled, setBellEnabled] = useState<boolean>(() =>
    loadJson(STORAGE_KEYS.bellEnabled, true),
  );
  const [bellNotice, setBellNotice] = useState<{
    time: string;
    label: string;
    kind: SchoolBellKind;
  } | null>(null);
  const [examQuestions, setExamQuestions] = useState<ExamQuestionItem[]>(() => {
    const saved = loadJson<ExamQuestionItem[]>(STORAGE_KEYS.examQuestions, []);
    if (saved.length > 0) return saved;
    const savedTasks = loadJson<TeacherTask[]>(STORAGE_KEYS.tasks, INITIAL_TASKS);
    return extractQuestionsFromTasks(savedTasks, []);
  });
  const [examPackages, setExamPackages] = useState<ExamPackage[]>(() =>
    loadJson(STORAGE_KEYS.examPackages, []),
  );
  const [logs, setLogs] = useState<ActivityLogEntry[]>(INITIAL_LOGS);
  const serverConfiguredRef = useRef(false);
  const serverHydratedRef = useRef(false);
  const authTokenRef = useRef<string | null>(null);
  authTokenRef.current = authToken;

  const [cloudUser, setCloudUser] = useState<CloudSyncAccountView | null>(null);
  const cloudUserRef = useRef<CloudSyncAccountView | null>(null);
  cloudUserRef.current = cloudUser;
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudQuotaUrl, setCloudQuotaUrl] = useState<string | undefined>(undefined);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);

  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null);
  const [selectedCampusItemId, setSelectedCampusItemId] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState(false);
  const [autoCutaway, setAutoCutaway] = useState(false);
  const [manualRoofOverride, setManualRoofOverride] = useState<'auto' | 'transparent' | 'solid'>('auto');
  const [hideLabels, setHideLabels] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('free');
  const [paused, setPaused] = useState(false);
  const [simCommand, setSimCommand] = useState<SimulationCommand>('routine');
  const [dockCollapsed, setDockCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );
  const [showLogDrawer, setShowLogDrawer] = useState(false);

  // Automatic Clock & Day/Night Atmosphere
  const [timeMode, setTimeMode] = useState<TimeOfDayMode>('realtime');
  const [clockHour, setClockHour] = useState<number>(() => {
    const now = new Date();
    return now.getHours() + now.getMinutes() / 60;
  });
  const [showTimePopover, setShowTimePopover] = useState(false);

  // Modals & Interactive Tours
  const [showKopModal, setShowKopModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showUniformModal, setShowUniformModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const [showDenahModal, setShowDenahModal] = useState(false);
  const [showPaletteModal, setShowPaletteModal] = useState(false);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewTeacherId, setReviewTeacherId] = useState<string | null>(null);
  const [taskBuilderOpen, setTaskBuilderOpen] = useState(false);
  const [taskBuilderTeacherId, setTaskBuilderTeacherId] = useState<string | null>(null);
  const [viewerTaskId, setViewerTaskId] = useState<string | null>(null);
  const [duplicateSourceTask, setDuplicateSourceTask] = useState<TeacherTask | null>(null);
  const [showRosterModal, setShowRosterModal] = useState(false);
  const [showQuestionBankModal, setShowQuestionBankModal] = useState(false);
  const [showComplianceModal, setShowComplianceModal] = useState(false);
  const [showEmployeeFilesModal, setShowEmployeeFilesModal] = useState(false);
  const [showDistrictMapModal, setShowDistrictMapModal] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [tourState, setTourState] = useState<TourStateInfo>({
    active: false,
    label: '',
    index: 0,
    total: 0,
  });

  const officeRef = useRef<SchoolOffice3DHandle | null>(null);

  // Update clock automatically based on selected mode
  useEffect(() => {
    const presetMap: Record<Exclude<TimeOfDayMode, 'realtime' | 'cycle'>, number> = {
      pagi: 7.4,
      siang: 12.0,
      sore: 17.35,
      malam: 20.6,
    };

    if (timeMode !== 'realtime' && timeMode !== 'cycle') {
      setClockHour(presetMap[timeMode]);
      return;
    }

    if (timeMode === 'realtime') {
      const syncRealTime = () => {
        const d = new Date();
        const nextHour = d.getHours() + d.getMinutes() / 60;
        setClockHour((prev) => (Math.abs(prev - nextHour) < 0.004 ? prev : nextHour));
      };
      syncRealTime();
      const id = window.setInterval(syncRealTime, 15000);
      return () => window.clearInterval(id);
    }

    // 'cycle' mode: smooth automatic progression through Pagi -> Siang -> Sore -> Malam
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setClockHour((h) => (h + dt * 0.45) % 24);
    }, 100);
    return () => window.clearInterval(id);
  }, [timeMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.school, JSON.stringify(school));
    } catch {
      // ignore quota errors
    }
  }, [school]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.campus, JSON.stringify(campusItems));
      setCampusBySchool((prev) => {
        if (prev[activeSchoolId] === campusItems) return prev;
        const next = { ...prev, [activeSchoolId]: campusItems };
        try {
          localStorage.setItem(STORAGE_KEYS.campusBySchool, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    } catch {
      // ignore
    }
  }, [campusItems, activeSchoolId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.teachers, JSON.stringify(teachers));
    } catch {
      // ignore
    }
  }, [teachers]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
    } catch {
      // ignore
    }
  }, [tasks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.schools, JSON.stringify(schools));
    } catch {
      // ignore
    }
  }, [schools]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.schoolIdentities, JSON.stringify(schoolIdentities));
    } catch {
      // ignore
    }
  }, [schoolIdentities]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activeSchoolId, JSON.stringify(activeSchoolId));
    } catch {
      // ignore
    }
  }, [activeSchoolId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.weeklyRoster, JSON.stringify(weeklyRoster));
    } catch {
      // ignore
    }
  }, [weeklyRoster]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activeDay, JSON.stringify(activeDay));
    } catch {
      // ignore
    }
  }, [activeDay]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.bellEnabled, JSON.stringify(bellEnabled));
    } catch {
      // ignore
    }
  }, [bellEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.examQuestions, JSON.stringify(examQuestions));
    } catch {
      // ignore
    }
  }, [examQuestions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.examPackages, JSON.stringify(examPackages));
    } catch {
      // ignore
    }
  }, [examPackages]);

  const applyServerState = (srv: {
    schools: SchoolInstance[];
    schoolIdentities: Record<string, SchoolIdentity>;
    activeSchoolId: string;
    campusItems: CampusItem[];
    teachers: TeacherProfile[];
    tasks: TeacherTask[];
    weeklyRoster?: WeeklyRosterEntry[];
    examQuestions?: ExamQuestionItem[];
    examPackages?: ExamPackage[];
  }) => {
    setSchools(srv.schools);
    setSchoolIdentities(srv.schoolIdentities);
    const nextActiveId = srv.schools.some((s) => s.id === srv.activeSchoolId)
      ? srv.activeSchoolId
      : srv.schools[0]?.id || 'school-1';
    setActiveSchoolId(nextActiveId);
    if (srv.schoolIdentities[nextActiveId]) {
      setSchool(srv.schoolIdentities[nextActiveId]);
    }
    setCampusItems(srv.campusItems);
    setCampusBySchool((prev) => ({ ...prev, [nextActiveId]: srv.campusItems }));
    const nextTeachers = [...srv.teachers];
    if (
      nextTeachers.length > 0 &&
      !nextTeachers.some(
        (t) =>
          t.uniformStyle === 'penjaga' ||
          /penjaga|kebersihan|tukang\s*kebun|pesuruh|caraka/i.test(t.role || ''),
      )
    ) {
      const defPenjaga = DEFAULT_TEACHERS.find((t) => t.id === 'penjaga-1');
      if (defPenjaga) nextTeachers.push(defPenjaga);
    }
    setTeachers(nextTeachers);
    setTasks(srv.tasks);
    if (Array.isArray(srv.weeklyRoster) && srv.weeklyRoster.length > 0) {
      setWeeklyRoster(srv.weeklyRoster);
    }
    if (Array.isArray(srv.examQuestions)) {
      setExamQuestions(
        srv.examQuestions.length > 0
          ? srv.examQuestions
          : extractQuestionsFromTasks(srv.tasks, []),
      );
    }
    if (Array.isArray(srv.examPackages)) {
      setExamPackages(srv.examPackages);
    }
    serverConfiguredRef.current = true;
  };

  const syncServerJson = async (
    url: string,
    method: 'PUT' | 'PATCH' | 'DELETE',
    body?: unknown,
    tokenOverride?: string | null,
  ) => {
    const token = tokenOverride ?? authTokenRef.current;
    if (!token) return;
    try {
      const res = await fetch(url, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          Authorization: `Bearer ${token}`,
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        if (err.error) {
          setSyncNotice(err.error);
        }
        return;
      }
      setSyncNotice(null);
      serverConfiguredRef.current = true;
    } catch {
      // keep local state if temporarily offline
    }
  };

  const handleCloudError = (err: unknown) => {
    const quota = isQuotaExceededError(err);
    if (quota.isQuota) {
      setCloudQuotaUrl(quota.upgradeUrl);
      setCloudError(
        'Kuota harian gratis database Cloud Firestore hari ini sudah tercapai (reset otomatis keesokan hari waktu Pasifik). Gunakan Cadangan File (.json) atau tingkatkan kuota Firestore.',
      );
      return;
    }
    setCloudQuotaUrl(undefined);
    const rawMsg = err instanceof Error ? err.message : String(err || '');
    setCloudError(
      rawMsg.includes('Missing or insufficient permissions')
        ? 'Akses penyimpanan Cloud ditolak aturan keamanan. Pastikan akun Google terverifikasi.'
        : 'Gagal menyinkronkan data ke Cloud Firestore.',
    );
  };

  const markCloudSyncedNow = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    setLastCloudSyncAt(`${hh}:${mm}`);
    setCloudError(null);
    setCloudQuotaUrl(undefined);
  };

  const cloudWorkspaceTimerRef = useRef<number | null>(null);
  const scheduleCloudWorkspaceSync = (
    nextActiveId: string,
    nextCampus: CampusItem[],
    nextTeachers: TeacherProfile[],
  ) => {
    const uid = cloudUserRef.current?.uid;
    if (!uid) return;
    if (cloudWorkspaceTimerRef.current) window.clearTimeout(cloudWorkspaceTimerRef.current);
    cloudWorkspaceTimerRef.current = window.setTimeout(() => {
      void saveCloudWorkspaceDoc(uid, nextActiveId, nextCampus, nextTeachers)
        .then(markCloudSyncedNow)
        .catch(handleCloudError);
    }, 1500);
  };

  const cloudSchoolTimerRef = useRef<number | null>(null);
  const scheduleCloudSchoolSync = (s: SchoolInstance, idn: SchoolIdentity) => {
    const uid = cloudUserRef.current?.uid;
    if (!uid) return;
    if (cloudSchoolTimerRef.current) window.clearTimeout(cloudSchoolTimerRef.current);
    cloudSchoolTimerRef.current = window.setTimeout(() => {
      void saveCloudSchoolDoc(uid, s, idn)
        .then(markCloudSyncedNow)
        .catch(handleCloudError);
    }, 1500);
  };

  const campusSaveTimerRef = useRef<number | null>(null);
  const scheduleCampusSync = (nextItems: CampusItem[]) => {
    if (authTokenRef.current) {
      if (campusSaveTimerRef.current) window.clearTimeout(campusSaveTimerRef.current);
      campusSaveTimerRef.current = window.setTimeout(() => {
        void syncServerJson('/api/school-state/campus', 'PUT', { campusItems: nextItems });
      }, 450);
    }
    scheduleCloudWorkspaceSync(activeSchoolId, nextItems, teachers);
  };

  const teachersSaveTimerRef = useRef<number | null>(null);
  const scheduleTeachersSync = (nextTeachers: TeacherProfile[]) => {
    if (authTokenRef.current) {
      if (teachersSaveTimerRef.current) window.clearTimeout(teachersSaveTimerRef.current);
      teachersSaveTimerRef.current = window.setTimeout(() => {
        void syncServerJson('/api/school-state/teachers', 'PUT', { teachers: nextTeachers });
      }, 400);
    }
    scheduleCloudWorkspaceSync(activeSchoolId, campusItems, nextTeachers);
  };

  const rosterSaveTimerRef = useRef<number | null>(null);
  const scheduleRosterSync = (nextRoster: WeeklyRosterEntry[]) => {
    if (!authTokenRef.current) return;
    if (rosterSaveTimerRef.current) window.clearTimeout(rosterSaveTimerRef.current);
    rosterSaveTimerRef.current = window.setTimeout(() => {
      void syncServerJson('/api/school-state/roster', 'PUT', { weeklyRoster: nextRoster });
    }, 450);
  };

  const qbankSaveTimerRef = useRef<number | null>(null);
  const scheduleQuestionBankSync = (
    nextQuestions: ExamQuestionItem[],
    nextPackages: ExamPackage[],
  ) => {
    if (!authTokenRef.current) return;
    if (qbankSaveTimerRef.current) window.clearTimeout(qbankSaveTimerRef.current);
    qbankSaveTimerRef.current = window.setTimeout(() => {
      void syncServerJson('/api/school-state/question-bank', 'PUT', {
        examQuestions: nextQuestions,
        examPackages: nextPackages,
      });
    }, 450);
  };

  const syncTaskToServer = (taskObj: TeacherTask) => {
    if (authTokenRef.current) {
      void syncServerJson(`/api/school-state/tasks/${encodeURIComponent(taskObj.id)}`, 'PUT', {
        task: taskObj,
      });
    }
    const uid = cloudUserRef.current?.uid;
    if (uid) {
      void saveCloudTaskDoc(uid, taskObj)
        .then(markCloudSyncedNow)
        .catch(handleCloudError);
    }
  };

  const refreshAuthStatus = async () => {
    try {
      const res = await fetch('/api/auth/status');
      if (!res.ok) return;
      const data = (await res.json()) as {
        superadminConfigured?: boolean;
        superadminViaEnv?: boolean;
      };
      setAuthStatus({
        loaded: true,
        superadminConfigured: Boolean(data.superadminConfigured),
        superadminViaEnv: Boolean(data.superadminViaEnv),
      });
    } catch {
      setAuthStatus((prev) => ({ ...prev, loaded: true }));
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setSession(GUEST_SESSION);
    setLayoutMode(false);
    setShowAdminModal(false);
    setShowKopModal(false);
    setShowDenahModal(false);
    setShowUniformModal(false);
    setShowPaletteModal(false);
    setTaskBuilderOpen(false);
    setShowAccountMenu(false);
    appendLog(undefined, 'Keluar dari akun.');
  };

  useEffect(() => {
    if (!showAccountMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setShowAccountMenu(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAccountMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showAccountMenu]);

  useEffect(() => {
    if (!showMoreMenu) return;
    const handleOutside = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el?.closest('[data-more-menu]')) {
        setShowMoreMenu(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMoreMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showMoreMenu]);

  useEffect(() => {
    try {
      localStorage.removeItem('sekolah_ai_session_v1');
    } catch {
      // ignore
    }
    void refreshAuthStatus();
    void (async () => {
      try {
        const res = await fetch('/api/school-state');
        if (!res.ok) return;
        const data = (await res.json()) as {
          configured?: boolean;
          state?: {
            schools: SchoolInstance[];
            schoolIdentities: Record<string, SchoolIdentity>;
            activeSchoolId: string;
            campusItems: CampusItem[];
            teachers: TeacherProfile[];
            tasks: TeacherTask[];
            weeklyRoster?: WeeklyRosterEntry[];
            examQuestions?: ExamQuestionItem[];
            examPackages?: ExamPackage[];
          };
        };
        if (data.configured && data.state) {
          applyServerState(data.state);
        }
      } catch {
        // fallback to localStorage state
      } finally {
        serverHydratedRef.current = true;
      }
    })();

    const unsubscribeCloudAuth = onAuthStateChanged(auth, (fbUser) => {
      if (!fbUser || !fbUser.emailVerified) {
        setCloudUser(null);
        return;
      }
      setCloudUser({
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
      });
      void (async () => {
        if (serverConfiguredRef.current) return;
        try {
          const cloudBundle = await loadFullCloudBundle(fbUser.uid);
          if (cloudBundle && cloudBundle.schools.length > 0 && !serverConfiguredRef.current) {
            applyServerState({
              schools: cloudBundle.schools,
              schoolIdentities: cloudBundle.schoolIdentities,
              activeSchoolId: cloudBundle.activeSchoolId,
              campusItems:
                cloudBundle.campusItems.length > 0 ? cloudBundle.campusItems : DEFAULT_CAMPUS_ITEMS,
              teachers:
                cloudBundle.teachers.length > 0 ? cloudBundle.teachers : DEFAULT_TEACHERS,
              tasks: cloudBundle.tasks.length > 0 ? cloudBundle.tasks : INITIAL_TASKS,
            });
            markCloudSyncedNow();
            setCloudNotice('Data dipulihkan otomatis dari Cloud Firestore.');
          }
        } catch (err) {
          handleCloudError(err);
        }
      })();
    });

    return () => unsubscribeCloudAuth();
  }, []);

  useEffect(() => {
    const handleGmpQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleGmpQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleGmpQuota);
  }, []);

  const appendLog = (teacher: TeacherProfile | undefined, message: string) => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    setLogs((prev) => [
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: `${hh}:${mm}`,
        teacherName: teacher?.name || 'Sistem Sekolah',
        accentColor: teacher?.outfitColor || '#385747',
        message,
      },
      ...prev.slice(0, 29),
    ]);
  };

  // Run AI generation for a task via SSE and automatically focus camera + make roofs transparent
  const runTaskWithAI = async (taskToRun: TeacherTask) => {
    if (!authToken) {
      setLoginPromptNotice('Masuk akun Guru, Admin Sekolah, atau Superadmin terlebih dahulu untuk menjalankan AI Perangkat Ajar.');
      setShowLoginModal(true);
      return;
    }

    const teacher = teachers.find((t) => t.id === taskToRun.teacherId);
    setLayoutMode(false);
    setAutoCutaway(true);
    setManualRoofOverride('auto');
    if (teacher) {
      setSelectedTeacherId(teacher.id);
      officeRef.current?.focusBuilding(teacher.buildingId);
    } else {
      officeRef.current?.focusTeachersRoom();
    }

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskToRun.id
          ? {
              ...t,
              status: 'active',
              errorMessage: undefined,
              activeStepLabel: 'Menuju meja & menyiapkan materi...',
              updatedAt: new Date().toISOString(),
            }
          : t,
      ),
    );
    appendLog(teacher, `Mulai menyusun "${taskToRun.title}".`);

    try {
      const response = await fetch('/api/generate-perangkat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          schoolIdentity: syncedSchoolIdentity,
          teacher: {
            name: teacher?.name || 'Guru Pengampu',
            nip: teacher?.nip || '',
            pangkat: teacher?.pangkat,
            golongan: teacher?.golongan,
            employmentStatus: teacher?.employmentStatus,
            role: teacher?.role || 'Guru',
            subject: taskToRun.subject,
          },
          task: {
            title: taskToRun.title,
            subject: taskToRun.subject,
            phase: taskToRun.phase,
            gradeLevel: taskToRun.gradeLevel,
            semester: taskToRun.semester,
            topic: taskToRun.topic,
            alokasiWaktu: taskToRun.alokasiWaktu,
            modelPembelajaran: taskToRun.modelPembelajaran,
            selectedComponents: taskToRun.selectedComponents,
            extraInstructions: taskToRun.extraInstructions,
          },
        }),
      });

      if (!response.ok || !response.body) {
        const errPayload = await response.json().catch(() => ({}));
        if (response.status === 401) {
          setAuthToken(null);
          setSession(GUEST_SESSION);
          setLoginPromptNotice('Sesi login kedaluwarsa. Silakan masuk kembali.');
          setShowLoginModal(true);
        }
        throw new Error(
          errPayload.error || `Gagal menghubungi server AI (HTTP ${response.status}).`,
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const latestSections: Partial<Record<DocComponentId, string>> = {
        ...taskToRun.generatedSections,
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const line = frame
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!line) continue;
          const event = JSON.parse(line.slice(6)) as {
            type: string;
            label?: string;
            component?: DocComponentId;
            content?: string;
            error?: string;
          };

          if (event.type === 'progress' && event.label) {
            setTasks((prev) =>
              prev.map((t) =>
                t.id === taskToRun.id
                  ? { ...t, activeStepLabel: event.label }
                  : t,
              ),
            );
          } else if (event.type === 'section' && event.component && event.content) {
            const compId = event.component;
            const compContent = event.content;
            latestSections[compId] = compContent;
            const meta = DOC_COMPONENTS.find((c) => c.id === compId);
            setTasks((prev) =>
              prev.map((t) =>
                t.id === taskToRun.id
                  ? {
                      ...t,
                      generatedSections: {
                        ...t.generatedSections,
                        [compId]: compContent,
                      },
                      activeStepLabel: `Selesai ${meta?.shortLabel || compId}`,
                    }
                  : t,
              ),
            );
          } else if (event.type === 'error') {
            throw new Error(event.error || 'Terjadi kesalahan pada AI.');
          }
        }
      }

      const finishedTask: TeacherTask = {
        ...taskToRun,
        generatedSections: latestSections,
        status: 'review',
        activeStepLabel: undefined,
        updatedAt: new Date().toISOString(),
      };
      setTasks((prev) =>
        prev.map((t) => (t.id === taskToRun.id ? finishedTask : t)),
      );
      syncTaskToServer(finishedTask);
      appendLog(teacher, `Selesai menyusun "${taskToRun.title}" (siap direview).`);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal menyusun perangkat ajar.';
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskToRun.id
            ? {
                ...t,
                status: 'error',
                activeStepLabel: undefined,
                errorMessage: message,
                updatedAt: new Date().toISOString(),
              }
            : t,
        ),
      );
      appendLog(teacher, `Gagal menyusun "${taskToRun.title}": ${message}`);
    }
  };

  const handleCreateTask = (payload: NewTaskPayload) => {
    const assignedTeacherId =
      session.role === 'guru' && session.teacherId ? session.teacherId : payload.teacherId;
    const teacher = teachers.find((t) => t.id === assignedTeacherId);

    if (payload.useOfflineTemplate) {
      const offlineTask = createOfflineTemplateTask({
        teacherId: assignedTeacherId,
        title: payload.title,
        subject: payload.subject,
        phase: payload.phase,
        gradeLevel: payload.gradeLevel,
        semester: payload.semester,
        topic: payload.topic,
        alokasiWaktu: payload.alokasiWaktu,
        modelPembelajaran: payload.modelPembelajaran,
        selectedComponents: payload.selectedComponents,
        extraInstructions: payload.extraInstructions,
        school: syncedSchoolIdentity,
        teacher,
      });
      setTasks((prev) => [offlineTask, ...prev]);
      syncTaskToServer(offlineTask);
      const newQs = extractQuestionsFromTasks([offlineTask], examQuestions);
      if (newQs.length > 0) {
        const mergedQs = [...newQs, ...examQuestions];
        setExamQuestions(mergedQs);
        scheduleQuestionBankSync(mergedQs, examPackages);
      }
      appendLog(teacher, `Menyusun "${offlineTask.title}" dari Pustaka Template (0 kuota AI).`);
      setViewerTaskId(offlineTask.id);
      return;
    }

    const newTask: TeacherTask = {
      id: `task-${Date.now()}`,
      teacherId: assignedTeacherId,
      title: payload.title,
      subject: payload.subject,
      phase: payload.phase,
      gradeLevel: payload.gradeLevel,
      semester: payload.semester,
      topic: payload.topic,
      alokasiWaktu: payload.alokasiWaktu,
      modelPembelajaran: payload.modelPembelajaran,
      selectedComponents: payload.selectedComponents,
      extraInstructions: payload.extraInstructions,
      status: 'queued',
      generatedSections: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setTasks((prev) => [newTask, ...prev]);
    syncTaskToServer(newTask);

    if (payload.runNow) {
      void runTaskWithAI(newTask);
    } else {
      appendLog(teacher, `Menambahkan "${newTask.title}" ke antrean.`);
    }
  };

  const handleDuplicateTaskConfirm = (clonedTask: TeacherTask) => {
    const assignedTeacherId =
      session.role === 'guru' && session.teacherId ? session.teacherId : clonedTask.teacherId;
    const finalTask: TeacherTask = {
      ...clonedTask,
      teacherId: assignedTeacherId,
    };
    setTasks((prev) => [finalTask, ...prev]);
    syncTaskToServer(finalTask);
    const addedQs = extractQuestionsFromTasks([finalTask], examQuestions);
    if (addedQs.length > 0) {
      const mergedQs = [...addedQs, ...examQuestions];
      setExamQuestions(mergedQs);
      scheduleQuestionBankSync(mergedQs, examPackages);
    }
    const teacher = teachers.find((t) => t.id === assignedTeacherId);
    appendLog(teacher, `Menduplikasi "${finalTask.title}" tanpa kuota AI.`);
    setDuplicateSourceTask(null);
    setViewerTaskId(finalTask.id);
  };

  const handleStartExistingTask = (taskId: string) => {
    const found = tasks.find((t) => t.id === taskId);
    if (!found) return;
    if (!canManageTeacherTask(found.teacherId)) {
      setLoginPromptNotice('Anda hanya dapat menyusun atau menjalankan perangkat ajar milik akun Anda.');
      setShowLoginModal(true);
      return;
    }
    void runTaskWithAI(found);
  };

  const handleApproveDone = (taskId: string, note?: string) => {
    if (!isReviewer) {
      setLoginPromptNotice('Hanya Kepala Sekolah, Admin Sekolah, atau Superadmin yang dapat menyetujui dokumen.');
      setShowLoginModal(true);
      return;
    }
    const target = tasks.find((t) => t.id === taskId);
    const teacher = teachers.find((t) => t.id === target?.teacherId);
    const nowIso = new Date().toISOString();
    if (target) {
      const updatedTask: TeacherTask = {
        ...target,
        status: 'done',
        ...(note !== undefined ? { reviewNote: note } : {}),
        reviewedBy: session.displayName,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      };
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
      syncTaskToServer(updatedTask);
      appendLog(teacher, `Menyetujui perangkat ajar "${target.title}".`);
    }
  };

  const handleSaveReviewNote = (taskId: string, note: string) => {
    if (!isReviewer) return;
    const nowIso = new Date().toISOString();
    const target = tasks.find((t) => t.id === taskId);
    const teacher = teachers.find((t) => t.id === target?.teacherId);
    if (target) {
      const updatedTask: TeacherTask = {
        ...target,
        reviewNote: note,
        reviewedBy: session.displayName,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      };
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
      syncTaskToServer(updatedTask);
      appendLog(teacher, `Menyimpan catatan review untuk "${target.title}".`);
    }
  };

  const handleRequestRevision = (taskId: string, note: string) => {
    if (!isReviewer) {
      setLoginPromptNotice('Hanya Kepala Sekolah, Admin Sekolah, atau Superadmin yang dapat meminta revisi.');
      setShowLoginModal(true);
      return;
    }
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const teacher = teachers.find((t) => t.id === target.teacherId);
    const nowIso = new Date().toISOString();
    const updatedInstructions = note
      ? [target.extraInstructions.trim(), `Catatan Revisi Penilai: ${note}`]
          .filter(Boolean)
          .join('\n')
      : target.extraInstructions;

    const revisedTask: TeacherTask = {
      ...target,
      reviewNote: note,
      reviewedBy: session.displayName,
      reviewedAt: nowIso,
      extraInstructions: updatedInstructions,
      updatedAt: nowIso,
    };

    setTasks((prev) => prev.map((t) => (t.id === taskId ? revisedTask : t)));
    syncTaskToServer(revisedTask);
    appendLog(teacher, `Meminta revisi perangkat ajar "${target.title}".`);
    void runTaskWithAI(revisedTask);
  };

  const handleSaveTaskSection = (
    taskId: string,
    componentId: DocComponentId,
    content: string,
  ) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || !canManageTeacherTask(target.teacherId)) return;
    const teacher = teachers.find((t) => t.id === target.teacherId);
    const updatedTask: TeacherTask = {
      ...target,
      generatedSections: {
        ...target.generatedSections,
        [componentId]: content,
      },
      updatedAt: new Date().toISOString(),
    };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
    syncTaskToServer(updatedTask);
    appendLog(teacher, `Menyunting manual bagian ${componentId.toUpperCase()} pada "${target.title}".`);
  };

  const handleDeleteTask = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    if (!session.authenticated) {
      setLoginPromptNotice('Masuk akun Superadmin, Admin Sekolah, atau Guru terkait untuk menghapus arsip.');
      setShowLoginModal(true);
      return;
    }
    if (!canManageTeacherTask(target.teacherId)) {
      setSyncNotice('Anda hanya dapat menghapus arsip perangkat ajar milik akun Anda.');
      return;
    }
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (viewerTaskId === taskId) setViewerTaskId(null);
    void syncServerJson(`/api/school-state/tasks/${encodeURIComponent(taskId)}`, 'DELETE');
    if (cloudUserRef.current?.uid) {
      void deleteCloudTaskDoc(taskId, cloudUserRef.current.uid)
        .then(markCloudSyncedNow)
        .catch(handleCloudError);
    }
    appendLog(undefined, `Menghapus arsip "${target.title}".`);
  };

  const handleUpdateCampusItemsSynced = (nextItems: CampusItem[]) => {
    if (isReadOnlyVisit) return;
    setCampusItems(nextItems);
    setCampusBySchool((prev) => ({ ...prev, [activeSchoolId]: nextItems }));
    scheduleCampusSync(nextItems);
  };

  const handleUpdateTeachersSynced = (nextTeachers: TeacherProfile[]) => {
    setTeachers(nextTeachers);
    scheduleTeachersSync(nextTeachers);
  };

  const handleUpdateRosterSynced = (nextRoster: WeeklyRosterEntry[]) => {
    setWeeklyRoster(nextRoster);
    scheduleRosterSync(nextRoster);
  };

  const handleSyncTeachersFromRoster = (nextRoster: WeeklyRosterEntry[]) => {
    const nextTeachers = teachers.map((t) => {
      const ownEntries = nextRoster.filter((r) => r.teacherId === t.id && r.buildingId);
      if (ownEntries.length === 0) return t;
      const mapped = ownEntries.map((r) => ({
        id: `rs-${r.id}`,
        day: r.day,
        startTime: r.startTime,
        endTime: r.endTime,
        activity: `${r.subject} (${r.gradeLevel})`,
        buildingId: r.buildingId,
      }));
      return { ...t, schedules: mapped };
    });
    handleUpdateTeachersSynced(nextTeachers);
  };

  const handleRefreshQuestionsFromArchive = () => {
    const added = extractQuestionsFromTasks(tasks, examQuestions);
    if (added.length > 0) {
      const merged = [...added, ...examQuestions];
      setExamQuestions(merged);
      scheduleQuestionBankSync(merged, examPackages);
      appendLog(undefined, `Mengekstrak ${added.length} butir soal dari arsip perangkat ajar.`);
    }
    return added.length;
  };

  const handleAddQuestions = (items: ExamQuestionItem[]) => {
    if (items.length === 0) return;
    const merged = [...items, ...examQuestions];
    setExamQuestions(merged);
    scheduleQuestionBankSync(merged, examPackages);
    appendLog(undefined, `Menambahkan ${items.length} soal ke Bank Soal Sekolah.`);
  };

  const handleDeleteQuestion = (id: string) => {
    const nextQs = examQuestions.filter((q) => q.id !== id);
    const nextPkgs = examPackages.map((p) => ({
      ...p,
      questionIds: p.questionIds.filter((qId) => qId !== id),
    }));
    setExamQuestions(nextQs);
    setExamPackages(nextPkgs);
    scheduleQuestionBankSync(nextQs, nextPkgs);
  };

  const handleSaveExamPackage = (pkg: ExamPackage) => {
    const exists = examPackages.some((p) => p.id === pkg.id);
    const nextPkgs = exists
      ? examPackages.map((p) => (p.id === pkg.id ? pkg : p))
      : [pkg, ...examPackages];
    setExamPackages(nextPkgs);
    scheduleQuestionBankSync(examQuestions, nextPkgs);
    appendLog(undefined, `Menyimpan paket ujian "${pkg.title}" (${pkg.questionIds.length} soal).`);
  };

  const handleAddCampusItem = (entry: CampusCatalogEntry, customLabel?: string) => {
    if (!canEditActiveCampus) return;
    const countSame = campusItems.filter((c) => c.kind === entry.kind).length;
    const autoLabel =
      customLabel ||
      (entry.kind === 'kelas'
        ? `Kelas ${countSame + 1}`
        : countSame > 0 && entry.showLabel
          ? `${entry.label} ${countSame + 1}`
          : entry.label);

    const newItem: CampusItem = {
      id: `item-${Date.now()}`,
      kind: entry.kind,
      label: autoLabel,
      x: Math.round(((Math.random() - 0.5) * 12) * 2) / 2,
      z: Math.round((4 + Math.random() * 6) * 2) / 2,
      rotation: 0,
      width: entry.defaultWidth,
      depth: entry.defaultDepth,
      showLabel: entry.showLabel,
    };

    const nextItems = [...campusItems, newItem];
    handleUpdateCampusItemsSynced(nextItems);
    setLayoutMode(true);
    setSelectedTeacherId(null);
    setSelectedCampusItemId(newItem.id);
    appendLog(undefined, `Menambahkan "${autoLabel}" ke halaman sekolah.`);
  };

  const handleMoveCampusItem = (itemId: string, x: number, z: number) => {
    if (!canEditActiveCampus) return;
    setCampusItems((prev) => {
      const next = prev.map((item) => (item.id === itemId ? { ...item, x, z } : item));
      scheduleCampusSync(next);
      return next;
    });
  };

  const isAdminOrSuperadmin =
    session.authenticated && (session.role === 'superadmin' || session.role === 'admin');
  const homeSchoolId =
    session.authenticated && session.schoolId
      ? session.schoolId
      : schools[0]?.id || 'school-1';
  const isReadOnlyVisit = Boolean(
    visitingSchoolId &&
      visitingSchoolId === activeSchoolId &&
      activeSchoolId !== homeSchoolId,
  );
  const canEditActiveCampus = isAdminOrSuperadmin && !isReadOnlyVisit;
  const isReviewer =
    session.authenticated &&
    (session.role === 'superadmin' || session.role === 'admin' || session.role === 'kepsek');
  const canManageTeacherTask = (targetTeacherId: string) =>
    isReviewer ||
    (session.authenticated && session.role === 'guru' && session.teacherId === targetTeacherId);

  const openAdminPanel = () => {
    if (!isAdminOrSuperadmin) {
      setLoginPromptNotice(
        authStatus.loaded && !authStatus.superadminConfigured
          ? 'Aktifkan akun Superadmin terlebih dahulu untuk mengelola sekolah serta membuat akun Admin Sekolah & Guru.'
          : 'Masuk sebagai Superadmin atau Admin Sekolah untuk membuka pengelolaan sekolah dan akun.',
      );
      setShowLoginModal(true);
      return;
    }
    setShowAdminModal(true);
  };

  const openTaskModalWithFocus = (teacherId: string | null) => {
    const effectiveTeacherId =
      session.role === 'guru' ? (session.teacherId ?? teacherId) : teacherId;
    setTaskBuilderTeacherId(effectiveTeacherId);
    setTaskBuilderOpen(true);
    setAutoCutaway(true);
    const target = teachers.find((t) => t.id === effectiveTeacherId);
    if (target) {
      officeRef.current?.focusBuilding(target.buildingId);
    } else {
      officeRef.current?.focusTeachersRoom();
    }
  };

  const activeCount = tasks.filter((t) => t.status === 'active').length;
  const reviewCount = tasks.filter((t) => t.status === 'review').length;

  // Roof transparency: solid in campus overview unless user clicks Rutinitas / Kerja / RPP task / selects teacher / overrides manually
  const transparentRoofs =
    manualRoofOverride === 'transparent'
      ? true
      : manualRoofOverride === 'solid'
        ? false
        : autoCutaway || activeCount > 0 || Boolean(selectedTeacherId) || taskBuilderOpen;

  const activeSchool = useMemo(
    () => schools.find((s) => s.id === activeSchoolId) || schools[0],
    [schools, activeSchoolId],
  );
  const visibleTeachers = useMemo(
    () => teachers.filter((t) => !t.schoolId || t.schoolId === activeSchool.id),
    [teachers, activeSchool.id],
  );

  const syncSchoolsState = (
    nextSchools: SchoolInstance[],
    nextIdentities: Record<string, SchoolIdentity>,
    nextActiveId: string,
  ) => {
    if (authTokenRef.current) {
      void syncServerJson('/api/school-state/schools', 'PUT', {
        schools: nextSchools,
        schoolIdentities: nextIdentities,
        activeSchoolId: nextActiveId,
      });
    }
    if (cloudUserRef.current?.uid) {
      const targetSchool = nextSchools.find((s) => s.id === nextActiveId) || nextSchools[0];
      if (targetSchool) {
        scheduleCloudSchoolSync(
          targetSchool,
          nextIdentities[targetSchool.id] || school,
        );
      }
      scheduleCloudWorkspaceSync(nextActiveId, campusItems, teachers);
    }
  };

  const handleConnectCloud = async () => {
    setCloudBusy(true);
    setCloudNotice(null);
    setCloudError(null);
    setCloudQuotaUrl(undefined);
    try {
      const user = await signInCloudGoogle();
      setCloudUser({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      });
      const existingCloud = await loadFullCloudBundle(user.uid);
      if (existingCloud && existingCloud.schools.length > 0 && !serverConfiguredRef.current) {
        const nextBundle = {
          schools: existingCloud.schools,
          schoolIdentities: existingCloud.schoolIdentities,
          activeSchoolId: existingCloud.activeSchoolId,
          campusItems:
            existingCloud.campusItems.length > 0 ? existingCloud.campusItems : campusItems,
          teachers: existingCloud.teachers.length > 0 ? existingCloud.teachers : teachers,
          tasks: existingCloud.tasks.length > 0 ? existingCloud.tasks : tasks,
        };
        applyServerState(nextBundle);
        if (authTokenRef.current) {
          await fetch('/api/school-state/restore', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authTokenRef.current}`,
            },
            body: JSON.stringify(nextBundle),
          }).catch(() => undefined);
        }
        setCloudNotice('Terhubung! Data tersimpan di Cloud berhasil dimuat.');
      } else {
        await saveFullCloudBundle(user.uid, {
          schools,
          schoolIdentities,
          activeSchoolId,
          campusItems,
          teachers,
          tasks,
        });
        setCloudNotice('Terhubung! Data sekolah saat ini berhasil dicadangkan ke Cloud.');
      }
      markCloudSyncedNow();
    } catch (err) {
      handleCloudError(err);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleDisconnectCloud = async () => {
    setCloudBusy(true);
    try {
      await signOutCloudGoogle();
      setCloudUser(null);
      setCloudNotice('Sesi Google Cloud diputuskan.');
      setCloudError(null);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSyncNowToCloud = async () => {
    const uid = cloudUserRef.current?.uid;
    if (!uid) return;
    setCloudBusy(true);
    setCloudNotice(null);
    setCloudError(null);
    try {
      await saveFullCloudBundle(uid, {
        schools,
        schoolIdentities,
        activeSchoolId,
        campusItems,
        teachers,
        tasks,
      });
      markCloudSyncedNow();
      setCloudNotice('Seluruh data sekolah berhasil disimpan ke Cloud Firestore.');
    } catch (err) {
      handleCloudError(err);
    } finally {
      setCloudBusy(false);
    }
  };

  const handlePullFromCloud = async () => {
    const uid = cloudUserRef.current?.uid;
    if (!uid) return;
    setCloudBusy(true);
    setCloudNotice(null);
    setCloudError(null);
    try {
      const bundle = await loadFullCloudBundle(uid);
      if (!bundle || bundle.schools.length === 0) {
        setCloudNotice('Belum ada data tersimpan di akun Cloud ini.');
        return;
      }
      const nextBundle = {
        schools: bundle.schools,
        schoolIdentities: bundle.schoolIdentities,
        activeSchoolId: bundle.activeSchoolId,
        campusItems: bundle.campusItems.length > 0 ? bundle.campusItems : campusItems,
        teachers: bundle.teachers.length > 0 ? bundle.teachers : teachers,
        tasks: bundle.tasks.length > 0 ? bundle.tasks : tasks,
      };
      if (authTokenRef.current) {
        const res = await fetch('/api/school-state/restore', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authTokenRef.current}`,
          },
          body: JSON.stringify(nextBundle),
        });
        if (res.ok) {
          const payload = (await res.json()) as { state?: typeof nextBundle };
          if (payload.state) applyServerState(payload.state);
        } else {
          applyServerState(nextBundle);
        }
      } else {
        applyServerState(nextBundle);
      }
      markCloudSyncedNow();
      setCloudNotice('Data berhasil dimuat ulang dari Cloud Firestore.');
    } catch (err) {
      handleCloudError(err);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleExportBackup = () => {
    exportSchoolBackupJson({
      schools,
      schoolIdentities,
      activeSchoolId,
      campusItems,
      teachers,
      tasks,
      weeklyRoster,
      examQuestions,
      examPackages,
    });
    appendLog(undefined, 'Mengunduh file cadangan data sekolah (.json).');
  };

  const handleRestoreBackupFile = async (file: File) => {
    const parsed = await parseSchoolBackupFile(file);
    let nextState = {
      schools: parsed.schools,
      schoolIdentities: parsed.schoolIdentities,
      activeSchoolId: parsed.activeSchoolId,
      campusItems: parsed.campusItems,
      teachers: parsed.teachers,
      tasks: parsed.tasks,
      weeklyRoster: parsed.weeklyRoster,
      examQuestions: parsed.examQuestions,
      examPackages: parsed.examPackages,
    };

    if (authTokenRef.current) {
      const res = await fetch('/api/school-state/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authTokenRef.current}`,
        },
        body: JSON.stringify(nextState),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        state?: typeof nextState;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || 'Server menolak file cadangan.');
      }
      if (payload.state) {
        nextState = payload.state;
      }
    }

    applyServerState(nextState);
    appendLog(undefined, 'Memulihkan data sekolah dari file cadangan (.json).');

    if (cloudUserRef.current?.uid) {
      await saveFullCloudBundle(cloudUserRef.current.uid, nextState);
      markCloudSyncedNow();
    }
  };

  const cloneDefaultCampus = (): CampusItem[] =>
    DEFAULT_CAMPUS_ITEMS.map((item) => ({ ...item }));

  const handleSelectSchool = (nextId: string) => {
    if (nextId === activeSchoolId) return;
    // Save current school's layout before switching to another school's unique layout
    const updatedMap = { ...campusBySchool, [activeSchoolId]: campusItems };
    const nextLayout =
      Array.isArray(updatedMap[nextId]) && updatedMap[nextId].length > 0
        ? updatedMap[nextId]
        : cloneDefaultCampus();
    updatedMap[nextId] = nextLayout;
    setCampusBySchool(updatedMap);
    try {
      localStorage.setItem(STORAGE_KEYS.campusBySchool, JSON.stringify(updatedMap));
    } catch {
      // ignore
    }
    setCampusItems(nextLayout);
    setSelectedCampusItemId(null);
    setSelectedTeacherId(null);
    if (nextId === homeSchoolId) {
      setVisitingSchoolId(null);
    }

    setActiveSchoolId(nextId);
    const target = schools.find((s) => s.id === nextId);
    if (target) {
      const existingIdentity = schoolIdentities[nextId] || school;
      const merged: SchoolIdentity = {
        ...existingIdentity,
        namaSekolah: target.namaSekolah,
        npsn: target.npsn,
        logoDinasUrl: target.logoDinasUrl ?? existingIdentity.logoDinasUrl,
        logoTutWuriUrl: target.logoTutWuriUrl ?? existingIdentity.logoTutWuriUrl,
        logoSekolahUrl: target.logoSekolahUrl ?? existingIdentity.logoSekolahUrl,
        googleDriveFolderUrl: target.googleDriveFolderUrl ?? existingIdentity.googleDriveFolderUrl,
        customLogoDataUrl: target.logoSekolahUrl ?? existingIdentity.customLogoDataUrl,
        logoPreset: target.logoSekolahUrl
          ? 'custom'
          : existingIdentity.logoPreset === 'custom'
            ? 'tutwuri'
            : existingIdentity.logoPreset,
      };
      setSchool(merged);
      setSchoolIdentities((prev) => ({ ...prev, [nextId]: merged }));
      if (session.role === 'superadmin') {
        syncSchoolsState(schools, { ...schoolIdentities, [nextId]: merged }, nextId);
      }
      appendLog(undefined, `Beralih ke instansi "${target.namaSekolah}".`);
    }
  };

  const handleExitVisit = () => {
    setVisitingSchoolId(null);
    handleSelectSchool(homeSchoolId);
    setLayoutMode(false);
    window.setTimeout(() => {
      officeRef.current?.resetView();
    }, 80);
  };

  const handleAddSchool = (created: SchoolInstance) => {
    const nextSchools = [...schools, created];
    const nextIdentity: SchoolIdentity = {
      ...DEFAULT_SCHOOL_IDENTITY,
      namaSekolah: created.namaSekolah,
      npsn: created.npsn,
      ...(created.alamat ? { alamat: created.alamat } : {}),
      logoDinasUrl: created.logoDinasUrl,
      logoTutWuriUrl: created.logoTutWuriUrl,
      logoSekolahUrl: created.logoSekolahUrl,
      googleDriveFolderUrl: created.googleDriveFolderUrl,
      customLogoDataUrl: created.logoSekolahUrl,
      logoPreset: created.logoSekolahUrl ? 'custom' : 'tutwuri',
    };
    const nextIdentities = { ...schoolIdentities, [created.id]: nextIdentity };
    const starterCampus = cloneDefaultCampus();
    const nextCampusMap = {
      ...campusBySchool,
      [activeSchoolId]: campusItems,
      [created.id]: starterCampus,
    };
    setCampusBySchool(nextCampusMap);
    try {
      localStorage.setItem(STORAGE_KEYS.campusBySchool, JSON.stringify(nextCampusMap));
    } catch {
      // ignore
    }
    setCampusItems(starterCampus);
    setVisitingSchoolId(null);
    setSchools(nextSchools);
    setActiveSchoolId(created.id);
    setSchoolIdentities(nextIdentities);
    setSchool(nextIdentity);
    syncSchoolsState(nextSchools, nextIdentities, created.id);
    appendLog(undefined, `Menambahkan instansi baru "${created.namaSekolah}".`);
  };

  const handleUpdateSchool = (schoolId: string, patch: Partial<SchoolInstance>) => {
    const nextSchools = schools.map((s) => (s.id === schoolId ? { ...s, ...patch } : s));
    setSchools(nextSchools);
    let nextIdentities = schoolIdentities;
    if (
      patch.namaSekolah !== undefined ||
      patch.npsn !== undefined ||
      patch.alamat !== undefined ||
      'logoDinasUrl' in patch ||
      'logoTutWuriUrl' in patch ||
      'logoSekolahUrl' in patch ||
      'googleDriveFolderUrl' in patch
    ) {
      const base = schoolIdentities[schoolId] || school;
      const updated = { ...base };
      if (patch.namaSekolah) updated.namaSekolah = patch.namaSekolah;
      if (patch.npsn) updated.npsn = patch.npsn;
      if (patch.alamat) updated.alamat = patch.alamat;
      if ('logoDinasUrl' in patch) updated.logoDinasUrl = patch.logoDinasUrl;
      if ('logoTutWuriUrl' in patch) updated.logoTutWuriUrl = patch.logoTutWuriUrl;
      if ('googleDriveFolderUrl' in patch) {
        updated.googleDriveFolderUrl = patch.googleDriveFolderUrl;
      }
      if ('logoSekolahUrl' in patch) {
        updated.logoSekolahUrl = patch.logoSekolahUrl;
        updated.customLogoDataUrl = patch.logoSekolahUrl;
        if (patch.logoSekolahUrl) {
          updated.logoPreset = 'custom';
        } else if (updated.logoPreset === 'custom') {
          updated.logoPreset = 'tutwuri';
        }
      }
      nextIdentities = { ...schoolIdentities, [schoolId]: updated };
      setSchoolIdentities(nextIdentities);
      if (schoolId === activeSchool.id) {
        setSchool(updated);
      }
    }
    syncSchoolsState(nextSchools, nextIdentities, activeSchool.id);
  };

  const syncedDinasLogo = activeSchool.logoDinasUrl || school.logoDinasUrl;
  const syncedTutWuriLogo = activeSchool.logoTutWuriUrl || school.logoTutWuriUrl;
  const syncedSekolahLogo =
    activeSchool.logoSekolahUrl ||
    school.logoSekolahUrl ||
    (school.logoPreset === 'custom' ? school.customLogoDataUrl : undefined);
  const syncedDriveUrl =
    activeSchool.googleDriveFolderUrl ?? school.googleDriveFolderUrl;
  const syncedSchoolIdentity: SchoolIdentity = useMemo(
    () => ({
      ...school,
      namaSekolah: activeSchool.namaSekolah || school.namaSekolah,
      npsn: activeSchool.npsn || school.npsn,
      logoDinasUrl: syncedDinasLogo,
      logoTutWuriUrl: syncedTutWuriLogo,
      logoSekolahUrl: syncedSekolahLogo,
      googleDriveFolderUrl: syncedDriveUrl,
      customLogoDataUrl: syncedSekolahLogo ?? school.customLogoDataUrl,
    }),
    [
      school,
      activeSchool.namaSekolah,
      activeSchool.npsn,
      syncedDinasLogo,
      syncedTutWuriLogo,
      syncedSekolahLogo,
      syncedDriveUrl,
    ],
  );

  const isSchoolWorkHours = isWithinSchoolHours(
    clockHour,
    activeSchool.workStart,
    activeSchool.workEnd,
  );
  const showTeachersAfterHours = activeSchool.showTeachersAfterHours ?? true;
  const studentsVisibleIn3D = isSchoolWorkHours;
  const teachersVisibleIn3D = isSchoolWorkHours || showTeachersAfterHours;

  const selectedCampusItem =
    campusItems.find((c) => c.id === selectedCampusItemId) || null;
  const selectedTeacher = visibleTeachers.find((t) => t.id === selectedTeacherId) || null;
  const selectedTeacherBuilding = selectedTeacher
    ? campusItems.find((c) => c.id === selectedTeacher.buildingId)
    : undefined;
  const selectedTeacherActiveTask = selectedTeacher
    ? tasks.find(
        (t) =>
          t.teacherId === selectedTeacher.id &&
          (t.status === 'active' || t.status === 'review' || t.status === 'done'),
      )
    : undefined;

  const viewerTask = tasks.find((t) => t.id === viewerTaskId) || null;
  const viewerTeacher = viewerTask
    ? visibleTeachers.find((t) => t.id === viewerTask.teacherId)
    : undefined;

  const period = getPeriodMeta(clockHour);

  // Automatic School Bell Engine (triggers chimes when simulation clock crosses schedule boundaries)
  const lastBellMinRef = useRef<number | null>(null);
  const lastBellKeyRef = useRef<string>('');
  const bellToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const curH = ((clockHour % 24) + 24) % 24;
    const curMin = Math.floor(curH * 60);
    const prevMin = lastBellMinRef.current;
    lastBellMinRef.current = curMin;
    if (prevMin === null || paused) return;

    const deltaMin =
      curMin >= prevMin
        ? curMin - prevMin
        : prevMin > 1420 && curMin < 20
          ? 1440 - prevMin + curMin
          : -1;
    if (deltaMin <= 0 || deltaMin > 10) return;

    const toMin = (hhmm: string | undefined, fallback: number) => {
      if (!hhmm) return fallback;
      const [h, m] = hhmm.split(':').map(Number);
      return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : fallback;
    };

    const events: Array<{ min: number; kind: SchoolBellKind; label: string }> = [
      {
        min: toMin(activeSchool.workStart, 7 * 60),
        kind: 'masuk',
        label: `Bel Masuk Sekolah (${activeSchool.workStart || '07:00'})`,
      },
      {
        min: toMin(activeSchool.workEnd, 15 * 60 + 30),
        kind: 'pulang',
        label: `Bel Pulang Sekolah (${activeSchool.workEnd || '15:30'})`,
      },
    ];

    const seenSlotMins = new Set<string>();
    for (const slot of weeklyRoster) {
      if (slot.day !== activeDay) continue;
      const sm = toMin(slot.startTime, -1);
      if (sm < 0) continue;
      const kind: SchoolBellKind =
        slot.activityType === 'upacara'
          ? 'upacara'
          : slot.activityType === 'istirahat'
            ? 'istirahat'
            : slot.activityType === 'pulang'
              ? 'pulang'
              : 'ganti_jam';
      const sig = `${sm}:${kind}`;
      if (seenSlotMins.has(sig)) continue;
      seenSlotMins.add(sig);
      const label =
        kind === 'upacara'
          ? `Bel Upacara (${slot.startTime})`
          : kind === 'istirahat'
            ? `Bel ${slot.subject} (${slot.startTime})`
            : kind === 'pulang'
              ? `Bel Pulang (${slot.startTime})`
              : `Bel ${slot.subject} · ${slot.gradeLevel} (${slot.startTime})`;
      events.push({ min: sm, kind, label });
    }

    const crossed = events.find((ev) => {
      if (curMin >= prevMin) {
        return ev.min > prevMin && ev.min <= curMin;
      }
      return ev.min > prevMin || ev.min <= curMin;
    });
    if (!crossed) return;

    const dedupKey = `${activeDay}:${crossed.min}:${crossed.kind}`;
    if (lastBellKeyRef.current === dedupKey) return;
    lastBellKeyRef.current = dedupKey;

    if (bellEnabled) {
      void playSchoolBell(crossed.kind);
    }
    setBellNotice({
      time: formatClockHour(crossed.min / 60),
      label: crossed.label,
      kind: crossed.kind,
    });
    if (bellToastTimerRef.current) window.clearTimeout(bellToastTimerRef.current);
    bellToastTimerRef.current = window.setTimeout(() => setBellNotice(null), 5500);
    appendLog(undefined, `${BELL_LABELS[crossed.kind]}: ${crossed.label}`);
  }, [clockHour, activeDay, paused, bellEnabled, weeklyRoster, activeSchool.workStart, activeSchool.workEnd]);

  const handleOpenQuestionBank = () => {
    if (examQuestions.length === 0) {
      const added = extractQuestionsFromTasks(tasks, []);
      if (added.length > 0) {
        setExamQuestions(added);
      }
    }
    setShowQuestionBankModal(true);
  };

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#daf0f7] text-[#1e2230] print:h-auto print:w-auto print:overflow-visible print:bg-white">
      {gmpQuotaExceeded && (
        <div className="no-print bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center fixed top-0 left-0 right-0 z-[60] shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {/* Fullscreen 3D School Campus Viewport */}
      <main className="h-full w-full no-print">
        <SchoolOffice3D
          ref={officeRef}
          schoolName={activeSchool.namaSekolah}
          campusItems={campusItems}
          teachers={visibleTeachers}
          tasks={tasks}
          selectedTeacherId={selectedTeacherId}
          selectedCampusItemId={selectedCampusItemId}
          layoutMode={layoutMode && canEditActiveCampus}
          transparentRoofs={transparentRoofs}
          hideLabels={hideLabels}
          clockHour={clockHour}
          activeDay={activeDay}
          weeklyRoster={weeklyRoster}
          cameraMode={cameraMode}
          paused={paused}
          simCommand={simCommand}
          studentCount={activeSchool.studentCount}
          studentsVisible={studentsVisibleIn3D}
          teachersVisible={teachersVisibleIn3D}
          uniformTeacher={activeSchool.uniformTeacher}
          uniformPjok={activeSchool.uniformPjok}
          logoDinasUrl={syncedDinasLogo}
          logoTutWuriUrl={syncedTutWuriLogo}
          logoSekolahUrl={syncedSekolahLogo}
          onSelectTeacher={(id) => {
            setSelectedTeacherId(id);
            if (id) {
              setAutoCutaway(true);
              const t = visibleTeachers.find((g) => g.id === id);
              if (t) officeRef.current?.focusBuilding(t.buildingId);
            } else {
              setCameraMode('free');
            }
          }}
          onSelectCampusItem={(id) => setSelectedCampusItemId(id)}
          onMoveCampusItem={handleMoveCampusItem}
          onOpenTask={(taskId) => setViewerTaskId(taskId)}
          onOpenTeacherTaskModal={(teacherId) => openTaskModalWithFocus(teacherId)}
          onExitFollow={() => setCameraMode('free')}
          onTourStateChange={setTourState}
        />
      </main>

      {/* Top 3-Zone Navigation Bar */}
      <header className="no-print fixed left-3 right-3 sm:left-4 sm:right-4 top-2.5 sm:top-3 z-30 flex items-center justify-between gap-3 xl:gap-6 rounded-2xl border border-[#d6cfc0] bg-[#fffcf5] px-4 sm:px-5 xl:px-6 py-2 shadow-sm">
        {/* Zone 1: Single-line brand wordmark */}
        <span className="font-display text-sm sm:text-base xl:text-lg font-bold tracking-tight text-[#1e2230] whitespace-nowrap shrink-0">
          Sekolah 3D
        </span>

        {/* Zone 2: Focused navigation for Denah 3D & Peta Kecamatan (duplicate Bank Soal/Modul/Arsip hidden) */}
        <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1.5 text-xs xl:text-[13px] font-medium text-[#524b42] min-w-0">
          <button
            type="button"
            onClick={() => setShowDistrictMapModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs xl:text-[13px] font-semibold text-[#224733] hover:bg-[#eaf3ed] transition-colors whitespace-nowrap shrink-0"
          >
            <MapPin className="h-3.5 w-3.5 text-[#e8634a]" />
            <span>Peta Kecamatan</span>
          </button>
          <button
            type="button"
            onClick={openAdminPanel}
            className="rounded-lg px-2.5 py-1.5 hover:bg-[#f4efe4] hover:text-[#1e2230] transition-colors whitespace-nowrap shrink-0"
          >
            Kelola Sekolah
          </button>
          <button
            type="button"
            onClick={() => {
              void unlockSchoolBellAudio();
              setShowRosterModal(true);
            }}
            className="rounded-lg px-2.5 py-1.5 hover:bg-[#f4efe4] hover:text-[#1e2230] transition-colors whitespace-nowrap shrink-0"
          >
            Roster &amp; Bel
          </button>
          {canEditActiveCampus && (
            <button
              type="button"
              onClick={() => setShowDenahModal(true)}
              className="rounded-lg px-2.5 py-1.5 hover:bg-[#f4efe4] hover:text-[#1e2230] transition-colors whitespace-nowrap shrink-0"
            >
              Editor Denah
            </button>
          )}

          <div className="relative" data-more-menu>
            <button
              type="button"
              aria-expanded={showMoreMenu}
              aria-haspopup="menu"
              onClick={() => {
                setShowAccountMenu(false);
                setShowTimePopover(false);
                setShowMoreMenu((v) => !v);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs xl:text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showMoreMenu
                  ? 'bg-[#ede5d4] text-[#1e2230]'
                  : 'text-[#1e2230] hover:bg-[#f4efe4]'
              }`}
            >
              <span>Lainnya</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showMoreMenu ? 'rotate-180' : ''}`}
              />
            </button>

            {showMoreMenu && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+10px)] z-40 w-60 rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-2 shadow-lg space-y-1"
              >
                <p className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold text-[#7a7266]">
                  Kampus &amp; Aktivitas
                </p>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowLogDrawer((v) => !v);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-[#f3efe6] ${
                    showLogDrawer ? 'bg-[#eef5f0] text-[#224733] font-semibold' : 'text-[#1e2230]'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5 text-[#385747]" />
                  <span>Log Aktivitas</span>
                </button>

                {canEditActiveCampus && (
                  <>
                    <div className="my-1 border-t border-[#e5dfd2]" />
                    <p className="px-2.5 pt-0.5 text-[10px] font-semibold text-[#7a7266]">
                      Sekolah &amp; Tata Letak
                    </p>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowUniformModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6]"
                    >
                      <Shirt className="h-3.5 w-3.5 text-[#5c554b]" />
                      <span>Seragam &amp; Pakaian</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowPaletteModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-[#385747] hover:bg-[#eef5f0]"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      <span>Tambah Bangunan</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowDenahModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6]"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#5c554b]" />
                      <span>Editor Denah</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Clock / Sky Selector (login removed — delegates to main web app) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                void unlockSchoolBellAudio();
                setShowAccountMenu(false);
                setShowMoreMenu(false);
                setShowTimePopover((v) => !v);
              }}
              title="Atur Jam, Hari Roster, Bel & Suasana Langit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#f4efe4] px-2.5 py-1.5 text-xs font-semibold text-[#1e2230] hover:bg-[#ebe3d3] transition-colors whitespace-nowrap tabular-nums"
            >
              {period.label === 'Pagi' && <Sunrise className="h-3.5 w-3.5 text-[#d97706]" />}
              {period.label === 'Siang' && <Sun className="h-3.5 w-3.5 text-[#ca8a04]" />}
              {period.label === 'Sore' && <Sunset className="h-3.5 w-3.5 text-[#ea580c]" />}
              {period.label === 'Malam' && <Moon className="h-3.5 w-3.5 text-[#334155]" />}
              <span className="font-mono">{formatClockHour(clockHour)}</span>
              <span className="hidden sm:inline text-[#5c554b]">· {activeDay.slice(0, 3)}</span>
            </button>

            {showTimePopover && (
              <div className="absolute right-0 top-[calc(100%+10px)] z-40 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-3 shadow-lg">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[#1e2230] flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#385747]" />
                    Jam, Hari & Suasana Langit
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTimePopover(false)}
                    className="rounded p-0.5 text-[#5c554b] hover:bg-[#f3efe6]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'realtime', label: 'Otomatis (Jam HP)' },
                      { id: 'cycle', label: 'Siklus 24 Jam' },
                      { id: 'pagi', label: 'Pagi · 07:30' },
                      { id: 'siang', label: 'Siang · 12:00' },
                      { id: 'sore', label: 'Sore · 17:20' },
                      { id: 'malam', label: 'Malam · 20:30' },
                    ] as { id: TimeOfDayMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTimeMode(opt.id);
                        setShowTimePopover(false);
                      }}
                      className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                        timeMode === opt.id
                          ? 'border-[#385747] bg-[#385747] text-white'
                          : 'border-[#dfd8ca] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 rounded-lg border border-[#e5dfd2] bg-white p-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold text-[#1e2230]">
                      Hari Simulasi Roster
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void unlockSchoolBellAudio();
                        setBellEnabled((v) => !v);
                      }}
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        bellEnabled
                          ? 'border-[#385747] bg-[#e8f3ec] text-[#224733]'
                          : 'border-[#cfc8b8] bg-[#f7f3eb] text-[#5c554b]'
                      }`}
                    >
                      {bellEnabled ? <Bell className="h-3 w-3" /> : <BellOff className="h-3 w-3" />}
                      {bellEnabled ? 'Bel Aktif' : 'Bel Bisu'}
                    </button>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {SCHOOL_DAYS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setActiveDay(d)}
                        className={`rounded border py-1 text-[10px] font-semibold ${
                          activeDay === d
                            ? 'border-[#385747] bg-[#385747] text-white'
                            : 'border-[#dfd8ca] bg-[#f7f3eb] text-[#1e2230] hover:bg-[#efe8da]'
                        }`}
                      >
                        {d.slice(0, 3)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-2.5 rounded-lg border border-[#e5dfd2] bg-[#f7f3eb] p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#1e2230]">
                      Jam Kerja ({activeSchool.workStart}–{activeSchool.workEnd})
                    </span>
                    <span
                      className={`font-semibold ${
                        isSchoolWorkHours ? 'text-[#224733]' : 'text-[#8b3a2b]'
                      }`}
                    >
                      {isSchoolWorkHours ? 'Aktif' : 'Di Luar Jam'}
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[#1e2230]">
                    <input
                      type="checkbox"
                      checked={showTeachersAfterHours}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        handleUpdateSchool(activeSchool.id, { showTeachersAfterHours: checked });
                        if (!checked && !isSchoolWorkHours && cameraMode !== 'free') {
                          setCameraMode('free');
                        }
                      }}
                      className="h-3.5 w-3.5 rounded border-[#cfc8b8] accent-[#385747]"
                    />
                    <span>Tetap tampilkan guru di luar jam kerja</span>
                  </label>
                  <p className="text-[10px] text-[#5c554b] leading-snug">
                    Di luar jam kerja siswa otomatis pulang; lampu taman & ruang sekolah menyala saat sore/malam.
                  </p>
                </div>
              </div>
            )}
          </div>

        </div>
      </header>

      {/* Compact mobile & tablet quick actions strip (< lg) */}
      <div className="no-print fixed left-3 right-3 sm:left-4 sm:right-4 top-[58px] sm:top-[62px] z-20 flex lg:hidden items-center justify-between gap-2 rounded-xl border border-[#d6cfc0] bg-[#fffcf5] px-3 py-1.5 shadow-sm">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
          <button
            type="button"
            onClick={() => setShowDistrictMapModal(true)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#224733] hover:bg-[#eaf3ed] whitespace-nowrap shrink-0"
          >
            <MapPin className="h-3 w-3 text-[#e8634a]" />
            <span>Peta Kecamatan</span>
          </button>
          <button
            type="button"
            onClick={openAdminPanel}
            className="rounded-md px-2 py-1 text-xs font-medium text-[#524b42] hover:bg-[#f4efe4] hover:text-[#1e2230] whitespace-nowrap shrink-0"
          >
            Kelola Sekolah
          </button>
          <button
            type="button"
            onClick={() => {
              void unlockSchoolBellAudio();
              setShowRosterModal(true);
            }}
            className="rounded-md px-2 py-1 text-xs font-medium text-[#524b42] hover:bg-[#f4efe4] hover:text-[#1e2230] whitespace-nowrap shrink-0"
          >
            Roster &amp; Bel
          </button>
        </div>

        <button
          type="button"
          data-more-menu
          aria-expanded={showMoreMenu}
          onClick={() => {
            setShowAccountMenu(false);
            setShowTimePopover(false);
            setShowMoreMenu((v) => !v);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-[#f4efe4] px-2.5 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#ebe3d3] whitespace-nowrap shrink-0"
        >
          <span>Lainnya</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${showMoreMenu ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {showMoreMenu && (
        <div
          data-more-menu
          role="menu"
          className="no-print fixed right-2.5 sm:right-4 top-[100px] sm:top-[110px] z-40 w-60 max-w-[calc(100vw-1.25rem)] rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-2 shadow-lg space-y-1 lg:hidden"
        >
          <p className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold text-[#7a7266]">
            Kampus &amp; Aktivitas
          </p>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setShowMoreMenu(false);
              setShowLogDrawer((v) => !v);
            }}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-[#f3efe6] ${
              showLogDrawer ? 'bg-[#eef5f0] text-[#224733] font-semibold' : 'text-[#1e2230]'
            }`}
          >
            <FileText className="h-3.5 w-3.5 text-[#385747]" />
            <span>Log Aktivitas</span>
          </button>

          {canEditActiveCampus && (
            <>
              <div className="my-1 border-t border-[#e5dfd2]" />
              <p className="px-2.5 pt-0.5 text-[10px] font-semibold text-[#7a7266]">
                Sekolah &amp; Tata Letak
              </p>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowUniformModal(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6]"
              >
                <Shirt className="h-3.5 w-3.5 text-[#5c554b]" />
                <span>Seragam &amp; Pakaian</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowPaletteModal(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-[#385747] hover:bg-[#eef5f0]"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Tambah Bangunan</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowDenahModal(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#5c554b]" />
                <span>Editor Denah</span>
              </button>
            </>
          )}
        </div>
      )}

      {bellNotice && (
        <div className="no-print fixed left-1/2 top-[104px] lg:top-20 z-40 -translate-x-1/2 flex items-center gap-2.5 rounded-xl border border-[#385747] bg-[#fffcf5] px-4 py-2 text-xs font-semibold text-[#1e2230] shadow-md max-w-[92vw]">
          <Bell className="h-4 w-4 text-[#e8634a] shrink-0" />
          <span className="font-mono text-[#385747] tabular-nums">{bellNotice.time}</span>
          <span>{bellNotice.label}</span>
          <button
            type="button"
            onClick={() => setBellNotice(null)}
            className="rounded p-0.5 text-[#5c554b] hover:bg-[#f3efe6]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {syncNotice && (
        <div className="no-print fixed left-1/2 top-[104px] lg:top-20 z-40 -translate-x-1/2 flex items-center gap-2 rounded-xl border border-[#e0a23a] bg-[#fff5df] px-3.5 py-2 text-xs font-medium text-[#7a4d0e] shadow-md max-w-[92vw]">
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="rounded p-0.5 hover:bg-[#f7e5be]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Drag & Drop Selected Building Action Bar */}
      {layoutMode && canEditActiveCampus && (
        <div className="no-print fixed left-1/2 top-[104px] lg:top-20 z-30 -translate-x-1/2 flex flex-wrap items-center gap-2 rounded-xl border border-[#e8634a] bg-[#fffcf5] px-3 sm:px-4 py-2 shadow-md max-w-[95vw]">
          <span className="text-xs font-bold text-[#e8634a] whitespace-nowrap">
            Mode Tata Letak:
          </span>
          {selectedCampusItem ? (
            <>
              <input
                type="text"
                value={selectedCampusItem.label}
                onChange={(e) =>
                  handleUpdateCampusItemsSynced(
                    campusItems.map((c) =>
                      c.id === selectedCampusItem.id ? { ...c, label: e.target.value } : c,
                    ),
                  )
                }
                aria-label="Ubah nama objek kampus"
                className="w-32 rounded-md border border-[#cfc8b8] bg-white px-2 py-1 text-xs font-semibold text-[#1e2230]"
              />
              <label className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2 py-1 text-[11px] font-medium text-[#1e2230]">
                <span>Panjang</span>
                <input
                  type="range"
                  min={0.6}
                  max={22}
                  step={0.2}
                  value={selectedCampusItem.width}
                  onChange={(e) => {
                    const nextW = Number(e.target.value);
                    handleUpdateCampusItemsSynced(
                      campusItems.map((c) =>
                        c.id === selectedCampusItem.id ? { ...c, width: nextW } : c,
                      ),
                    );
                  }}
                  className="w-16 accent-[#385747]"
                />
                <span className="font-mono text-[10px] w-7 text-right">
                  {selectedCampusItem.width.toFixed(1)}m
                </span>
              </label>
              <label className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2 py-1 text-[11px] font-medium text-[#1e2230]">
                <span>Lebar</span>
                <input
                  type="range"
                  min={0.4}
                  max={18}
                  step={0.2}
                  value={selectedCampusItem.depth}
                  onChange={(e) => {
                    const nextD = Number(e.target.value);
                    handleUpdateCampusItemsSynced(
                      campusItems.map((c) =>
                        c.id === selectedCampusItem.id ? { ...c, depth: nextD } : c,
                      ),
                    );
                  }}
                  className="w-16 accent-[#385747]"
                />
                <span className="font-mono text-[10px] w-7 text-right">
                  {selectedCampusItem.depth.toFixed(1)}m
                </span>
              </label>
              <button
                type="button"
                onClick={() =>
                  handleUpdateCampusItemsSynced(
                    campusItems.map((c) =>
                      c.id === selectedCampusItem.id
                        ? { ...c, rotation: (c.rotation + 90) % 360 }
                        : c,
                    ),
                  )
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2.5 py-1 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Putar 90°
              </button>
              <button
                type="button"
                onClick={() => {
                  const clone: CampusItem = {
                    ...selectedCampusItem,
                    id: `item-${Date.now()}`,
                    label: `${selectedCampusItem.label} (Salinan)`,
                    x: Math.min(26, selectedCampusItem.x + 3.5),
                    z: Math.min(18, selectedCampusItem.z + 3.5),
                  };
                  handleUpdateCampusItemsSynced([...campusItems, clone]);
                  setSelectedCampusItemId(clone.id);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2.5 py-1 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" />
                Duplikat
              </button>
              <button
                type="button"
                onClick={() => {
                  handleUpdateCampusItemsSynced(
                    campusItems.filter((c) => c.id !== selectedCampusItem.id),
                  );
                  setSelectedCampusItemId(null);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#ebd0ca] bg-[#fdeee9] px-2.5 py-1 text-xs font-medium text-[#8b3a2b] hover:bg-[#f9dcd3] whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </button>
            </>
          ) : (
            <span className="text-xs text-[#5c554b]">
              Klik & seret objek di layar 3D untuk memindahkan atau mengubah panjang & lebarnya.
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setLayoutMode(false);
              setSelectedCampusItemId(null);
            }}
            className="ml-1 rounded-md bg-[#1f2433] px-3 py-1 text-xs font-semibold text-white hover:bg-[#2c3346] whitespace-nowrap"
          >
            Selesai
          </button>
        </div>
      )}

      {/* Selected Teacher Quick Sheet */}
      {selectedTeacher && !layoutMode && (
        <aside className="no-print fixed bottom-14 left-2.5 right-2.5 max-h-[42dvh] overflow-y-auto sm:bottom-auto sm:left-auto sm:right-4 sm:top-20 sm:w-80 sm:max-h-none z-30 rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-3.5 sm:p-4 shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-mono text-[#5c554b]">
                {selectedTeacherBuilding?.label || 'Sekolah'} · {selectedTeacher.role}
              </p>
              <h3 className="font-display text-base font-bold text-[#1e2230]">
                {selectedTeacher.name}
              </h3>
              <p className="text-xs text-[#5c554b]">
                {selectedTeacher.subject} · {selectedTeacher.phase} ({selectedTeacher.gradeLevel})
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedTeacherId(null);
                setCameraMode('free');
              }}
              aria-label="Tutup detail guru"
              className="rounded-lg p-1.5 text-[#5c554b] hover:bg-[#f3efe6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 border-t border-[#e5dfd2] pt-3">
            {selectedTeacherActiveTask ? (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#5c554b]">
                  Tugas Terbaru
                </p>
                <p className="text-xs font-bold text-[#1e2230]">
                  {selectedTeacherActiveTask.title}
                </p>
                {selectedTeacherActiveTask.status === 'active' && (
                  <p className="text-xs font-medium text-[#e8634a]">
                    {selectedTeacherActiveTask.activeStepLabel ||
                      'Sedang menyusun perangkat ajar...'}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setViewerTaskId(selectedTeacherActiveTask.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1f2433] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2c3346]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Buka Dokumen
                  </button>
                  {(!session.authenticated || canManageTeacherTask(selectedTeacher.id)) && (
                    <button
                      type="button"
                      onClick={() => openTaskModalWithFocus(selectedTeacher.id)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Baru
                    </button>
                  )}
                </div>
              </div>
            ) : (!session.authenticated || canManageTeacherTask(selectedTeacher.id)) ? (
              <button
                type="button"
                onClick={() => openTaskModalWithFocus(selectedTeacher.id)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#e8634a] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d25139]"
              >
                <FileText className="h-3.5 w-3.5" />
                Beri Tugas Perangkat Ajar
              </button>
            ) : (
              <p className="text-[11px] text-[#5c554b]">
                Akun Guru hanya dapat membuat tugas pada profilnya sendiri.
              </p>
            )}
          </div>

          <div className="mt-3 flex items-center gap-1.5 border-t border-[#e5dfd2] pt-3">
            <button
              type="button"
              onClick={() => {
                setReviewTeacherId(selectedTeacher.id);
                setShowReviewModal(true);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#385747] bg-[#e8f3ec] px-2 py-1.5 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf]"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Review
            </button>
            <button
              type="button"
              onClick={() =>
                setCameraMode((m) => (m === 'eyes' ? 'free' : 'eyes'))
              }
              className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium ${
                cameraMode === 'eyes'
                  ? 'border-[#1f2433] bg-[#1f2433] text-white'
                  : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
              }`}
            >
              Sudut Mata
            </button>
            <button
              type="button"
              onClick={() =>
                setCameraMode((m) => (m === 'chase' ? 'free' : 'chase'))
              }
              className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium ${
                cameraMode === 'chase'
                  ? 'border-[#1f2433] bg-[#1f2433] text-white'
                  : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
              }`}
            >
              Ikuti Guru
            </button>
          </div>
          {syncedSchoolIdentity.googleDriveFolderUrl && (
            <div className="mt-2.5 border-t border-[#e5dfd2] pt-2.5">
              <a
                href={syncedSchoolIdentity.googleDriveFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#385747] bg-[#e8f3ec] px-3 py-1.5 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf]"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>Buka Folder Google Drive Sekolah</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </aside>
      )}

      {/* Camera Follow / Eyes Mode Quick Exit Banner */}
      {cameraMode !== 'free' && selectedTeacher && !layoutMode && (
        <div className="no-print fixed left-1/2 top-[104px] lg:top-20 z-30 -translate-x-1/2 flex items-center gap-2.5 sm:gap-3 rounded-xl border border-[#1f2433] bg-[#fffcf5]/95 px-3 sm:px-4 py-2 shadow-md max-w-[calc(100vw-1.5rem)]">
          <span className="text-xs font-semibold text-[#1e2230] truncate max-w-[160px] sm:max-w-none">
            {cameraMode === 'eyes' ? 'Sudut Mata:' : 'Mengikuti:'} {selectedTeacher.name}
          </span>
          <button
            type="button"
            onClick={() => setCameraMode('free')}
            className="rounded-lg bg-[#1f2433] px-2.5 sm:px-3 py-1 text-xs font-semibold text-white hover:bg-[#2c3346] whitespace-nowrap shrink-0"
          >
            Keluar
          </button>
        </div>
      )}

      {/* 3D Campus Guided Tour Banner */}
      {tourState.active && !layoutMode && (
        <div className="no-print fixed left-1/2 top-[104px] lg:top-20 z-30 -translate-x-1/2 flex items-center gap-2.5 sm:gap-3 rounded-xl border border-[#385747] bg-[#fffcf5]/95 px-3 sm:px-4 py-2 shadow-md max-w-[calc(100vw-1.5rem)]">
          <Compass className="h-4 w-4 text-[#385747] shrink-0" />
          <span className="font-mono text-[11px] font-semibold text-[#385747] tabular-nums">
            {tourState.index + 1}/{tourState.total}
          </span>
          <span className="text-xs font-semibold text-[#1e2230] truncate max-w-[170px] sm:max-w-xs">
            {tourState.label}
          </span>
          <button
            type="button"
            onClick={() => officeRef.current?.nextTourStop()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap shrink-0"
          >
            <FastForward className="h-3 w-3" />
            Berikutnya
          </button>
          <button
            type="button"
            onClick={() => officeRef.current?.stopCampusTour()}
            className="rounded-lg bg-[#1f2433] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#2c3346] whitespace-nowrap shrink-0"
          >
            Selesai
          </button>
        </div>
      )}

      {/* Read-Only Visit Banner when exploring another school's 3D campus */}
      {isReadOnlyVisit && (
        <div className="no-print fixed left-1/2 top-[68px] sm:top-[72px] z-30 -translate-x-1/2 flex items-center gap-2.5 rounded-full border border-[#c9b78a] bg-[#fffaf0] px-3.5 py-1.5 text-xs shadow-md max-w-[calc(100vw-1.5rem)]">
          <Eye className="h-3.5 w-3.5 text-[#8a611e] shrink-0" />
          <span className="font-semibold text-[#1e2230] truncate">
            Mode Kunjungan · {activeSchool.namaSekolah} (Lihat Saja)
          </span>
          <button
            type="button"
            onClick={handleExitVisit}
            className="rounded-full bg-[#385747] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2c4438] whitespace-nowrap shrink-0"
          >
            Kembali ke Sekolah Saya
          </button>
        </div>
      )}

      {/* Activity Log Drawer */}
      {showLogDrawer && (
        <aside className="no-print fixed left-2.5 right-2.5 top-[104px] lg:left-4 lg:right-auto lg:top-20 lg:w-80 z-30 max-h-[55dvh] lg:max-h-[60vh] flex flex-col overflow-hidden rounded-xl border border-[#cfc8b8] bg-[#fffcf5] shadow-md">
          <div className="flex items-center justify-between border-b border-[#e5dfd2] px-4 py-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#1e2230]">
                Aktivitas Sekolah
              </h3>
              <p className="text-[11px] text-[#5c554b]">
                {school.namaSekolah} · {campusItems.length} Objek Kampus
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowLogDrawer(false)}
              aria-label="Tutup log"
              className="rounded-lg p-1 text-[#5c554b] hover:bg-[#f3efe6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="overflow-y-auto p-3 space-y-2">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="border-b border-[#ece6da] pb-2 last:border-b-0 text-xs"
              >
                <div className="flex items-center gap-2 text-[11px] text-[#5c554b]">
                  <span className="font-mono tabular-nums">{entry.time}</span>
                  <span>·</span>
                  <span className="font-semibold text-[#1e2230] truncate">
                    {entry.teacherName}
                  </span>
                </div>
                <p className="mt-0.5 text-[#2c3346] leading-snug">
                  {entry.message}
                </p>
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="no-print fixed bottom-2.5 sm:bottom-4 left-1/2 z-30 -translate-x-1/2 flex flex-col items-center max-w-[calc(100vw-1rem)]">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-3 py-1 text-[11px] font-semibold text-[#1e2230] shadow-sm hover:bg-[#f3efe6] whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Tampilkan Kontrol
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Sembunyikan Kontrol
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 rounded-xl border border-[#cfc8b8] bg-[#fffcf5] px-2.5 sm:px-3 py-2 shadow-md max-w-[calc(100vw-1rem)] max-h-[38dvh] overflow-y-auto sm:max-h-none sm:overflow-visible">
            {/* Campus Layout Builder Controls (Owner Admin / Superadmin only) */}
            {canEditActiveCampus && (
              <>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLayoutMode((m) => !m);
                      setSelectedTeacherId(null);
                      setCameraMode('free');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      layoutMode
                        ? 'border-[#e8634a] bg-[#e8634a] text-white'
                        : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                    }`}
                  >
                    <Move className="h-3.5 w-3.5" />
                    {layoutMode ? 'Mode Geser Aktif' : 'Geser Bangunan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPaletteModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#385747] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2c4438] whitespace-nowrap"
                  >
                    <Trees className="h-3.5 w-3.5" />
                    + Bangunan / Taman
                  </button>
                </div>

                <div className="h-5 w-px bg-[#dfd8ca] hidden sm:block" />
              </>
            )}

            {/* Simulation Controls (Rutinitas & Kerja automatically focus teachers + make roofs transparent!) */}
            <div className="flex flex-wrap items-center justify-center gap-1">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  paused
                    ? 'border-[#1f2433] bg-[#1f2433] text-white'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {paused ? 'Lanjut' : 'Jeda'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSimCommand('routine');
                  setManualRoofOverride('auto');
                  setAutoCutaway(true);
                  setLayoutMode(false);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  simCommand === 'routine'
                    ? 'border-[#385747] bg-[#e8f3ec] text-[#224733]'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                Rutinitas
              </button>
              <button
                type="button"
                onClick={() => {
                  setSimCommand('meeting');
                  setManualRoofOverride('auto');
                  setAutoCutaway(false);
                  setLayoutMode(false);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  simCommand === 'meeting'
                    ? 'border-[#385747] bg-[#e8f3ec] text-[#224733]'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                Upacara
              </button>
              <button
                type="button"
                onClick={() => {
                  setSimCommand('break');
                  setManualRoofOverride('auto');
                  setAutoCutaway(false);
                  setLayoutMode(false);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  simCommand === 'break'
                    ? 'border-[#385747] bg-[#e8f3ec] text-[#224733]'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                Istirahat
              </button>
              <button
                type="button"
                onClick={() => {
                  setSimCommand('work');
                  setManualRoofOverride('auto');
                  setAutoCutaway(true);
                  setLayoutMode(false);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  simCommand === 'work'
                    ? 'border-[#385747] bg-[#e8f3ec] text-[#224733]'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                Kerja
              </button>
            </div>

            <div className="h-5 w-px bg-[#dfd8ca] hidden sm:block" />

            {/* Quick Sky / Time Presets */}
            <div className="flex flex-wrap items-center justify-center gap-1" role="group" aria-label="Preset Suasana Langit">
              {(
                [
                  {
                    id: 'pagi',
                    label: 'Pagi',
                    icon: <Sunrise className="h-3 w-3" />,
                    activeCls: 'border-[#f59e0b]/45 bg-[#fef3c7] text-[#92400e]',
                  },
                  {
                    id: 'siang',
                    label: 'Siang',
                    icon: <Sun className="h-3 w-3" />,
                    activeCls: 'border-[#385747] bg-[#385747] text-white',
                  },
                  {
                    id: 'sore',
                    label: 'Sore',
                    icon: <Sunset className="h-3 w-3" />,
                    activeCls: 'border-[#f97316]/45 bg-[#ffedd5] text-[#9a3412]',
                  },
                  {
                    id: 'malam',
                    label: 'Malam',
                    icon: <Moon className="h-3 w-3" />,
                    activeCls: 'border-[#1e293b] bg-[#1e293b] text-white',
                  },
                ] as const
              ).map((preset) => {
                const currentPeriod =
                  timeMode === 'pagi' || timeMode === 'siang' || timeMode === 'sore' || timeMode === 'malam'
                    ? timeMode
                    : clockHour >= 5 && clockHour < 11
                      ? 'pagi'
                      : clockHour >= 11 && clockHour < 15.5
                        ? 'siang'
                        : clockHour >= 15.5 && clockHour < 18.5
                          ? 'sore'
                          : 'malam';
                const isSelected = currentPeriod === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setTimeMode(preset.id)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      isSelected
                        ? preset.activeCls
                        : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                    }`}
                  >
                    {preset.icon}
                    {preset.label}
                  </button>
                );
              })}
              {!isSchoolWorkHours && (
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !showTeachersAfterHours;
                    handleUpdateSchool(activeSchool.id, { showTeachersAfterHours: nextVal });
                    if (!nextVal && cameraMode !== 'free') {
                      setCameraMode('free');
                    }
                  }}
                  title="Atur apakah guru tetap muncul saat melewati jam kerja"
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    showTeachersAfterHours
                      ? 'border-[#385747] bg-[#e8f3ec] text-[#224733]'
                      : 'border-[#8b3a2b] bg-[#fdeee9] text-[#8b3a2b]'
                  }`}
                >
                  {showTeachersAfterHours ? (
                    <>
                      <UserCheck className="h-3 w-3" />
                      Guru Lembur
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3 w-3" />
                      Kampus Kosong
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="h-5 w-px bg-[#dfd8ca] hidden sm:block" />

            {/* Roof Cutaway Toggle, Camera & Shortcuts */}
            <div className="flex flex-wrap items-center justify-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setManualRoofOverride((prev) => {
                    if (prev === 'auto') return transparentRoofs ? 'solid' : 'transparent';
                    return prev === 'transparent' ? 'solid' : 'transparent';
                  });
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  transparentRoofs
                    ? 'border-[#2f4a6b] bg-[#eef4fa] text-[#1e354f]'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                {transparentRoofs ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                {transparentRoofs ? 'Atap Transparan' : 'Atap Penuh'}
              </button>
              <button
                type="button"
                onClick={() => setHideLabels((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  hideLabels
                    ? 'border-[#385747] bg-[#e8f3ec] text-[#224733]'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                <Tag className="h-3.5 w-3.5" />
                {hideLabels ? 'Tampilkan Label' : 'Sembunyikan Label'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoCutaway(true);
                  setManualRoofOverride('auto');
                  officeRef.current?.focusTeachersRoom();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
              >
                <Building2 className="h-3.5 w-3.5" />
                Ruang Guru
              </button>
              <button
                type="button"
                onClick={() => {
                  setLayoutMode(false);
                  setAutoCutaway(false);
                  setManualRoofOverride('auto');
                  if (tourState.active) {
                    officeRef.current?.stopCampusTour();
                  } else {
                    officeRef.current?.startCampusTour();
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  tourState.active
                    ? 'border-[#385747] bg-[#385747] text-white'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                {tourState.active ? 'Stop Tur' : 'Tur 3D'}
              </button>
              <button
                type="button"
                onClick={() => {
                  void unlockSchoolBellAudio();
                  setShowRosterModal(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Roster
              </button>
              <button
                type="button"
                onClick={handleOpenQuestionBank}
                className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
              >
                <BookOpenCheck className="h-3.5 w-3.5" />
                Soal
              </button>
              <button
                type="button"
                onClick={() => setShowComplianceModal(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Rekap
              </button>
              <button
                type="button"
                onClick={() => officeRef.current?.zoomIn()}
                aria-label="Perbesar kamera"
                className="rounded-lg border border-[#cfc8b8] bg-white p-1.5 text-[#1e2230] hover:bg-[#f3efe6]"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => officeRef.current?.zoomOut()}
                aria-label="Perkecil kamera"
                className="rounded-lg border border-[#cfc8b8] bg-white p-1.5 text-[#1e2230] hover:bg-[#f3efe6]"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => officeRef.current?.rotateStep()}
                aria-label="Putar kamera"
                className="rounded-lg border border-[#cfc8b8] bg-white p-1.5 text-[#1e2230] hover:bg-[#f3efe6]"
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoCutaway(false);
                  setManualRoofOverride('auto');
                  setSelectedTeacherId(null);
                  officeRef.current?.resetView();
                }}
                className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
              >
                Reset
              </button>
              {canEditActiveCampus && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowDenahModal(true)}
                    className="hidden xl:inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Denah
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowUniformModal(true)}
                    className="hidden xl:inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
                  >
                    <Shirt className="h-3.5 w-3.5" />
                    Pakaian
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowKopModal(true)}
                    className="hidden xl:inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Kop
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setReviewTeacherId(selectedTeacherId);
                  setShowReviewModal(true);
                }}
                className="hidden xl:inline-flex items-center gap-1 rounded-lg border border-[#385747] bg-[#e8f3ec] px-2.5 py-1.5 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf] whitespace-nowrap"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Review
              </button>
              <button
                type="button"
                onClick={() => setShowArchiveModal(true)}
                className="hidden xl:inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
              >
                <Layers className="h-3.5 w-3.5" />
                Tugas
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <SchoolIdentityModal
        open={showKopModal && isAdminOrSuperadmin}
        school={syncedSchoolIdentity}
        onChange={(nextIdentity) => {
          const resolvedSekolahLogo =
            nextIdentity.logoSekolahUrl ||
            (nextIdentity.logoPreset === 'custom' ? nextIdentity.customLogoDataUrl : undefined);
          const cleaned: SchoolIdentity = {
            ...nextIdentity,
            logoSekolahUrl: resolvedSekolahLogo,
            customLogoDataUrl: resolvedSekolahLogo ?? nextIdentity.customLogoDataUrl,
          };
          const nextIdentities = { ...schoolIdentities, [activeSchool.id]: cleaned };
          setSchool(cleaned);
          setSchoolIdentities(nextIdentities);

          const nextSchools = schools.map((s) =>
            s.id === activeSchool.id
              ? {
                  ...s,
                  namaSekolah: cleaned.namaSekolah,
                  npsn: cleaned.npsn,
                  logoDinasUrl: cleaned.logoDinasUrl,
                  logoTutWuriUrl: cleaned.logoTutWuriUrl,
                  logoSekolahUrl: resolvedSekolahLogo,
                }
              : s,
          );
          setSchools(nextSchools);
          syncSchoolsState(nextSchools, nextIdentities, activeSchool.id);
        }}
        onClose={() => setShowKopModal(false)}
      />

      <SchoolAdminModal
        open={showAdminModal && isAdminOrSuperadmin}
        authToken={authToken}
        session={session}
        schools={schools}
        activeSchoolId={activeSchool.id}
        campusItems={campusItems}
        teachers={teachers}
        cloudUser={cloudUser}
        cloudBusy={cloudBusy}
        cloudNotice={cloudNotice}
        cloudError={cloudError}
        cloudQuotaUrl={cloudQuotaUrl}
        lastCloudSyncAt={lastCloudSyncAt}
        onConnectCloud={() => void handleConnectCloud()}
        onDisconnectCloud={() => void handleDisconnectCloud()}
        onSyncNowToCloud={() => void handleSyncNowToCloud()}
        onPullFromCloud={() => void handlePullFromCloud()}
        onExportBackup={handleExportBackup}
        onRestoreBackupFile={handleRestoreBackupFile}
        onClose={() => setShowAdminModal(false)}
        onSelectSchool={handleSelectSchool}
        onAddSchool={handleAddSchool}
        onUpdateSchool={handleUpdateSchool}
        onUpdateTeachers={handleUpdateTeachersSynced}
        onOpenEmployeeFiles={() => setShowEmployeeFilesModal(true)}
      />

      <UniformSettingsModal
        open={showUniformModal && isAdminOrSuperadmin}
        uniformTeacher={activeSchool.uniformTeacher}
        uniformPjok={activeSchool.uniformPjok}
        onChange={(patch) => handleUpdateSchool(activeSchool.id, patch)}
        onClose={() => setShowUniformModal(false)}
      />

      <AccountLoginModal
        open={false}
        session={session}
        authStatus={authStatus}
        promptNotice={loginPromptNotice}
        onAuthenticated={(token: string, user: AuthSessionUser) => {
          setAuthToken(token);
          setSession({
            authenticated: true,
            role: user.role,
            userId: user.id,
            username: user.username,
            schoolId: user.schoolId,
            teacherId: user.teacherId,
            displayName: user.displayName,
            roleLabel: user.roleLabel,
          });
          setLoginPromptNotice(null);
        }}
        onLogout={handleLogout}
        onRefreshStatus={refreshAuthStatus}
        onClose={() => {
          setShowLoginModal(false);
          setLoginPromptNotice(null);
        }}
      />

      <CampusPaletteModal
        open={showPaletteModal && canEditActiveCampus}
        onClose={() => setShowPaletteModal(false)}
        onAddItem={handleAddCampusItem}
      />

      <FloorPlanEditorModal
        open={showDenahModal && canEditActiveCampus}
        campusItems={campusItems}
        teachers={visibleTeachers}
        onClose={() => setShowDenahModal(false)}
        onUpdateCampusItems={handleUpdateCampusItemsSynced}
        onUpdateTeachers={(updatedVisible) => {
          const otherTeachers = teachers.filter(
            (t) => t.schoolId && t.schoolId !== activeSchool.id,
          );
          handleUpdateTeachersSynced([...otherTeachers, ...updatedVisible]);
        }}
        onResetDefaults={() => {
          handleUpdateCampusItemsSynced(DEFAULT_CAMPUS_ITEMS);
          handleUpdateTeachersSynced(DEFAULT_TEACHERS);
          setSelectedCampusItemId(null);
        }}
      />

      <TaskBuilderModal
        open={taskBuilderOpen}
        teachers={visibleTeachers}
        school={syncedSchoolIdentity}
        weeklyRoster={weeklyRoster}
        initialTeacherId={
          taskBuilderTeacherId || (session.role === 'guru' ? (session.teacherId ?? null) : null)
        }
        lockedTeacherId={session.role === 'guru' ? (session.teacherId ?? null) : null}
        onClose={() => setTaskBuilderOpen(false)}
        onSubmit={handleCreateTask}
      />

      <TaskArchiveModal
        open={showArchiveModal}
        tasks={tasks}
        teachers={visibleTeachers}
        school={syncedSchoolIdentity}
        googleDriveFolderUrl={syncedSchoolIdentity.googleDriveFolderUrl}
        canCreateTask={true}
        canManageTask={(t) => !session.authenticated || canManageTeacherTask(t.teacherId)}
        onClose={() => setShowArchiveModal(false)}
        onCreateNew={() => openTaskModalWithFocus(selectedTeacherId)}
        onStartTask={handleStartExistingTask}
        onViewDocument={(id) => setViewerTaskId(id)}
        onDuplicateTask={(taskItem) => setDuplicateSourceTask(taskItem)}
        onDeleteTask={handleDeleteTask}
      />

      <DuplicateTaskModal
        open={Boolean(duplicateSourceTask)}
        sourceTask={duplicateSourceTask}
        teachers={visibleTeachers}
        lockedTeacherId={session.role === 'guru' ? (session.teacherId ?? null) : null}
        onClose={() => setDuplicateSourceTask(null)}
        onConfirmDuplicate={handleDuplicateTaskConfirm}
      />

      <RosterBellModal
        open={showRosterModal}
        school={syncedSchoolIdentity}
        teachers={visibleTeachers}
        campusItems={campusItems}
        roster={weeklyRoster}
        activeDay={activeDay}
        bellEnabled={bellEnabled}
        canEdit={isAdminOrSuperadmin || session.role === 'kepsek'}
        workStart={activeSchool.workStart || '07:00'}
        workEnd={activeSchool.workEnd || '15:30'}
        onChangeActiveDay={setActiveDay}
        onToggleBell={setBellEnabled}
        onUpdateRoster={handleUpdateRosterSynced}
        onSyncTeachersSchedules={handleSyncTeachersFromRoster}
        onClose={() => setShowRosterModal(false)}
      />

      <QuestionBankModal
        open={showQuestionBankModal}
        school={syncedSchoolIdentity}
        tasks={tasks}
        teachers={visibleTeachers}
        questions={examQuestions}
        packages={examPackages}
        isAuthenticated={Boolean(authToken)}
        authToken={authToken}
        onRefreshFromArchive={handleRefreshQuestionsFromArchive}
        onAddQuestions={handleAddQuestions}
        onDeleteQuestion={handleDeleteQuestion}
        onSavePackage={handleSaveExamPackage}
        onRequireLogin={(msg) => {
          setLoginPromptNotice(msg);
          setShowLoginModal(true);
        }}
        onClose={() => setShowQuestionBankModal(false)}
      />

      <ComplianceDashboardModal
        open={showComplianceModal}
        school={syncedSchoolIdentity}
        teachers={visibleTeachers}
        tasks={tasks}
        canCreateTaskForTeacher={(tId) => !session.authenticated || canManageTeacherTask(tId)}
        onCreateTaskForTeacher={(tId) => {
          setShowComplianceModal(false);
          openTaskModalWithFocus(tId);
        }}
        onOpenReviewTeacher={(tId) => {
          setShowComplianceModal(false);
          setReviewTeacherId(tId);
          setShowReviewModal(true);
        }}
        onOpenDocument={(taskId) => {
          setShowComplianceModal(false);
          setViewerTaskId(taskId);
        }}
        onFocusTeacher3D={(tId) => {
          setShowComplianceModal(false);
          setSelectedTeacherId(tId);
          setAutoCutaway(true);
          setManualRoofOverride('auto');
          const t = visibleTeachers.find((g) => g.id === tId);
          if (t) officeRef.current?.focusBuilding(t.buildingId);
        }}
        onClose={() => setShowComplianceModal(false)}
      />

      <EmployeeFilesModal
        open={showEmployeeFilesModal}
        session={session}
        schools={schools}
        activeSchoolId={activeSchool.id}
        teachers={teachers}
        canManageAllEmployees={isReviewer || !session.authenticated}
        onSelectSchool={session.role === 'superadmin' ? handleSelectSchool : undefined}
        onUpdateSchoolDriveConfig={(schoolId, patch) =>
          handleUpdateSchool(schoolId, patch)
        }
        onUpdateTeacherProfile={(teacherId, patch) => {
          const next = teachers.map((t) =>
            t.id === teacherId ? { ...t, ...patch } : t,
          );
          handleUpdateTeachersSynced(next);
        }}
        onClose={() => setShowEmployeeFilesModal(false)}
      />

      <TeacherReviewModal
        open={showReviewModal}
        school={syncedSchoolIdentity}
        teachers={visibleTeachers}
        campusItems={campusItems}
        tasks={tasks}
        reviewerName={session.displayName}
        canReview={isReviewer}
        canCreateTaskForTeacher={(tId) => Boolean(authToken) && canManageTeacherTask(tId)}
        initialTeacherId={reviewTeacherId}
        onClose={() => setShowReviewModal(false)}
        onApproveDone={handleApproveDone}
        onSaveReviewNote={handleSaveReviewNote}
        onRequestRevision={handleRequestRevision}
        onOpenDocument={(id) => setViewerTaskId(id)}
        onCreateTaskForTeacher={(tId) => openTaskModalWithFocus(tId)}
        onFocusTeacher3D={(tId) => {
          setSelectedTeacherId(tId);
          setAutoCutaway(true);
          setManualRoofOverride('auto');
          const t = visibleTeachers.find((g) => g.id === tId);
          if (t) officeRef.current?.focusBuilding(t.buildingId);
        }}
      />

      <DocumentViewerModal
        open={Boolean(viewerTask)}
        task={viewerTask}
        school={syncedSchoolIdentity}
        teacher={viewerTeacher}
        allTasks={tasks}
        teachers={visibleTeachers}
        canApprove={isReviewer}
        canEditContent={Boolean(viewerTask && authToken && canManageTeacherTask(viewerTask.teacherId))}
        canRegenerate={Boolean(viewerTask && authToken && canManageTeacherTask(viewerTask.teacherId))}
        onClose={() => setViewerTaskId(null)}
        onApproveDone={handleApproveDone}
        onRegenerate={handleStartExistingTask}
        onSaveSection={handleSaveTaskSection}
      />

      <DistrictMapModal
        open={showDistrictMapModal}
        schools={schools}
        activeSchoolId={activeSchool.id}
        campusItems={campusItems}
        teachers={teachers}
        canEditMap={isReviewer || !session.authenticated}
        clockHour={clockHour}
        timeMode={timeMode}
        onChangeTimeMode={setTimeMode}
        onSelectSchool={handleSelectSchool}
        onUpdateSchoolLocation={(schoolId, patch) => {
          handleUpdateSchool(schoolId, patch);
          appendLog(
            undefined,
            patch.dioramaSlotId
              ? `Memperbarui posisi blok peta untuk instansi.`
              : `Memperbarui titik lokasi peta untuk instansi.`,
          );
        }}
        onSwapSchoolSlots={(schoolAId, slotAId, schoolBId, slotBId) => {
          const nextSchools = schools.map((s) => {
            if (s.id === schoolAId) return { ...s, dioramaSlotId: slotAId };
            if (s.id === schoolBId) return { ...s, dioramaSlotId: slotBId };
            return s;
          });
          setSchools(nextSchools);
          syncSchoolsState(nextSchools, schoolIdentities, activeSchool.id);
          appendLog(undefined, `Menukar posisi blok dua sekolah di peta kecamatan.`);
        }}
        onAddDiscoveredSchool={(newSchool) => handleAddSchool(newSchool)}
        onUpdateCampusBuildingCoord={(buildingId, lat, lng) => {
          const next = campusItems.map((item) =>
            item.id === buildingId ? { ...item, lat, lng } : item,
          );
          handleUpdateCampusItemsSynced(next);
          appendLog(undefined, `Memperbarui koordinat pin bangunan di peta satelit.`);
        }}
        onFocusBuildingIn3D={(schoolId, buildingId, teacherId) => {
          if (schoolId && schoolId !== activeSchool.id) {
            handleSelectSchool(schoolId);
          }
          if (schoolId && schoolId !== homeSchoolId) {
            setVisitingSchoolId(schoolId);
            setLayoutMode(false);
          } else {
            setVisitingSchoolId(null);
          }
          setAutoCutaway(true);
          setManualRoofOverride('auto');
          setSelectedCampusItemId(buildingId);
          setSelectedTeacherId(teacherId || null);
          window.setTimeout(() => {
            officeRef.current?.focusBuilding(buildingId);
          }, 80);
        }}
        onClose={() => setShowDistrictMapModal(false)}
      />
    </div>
  );
}
