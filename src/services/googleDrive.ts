import { SchoolInstance, TeacherProfile } from '../types/school';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export type EmployeeDocCategoryId = 'identitas' | 'sk' | 'ijazah' | 'administrasi';

export interface EmployeeDocCategoryMeta {
  id: EmployeeDocCategoryId;
  label: string;
  shortLabel: string;
  examples: string;
}

export const EMPLOYEE_DOC_CATEGORIES: EmployeeDocCategoryMeta[] = [
  {
    id: 'identitas',
    label: 'Identitas Diri',
    shortLabel: 'Identitas',
    examples: 'KTP, KK, NPWP, BPJS, Pas Foto',
  },
  {
    id: 'sk',
    label: 'SK & Kepegawaian',
    shortLabel: 'SK & Tugas',
    examples: 'SK Pengangkatan, SK Berkala, SPMT, Kontrak Kerja',
  },
  {
    id: 'ijazah',
    label: 'Ijazah & Sertifikasi',
    shortLabel: 'Ijazah',
    examples: 'Ijazah Terakhir, Transkrip, Serdik, NUPTK/NRG',
  },
  {
    id: 'administrasi',
    label: 'Kinerja & Administrasi',
    shortLabel: 'Administrasi',
    examples: 'SKP/PKG, Surat Tugas, Sertifikat Diklat, Lainnya',
  },
];

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  iconLink?: string;
  thumbnailLink?: string;
  parents?: string[];
  appProperties?: Record<string, string>;
}

export interface InstitutionDriveWorkspace {
  schoolFolder: DriveFileItem;
  bankRootFolder: DriveFileItem;
  createdNewSchoolFolder: boolean;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Sesi akses Google Drive telah kedaluwarsa. Silakan hubungkan ulang akun Google.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export class DriveApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

function escapeDriveQueryValue(val: string): string {
  return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function parseDriveFolderId(rawUrlOrId?: string): string | null {
  const raw = String(rawUrlOrId || '').trim();
  if (!raw) return null;

  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch?.[1]) return folderMatch[1];

  const idParamMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParamMatch?.[1]) return idParamMatch[1];

  if (/^[a-zA-Z0-9_-]{10,120}$/.test(raw)) {
    return raw;
  }

  return null;
}

export function formatDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

