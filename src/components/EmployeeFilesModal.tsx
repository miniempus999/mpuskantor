import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Archive,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderCheck,
  FolderCog,
  FolderOpen,
  FolderPlus,
  HardDrive,
  IdCard,
  Loader2,
  LogOut,
  Pencil,
  RefreshCw,
  Replace,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { SchoolInstance, TeacherProfile } from '../types/school';
import {
  clearWorkspaceAccessToken,
  getWorkspaceAccessToken,
  googleWorkspaceSignIn,
  initWorkspaceAuth,
  logoutGoogleWorkspace,
} from '../firebase';
import {
  buildEmployeeFolderName,
  deleteDriveFile,
  downloadDriveFile,
  DriveApiError,
  DriveAuthExpiredError,
  DriveFileItem,
  EMPLOYEE_DOC_CATEGORIES,
  EmployeeDocCategoryId,
  ensureEmployeeDriveFolder,
  findEmployeeDriveFolder,
  formatBytes,
  formatDriveFolderUrl,
  inferCategoryFromFile,
  InstitutionDriveWorkspace,
  listDriveFolderChildren,
  overwriteEmployeeDriveFile,
  parseDriveFolderId,
  resolveInstitutionDriveWorkspace,
  updateDriveFileMetadata,
  uploadEmployeeDriveFile,
} from '../services/googleDrive';
import { ActiveSession } from './AccountLoginModal';

interface EmployeeFilesModalProps {
  open: boolean;
  session: ActiveSession;
  schools: SchoolInstance[];
  activeSchoolId: string;
  teachers: TeacherProfile[];
  canManageAllEmployees: boolean;
  onSelectSchool?: (schoolId: string) => void;
  onUpdateSchoolDriveConfig: (
    schoolId: string,
    patch: { googleDriveFolderUrl?: string; googleDriveEmail?: string },
  ) => void;
  onUpdateTeacherProfile?: (teacherId: string, patch: Partial<TeacherProfile>) => void;
  onClose: () => void;
}

type ConfirmActionState =
  | {
      kind: 'delete';
      file: DriveFileItem;
      permanent: boolean;
    }
  | {
      kind: 'overwrite';
      existingFile: DriveFileItem;
      newFile: File;
      docCategory: EmployeeDocCategoryId;
    }
  | {
      kind: 'rename';
      file: DriveFileItem;
      nextName: string;
      nextCategory: EmployeeDocCategoryId;
    }
  | {
      kind: 'batch_folders';
      missingTeachers: TeacherProfile[];
    }
  | {
      kind: 'link_school_folder';
      nextUrl: string;
    };

function OfficialGoogleSignInButton({
  onClick,
  loading,
  label = 'Sign in with Google',
}: {
  onClick: () => void;
  loading: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="gsi-material-button inline-flex items-center justify-center rounded-md border border-[#747775] bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f] shadow-sm transition-all hover:bg-[#f8f9fa] hover:shadow active:bg-[#eeeeee] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <div className="gsi-material-button-content-wrapper flex items-center gap-3">
        <div className="gsi-material-button-icon h-5 w-5 shrink-0">
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            className="block h-5 w-5"
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
            <path fill="none" d="M0 0h48v48H0z" />
          </svg>
        </div>
        <span className="gsi-material-button-contents whitespace-nowrap">
          {loading ? 'Menghubungkan...' : label}
        </span>
      </div>
    </button>
  );
}

function FileTypeIcon({ mimeType }: { mimeType: string }) {
  if (mimeType.startsWith('image/')) {
    return <FileImage className="h-4 w-4 text-[#0284c7]" />;
  }
  if (
    mimeType.includes('spreadsheet') ||
    mimeType.includes('excel') ||
    mimeType.includes('csv')
  ) {
    return <FileSpreadsheet className="h-4 w-4 text-[#15803d]" />;
  }
  if (mimeType.includes('zip') || mimeType.includes('archive')) {
    return <FileArchive className="h-4 w-4 text-[#b45309]" />;
  }
  return <FileText className="h-4 w-4 text-[#b91c1c]" />;
}

