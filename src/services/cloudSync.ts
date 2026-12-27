import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  FIREBASE_CONSOLE_UPGRADE_URL,
  googleWorkspaceSignIn,
  handleFirestoreError,
  logoutGoogleWorkspace,
  OperationType,
} from '../firebase';
import { DEFAULT_SCHOOL_IDENTITY } from '../data/defaultSchool';
import {
  CampusItem,
  DOC_COMPONENTS,
  DocComponentId,
  SchoolIdentity,
  SchoolInstance,
  TeacherProfile,
  TeacherTask,
} from '../types/school';

export interface CloudSchoolBundle {
  schools: SchoolInstance[];
  schoolIdentities: Record<string, SchoolIdentity>;
  activeSchoolId: string;
  campusItems: CampusItem[];
  teachers: TeacherProfile[];
  tasks: TeacherTask[];
}

const VALID_DOC_IDS = new Set<DocComponentId>(DOC_COMPONENTS.map((c) => c.id));

export function sanitizeCloudId(raw: string, fallback: string, maxLen: number): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .slice(0, maxLen);
  return cleaned || fallback;
}

function clampStr(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.slice(0, maxLen);
}

function safeLogoForCloud(raw?: string): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const val = raw.trim();
  if (val.length > 260000) return undefined;
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(val) ||
    /^https?:\/\//i.test(val) ||
    val.startsWith('/')
  ) {
    return val;
  }
  return undefined;
}

export function isQuotaExceededError(err: unknown): { isQuota: boolean; upgradeUrl?: string } {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (
    /Quota exceeded/i.test(msg) ||
    /resource-exhausted/i.test(msg) ||
    /Free daily .* \(free tier database\)/i.test(msg)
  ) {
    return { isQuota: true, upgradeUrl: FIREBASE_CONSOLE_UPGRADE_URL };
  }
  return { isQuota: false };
}

export async function signInCloudGoogle() {
  const { user } = await googleWorkspaceSignIn();
  return user;
}

export async function signOutCloudGoogle() {
  await logoutGoogleWorkspace();
}

function getScopedSchoolDocId(uid: string, schoolId: string): string {
  const safeUid = sanitizeCloudId(uid, 'owner', 64);
  const rawId = sanitizeCloudId(schoolId, 'school-1', 60);
  return `${safeUid}__${rawId}`;
}

function getScopedTaskDocId(uid: string, taskId: string): string {
  const safeUid = sanitizeCloudId(uid, 'owner', 64);
  const rawId = sanitizeCloudId(taskId, 'task-1', 60);
  return `${safeUid}__${rawId}`;
}

