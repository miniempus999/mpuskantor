import {
  CampusItem,
  ExamPackage,
  ExamQuestionItem,
  SchoolIdentity,
  SchoolInstance,
  TeacherProfile,
  TeacherTask,
  WeeklyRosterEntry,
} from '../types/school';

export interface SchoolBackupBundle {
  version: number;
  exportedAt: string;
  schools: SchoolInstance[];
  schoolIdentities: Record<string, SchoolIdentity>;
  activeSchoolId: string;
  campusItems: CampusItem[];
  teachers: TeacherProfile[];
  tasks: TeacherTask[];
  weeklyRoster?: WeeklyRosterEntry[];
  examQuestions?: ExamQuestionItem[];
  examPackages?: ExamPackage[];
}

export function exportSchoolBackupJson(bundle: Omit<SchoolBackupBundle, 'version' | 'exportedAt'>) {
  const payload: SchoolBackupBundle = {
    version: 2,
    exportedAt: new Date().toISOString(),
    ...bundle,
  };
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const activeName =
    bundle.schools.find((s) => s.id === bundle.activeSchoolId)?.namaSekolah || 'sekolah';
  const slug = activeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'sekolah';
  const datePart = new Date().toISOString().slice(0, 10);

  const a = document.createElement('a');
  a.href = url;
  a.download = `cadangan-ruang-guru-${slug}-${datePart}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parseSchoolBackupFile(file: File): Promise<SchoolBackupBundle> {
  if (file.size > 7 * 1024 * 1024) {
    throw new Error('Ukuran file cadangan melebihi batas maksimal 7 MB.');
  }
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('File tidak berisi JSON yang valid.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Format file cadangan tidak dikenali.');
  }
  const obj = parsed as Partial<SchoolBackupBundle>;
  if (!Array.isArray(obj.schools) || obj.schools.length === 0) {
    throw new Error('File cadangan tidak memiliki data instansi sekolah.');
  }
  if (!Array.isArray(obj.campusItems) || !Array.isArray(obj.teachers) || !Array.isArray(obj.tasks)) {
    throw new Error('Data tata letak kampus, guru, atau perangkat ajar tidak lengkap dalam file cadangan.');
  }
  const schoolIdentities =
    obj.schoolIdentities && typeof obj.schoolIdentities === 'object' ? obj.schoolIdentities : {};
  const activeSchoolId =
    typeof obj.activeSchoolId === 'string' && obj.schools.some((s) => s.id === obj.activeSchoolId)
      ? obj.activeSchoolId
      : obj.schools[0].id;

  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    schools: obj.schools,
    schoolIdentities,
    activeSchoolId,
    campusItems: obj.campusItems,
    teachers: obj.teachers,
    tasks: obj.tasks,
    weeklyRoster: Array.isArray(obj.weeklyRoster) ? obj.weeklyRoster : undefined,
    examQuestions: Array.isArray(obj.examQuestions) ? obj.examQuestions : undefined,
    examPackages: Array.isArray(obj.examPackages) ? obj.examPackages : undefined,
  };
}