export const EmployeeFilesModal: React.FC<EmployeeFilesModalProps> = ({
  open,
  session,
  schools,
  activeSchoolId,
  teachers,
  canManageAllEmployees,
  onSelectSchool,
  onUpdateSchoolDriveConfig,
  onUpdateTeacherProfile,
  onClose,
}) => {
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(activeSchoolId);
  useEffect(() => {
    if (open) {
      setSelectedSchoolId(activeSchoolId);
    }
  }, [open, activeSchoolId]);

  const targetSchool = useMemo(
    () => schools.find((s) => s.id === selectedSchoolId) || schools[0],
    [schools, selectedSchoolId],
  );

  // Google Workspace OAuth State (strictly in-memory access token)
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(true);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const existingToken = getWorkspaceAccessToken();
    if (existingToken) {
      setDriveToken(existingToken);
      setNeedsAuth(false);
      setIsCheckingAuth(false);
    }
    const unsubscribe = initWorkspaceAuth(
      (signedInUser, accessToken) => {
        setGoogleUser(signedInUser);
        setDriveToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        setAuthNotice(null);
      },
      () => {
        setGoogleUser(null);
        setDriveToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  // Institution & Employee Drive State
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<InstitutionDriveWorkspace | null>(null);
  const [rootSubfolders, setRootSubfolders] = useState<DriveFileItem[]>([]);
  const [employeeFolderMap, setEmployeeFolderMap] = useState<Record<string, DriveFileItem>>({});

  // Employee Directory & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null);

  // Active Employee Drive Folder & Files
  const [employeeFilesLoading, setEmployeeFilesLoading] = useState(false);
  const [employeeFilesError, setEmployeeFilesError] = useState<string | null>(null);
  const [activeEmployeeFolder, setActiveEmployeeFolder] = useState<DriveFileItem | null>(null);
  const [employeeFiles, setEmployeeFiles] = useState<DriveFileItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | EmployeeDocCategoryId>('all');

  // Upload & Action States
  const [uploadCategory, setUploadCategory] = useState<EmployeeDocCategoryId>('identitas');
  const [uploadPrefix, setUploadPrefix] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // School Folder & Account Linking Form
  const [showFolderSettings, setShowFolderSettings] = useState(false);
  const [folderUrlDraft, setFolderUrlDraft] = useState('');
  const [driveEmailDraft, setDriveEmailDraft] = useState('');

  // Inline Employee Identity Editor
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [idDraft, setIdDraft] = useState({
    nip: '',
    nuptk: '',
    pangkat: '',
    golongan: '',
    employmentStatus: 'PNS' as NonNullable<TeacherProfile['employmentStatus']>,
    education: '',
    phone: '',
    email: '',
  });

  // Explicit Confirmation Modal State (for ALL mutating/destructive Drive calls)
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetRef = useRef<DriveFileItem | null>(null);

  // Scoped employees for the selected institution
  const schoolEmployees = useMemo(() => {
    if (!targetSchool) return [];
    const bySchool = teachers.filter(
      (t) => !t.schoolId || t.schoolId === targetSchool.id,
    );
    if (session.authenticated && session.role === 'guru' && session.teacherId) {
      return bySchool.filter((t) => t.id === session.teacherId);
    }
    return bySchool;
  }, [teachers, targetSchool, session]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schoolEmployees.filter((t) => {
      if (statusFilter !== 'all' && (t.employmentStatus || 'GTT / Honorer') !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.nip || '').toLowerCase().includes(q) ||
        (t.nuptk || '').toLowerCase().includes(q) ||
        t.role.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q)
      );
    });
  }, [schoolEmployees, searchQuery, statusFilter]);

  useEffect(() => {
    if (!open) return;
    if (
      selectedTeacherId &&
      schoolEmployees.some((t) => t.id === selectedTeacherId)
    ) {
      return;
    }
    setSelectedTeacherId(schoolEmployees[0]?.id || null);
  }, [open, schoolEmployees, selectedTeacherId]);

  const activeEmployee = useMemo(
    () => schoolEmployees.find((t) => t.id === selectedTeacherId) || null,
    [schoolEmployees, selectedTeacherId],
  );

  useEffect(() => {
    if (!activeEmployee) return;
    setEditingIdentity(false);
    setIdDraft({
      nip: activeEmployee.nip || '',
      nuptk: activeEmployee.nuptk || '',
      pangkat: activeEmployee.pangkat || '',
      golongan: activeEmployee.golongan || '',
      employmentStatus: activeEmployee.employmentStatus || 'GTT / Honorer',
      education: activeEmployee.education || '',
      phone: activeEmployee.phone || '',
      email: activeEmployee.email || '',
    });
  }, [activeEmployee]);

  useEffect(() => {
    if (targetSchool) {
      setFolderUrlDraft(targetSchool.googleDriveFolderUrl || '');
      setDriveEmailDraft(targetSchool.googleDriveEmail || '');
    }
  }, [targetSchool]);

  const handleDriveAuthFailure = useCallback((err: unknown): boolean => {
    if (err instanceof DriveAuthExpiredError) {
      clearWorkspaceAccessToken();
      setDriveToken(null);
      setNeedsAuth(true);
      setAuthNotice(err.message);
      return true;
    }
    return false;
  }, []);

  const loadInstitutionDrive = useCallback(
    async (tokenOverride?: string, urlOverride?: string) => {
      const token = tokenOverride ?? driveToken;
      if (!token || !targetSchool) return;

      setWorkspaceLoading(true);
      setWorkspaceError(null);
      try {
        const ws = await resolveInstitutionDriveWorkspace(token, targetSchool, urlOverride);
        setWorkspace(ws);

        if (ws.createdNewSchoolFolder && !targetSchool.googleDriveFolderUrl) {
          const folderUrl =
            ws.schoolFolder.webViewLink || formatDriveFolderUrl(ws.schoolFolder.id);
          onUpdateSchoolDriveConfig(targetSchool.id, { googleDriveFolderUrl: folderUrl });
          setFolderUrlDraft(folderUrl);
        }

        const folders = await listDriveFolderChildren(token, ws.bankRootFolder.id, {
          foldersOnly: true,
        });
        setRootSubfolders(folders);

        const nextMap: Record<string, DriveFileItem> = {};
        for (const emp of schoolEmployees) {
          const matched = await findEmployeeDriveFolder(
            token,
            ws.bankRootFolder.id,
            emp,
            folders,
          );
          if (matched) nextMap[emp.id] = matched;
        }
        setEmployeeFolderMap(nextMap);
      } catch (err) {
        if (handleDriveAuthFailure(err)) return;
        const msg =
          err instanceof DriveApiError || err instanceof Error
            ? err.message
            : 'Gagal memuat folder Google Drive instansi.';
        setWorkspaceError(msg);
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [driveToken, targetSchool, schoolEmployees, handleDriveAuthFailure, onUpdateSchoolDriveConfig],
  );

  useEffect(() => {
    if (!open || needsAuth || !driveToken || !targetSchool) return;
    void loadInstitutionDrive(driveToken);
  }, [open, needsAuth, driveToken, targetSchool?.id]);

  const loadActiveEmployeeFiles = useCallback(
    async (folderMapOverride?: Record<string, DriveFileItem>) => {
      if (!open || needsAuth || !driveToken || !workspace || !activeEmployee) {
        setEmployeeFiles([]);
        setActiveEmployeeFolder(null);
        return;
      }

      setEmployeeFilesLoading(true);
      setEmployeeFilesError(null);
      try {
        const mapped = (folderMapOverride ?? employeeFolderMap)[activeEmployee.id];
        const folder =
          mapped ||
          (await findEmployeeDriveFolder(
            driveToken,
            workspace.bankRootFolder.id,
            activeEmployee,
            rootSubfolders,
          ));

        setActiveEmployeeFolder(folder);
        if (!folder) {
          setEmployeeFiles([]);
          return;
        }

        const files = await listDriveFolderChildren(driveToken, folder.id, {
          filesOnly: true,
        });
        setEmployeeFiles(files);
      } catch (err) {
        if (handleDriveAuthFailure(err)) return;
        const msg =
          err instanceof DriveApiError || err instanceof Error
            ? err.message
            : 'Gagal memuat berkas karyawan dari Google Drive.';
        setEmployeeFilesError(msg);
      } finally {
        setEmployeeFilesLoading(false);
      }
    },
    [
      open,
      needsAuth,
      driveToken,
      workspace,
      activeEmployee,
      employeeFolderMap,
      rootSubfolders,
      handleDriveAuthFailure,
    ],
  );

  useEffect(() => {
    void loadActiveEmployeeFiles();
  }, [activeEmployee?.id, workspace?.bankRootFolder.id, needsAuth, open]);

  const handleGoogleSignIn = async (explicitHint?: string) => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setWorkspaceError(null);
    const hint = (explicitHint ?? driveEmailDraft ?? targetSchool?.googleDriveEmail ?? '').trim();
    if (targetSchool && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hint)) {
      onUpdateSchoolDriveConfig(targetSchool.id, { googleDriveEmail: hint });
    }
    try {
      const result = await googleWorkspaceSignIn(hint || undefined);
      setGoogleUser(result.user);
      setDriveToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Login Google dibatalkan atau pop-up diblokir. Izinkan pop-up lalu coba lagi.';
      setAuthNotice(msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await logoutGoogleWorkspace();
    setGoogleUser(null);
    setDriveToken(null);
    setWorkspace(null);
    setEmployeeFiles([]);
    setActiveEmployeeFolder(null);
    setEmployeeFolderMap({});
    setNeedsAuth(true);
    setActionStatus(null);
    setActionError(null);
  };

  const handleCreateEmployeeFolderNow = async () => {
    if (!driveToken || !workspace || !targetSchool || !activeEmployee) return;
    setActionBusy(true);
    setActionError(null);
    setActionStatus(null);
    try {
      const folder = await ensureEmployeeDriveFolder(
        driveToken,
        workspace.bankRootFolder.id,
        targetSchool.id,
        activeEmployee,
        rootSubfolders,
      );
      setRootSubfolders((prev) =>
        prev.some((f) => f.id === folder.id) ? prev : [...prev, folder],
      );
      const nextMap = { ...employeeFolderMap, [activeEmployee.id]: folder };
      setEmployeeFolderMap(nextMap);
      setActiveEmployeeFolder(folder);
      setActionStatus(`Folder "${folder.name}" siap di Google Drive instansi.`);
      await loadActiveEmployeeFiles(nextMap);
    } catch (err) {
      if (handleDriveAuthFailure(err)) return;
      setActionError(
        err instanceof Error ? err.message : 'Gagal membuat folder karyawan di Google Drive.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleSelectFilesToUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0 || !driveToken || !workspace || !targetSchool || !activeEmployee) {
      return;
    }

    setActionError(null);
    setActionStatus(null);

    // Build target filename with optional prefix
    const cleanPrefix = uploadPrefix.trim().replace(/[\\/:*?"<>|]/g, '');
    const buildName = (orig: string) => (cleanPrefix ? `${cleanPrefix} - ${orig}` : orig);

    // Check if first file collides with an existing file in the folder; if so, require explicit overwrite confirmation!
    if (fileList.length === 1) {
      const targetName = buildName(fileList[0].name);
      const duplicate = employeeFiles.find(
        (f) => f.name.toLowerCase() === targetName.toLowerCase(),
      );
      if (duplicate) {
        setConfirmAction({
          kind: 'overwrite',
          existingFile: duplicate,
          newFile: fileList[0],
          docCategory: uploadCategory,
        });
        return;
      }
    }

    setActionBusy(true);
    try {
      let folder = activeEmployeeFolder;
      if (!folder) {
        folder = await ensureEmployeeDriveFolder(
          driveToken,
          workspace.bankRootFolder.id,
          targetSchool.id,
          activeEmployee,
          rootSubfolders,
        );
        setRootSubfolders((prev) =>
          prev.some((f) => f.id === folder!.id) ? prev : [...prev, folder!],
        );
        setEmployeeFolderMap((prev) => ({ ...prev, [activeEmployee.id]: folder! }));
        setActiveEmployeeFolder(folder);
      }

      let uploadedCount = 0;
      for (const file of fileList) {
        const uploaded = await uploadEmployeeDriveFile(driveToken, folder.id, file, {
          schoolId: targetSchool.id,
          teacherId: activeEmployee.id,
          docCategory: uploadCategory,
          customFileName: buildName(file.name),
        });
        uploadedCount += 1;
        setEmployeeFiles((prev) => [uploaded, ...prev]);
      }

      setUploadPrefix('');
      setActionStatus(
        `${uploadedCount} berkas berhasil diunggah ke folder Google Drive ${activeEmployee.name}.`,
      );
    } catch (err) {
      if (handleDriveAuthFailure(err)) return;
      setActionError(
        err instanceof Error ? err.message : 'Gagal mengunggah berkas ke Google Drive.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleSelectReplaceFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetFile = replaceTargetRef.current;
    replaceTargetRef.current = null;
    if (!file || !targetFile) return;

    setConfirmAction({
      kind: 'overwrite',
      existingFile: targetFile,
      newFile: file,
      docCategory: inferCategoryFromFile(targetFile),
    });
  };

  const handleDownloadFile = async (file: DriveFileItem) => {
    if (!driveToken) return;
    setActionError(null);
    try {
      await downloadDriveFile(driveToken, file.id, file.name);
    } catch (err) {
      if (handleDriveAuthFailure(err)) return;
      setActionError(
        err instanceof Error ? err.message : 'Gagal mengunduh file dari Google Drive.',
      );
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction || !driveToken) return;
    setActionBusy(true);
    setActionError(null);
    setActionStatus(null);
    try {
      if (confirmAction.kind === 'delete') {
        await deleteDriveFile(
          driveToken,
          confirmAction.file.id,
          confirmAction.permanent ? 'permanent' : 'trash',
        );
        setEmployeeFiles((prev) => prev.filter((f) => f.id !== confirmAction.file.id));
        setActionStatus(
          confirmAction.permanent
            ? `File "${confirmAction.file.name}" dihapus permanen dari Google Drive.`
            : `File "${confirmAction.file.name}" dipindahkan ke Sampah Google Drive.`,
        );
      } else if (confirmAction.kind === 'overwrite') {
        const updated = await overwriteEmployeeDriveFile(
          driveToken,
          confirmAction.existingFile.id,
          confirmAction.newFile,
          {
            name: confirmAction.existingFile.name,
            docCategory: confirmAction.docCategory,
          },
        );
        setEmployeeFiles((prev) =>
          prev.map((f) => (f.id === updated.id ? updated : f)),
        );
        setActionStatus(`File "${updated.name}" berhasil diperbarui di Google Drive.`);
      } else if (confirmAction.kind === 'rename') {
        const updated = await updateDriveFileMetadata(driveToken, confirmAction.file.id, {
          name: confirmAction.nextName,
          docCategory: confirmAction.nextCategory,
        });
        setEmployeeFiles((prev) =>
          prev.map((f) => (f.id === updated.id ? updated : f)),
        );
        setActionStatus(`Metadata file "${updated.name}" berhasil diperbarui.`);
      } else if (confirmAction.kind === 'batch_folders') {
        if (!workspace || !targetSchool) return;
        let created = 0;
        const nextMap = { ...employeeFolderMap };
        const addedFolders: DriveFileItem[] = [];
        for (const emp of confirmAction.missingTeachers) {
          const folder = await ensureEmployeeDriveFolder(
            driveToken,
            workspace.bankRootFolder.id,
            targetSchool.id,
            emp,
            rootSubfolders,
          );
          nextMap[emp.id] = folder;
          addedFolders.push(folder);
          created += 1;
        }
        setRootSubfolders((prev) => [...prev, ...addedFolders]);
        setEmployeeFolderMap(nextMap);
        if (activeEmployee && nextMap[activeEmployee.id]) {
          setActiveEmployeeFolder(nextMap[activeEmployee.id]);
        }
        setActionStatus(
          `${created} folder karyawan berhasil disiapkan di Google Drive ${targetSchool.namaSekolah}.`,
        );
      } else if (confirmAction.kind === 'link_school_folder') {
        if (!targetSchool) return;
        const parsedId = parseDriveFolderId(confirmAction.nextUrl);
        if (!parsedId) {
          throw new Error('Link atau ID Folder Google Drive tidak valid.');
        }
        const normalizedUrl = formatDriveFolderUrl(parsedId);
        const cleanEmail = driveEmailDraft.trim();
        onUpdateSchoolDriveConfig(targetSchool.id, {
          googleDriveFolderUrl: normalizedUrl,
          googleDriveEmail:
            cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
              ? cleanEmail
              : undefined,
        });
        setFolderUrlDraft(normalizedUrl);
        setShowFolderSettings(false);
        await loadInstitutionDrive(driveToken, normalizedUrl);
        setActionStatus(
          `Folder Google Drive untuk ${targetSchool.namaSekolah} berhasil diperbarui.`,
        );
      }
      setConfirmAction(null);
    } catch (err) {
      if (handleDriveAuthFailure(err)) {
        setConfirmAction(null);
        return;
      }
      setActionError(
        err instanceof Error ? err.message : 'Operasi Google Drive gagal dijalankan.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveEmployeeIdentity = () => {
    if (!activeEmployee || !onUpdateTeacherProfile) return;
    onUpdateTeacherProfile(activeEmployee.id, {
      nip: idDraft.nip.trim() || activeEmployee.nip,
      nuptk: idDraft.nuptk.trim() || undefined,
      pangkat: idDraft.pangkat.trim() || undefined,
      golongan: idDraft.golongan.trim() || undefined,
      employmentStatus: idDraft.employmentStatus,
      education: idDraft.education.trim() || undefined,
      phone: idDraft.phone.trim() || undefined,
      email: idDraft.email.trim() || undefined,
    });
    setEditingIdentity(false);
    setActionStatus(`Data identitas "${activeEmployee.name}" berhasil disimpan.`);
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<EmployeeDocCategoryId, number> = {
      identitas: 0,
      sk: 0,
      ijazah: 0,
      administrasi: 0,
    };
    for (const file of employeeFiles) {
      counts[inferCategoryFromFile(file)] += 1;
    }
    return counts;
  }, [employeeFiles]);

  const displayedFiles = useMemo(() => {
    if (categoryFilter === 'all') return employeeFiles;
    return employeeFiles.filter((f) => inferCategoryFromFile(f) === categoryFilter);
  }, [employeeFiles, categoryFilter]);

  const missingFolderTeachers = useMemo(
    () => schoolEmployees.filter((emp) => !employeeFolderMap[emp.id]),
    [schoolEmployees, employeeFolderMap],
  );

  const canEditActiveIdentity =
    Boolean(onUpdateTeacherProfile) &&
    Boolean(activeEmployee) &&
    (canManageAllEmployees ||
      !session.authenticated ||
      (session.role === 'guru' && session.teacherId === activeEmployee?.id));

  if (!open || !targetSchool) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2.5 sm:p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Bank Identitas dan Administrasi Karyawan Google Drive"
    >
      <div className="flex h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#cfc8b8] bg-[#fffcf5] shadow-2xl">
        {/* Modal Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#b7dcc3] bg-[#e8f5ec] text-[#224733]">
              <IdCard className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base sm:text-lg font-bold text-[#1e2230] truncate">
                  Bank Identitas &amp; Administrasi Karyawan
                </h2>
                <span className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#385747]">
                  <HardDrive className="h-3 w-3" />
                  Google Drive Instansi
                </span>
              </div>
              <p className="text-xs text-[#5c554b] truncate">
                Arsip KTP, KK, SK, Ijazah, NUPTK, dan berkas kepegawaian tersimpan per instansi di Google Drive.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {session.role === 'superadmin' && schools.length > 1 ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5">
                <Building2 className="h-3.5 w-3.5 text-[#385747]" />
                <select
                  value={targetSchool.id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedSchoolId(nextId);
                    onSelectSchool?.(nextId);
                  }}
                  aria-label="Pilih Instansi Sekolah"
                  className="bg-transparent text-xs font-semibold text-[#1e2230] focus:outline-none"
                >
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.namaSekolah}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1e2230]">
                <Building2 className="h-3.5 w-3.5 text-[#385747]" />
                {targetSchool.namaSekolah}
              </span>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="rounded-lg border border-[#cfc8b8] bg-white p-1.5 text-[#5c554b] hover:bg-[#efe8da] hover:text-[#1e2230]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        {isCheckingAuth ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#385747]" />
            <p className="text-sm font-medium text-[#5c554b]">
              Memeriksa koneksi Google Drive instansi...
            </p>
          </div>
        ) : needsAuth ? (
          /* Signed-Out / Re-Auth Gate (Zero Fake Data) */
          <div className="flex flex-1 items-center justify-center overflow-y-auto p-5 sm:p-8">
            <div className="w-full max-w-xl rounded-2xl border border-[#cfc8b8] bg-white p-6 sm:p-8 shadow-sm">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#b7dcc3] bg-[#e8f5ec] text-[#224733]">
                  <FolderOpen className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-bold text-[#1e2230]">
                    Hubungkan Google Drive {targetSchool.namaSekolah}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#5c554b]">
                    Masuk dengan akun Google pengelola instansi untuk membuka akses Google Drive. Setelah terhubung, aplikasi akan membaca folder Drive instansi ini, membuat subfolder otomatis per karyawan, dan mengelola file KTP, SK, Ijazah, serta administrasi kepegawaian secara langsung dengan izin Anda.
                  </p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl border border-[#e5dfd2] bg-[#faf7f0] p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#385747]">
                    Instansi Aktif
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[#1e2230]">
                    {targetSchool.namaSekolah}
                  </p>
                  <p className="text-[11px] text-[#5c554b]">
                    {schoolEmployees.length} karyawan terdaftar · NPSN {targetSchool.npsn || '-'}
                  </p>
                </div>
                <div className="rounded-xl border border-[#e5dfd2] bg-[#faf7f0] p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#385747]">
                    Tujuan Penyimpanan
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[#1e2230]">
                    {targetSchool.googleDriveFolderUrl
                      ? 'Folder Drive Instansi Tertaut'
                      : 'Buat Folder Instansi Otomatis'}
                  </p>
                  <p className="text-[11px] text-[#5c554b] truncate">
                    {targetSchool.googleDriveFolderUrl || 'Bank Identitas & Administrasi Karyawan'}
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-[#e5dfd2] bg-[#faf7f0] p-3">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#385747]">
                  Email Akun Google Drive Instansi (Opsional)
                </label>
                <input
                  type="email"
                  value={driveEmailDraft}
                  onChange={(e) => setDriveEmailDraft(e.target.value)}
                  placeholder="Contoh: sekolah@gmail.com atau miniempus00@gmail.com"
                  className="mt-1.5 w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-xs text-[#1e2230] placeholder:text-[#8c8478]"
                />
                <p className="mt-1 text-[11px] text-[#5c554b]">
                  Isi jika instansi ini memakai akun Google Drive terpisah agar jendela masuk otomatis mengarahkan ke akun tersebut.
                </p>
              </div>

              {authNotice && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#fca5a5] bg-[#fef2f2] px-3.5 py-2.5 text-xs text-[#991b1b]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{authNotice}</span>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e5dfd2] pt-5">
                <p className="text-[11px] text-[#5c554b] max-w-xs">
                  Setiap instansi memiliki folder terpisah. Penghapusan atau penggantian file selalu memerlukan konfirmasi Anda.
                </p>
                <OfficialGoogleSignInButton
                  onClick={() => void handleGoogleSignIn()}
                  loading={isSigningIn}
                />
              </div>
            </div>
          </div>
        ) : (
          /* Authenticated Live Workspace */
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Institution Google Drive Status Strip */}
            <div className="border-b border-[#e5dfd2] bg-[#faf7f0] px-4 py-2.5 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-[#b7dcc3] bg-[#e8f5ec] px-2.5 py-1 font-semibold text-[#1f5733]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {googleUser?.email || googleUser?.displayName || 'Google Drive Aktif'}
                  </span>

                  {workspaceLoading ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#5c554b]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Menyelaraskan folder Drive instansi...
                    </span>
                  ) : workspace ? (
                    <a
                      href={
                        workspace.bankRootFolder.webViewLink ||
                        formatDriveFolderUrl(workspace.bankRootFolder.id)
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#cfc8b8] bg-white px-2.5 py-1 font-semibold text-[#224733] hover:bg-[#e8f3ec]"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-[#385747]" />
                      <span className="max-w-[240px] truncate">
                        {workspace.schoolFolder.id !== workspace.bankRootFolder.id
                          ? `${workspace.schoolFolder.name} / ${workspace.bankRootFolder.name}`
                          : workspace.bankRootFolder.name}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {canManageAllEmployees && workspace && missingFolderTeachers.length > 0 && (
                    <button
                      type="button"
                      disabled={actionBusy || workspaceLoading}
                      onClick={() =>
                        setConfirmAction({
                          kind: 'batch_folders',
                          missingTeachers: missingFolderTeachers,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#385747] bg-[#e8f3ec] px-2.5 py-1 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf] disabled:opacity-50"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>Siapkan {missingFolderTeachers.length} Folder Karyawan</span>
                    </button>
                  )}

                  {canManageAllEmployees && (
                    <button
                      type="button"
                      onClick={() => setShowFolderSettings((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#efe8da]"
                    >
                      <FolderCog className="h-3.5 w-3.5 text-[#385747]" />
                      <span>Atur Folder Instansi</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={workspaceLoading}
                    onClick={() => void loadInstitutionDrive()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#efe8da] disabled:opacity-50"
                    title="Muat ulang daftar folder & file dari Google Drive"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${workspaceLoading ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Segarkan</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSigningIn}
                    onClick={() => void handleGoogleSignIn(targetSchool.googleDriveEmail)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#efe8da] disabled:opacity-50"
                    title="Masuk dengan akun Google Drive lain"
                  >
                    <RefreshCw className={`h-3 w-3 ${isSigningIn ? 'animate-spin' : ''}`} />
                    <span>Ganti Akun</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleGoogleSignOut()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#e5c2b9] bg-[#fdf3f1] px-2.5 py-1 text-xs font-semibold text-[#991b1b] hover:bg-[#fbe4df]"
                    title="Putuskan koneksi akun Google Drive"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Keluar Drive</span>
                  </button>
                </div>
              </div>

              {targetSchool.googleDriveEmail &&
                googleUser?.email &&
                targetSchool.googleDriveEmail.toLowerCase() !== googleUser.email.toLowerCase() && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#fcd34d] bg-[#fffbeb] px-3 py-2 text-xs text-[#92400e]">
                    <span>
                      Instansi <strong>{targetSchool.namaSekolah}</strong> ditautkan ke akun Drive{' '}
                      <strong>{targetSchool.googleDriveEmail}</strong>, sedangkan Anda sedang masuk sebagai{' '}
                      <strong>{googleUser.email}</strong>.
                    </span>
                    <button
                      type="button"
                      disabled={isSigningIn}
                      onClick={() => void handleGoogleSignIn(targetSchool.googleDriveEmail)}
                      className="rounded-md border border-[#d97706] bg-white px-2.5 py-1 text-[11px] font-bold text-[#92400e] hover:bg-[#fef3c7]"
                    >
                      Beralih ke {targetSchool.googleDriveEmail}
                    </button>
                  </div>
                )}

              {showFolderSettings && (
                <div className="mt-2.5 grid grid-cols-1 gap-2 rounded-xl border border-[#cfc8b8] bg-white p-3 sm:grid-cols-12 sm:items-end">
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-bold text-[#1e2230]">
                      Tautan / ID Folder Google Drive {targetSchool.namaSekolah}
                    </label>
                    <input
                      type="text"
                      value={folderUrlDraft}
                      onChange={(e) => setFolderUrlDraft(e.target.value)}
                      placeholder="https://drive.google.com/drive/folders/... atau ID Folder"
                      className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-3 py-1.5 text-xs text-[#1e2230]"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-bold text-[#1e2230]">
                      Email Akun Google Drive Instansi
                    </label>
                    <input
                      type="email"
                      value={driveEmailDraft}
                      onChange={(e) => setDriveEmailDraft(e.target.value)}
                      placeholder="contoh: miniempus00@gmail.com"
                      className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-3 py-1.5 text-xs text-[#1e2230]"
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowFolderSettings(false)}
                      className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs font-semibold text-[#5c554b] hover:bg-[#f3efe6]"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={!folderUrlDraft.trim()}
                      onClick={() =>
                        setConfirmAction({
                          kind: 'link_school_folder',
                          nextUrl: folderUrlDraft.trim(),
                        })
                      }
                      className="rounded-lg bg-[#385747] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#2c4438] disabled:opacity-50"
                    >
                      Simpan &amp; Tautkan
                    </button>
                  </div>
                </div>
              )}

              {workspaceError && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#fca5a5] bg-[#fef2f2] px-3 py-2 text-xs text-[#991b1b]">
                  <span className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    {workspaceError}
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadInstitutionDrive()}
                    className="rounded-md border border-[#f87171] bg-white px-2.5 py-1 text-[11px] font-bold text-[#991b1b] hover:bg-[#fef2f2]"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}
            </div>

            {/* Two-Pane Body */}
            <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
              {/* Left Pane: Employee List */}
              <aside className="flex w-full shrink-0 flex-col border-b border-[#e5dfd2] bg-[#faf7f0]/70 lg:w-80 lg:border-b-0 lg:border-r max-h-[34dvh] lg:max-h-none">
                <div className="space-y-2 border-b border-[#e5dfd2] p-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1e2230]">
                      <Users className="h-3.5 w-3.5 text-[#385747]" />
                      Karyawan ({filteredEmployees.length})
                    </span>
                    <span className="text-[11px] text-[#5c554b]">
                      {Object.keys(employeeFolderMap).length}/{schoolEmployees.length} folder Drive
                    </span>
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#8c8478]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama, NIP, NUPTK, mapel..."
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white pl-8 pr-3 py-1.5 text-xs text-[#1e2230] placeholder:text-[#8c8478]"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {['all', 'PNS', 'PPPK', 'GTY', 'GTT / Honorer'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                          statusFilter === st
                            ? 'border-[#385747] bg-[#385747] text-white'
                            : 'border-[#dfd8ca] bg-white text-[#5c554b] hover:bg-[#f3efe6]'
                        }`}
                      >
                        {st === 'all' ? 'Semua' : st === 'GTT / Honorer' ? 'GTT' : st}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                  {filteredEmployees.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#cfc8b8] bg-white p-4 text-center text-xs text-[#5c554b]">
                      Tidak ada karyawan yang cocok dengan pencarian.
                    </div>
                  ) : (
                    filteredEmployees.map((emp) => {
                      const isSelected = emp.id === activeEmployee?.id;
                      const hasFolder = Boolean(employeeFolderMap[emp.id]);
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => setSelectedTeacherId(emp.id)}
                          className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                            isSelected
                              ? 'border-[#385747] bg-[#e8f3ec] shadow-sm'
                              : 'border-[#e5dfd2] bg-white hover:bg-[#f7f3eb]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-[#1e2230]">
                                {emp.name}
                              </p>
                              <p className="truncate text-[11px] text-[#5c554b]">
                                {emp.role} · {emp.subject}
                              </p>
                            </div>
                            <span
                              title={
                                hasFolder
                                  ? 'Folder Google Drive sudah tersedia'
                                  : 'Folder Drive belum dibuat'
                              }
                              className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                                hasFolder
                                  ? 'border-[#b7dcc3] bg-[#e8f5ec] text-[#1f5733]'
                                  : 'border-[#dfd8ca] bg-[#faf7f0] text-[#7a7266]'
                              }`}
                            >
                              {hasFolder ? 'Drive OK' : 'Baru'}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#6d6558]">
                            <span className="font-mono truncate">
                              NIP: {emp.nip || '-'}
                            </span>
                            <span className="font-semibold">
                              {emp.employmentStatus || 'Guru'}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </aside>

              {/* Right Pane: Selected Employee Identity + Drive Files */}
              <section className="flex flex-1 flex-col overflow-y-auto p-4 sm:p-5 space-y-4">
                {!activeEmployee ? (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#cfc8b8] bg-[#faf7f0] p-8 text-center">
                    <UserCheck className="h-8 w-8 text-[#8c8478]" />
                    <p className="mt-2 text-sm font-bold text-[#1e2230]">
                      Pilih Karyawan di Sebelah Kiri
                    </p>
                    <p className="mt-1 text-xs text-[#5c554b]">
                      Identitas kepegawaian dan arsip dokumen Google Drive karyawan akan ditampilkan di sini.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Identity Header Card */}
                    <div className="rounded-2xl border border-[#cfc8b8] bg-white p-4 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-base font-bold text-[#1e2230]">
                              {activeEmployee.name}
                            </h3>
                            <span className="rounded-md border border-[#b7dcc3] bg-[#e8f5ec] px-2 py-0.5 text-[11px] font-bold text-[#1f5733]">
                              {activeEmployee.employmentStatus || 'Guru / Staf'}
                            </span>
                            {activeEmployee.accountRole && (
                              <span className="rounded-md border border-[#dfd8ca] bg-[#faf7f0] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#5c554b]">
                                Akun: {activeEmployee.accountRole}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#5c554b]">
                            {activeEmployee.role} · {activeEmployee.subject} · {targetSchool.namaSekolah}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {activeEmployeeFolder ? (
                            <a
                              href={
                                activeEmployeeFolder.webViewLink ||
                                formatDriveFolderUrl(activeEmployeeFolder.id)
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#385747] bg-[#e8f3ec] px-3 py-1.5 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf]"
                            >
                              <FolderCheck className="h-3.5 w-3.5" />
                              <span>Buka Folder di Drive</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled={actionBusy || !workspace}
                              onClick={() => void handleCreateEmployeeFolderNow()}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#385747] bg-[#e8f3ec] px-3 py-1.5 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf] disabled:opacity-50"
                            >
                              <FolderPlus className="h-3.5 w-3.5" />
                              <span>Buat Folder Karyawan di Drive</span>
                            </button>
                          )}

                          {canEditActiveIdentity && (
                            <button
                              type="button"
                              onClick={() => setEditingIdentity((v) => !v)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-[#faf7f0] px-3 py-1.5 text-xs font-semibold text-[#1e2230] hover:bg-[#efe8da]"
                            >
                              <Pencil className="h-3.5 w-3.5 text-[#385747]" />
                              <span>{editingIdentity ? 'Tutup Edit' : 'Lengkapi Identitas'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {editingIdentity ? (
                        <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-[#e5dfd2] pt-3 sm:grid-cols-4">
                          <label className="text-[11px] font-semibold text-[#5c554b]">
                            NIP / NI PPPK
                            <input
                              type="text"
                              value={idDraft.nip}
                              onChange={(e) =>
                                setIdDraft((d) => ({ ...d, nip: e.target.value }))
                              }
                              className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-2.5 py-1.5 text-xs font-mono text-[#1e2230]"
                            />
                          </label>
                          <label className="text-[11px] font-semibold text-[#5c554b]">
                            NUPTK
                            <input
                              type="text"
                              value={idDraft.nuptk}
                              onChange={(e) =>
                                setIdDraft((d) => ({ ...d, nuptk: e.target.value }))
                              }
                              className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-2.5 py-1.5 text-xs font-mono text-[#1e2230]"
                            />
                          </label>
                          <label className="text-[11px] font-semibold text-[#5c554b]">
                            Status Kepegawaian
                            <select
                              value={idDraft.employmentStatus}
                              onChange={(e) =>
                                setIdDraft((d) => ({
                                  ...d,
                                  employmentStatus: e.target.value as NonNullable<
                                    TeacherProfile['employmentStatus']
                                  >,
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#1e2230]"
                            >
                              <option value="PNS">PNS</option>
                              <option value="PPPK">PPPK</option>
                              <option value="GTY">GTY</option>
                              <option value="GTT / Honorer">GTT / Honorer</option>
                            </select>
                          </label>
                          <label className="text-[11px] font-semibold text-[#5c554b]">
                            Pendidikan Terakhir
                            <input
                              type="text"
                              value={idDraft.education}
                              onChange={(e) =>
                                setIdDraft((d) => ({ ...d, education: e.target.value }))
                              }
                              placeholder="S1 PGSD"
                              className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#1e2230]"
                            />
                          </label>
                          <label className="text-[11px] font-semibold text-[#5c554b]">
                            Pangkat
                            <input
                              type="text"
                              value={idDraft.pangkat}
                              onChange={(e) =>
                                setIdDraft((d) => ({ ...d, pangkat: e.target.value }))
                              }
                              placeholder="Penata Muda Tk. I"
                              className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#1e2230]"
                            />
                          </label>
                          <label className="text-[11px] font-semibold text-[#5c554b]">
                            Golongan / Ruang
                            <input
                              type="text"
                              value={idDraft.golongan}
                              onChange={(e) =>
                                setIdDraft((d) => ({ ...d, golongan: e.target.value }))
                              }
                              placeholder="III/b"
                              className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#1e2230]"
                            />
                          </label>
                          <label className="text-[11px] font-semibold text-[#5c554b]">
                            No. HP / WhatsApp
                            <input
                              type="text"
                              value={idDraft.phone}
                              onChange={(e) =>
                                setIdDraft((d) => ({ ...d, phone: e.target.value }))
                              }
                              className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#1e2230]"
                            />
                          </label>
                          <label className="text-[11px] font-semibold text-[#5c554b]">
                            Email Karyawan
                            <input
                              type="email"
                              value={idDraft.email}
                              onChange={(e) =>
                                setIdDraft((d) => ({ ...d, email: e.target.value }))
                              }
                              className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#1e2230]"
                            />
                          </label>
                          <div className="sm:col-span-4 flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setEditingIdentity(false)}
                              className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs font-semibold text-[#5c554b] hover:bg-[#f3efe6]"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveEmployeeIdentity}
                              className="rounded-lg bg-[#385747] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#2c4438]"
                            >
                              Simpan Identitas Karyawan
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#e5dfd2] pt-3 sm:grid-cols-4 text-xs">
                          <div>
                            <span className="text-[10px] font-semibold uppercase text-[#7a7266]">
                              NIP / NI PPPK
                            </span>
                            <p className="font-mono font-semibold text-[#1e2230]">
                              {activeEmployee.nip || '-'}
                            </p>
                          </div>
                          <div>
                            <span className="text-[10px] font-semibold uppercase text-[#7a7266]">
                              NUPTK
                            </span>
                            <p className="font-mono font-semibold text-[#1e2230]">
                              {activeEmployee.nuptk || '-'}
                            </p>
                          </div>
                          <div>
                            <span className="text-[10px] font-semibold uppercase text-[#7a7266]">
                              Pangkat / Gol.
                            </span>
                            <p className="font-semibold text-[#1e2230]">
                              {[activeEmployee.pangkat, activeEmployee.golongan]
                                .filter(Boolean)
                                .join(' · ') || '-'}
                            </p>
                          </div>
                          <div>
                            <span className="text-[10px] font-semibold uppercase text-[#7a7266]">
                              Pendidikan / Kontak
                            </span>
                            <p className="truncate font-semibold text-[#1e2230]">
                              {[activeEmployee.education, activeEmployee.phone || activeEmployee.email]
                                .filter(Boolean)
                                .join(' · ') || '-'}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Category Completeness Summary */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {EMPLOYEE_DOC_CATEGORIES.map((cat) => {
                        const count = categoryCounts[cat.id];
                        const isActive = categoryFilter === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() =>
                              setCategoryFilter((prev) => (prev === cat.id ? 'all' : cat.id))
                            }
                            className={`rounded-xl border p-2.5 text-left transition-colors ${
                              isActive
                                ? 'border-[#385747] bg-[#e8f3ec]'
                                : 'border-[#e5dfd2] bg-white hover:bg-[#faf7f0]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-[#1e2230]">
                                {cat.shortLabel}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                  count > 0
                                    ? 'bg-[#e8f5ec] text-[#1f5733]'
                                    : 'bg-[#f3efe6] text-[#7a7266]'
                                }`}
                              >
                                {count} file
                              </span>
                            </div>
                            <p className="mt-1 truncate text-[10px] text-[#5c554b]">
                              {cat.examples}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {/* Upload Bar */}
                    <div className="rounded-2xl border border-[#cfc8b8] bg-[#faf7f0] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Upload className="h-4 w-4 text-[#385747]" />
                          <span className="text-xs font-bold text-[#1e2230]">
                            Unggah Berkas ke Google Drive ({buildEmployeeFolderName(activeEmployee)})
                          </span>
                        </div>
                        <span className="text-[11px] text-[#5c554b]">
                          PDF, JPG, PNG, Word, Excel
                        </span>
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row">
                        <select
                          value={uploadCategory}
                          onChange={(e) =>
                            setUploadCategory(e.target.value as EmployeeDocCategoryId)
                          }
                          aria-label="Kategori Dokumen Karyawan"
                          className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-xs font-semibold text-[#1e2230]"
                        >
                          {EMPLOYEE_DOC_CATEGORIES.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.label}
                            </option>
                          ))}
                        </select>

                        <input
                          type="text"
                          value={uploadPrefix}
                          onChange={(e) => setUploadPrefix(e.target.value)}
                          placeholder="Label opsional (mis. SK Berkala 2026 / KTP)"
                          className="flex-1 rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-xs text-[#1e2230] placeholder:text-[#8c8478]"
                        />

                        <input
                          ref={uploadInputRef}
                          type="file"
                          multiple
                          accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx"
                          onChange={(e) => void handleSelectFilesToUpload(e)}
                          className="hidden"
                        />
                        <input
                          ref={replaceInputRef}
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx"
                          onChange={handleSelectReplaceFile}
                          className="hidden"
                        />

                        <button
                          type="button"
                          disabled={actionBusy || !workspace}
                          onClick={() => uploadInputRef.current?.click()}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#385747] px-4 py-2 text-xs font-bold text-white hover:bg-[#2c4438] disabled:opacity-50 whitespace-nowrap"
                        >
                          {actionBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          <span>Pilih &amp; Unggah File</span>
                        </button>
                      </div>

                      {actionStatus && (
                        <div className="flex items-center gap-2 rounded-lg border border-[#b7dcc3] bg-[#e8f5ec] px-3 py-2 text-xs font-medium text-[#1f5733]">
                          <BadgeCheck className="h-4 w-4 shrink-0" />
                          <span>{actionStatus}</span>
                        </div>
                      )}
                      {actionError && (
                        <div className="flex items-center gap-2 rounded-lg border border-[#fca5a5] bg-[#fef2f2] px-3 py-2 text-xs font-medium text-[#991b1b]">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>{actionError}</span>
                        </div>
                      )}
                    </div>

                    {/* Live Google Drive File List */}
                    <div className="rounded-2xl border border-[#cfc8b8] bg-white overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5dfd2] bg-[#faf7f0] px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCategoryFilter('all')}
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                              categoryFilter === 'all'
                                ? 'border-[#1e2230] bg-[#1e2230] text-white'
                                : 'border-[#dfd8ca] bg-white text-[#5c554b] hover:bg-[#f3efe6]'
                            }`}
                          >
                            Semua ({employeeFiles.length})
                          </button>
                          {EMPLOYEE_DOC_CATEGORIES.map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setCategoryFilter(cat.id)}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                                categoryFilter === cat.id
                                  ? 'border-[#385747] bg-[#385747] text-white'
                                  : 'border-[#dfd8ca] bg-white text-[#5c554b] hover:bg-[#f3efe6]'
                              }`}
                            >
                              {cat.shortLabel} ({categoryCounts[cat.id]})
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          disabled={employeeFilesLoading}
                          onClick={() => void loadActiveEmployeeFiles()}
                          className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6] disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${employeeFilesLoading ? 'animate-spin' : ''}`}
                          />
                          <span>Refresh File</span>
                        </button>
                      </div>

                      {employeeFilesLoading ? (
                        <div className="p-4 space-y-2.5">
                          {[1, 2, 3].map((idx) => (
                            <div
                              key={idx}
                              className="h-12 animate-pulse rounded-xl border border-[#e5dfd2] bg-[#faf7f0]"
                            />
                          ))}
                        </div>
                      ) : employeeFilesError ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-5 text-xs text-[#991b1b]">
                          <span>{employeeFilesError}</span>
                          <button
                            type="button"
                            onClick={() => void loadActiveEmployeeFiles()}
                            className="rounded-lg border border-[#f87171] bg-white px-3 py-1.5 font-semibold hover:bg-[#fef2f2]"
                          >
                            Muat Ulang
                          </button>
                        </div>
                      ) : displayedFiles.length === 0 ? (
                        <div className="flex flex-col items-center justify-center p-8 text-center">
                          <Archive className="h-8 w-8 text-[#8c8478]" />
                          <p className="mt-2 text-xs font-bold text-[#1e2230]">
                            {activeEmployeeFolder
                              ? 'Belum ada dokumen di kategori ini pada Google Drive'
                              : `Folder Google Drive untuk ${activeEmployee.name} belum dibuat`}
                          </p>
                          <p className="mt-1 max-w-md text-[11px] text-[#5c554b]">
                            Unggah file KTP, KK, SK, Ijazah, atau dokumen administrasi di atas — folder karyawan akan dibuat otomatis di Google Drive {targetSchool.namaSekolah}.
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-[#e5dfd2]">
                          {displayedFiles.map((file) => {
                            const catId = inferCategoryFromFile(file);
                            const catLabel =
                              EMPLOYEE_DOC_CATEGORIES.find((c) => c.id === catId)?.shortLabel ||
                              'Administrasi';
                            const updatedDate = file.modifiedTime
                              ? new Date(file.modifiedTime).toLocaleDateString('id-ID', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })
                              : '-';
                            return (
                              <div
                                key={file.id}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#faf7f0]"
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-3">
                                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#e5dfd2] bg-[#faf7f0]">
                                    <FileTypeIcon mimeType={file.mimeType} />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-bold text-[#1e2230]">
                                      {file.name}
                                    </p>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#5c554b]">
                                      <span className="rounded border border-[#dfd8ca] bg-white px-1.5 py-0.2 text-[10px] font-semibold text-[#385747]">
                                        {catLabel}
                                      </span>
                                      <span>{formatBytes(file.size)}</span>
                                      <span>·</span>
                                      <span>Diubah {updatedDate}</span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {file.webViewLink && (
                                    <a
                                      href={file.webViewLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                                    >
                                      <ExternalLink className="h-3 w-3 text-[#385747]" />
                                      <span>Lihat</span>
                                    </a>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => void handleDownloadFile(file)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                                    title="Unduh file dari Google Drive"
                                  >
                                    <Download className="h-3 w-3 text-[#385747]" />
                                    <span className="hidden sm:inline">Unduh</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmAction({
                                        kind: 'rename',
                                        file,
                                        nextName: file.name,
                                        nextCategory: catId,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                                    title="Ubah nama atau kategori file"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      replaceTargetRef.current = file;
                                      replaceInputRef.current?.click();
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                                    title="Ganti / timpa isi file di Google Drive"
                                  >
                                    <Replace className="h-3 w-3" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmAction({
                                        kind: 'delete',
                                        file,
                                        permanent: false,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#f5c2c0] bg-[#fef2f2] px-2.5 py-1.5 text-[11px] font-semibold text-[#b91c1c] hover:bg-[#fee2e2]"
                                    title="Hapus file dari Google Drive"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </section>
            </div>
          </div>
        )}

        {/* Explicit Confirmation Dialog for ALL Destructive & Mutating Drive Operations */}
        {confirmAction && (
          <div
            className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
            role="alertdialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md rounded-2xl border border-[#cfc8b8] bg-[#fffcf5] p-5 shadow-2xl space-y-4">
              {confirmAction.kind === 'delete' && (
                <>
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#fca5a5] bg-[#fef2f2] text-[#b91c1c]">
                      <Trash2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="font-display text-sm font-bold text-[#1e2230]">
                        Hapus Dokumen dari Google Drive?
                      </h4>
                      <p className="mt-1 text-xs text-[#5c554b]">
                        Anda akan menghapus file{' '}
                        <strong className="text-[#1e2230]">"{confirmAction.file.name}"</strong>{' '}
                        dari Google Drive instansi{' '}
                        <strong className="text-[#1e2230]">{targetSchool.namaSekolah}</strong>.
                      </p>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 rounded-lg border border-[#e5dfd2] bg-white px-3 py-2 text-xs text-[#1e2230]">
                    <input
                      type="checkbox"
                      checked={confirmAction.permanent}
                      onChange={(e) =>
                        setConfirmAction({
                          ...confirmAction,
                          permanent: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 accent-[#b91c1c]"
                    />
                    <span>Hapus permanen (tidak masuk ke Sampah Drive)</span>
                  </label>
                </>
              )}

              {confirmAction.kind === 'overwrite' && (
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#fcd34d] bg-[#fffbeb] text-[#b45309]">
                    <Replace className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-display text-sm font-bold text-[#1e2230]">
                      Timpa Isi File di Google Drive?
                    </h4>
                    <p className="mt-1 text-xs text-[#5c554b]">
                      File lama{' '}
                      <strong className="text-[#1e2230]">"{confirmAction.existingFile.name}"</strong>{' '}
                      akan diperbarui dengan berkas baru{' '}
                      <strong className="text-[#1e2230]">
                        "{confirmAction.newFile.name}" ({formatBytes(String(confirmAction.newFile.size))})
                      </strong>
                      .
                    </p>
                  </div>
                </div>
              )}

              {confirmAction.kind === 'rename' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#b7dcc3] bg-[#e8f5ec] text-[#224733]">
                      <Pencil className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="font-display text-sm font-bold text-[#1e2230]">
                        Konfirmasi Ubah Nama &amp; Kategori File
                      </h4>
                      <p className="mt-0.5 text-xs text-[#5c554b]">
                        Perubahan akan langsung disimpan pada Google Drive instansi.
                      </p>
                    </div>
                  </div>
                  <label className="block text-xs font-semibold text-[#1e2230]">
                    Nama File Baru
                    <input
                      type="text"
                      value={confirmAction.nextName}
                      onChange={(e) =>
                        setConfirmAction({
                          ...confirmAction,
                          nextName: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-xs text-[#1e2230]"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-[#1e2230]">
                    Kategori Administrasi
                    <select
                      value={confirmAction.nextCategory}
                      onChange={(e) =>
                        setConfirmAction({
                          ...confirmAction,
                          nextCategory: e.target.value as EmployeeDocCategoryId,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-xs text-[#1e2230]"
                    >
                      {EMPLOYEE_DOC_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {confirmAction.kind === 'batch_folders' && (
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#b7dcc3] bg-[#e8f5ec] text-[#224733]">
                      <FolderPlus className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="font-display text-sm font-bold text-[#1e2230]">
                        Buat {confirmAction.missingTeachers.length} Folder Karyawan di Google Drive?
                      </h4>
                      <p className="mt-1 text-xs text-[#5c554b]">
                        Folder masing-masing karyawan berikut akan dibuat di dalam folder Drive instansi{' '}
                        <strong>{targetSchool.namaSekolah}</strong>:
                      </p>
                    </div>
                  </div>
                  <div className="max-h-36 overflow-y-auto rounded-xl border border-[#e5dfd2] bg-white p-2.5 text-[11px] text-[#1e2230] space-y-1">
                    {confirmAction.missingTeachers.map((emp) => (
                      <div key={emp.id} className="truncate">
                        • {buildEmployeeFolderName(emp)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {confirmAction.kind === 'link_school_folder' && (
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#b7dcc3] bg-[#e8f5ec] text-[#224733]">
                    <FolderCog className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-display text-sm font-bold text-[#1e2230]">
                      Ubah Folder Google Drive Instansi?
                    </h4>
                    <p className="mt-1 text-xs text-[#5c554b]">
                      Instansi <strong>{targetSchool.namaSekolah}</strong> akan diarahkan ke folder Google Drive:
                    </p>
                    <p className="mt-1.5 break-all rounded-lg border border-[#e5dfd2] bg-white p-2 font-mono text-[11px] text-[#1e2230]">
                      {confirmAction.nextUrl}
                    </p>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-[#e5dfd2] pt-3">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setConfirmAction(null)}
                  className="rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-xs font-semibold text-[#5c554b] hover:bg-[#f3efe6]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={
                    actionBusy ||
                    (confirmAction.kind === 'rename' && !confirmAction.nextName.trim())
                  }
                  onClick={() => void executeConfirmedAction()}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white disabled:opacity-50 ${
                    confirmAction.kind === 'delete'
                      ? 'bg-[#b91c1c] hover:bg-[#991b1b]'
                      : 'bg-[#385747] hover:bg-[#2c4438]'
                  }`}
                >
                  {actionBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {confirmAction.kind === 'delete'
                      ? confirmAction.permanent
                        ? 'Ya, Hapus Permanen'
                        : 'Ya, Pindahkan ke Sampah'
                      : confirmAction.kind === 'overwrite'
                        ? 'Ya, Timpa File'
                        : 'Konfirmasi'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