function buildSchoolFields(
  school: SchoolInstance,
  identity: SchoolIdentity,
  ownerId: string,
  docId: string,
) {
  const schoolId = sanitizeCloudId(school.id, 'school-1', 60);
  const logoDinasUrl = safeLogoForCloud(school.logoDinasUrl || identity.logoDinasUrl);
  const logoTutWuriUrl = safeLogoForCloud(school.logoTutWuriUrl || identity.logoTutWuriUrl);
  const logoSekolahUrl = safeLogoForCloud(
    school.logoSekolahUrl ||
      identity.logoSekolahUrl ||
      (identity.logoPreset === 'custom' ? identity.customLogoDataUrl : undefined),
  );
  const driveUrl =
    typeof (school.googleDriveFolderUrl ?? identity.googleDriveFolderUrl) === 'string' &&
    /^https?:\/\//i.test((school.googleDriveFolderUrl ?? identity.googleDriveFolderUrl)!.trim())
      ? (school.googleDriveFolderUrl ?? identity.googleDriveFolderUrl)!.trim().slice(0, 500)
      : undefined;

  const driveEmail =
    typeof school.googleDriveEmail === 'string' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(school.googleDriveEmail.trim())
      ? school.googleDriveEmail.trim().slice(0, 120)
      : undefined;

  return {
    id: docId,
    schoolId,
    ownerId: sanitizeCloudId(ownerId, 'owner', 128),
    namaSekolah: clampStr(school.namaSekolah || identity.namaSekolah, 140, 'Sekolah') || 'Sekolah',
    npsn: clampStr(school.npsn || identity.npsn, 40),
    jenjang:
      school.jenjang === 'SMP' || school.jenjang === 'SMA' || school.jenjang === 'SMK'
        ? school.jenjang
        : 'SD',
    workStart: clampStr(school.workStart, 10, '06:30'),
    workEnd: clampStr(school.workEnd, 10, '16:00'),
    showTeachersAfterHours: Boolean(school.showTeachersAfterHours ?? true),
    studentCount: Math.max(0, Math.min(60, Math.round(Number(school.studentCount) || 0))),
    uniformTeacher:
      school.uniformTeacher === 'khaki' ||
      school.uniformTeacher === 'korpri' ||
      school.uniformTeacher === 'pgri'
        ? school.uniformTeacher
        : 'auto',
    uniformPjok:
      school.uniformPjok === 'khaki' ||
      school.uniformPjok === 'korpri' ||
      school.uniformPjok === 'pgri'
        ? school.uniformPjok
        : 'pjok',
    ...(driveUrl ? { googleDriveFolderUrl: driveUrl } : {}),
    ...(driveEmail ? { googleDriveEmail: driveEmail } : {}),
    ...(typeof school.kecamatan === 'string' && school.kecamatan.trim()
      ? { kecamatan: clampStr(school.kecamatan.trim(), 100) }
      : {}),
    ...(typeof school.kabupaten === 'string' && school.kabupaten.trim()
      ? { kabupaten: clampStr(school.kabupaten.trim(), 100) }
      : {}),
    ...(typeof school.lat === 'number' && Number.isFinite(school.lat) && school.lat >= -90 && school.lat <= 90
      ? { lat: school.lat }
      : {}),
    ...(typeof school.lng === 'number' && Number.isFinite(school.lng) && school.lng >= -180 && school.lng <= 180
      ? { lng: school.lng }
      : {}),
    ...(typeof school.placeId === 'string' && school.placeId.trim()
      ? { placeId: clampStr(school.placeId.trim(), 160) }
      : {}),
    ...(typeof school.dioramaSlotId === 'string' &&
    /^[a-zA-Z0-9_\-]{1,60}$/.test(school.dioramaSlotId.trim())
      ? { dioramaSlotId: school.dioramaSlotId.trim() }
      : {}),
    ...(logoDinasUrl ? { logoDinasUrl } : {}),
    ...(logoTutWuriUrl ? { logoTutWuriUrl } : {}),
    ...(logoSekolahUrl ? { logoSekolahUrl } : {}),
    kopBaris1: clampStr(identity.kopBaris1, 140),
    kopBaris2: clampStr(identity.kopBaris2, 140),
    alamat: clampStr(school.alamat || identity.alamat, 260),
    kontak: clampStr(identity.kontak, 200),
    kota: clampStr(identity.kota, 80),
    kepalaSekolah: clampStr(identity.kepalaSekolah, 140),
    nipKepalaSekolah: clampStr(identity.nipKepalaSekolah, 60),
    tahunAjaran: clampStr(identity.tahunAjaran, 40),
    semesterDefault: identity.semesterDefault === 'Genap (2)' ? 'Genap (2)' : 'Ganjil (1)',
    tanggalPenetapan: clampStr(identity.tanggalPenetapan, 80),
    logoPreset:
      identity.logoPreset === 'tutwuri' ||
      identity.logoPreset === 'buku' ||
      identity.logoPreset === 'gedung' ||
      identity.logoPreset === 'custom'
        ? identity.logoPreset
        : logoSekolahUrl
          ? 'custom'
          : 'tutwuri',
  };
}