export function buildEmployeeFolderName(teacher: TeacherProfile): string {
  const cleanName = teacher.name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  const identifier = teacher.nip && teacher.nip.trim() && teacher.nip.trim() !== '-'
    ? teacher.nip.replace(/[\\/:*?"<>|]/g, '').trim()
    : teacher.id;
  return `${cleanName} - ${identifier}`.slice(0, 120);
}

export function inferCategoryFromFile(file: DriveFileItem): EmployeeDocCategoryId {
  const propCat = file.appProperties?.docCategory;
  if (
    propCat === 'identitas' ||
    propCat === 'sk' ||
    propCat === 'ijazah' ||
    propCat === 'administrasi'
  ) {
    return propCat;
  }
  const lower = file.name.toLowerCase();
  if (/(ktp|kk|kartu keluarga|npwp|bpjs|nik|pas ?foto|akte|akta|identitas)/.test(lower)) {
    return 'identitas';
  }
  if (/(\bsk\b|sk_|spmt|kontrak|pengangkatan|berkala|pangkat|cpns|pppk|gtt|gty|mutasi)/.test(lower)) {
    return 'sk';
  }
  if (/(ijazah|transkrip|serdik|sertifikat pendidik|nuptk|nrg|akreditasi|gelar)/.test(lower)) {
    return 'ijazah';
  }
  return 'administrasi';
}

export function formatBytes(sizeStr?: string): string {
  const num = Number(sizeStr);
  if (!Number.isFinite(num) || num <= 0) return '-';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function driveJsonRequest<T>(
  url: string,
  token: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => null)) as
      | { error?: { message?: string; code?: number } }
      | null;
    const apiMessage = errPayload?.error?.message || `Google Drive API error (${res.status})`;
    if (res.status === 403 && /insufficient|scope|permission/i.test(apiMessage)) {
      throw new DriveAuthExpiredError(
        'Izin Google Drive belum aktif pada akun ini. Silakan hubungkan ulang akun Google Anda.',
      );
    }
    throw new DriveApiError(res.status, apiMessage);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

const FILE_FIELDS =
  'id,name,mimeType,size,modifiedTime,createdTime,webViewLink,webContentLink,iconLink,thumbnailLink,parents,appProperties';

export async function getDriveItemMetadata(
  token: string,
  fileId: string,
): Promise<DriveFileItem> {
  const url = `${DRIVE_API_BASE}/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(FILE_FIELDS)}&supportsAllDrives=true`;
  return driveJsonRequest<DriveFileItem>(url, token);
}

export async function listDriveFolderChildren(
  token: string,
  folderId: string,
  options?: { foldersOnly?: boolean; filesOnly?: boolean },
): Promise<DriveFileItem[]> {
  let q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`;
  if (options?.foldersOnly) {
    q += ` and mimeType = '${FOLDER_MIME}'`;
  } else if (options?.filesOnly) {
    q += ` and mimeType != '${FOLDER_MIME}'`;
  }

  const allFiles: DriveFileItem[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      q,
      fields: `nextPageToken,files(${FILE_FIELDS})`,
      orderBy: 'folder,name',
      pageSize: '200',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await driveJsonRequest<{
      files?: DriveFileItem[];
      nextPageToken?: string;
    }>(`${DRIVE_API_BASE}?${params.toString()}`, token);

    if (Array.isArray(data.files)) {
      allFiles.push(...data.files);
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return allFiles;
}

export async function createDriveFolder(
  token: string,
  name: string,
  parentId?: string,
  appProperties?: Record<string, string>,
): Promise<DriveFileItem> {
  const body: Record<string, unknown> = {
    name: name.trim(),
    mimeType: FOLDER_MIME,
  };
  if (parentId) body.parents = [parentId];
  if (appProperties) body.appProperties = appProperties;

  const url = `${DRIVE_API_BASE}?fields=${encodeURIComponent(FILE_FIELDS)}&supportsAllDrives=true`;
  return driveJsonRequest<DriveFileItem>(url, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function findFolderByQuery(
  token: string,
  q: string,
): Promise<DriveFileItem | null> {
  const params = new URLSearchParams({
    q,
    fields: `files(${FILE_FIELDS})`,
    pageSize: '10',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const data = await driveJsonRequest<{ files?: DriveFileItem[] }>(
    `${DRIVE_API_BASE}?${params.toString()}`,
    token,
  );
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function resolveInstitutionDriveWorkspace(
  token: string,
  school: SchoolInstance,
  overrideFolderUrl?: string,
): Promise<InstitutionDriveWorkspace> {
  const BANK_FOLDER_NAME = 'Bank Identitas & Administrasi Karyawan';
  const rawUrl = overrideFolderUrl ?? school.googleDriveFolderUrl;
  const linkedFolderId = parseDriveFolderId(rawUrl);

  if (linkedFolderId) {
    const schoolFolder = await getDriveItemMetadata(token, linkedFolderId);
    if (schoolFolder.mimeType !== FOLDER_MIME) {
      throw new DriveApiError(
        400,
        'Link Google Drive instansi bukan berupa Folder Google Drive.',
      );
    }

    if (
      schoolFolder.name.toLowerCase().includes('bank identitas') ||
      schoolFolder.appProperties?.role === 'employee-bank-root'
    ) {
      return {
        schoolFolder,
        bankRootFolder: schoolFolder,
        createdNewSchoolFolder: false,
      };
    }

    const existingSubfolder =
      (await findFolderByQuery(
        token,
        `'${escapeDriveQueryValue(schoolFolder.id)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false and appProperties has { key='role' and value='employee-bank-root' }`,
      )) ||
      (await findFolderByQuery(
        token,
        `'${escapeDriveQueryValue(schoolFolder.id)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false and name = '${escapeDriveQueryValue(BANK_FOLDER_NAME)}'`,
      ));

    const bankRootFolder =
      existingSubfolder ||
      (await createDriveFolder(token, BANK_FOLDER_NAME, schoolFolder.id, {
        app: 'ruang-guru-ai',
        role: 'employee-bank-root',
        schoolId: school.id,
      }));

    return {
      schoolFolder,
      bankRootFolder,
      createdNewSchoolFolder: false,
    };
  }

  const autoFolderName = `${BANK_FOLDER_NAME} - ${school.namaSekolah}`.slice(0, 120);
  const existingAutoFolder =
    (await findFolderByQuery(
      token,
      `mimeType = '${FOLDER_MIME}' and trashed = false and appProperties has { key='schoolId' and value='${escapeDriveQueryValue(school.id)}' } and appProperties has { key='role' and value='employee-bank-root' }`,
    )) ||
    (await findFolderByQuery(
      token,
      `mimeType = '${FOLDER_MIME}' and trashed = false and name = '${escapeDriveQueryValue(autoFolderName)}'`,
    ));

  if (existingAutoFolder) {
    return {
      schoolFolder: existingAutoFolder,
      bankRootFolder: existingAutoFolder,
      createdNewSchoolFolder: !school.googleDriveFolderUrl,
    };
  }

  const createdFolder = await createDriveFolder(token, autoFolderName, undefined, {
    app: 'ruang-guru-ai',
    role: 'employee-bank-root',
    schoolId: school.id,
  });

  return {
    schoolFolder: createdFolder,
    bankRootFolder: createdFolder,
    createdNewSchoolFolder: true,
  };
}