function buildTaskFields(task: TeacherTask, ownerId: string, docId: string) {
  const taskId = sanitizeCloudId(task.id, 'task-1', 80);
  const teacherId = sanitizeCloudId(task.teacherId, 'guru-1', 60);
  const selected = (task.selectedComponents || []).filter((c) => VALID_DOC_IDS.has(c)).slice(0, 9);
  const safeSelected = selected.length > 0 ? selected : (['modul_ajar'] as DocComponentId[]);

  const generatedSections: Partial<Record<DocComponentId, string>> = {};
  for (const key of DOC_COMPONENTS.map((c) => c.id)) {
    const val = task.generatedSections?.[key];
    if (typeof val === 'string' && val.length > 0) {
      generatedSections[key] = val.slice(0, 120000);
    }
  }

  return {
    id: docId,
    taskId,
    ownerId: sanitizeCloudId(ownerId, 'owner', 128),
    teacherId,
    title: clampStr(task.title, 160, 'Perangkat Ajar') || 'Perangkat Ajar',
    subject: clampStr(task.subject, 100),
    phase: clampStr(task.phase, 30),
    gradeLevel: clampStr(task.gradeLevel, 50),
    semester: clampStr(task.semester, 30),
    topic: clampStr(task.topic, 200),
    alokasiWaktu: clampStr(task.alokasiWaktu, 80),
    modelPembelajaran: clampStr(task.modelPembelajaran, 100),
    selectedComponents: safeSelected,
    extraInstructions: clampStr(task.extraInstructions, 2000),
    status:
      task.status === 'queued' ||
      task.status === 'active' ||
      task.status === 'review' ||
      task.status === 'done' ||
      task.status === 'error'
        ? task.status
        : 'queued',
    generatedSections,
    ...(typeof task.reviewNote === 'string' ? { reviewNote: task.reviewNote.slice(0, 2000) } : {}),
    ...(typeof task.reviewedBy === 'string' ? { reviewedBy: task.reviewedBy.slice(0, 100) } : {}),
    ...(typeof task.reviewedAt === 'string' ? { reviewedAt: task.reviewedAt.slice(0, 60) } : {}),
    ...(typeof task.createdAt === 'string' ? { clientCreatedAt: task.createdAt.slice(0, 60) } : {}),
    ...(typeof task.updatedAt === 'string' ? { clientUpdatedAt: task.updatedAt.slice(0, 60) } : {}),
  };
}