export async function findEmployeeDriveFolder(
  token: string,
  bankRootFolderId: string,
  teacher: TeacherProfile,
  existingChildren?: DriveFileItem[],
): Promise<DriveFileItem | null> {
  const expectedName = buildEmployeeFolderName(teacher);
  if (existingChildren) {
    const byProp = existingChildren.find(
      (f) => f.mimeType === FOLDER_MIME && f.appProperties?.teacherId === teacher.id,
    );
    if (byProp) return byProp;
    const byName = existingChildren.find(
      (f) =>
        f.mimeType === FOLDER_MIME &&
        (f.name.toLowerCase() === expectedName.toLowerCase() ||
          f.name.toLowerCase() === teacher.name.toLowerCase()),
    );
    return byName || null;
  }

  const byProp = await findFolderByQuery(
    token,
    `'${escapeDriveQueryValue(bankRootFolderId)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false and appProperties has { key='teacherId' and value='${escapeDriveQueryValue(teacher.id)}' }`,
  );
  if (byProp) return byProp;

  return findFolderByQuery(
    token,
    `'${escapeDriveQueryValue(bankRootFolderId)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false and name = '${escapeDriveQueryValue(expectedName)}'`,
  );
}

export async function ensureEmployeeDriveFolder(
  token: string,
  bankRootFolderId: string,
  schoolId: string,
  teacher: TeacherProfile,
  existingChildren?: DriveFileItem[],
): Promise<DriveFileItem> {
  const existing = await findEmployeeDriveFolder(
    token,
    bankRootFolderId,
    teacher,
    existingChildren,
  );
  if (existing) return existing;

  return createDriveFolder(token, buildEmployeeFolderName(teacher), bankRootFolderId, {
    app: 'ruang-guru-ai',
    role: 'employee-folder',
    schoolId,
    teacherId: teacher.id,
  });
}

export async function uploadEmployeeDriveFile(
  token: string,
  parentFolderId: string,
  file: File,
  metadata: {
    schoolId: string;
    teacherId: string;
    docCategory: EmployeeDocCategoryId;
    customFileName?: string;
  },
): Promise<DriveFileItem> {
  const boundary = `-------rgai_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const targetName = (metadata.customFileName || file.name).trim() || file.name;
  const contentType = file.type || 'application/octet-stream';

  const metaJson = JSON.stringify({
    name: targetName,
    parents: [parentFolderId],
    appProperties: {
      app: 'ruang-guru-ai',
      schoolId: metadata.schoolId,
      teacherId: metadata.teacherId,
      docCategory: metadata.docCategory,
    },
  });

  const body = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaJson}\r\n`,
      `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
      file,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` },
  );

  const url = `${DRIVE_UPLOAD_BASE}?uploadType=multipart&fields=${encodeURIComponent(FILE_FIELDS)}&supportsAllDrives=true`;
  return driveJsonRequest<DriveFileItem>(url, token, {
    method: 'POST',
    body,
  });
}

export async function overwriteEmployeeDriveFile(
  token: string,
  fileId: string,
  file: File,
  metadata?: {
    name?: string;
    docCategory?: EmployeeDocCategoryId;
  },
): Promise<DriveFileItem> {
  const boundary = `-------rgai_patch_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const contentType = file.type || 'application/octet-stream';
  const metaBody: Record<string, unknown> = {};
  if (metadata?.name?.trim()) metaBody.name = metadata.name.trim();
  if (metadata?.docCategory) {
    metaBody.appProperties = { docCategory: metadata.docCategory };
  }

  const body = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metaBody)}\r\n`,
      `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
      file,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` },
  );

  const url = `${DRIVE_UPLOAD_BASE}/${encodeURIComponent(fileId)}?uploadType=multipart&fields=${encodeURIComponent(FILE_FIELDS)}&supportsAllDrives=true`;
  return driveJsonRequest<DriveFileItem>(url, token, {
    method: 'PATCH',
    body,
  });
}

export async function updateDriveFileMetadata(
  token: string,
  fileId: string,
  patch: {
    name?: string;
    docCategory?: EmployeeDocCategoryId;
  },
): Promise<DriveFileItem> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined && patch.name.trim()) {
    body.name = patch.name.trim();
  }
  if (patch.docCategory) {
    body.appProperties = { docCategory: patch.docCategory };
  }
  const url = `${DRIVE_API_BASE}/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(FILE_FIELDS)}&supportsAllDrives=true`;
  return driveJsonRequest<DriveFileItem>(url, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function deleteDriveFile(
  token: string,
  fileId: string,
  mode: 'trash' | 'permanent' = 'trash',
): Promise<void> {
  if (mode === 'permanent') {
    const url = `${DRIVE_API_BASE}/${encodeURIComponent(fileId)}?supportsAllDrives=true`;
    await driveJsonRequest<void>(url, token, { method: 'DELETE' });
    return;
  }

  const url = `${DRIVE_API_BASE}/${encodeURIComponent(fileId)}?supportsAllDrives=true`;
  await driveJsonRequest<DriveFileItem>(url, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  });
}

export async function downloadDriveFile(
  token: string,
  fileId: string,
  fileName: string,
): Promise<void> {
  const url = `${DRIVE_API_BASE}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    throw new DriveApiError(res.status, `Gagal mengunduh file dari Google Drive (${res.status}).`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