export async function saveCloudSchoolDoc(
  uid: string,
  school: SchoolInstance,
  identity: SchoolIdentity,
): Promise<void> {
  const docId = getScopedSchoolDocId(uid, school.id);
  const path = `schools/${docId}`;
  const ref = doc(db, 'schools', docId);
  const fields = buildSchoolFields(school, identity, uid, docId);

  const allowedSchoolKeys = new Set([
    'id',
    'schoolId',
    'ownerId',
    'namaSekolah',
    'npsn',
    'jenjang',
    'workStart',
    'workEnd',
    'showTeachersAfterHours',
    'studentCount',
    'uniformTeacher',
    'uniformPjok',
    'googleDriveFolderUrl',
    'googleDriveEmail',
    'logoDinasUrl',
    'logoTutWuriUrl',
    'logoSekolahUrl',
    'kopBaris1',
    'kopBaris2',
    'alamat',
    'kecamatan',
    'kabupaten',
    'lat',
    'lng',
    'placeId',
    'dioramaSlotId',
    'kontak',
    'kota',
    'kepalaSekolah',
    'nipKepalaSekolah',
    'tahunAjaran',
    'semesterDefault',
    'tanggalPenetapan',
    'logoPreset',
    'createdAt',
    'updatedAt',
  ]);

  try {
    const snap = await getDoc(ref);
    const snapData = snap.exists() ? snap.data() : null;
    const hasUnexpectedKey = snapData
      ? Object.keys(snapData).some((k) => !allowedSchoolKeys.has(k))
      : false;
    const needsRecreate =
      !snap.exists() || snapData?.ownerId !== uid || !snapData?.createdAt || hasUnexpectedKey;

    if (!snap.exists()) {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (needsRecreate) {
      await deleteDoc(ref);
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { id: _id, ownerId: _ownerId, ...mutable } = fields;
      await updateDoc(ref, {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudWorkspaceDoc(
  uid: string,
  activeSchoolId: string,
  campusItems: CampusItem[],
  teachers: TeacherProfile[],
): Promise<void> {
  const workspaceId = sanitizeCloudId(uid, 'workspace', 128);
  const path = `campusWorkspaces/${workspaceId}`;
  const ref = doc(db, 'campusWorkspaces', workspaceId);

  const safeCampus = campusItems.slice(0, 150).map((c) => ({
    id: c.id,
    kind: c.kind,
    label: c.label.slice(0, 80),
    x: c.x,
    z: c.z,
    rotation: c.rotation,
    width: c.width,
    depth: c.depth,
    showLabel: Boolean(c.showLabel),
    ...(c.accentColor ? { accentColor: c.accentColor.slice(0, 20) } : {}),
    ...(typeof c.lat === 'number' && Number.isFinite(c.lat) ? { lat: c.lat } : {}),
    ...(typeof c.lng === 'number' && Number.isFinite(c.lng) ? { lng: c.lng } : {}),
  }));

  const safeTeachers = teachers.slice(0, 100).map((t) => {
    const base: Record<string, unknown> = {
      ...t,
      name: t.name.slice(0, 120),
      initials: t.initials.slice(0, 4),
      nip: t.nip.slice(0, 50),
      ...(t.nuptk ? { nuptk: t.nuptk.slice(0, 40) } : {}),
      ...(t.pangkat ? { pangkat: t.pangkat.slice(0, 80) } : {}),
      ...(t.golongan ? { golongan: t.golongan.slice(0, 40) } : {}),
      ...(t.employmentStatus ? { employmentStatus: t.employmentStatus } : {}),
      ...(t.education ? { education: t.education.slice(0, 80) } : {}),
      ...(t.phone ? { phone: t.phone.slice(0, 30) } : {}),
      ...(t.email ? { email: t.email.slice(0, 100) } : {}),
      schedules: (t.schedules || []).slice(0, 24),
    };
    for (const k of Object.keys(base)) {
      if (base[k] === undefined) delete base[k];
    }
    return base;
  });

  const mutable = {
    activeSchoolId: sanitizeCloudId(activeSchoolId, 'school-1', 60),
    campusItems: safeCampus,
    teachers: safeTeachers,
  };

  const allowedWorkspaceKeys = new Set([
    'ownerId',
    'activeSchoolId',
    'campusItems',
    'teachers',
    'createdAt',
    'updatedAt',
  ]);

  try {
    const snap = await getDoc(ref);
    const snapData = snap.exists() ? snap.data() : null;
    const hasUnexpectedKey = snapData
      ? Object.keys(snapData).some((k) => !allowedWorkspaceKeys.has(k))
      : false;
    const needsRecreate =
      !snap.exists() ||
      snapData?.ownerId !== workspaceId ||
      !snapData?.createdAt ||
      hasUnexpectedKey;

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: workspaceId,
        ...mutable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (needsRecreate) {
      await deleteDoc(ref);
      await setDoc(ref, {
        ownerId: workspaceId,
        ...mutable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudTaskDoc(uid: string, task: TeacherTask): Promise<void> {
  const docId = getScopedTaskDocId(uid, task.id);
  const path = `tasks/${docId}`;
  const ref = doc(db, 'tasks', docId);
  const fields = buildTaskFields(task, uid, docId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = snap.data();
      if (existingData?.status === 'done' && auth.currentUser?.email !== 'miniempus@gmail.com') {
        return;
      }
      const { id: _id, ownerId: _ownerId, clientCreatedAt: _cc, ...mutable } = fields;
      await updateDoc(ref, {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudTaskDoc(taskId: string, uid?: string): Promise<void> {
  const docId = uid
    ? getScopedTaskDocId(uid, taskId)
    : sanitizeCloudId(taskId, 'task-1', 80);
  const path = `tasks/${docId}`;
  try {
    await deleteDoc(doc(db, 'tasks', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveFullCloudBundle(
  uid: string,
  bundle: CloudSchoolBundle,
): Promise<void> {
  for (const s of bundle.schools.slice(0, 30)) {
    const idn = bundle.schoolIdentities[s.id] || DEFAULT_SCHOOL_IDENTITY;
    await saveCloudSchoolDoc(uid, s, idn);
  }
  await saveCloudWorkspaceDoc(uid, bundle.activeSchoolId, bundle.campusItems, bundle.teachers);
  for (const tk of bundle.tasks.slice(0, 100)) {
    await saveCloudTaskDoc(uid, tk);
  }
}

export async function loadFullCloudBundle(
  uid: string,
): Promise<CloudSchoolBundle | null> {
  const safeUid = sanitizeCloudId(uid, 'owner', 128);

  let schoolsSnap;
  try {
    const q = query(
      collection(db, 'schools'),
      where('ownerId', '==', safeUid),
      limit(30),
    );
    schoolsSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'schools');
  }

  let wsSnap;
  try {
    wsSnap = await getDoc(doc(db, 'campusWorkspaces', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `campusWorkspaces/${safeUid}`);
  }

  let tasksSnap;
  try {
    const q = query(
      collection(db, 'tasks'),
      where('ownerId', '==', safeUid),
      limit(100),
    );
    tasksSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tasks');
  }

  if (schoolsSnap.empty && !wsSnap.exists() && tasksSnap.empty) {
    return null;
  }

  const schools: SchoolInstance[] = [];
  const schoolIdentities: Record<string, SchoolIdentity> = {};

  schoolsSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const sId = String(d.schoolId || d.id || docSnap.id);
    schools.push({
      id: sId,
      namaSekolah: String(d.namaSekolah || DEFAULT_SCHOOL_IDENTITY.namaSekolah),
      npsn: String(d.npsn || ''),
      jenjang:
        d.jenjang === 'SMP' || d.jenjang === 'SMA' || d.jenjang === 'SMK' ? d.jenjang : 'SD',
      logoDinasUrl: typeof d.logoDinasUrl === 'string' ? d.logoDinasUrl : undefined,
      logoTutWuriUrl: typeof d.logoTutWuriUrl === 'string' ? d.logoTutWuriUrl : undefined,
      logoSekolahUrl: typeof d.logoSekolahUrl === 'string' ? d.logoSekolahUrl : undefined,
      googleDriveFolderUrl:
        typeof d.googleDriveFolderUrl === 'string' ? d.googleDriveFolderUrl : undefined,
      googleDriveEmail:
        typeof d.googleDriveEmail === 'string' ? d.googleDriveEmail : undefined,
      kecamatan: typeof d.kecamatan === 'string' ? d.kecamatan : undefined,
      kabupaten: typeof d.kabupaten === 'string' ? d.kabupaten : undefined,
      alamat: typeof d.alamat === 'string' ? d.alamat : undefined,
      lat: typeof d.lat === 'number' ? d.lat : undefined,
      lng: typeof d.lng === 'number' ? d.lng : undefined,
      placeId: typeof d.placeId === 'string' ? d.placeId : undefined,
      dioramaSlotId: typeof d.dioramaSlotId === 'string' ? d.dioramaSlotId : undefined,
      workStart: String(d.workStart || '06:30'),
      workEnd: String(d.workEnd || '16:00'),
      showTeachersAfterHours:
        typeof d.showTeachersAfterHours === 'boolean' ? d.showTeachersAfterHours : true,
      studentCount: typeof d.studentCount === 'number' ? d.studentCount : 24,
      uniformTeacher:
        d.uniformTeacher === 'khaki' ||
        d.uniformTeacher === 'korpri' ||
        d.uniformTeacher === 'pgri'
          ? d.uniformTeacher
          : 'auto',
      uniformPjok:
        d.uniformPjok === 'khaki' || d.uniformPjok === 'korpri' || d.uniformPjok === 'pgri'
          ? d.uniformPjok
          : 'pjok',
    });

    schoolIdentities[sId] = {
      ...DEFAULT_SCHOOL_IDENTITY,
      kopBaris1: String(d.kopBaris1 || DEFAULT_SCHOOL_IDENTITY.kopBaris1),
      kopBaris2: String(d.kopBaris2 || DEFAULT_SCHOOL_IDENTITY.kopBaris2),
      namaSekolah: String(d.namaSekolah || DEFAULT_SCHOOL_IDENTITY.namaSekolah),
      npsn: String(d.npsn || ''),
      alamat: String(d.alamat || DEFAULT_SCHOOL_IDENTITY.alamat),
      kontak: String(d.kontak || DEFAULT_SCHOOL_IDENTITY.kontak),
      kota: String(d.kota || DEFAULT_SCHOOL_IDENTITY.kota),
      kepalaSekolah: String(d.kepalaSekolah || DEFAULT_SCHOOL_IDENTITY.kepalaSekolah),
      nipKepalaSekolah: String(d.nipKepalaSekolah || DEFAULT_SCHOOL_IDENTITY.nipKepalaSekolah),
      tahunAjaran: String(d.tahunAjaran || DEFAULT_SCHOOL_IDENTITY.tahunAjaran),
      semesterDefault: d.semesterDefault === 'Genap (2)' ? 'Genap (2)' : 'Ganjil (1)',
      tanggalPenetapan: String(d.tanggalPenetapan || DEFAULT_SCHOOL_IDENTITY.tanggalPenetapan),
      logoPreset:
        d.logoPreset === 'tutwuri' ||
        d.logoPreset === 'buku' ||
        d.logoPreset === 'gedung' ||
        d.logoPreset === 'custom'
          ? d.logoPreset
          : 'tutwuri',
      logoDinasUrl: typeof d.logoDinasUrl === 'string' ? d.logoDinasUrl : undefined,
      logoTutWuriUrl: typeof d.logoTutWuriUrl === 'string' ? d.logoTutWuriUrl : undefined,
      logoSekolahUrl: typeof d.logoSekolahUrl === 'string' ? d.logoSekolahUrl : undefined,
      customLogoDataUrl: typeof d.logoSekolahUrl === 'string' ? d.logoSekolahUrl : undefined,
      googleDriveFolderUrl:
        typeof d.googleDriveFolderUrl === 'string' ? d.googleDriveFolderUrl : undefined,
    };
  });

  const wsData = wsSnap.exists() ? wsSnap.data() : null;
  const campusItems = Array.isArray(wsData?.campusItems)
    ? (wsData.campusItems as CampusItem[])
    : [];
  const teachers = Array.isArray(wsData?.teachers)
    ? (wsData.teachers as TeacherProfile[])
    : [];
  const activeSchoolId =
    typeof wsData?.activeSchoolId === 'string' && schools.some((s) => s.id === wsData.activeSchoolId)
      ? wsData.activeSchoolId
      : schools[0]?.id || 'school-1';

  const tasks: TeacherTask[] = [];
  tasksSnap.forEach((docSnap) => {
    const d = docSnap.data();
    tasks.push({
      id: String(d.taskId || d.id || docSnap.id),
      teacherId: String(d.teacherId || ''),
      title: String(d.title || 'Perangkat Ajar'),
      subject: String(d.subject || ''),
      phase: String(d.phase || ''),
      gradeLevel: String(d.gradeLevel || ''),
      semester: String(d.semester || ''),
      topic: String(d.topic || ''),
      alokasiWaktu: String(d.alokasiWaktu || ''),
      modelPembelajaran: String(d.modelPembelajaran || ''),
      selectedComponents: Array.isArray(d.selectedComponents)
        ? (d.selectedComponents as DocComponentId[])
        : ['modul_ajar'],
      extraInstructions: String(d.extraInstructions || ''),
      status:
        d.status === 'queued' ||
        d.status === 'active' ||
        d.status === 'review' ||
        d.status === 'done' ||
        d.status === 'error'
          ? d.status
          : 'review',
      generatedSections:
        d.generatedSections && typeof d.generatedSections === 'object'
          ? (d.generatedSections as Partial<Record<DocComponentId, string>>)
          : {},
      reviewNote: typeof d.reviewNote === 'string' ? d.reviewNote : undefined,
      reviewedBy: typeof d.reviewedBy === 'string' ? d.reviewedBy : undefined,
      reviewedAt: typeof d.reviewedAt === 'string' ? d.reviewedAt : undefined,
      createdAt:
        typeof d.clientCreatedAt === 'string' ? d.clientCreatedAt : new Date().toISOString(),
      updatedAt:
        typeof d.clientUpdatedAt === 'string' ? d.clientUpdatedAt : new Date().toISOString(),
    });
  });

  return {
    schools,
    schoolIdentities,
    activeSchoolId,
    campusItems,
    teachers,
    tasks,
  };
}
