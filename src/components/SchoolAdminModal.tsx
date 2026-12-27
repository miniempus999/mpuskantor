import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudOff,
  Cpu,
  Download,
  ExternalLink,
  FolderOpen,
  IdCard,
  Image as ImageIcon,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  CampusItem,
  PublicUserAccount,
  SchoolInstance,
  SchoolJenjang,
  TeacherProfile,
} from '../types/school';
import { ActiveSession } from './AccountLoginModal';
import { processLogoFile } from '../utils/imageUpload';

export interface CloudSyncAccountView {
  uid: string;
  email: string | null;
  displayName: string | null;
}

interface SchoolAdminModalProps {
  open: boolean;
  authToken: string | null;
  session: ActiveSession;
  schools: SchoolInstance[];
  activeSchoolId: string;
  campusItems: CampusItem[];
  teachers: TeacherProfile[];
  cloudUser: CloudSyncAccountView | null;
  cloudBusy: boolean;
  cloudNotice: string | null;
  cloudError: string | null;
  cloudQuotaUrl?: string;
  lastCloudSyncAt: string | null;
  onConnectCloud: () => void;
  onDisconnectCloud: () => void;
  onSyncNowToCloud: () => void;
  onPullFromCloud: () => void;
  onExportBackup: () => void;
  onRestoreBackupFile: (file: File) => Promise<void>;
  onClose: () => void;
  onSelectSchool: (schoolId: string) => void;
  onAddSchool: (school: SchoolInstance) => void;
  onUpdateSchool: (schoolId: string, patch: Partial<SchoolInstance>) => void;
  onUpdateTeachers: (next: TeacherProfile[]) => void;
  onOpenEmployeeFiles?: () => void;
}

export function SchoolAdminModal({
  open,
  authToken,
  session,
  schools,
  activeSchoolId,
  campusItems,
  teachers,
  cloudUser,
  cloudBusy,
  cloudNotice,
  cloudError,
  cloudQuotaUrl,
  lastCloudSyncAt,
  onConnectCloud,
  onDisconnectCloud,
  onSyncNowToCloud,
  onPullFromCloud,
  onExportBackup,
  onRestoreBackupFile,
  onClose,
  onSelectSchool,
  onAddSchool,
  onUpdateSchool,
  onUpdateTeachers,
  onOpenEmployeeFiles,
}: SchoolAdminModalProps) {
  const isSuperadmin = session.authenticated && session.role === 'superadmin';
  const isSchoolAdmin = session.authenticated && session.role === 'admin';
  const canManageUsers = isSuperadmin || isSchoolAdmin;

  const activeSchool =
    schools.find((s) => s.id === activeSchoolId) || schools[0];

  // Server user accounts
  const [serverUsers, setServerUsers] = useState<PublicUserAccount[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // New school form state (Superadmin only)
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newNpsn, setNewNpsn] = useState('');
  const [newJenjang, setNewJenjang] = useState<SchoolJenjang>('SD');
  const [schoolError, setSchoolError] = useState('');

  // Edit active/selected school form state
  const [editingSchoolId, setEditingSchoolId] = useState<string>(activeSchool?.id || '');
  const [editSchoolName, setEditSchoolName] = useState(activeSchool?.namaSekolah || '');
  const [editSchoolNpsn, setEditSchoolNpsn] = useState(activeSchool?.npsn || '');
  const [editSchoolJenjang, setEditSchoolJenjang] = useState<SchoolJenjang>(activeSchool?.jenjang || 'SD');
  const [editSchoolError, setEditSchoolError] = useState('');
  const [editSchoolNotice, setEditSchoolNotice] = useState('');

  // User account form state (server-verified create / edit)
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [accountSchoolId, setAccountSchoolId] = useState<string>(activeSchool?.id || '');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [tugas, setTugas] = useState('');
  const [accountRole, setAccountRole] = useState<'guru' | 'kepsek' | 'admin'>(
    isSuperadmin ? 'admin' : 'guru',
  );
  const [addTo3DCampus, setAddTo3DCampus] = useState(true);
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [hijab, setHijab] = useState(false);
  const [hasGlasses, setHasGlasses] = useState(true);
  const [buildingId, setBuildingId] = useState('b-ruang-guru');
  const [showFullIdentity, setShowFullIdentity] = useState(false);
  const [nip, setNip] = useState('');
  const [nuptk, setNuptk] = useState('');
  const [pangkat, setPangkat] = useState('');
  const [golongan, setGolongan] = useState('');
  const [employmentStatus, setEmploymentStatus] = useState<
    'PNS' | 'PPPK' | 'GTY' | 'GTT / Honorer'
  >('PNS');
  const [education, setEducation] = useState('');
  const [subjectAmpu, setSubjectAmpu] = useState('');
  const [phaseAmpu, setPhaseAmpu] = useState('Fase B');
  const [gradeAmpu, setGradeAmpu] = useState('Kelas 4 SD');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [userBusy, setUserBusy] = useState(false);
  const [userError, setUserError] = useState('');
  const [userNotice, setUserNotice] = useState('');

  // School operations settings
  const [workStart, setWorkStart] = useState(activeSchool?.workStart || '06:30');
  const [workEnd, setWorkEnd] = useState(activeSchool?.workEnd || '16:00');
  const [showTeachersAfterHours, setShowTeachersAfterHours] = useState<boolean>(
    activeSchool?.showTeachersAfterHours ?? true,
  );
  const [studentCount, setStudentCount] = useState<number>(activeSchool?.studentCount ?? 24);
  const [driveUrlInput, setDriveUrlInput] = useState<string>(activeSchool?.googleDriveFolderUrl || '');
  const [driveNotice, setDriveNotice] = useState<string>('');
  const [driveError, setDriveError] = useState<string>('');
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [logoNotice, setLogoNotice] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  // Superadmin-only Gemini AI Engine Mode
  const [aiModelMode, setAiModelMode] = useState<'auto' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'>('auto');
  const [aiConfigSaving, setAiConfigSaving] = useState(false);
  const [aiConfigNotice, setAiConfigNotice] = useState<string | null>(null);
  const [aiConfigError, setAiConfigError] = useState<string | null>(null);

  const fetchServerUsers = useCallback(async () => {
    if (!authToken || !canManageUsers) {
      setServerUsers([]);
      return;
    }
    setLoadingUsers(true);
    try {
      const res = await fetch('/api/users', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const payload = (await res.json().catch(() => ({}))) as {
        users?: PublicUserAccount[];
        error?: string;
      };
      if (res.ok && Array.isArray(payload.users)) {
        setServerUsers(payload.users);
      }
    } catch {
      // ignore network error; userNotice/userError will show on actions
    } finally {
      setLoadingUsers(false);
    }
  }, [authToken, canManageUsers]);

  const fetchSuperadminAiConfig = useCallback(async () => {
    if (!authToken || !isSuperadmin) return;
    try {
      const res = await fetch('/api/ai-config', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const payload = (await res.json().catch(() => ({}))) as {
        aiModelMode?: 'auto' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
      };
      if (res.ok && payload.aiModelMode) {
        setAiModelMode(payload.aiModelMode);
      }
    } catch {
      // keep default auto
    }
  }, [authToken, isSuperadmin]);

  useEffect(() => {
    if (!open) return;
    void fetchServerUsers();
    void fetchSuperadminAiConfig();
  }, [open, fetchServerUsers, fetchSuperadminAiConfig]);

  useEffect(() => {
    if (!activeSchool) return;
    setWorkStart(activeSchool.workStart);
    setWorkEnd(activeSchool.workEnd);
    setShowTeachersAfterHours(activeSchool.showTeachersAfterHours ?? true);
    setStudentCount(activeSchool.studentCount);
    setDriveUrlInput(activeSchool.googleDriveFolderUrl || '');
    setDriveNotice('');
    setDriveError('');
    setEditingSchoolId(activeSchool.id);
    setEditSchoolName(activeSchool.namaSekolah);
    setEditSchoolNpsn(activeSchool.npsn);
    setEditSchoolJenjang(activeSchool.jenjang);
    setEditSchoolError('');
    setAccountSchoolId((prev) => prev || activeSchool.id);
  }, [activeSchool]);

  useEffect(() => {
    if (activeSchool?.id && !editingUserId) {
      setAccountSchoolId(activeSchool.id);
    }
  }, [activeSchool?.id, editingUserId]);

  if (!open || !activeSchool) return null;

  const teacherBuildings = campusItems.filter((c) =>
    ['ruang_guru', 'ruang_kepsek', 'ruang_tu', 'lab', 'pos_satpam', 'kelas', 'perpustakaan', 'uks', 'aula'].includes(c.kind),
  );

  const visibleSchools = isSuperadmin
    ? schools
    : schools.filter((s) => !session.schoolId || s.id === session.schoolId);

  const scopedUsers = serverUsers.filter(
    (u) => u.schoolId === (accountSchoolId || activeSchool.id),
  );

  const resetUserForm = () => {
    setEditingUserId(null);
    setAccountSchoolId(activeSchool.id);
    setFullName('');
    setUsername('');
    setPassword('');
    setTugas('');
    setAccountRole(isSuperadmin ? 'admin' : 'guru');
    setAddTo3DCampus(true);
    setGender('male');
    setHijab(false);
    setHasGlasses(true);
    setBuildingId(teacherBuildings[0]?.id || 'b-ruang-guru');
    setShowFullIdentity(false);
    setNip('');
    setNuptk('');
    setPangkat('');
    setGolongan('');
    setEmploymentStatus('PNS');
    setEducation('');
    setSubjectAmpu('');
    setPhaseAmpu('Fase B');
    setGradeAmpu('Kelas 4 SD');
    setPhone('');
    setEmail('');
    setUserError('');
  };

  const handleAddSchoolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperadmin) return;
    const trimmed = newSchoolName.trim();
    const cleanNpsn = newNpsn.replace(/\D/g, '').slice(0, 8);
    if (!trimmed) {
      setSchoolError('Nama sekolah wajib diisi.');
      return;
    }
    if (cleanNpsn.length !== 8) {
      setSchoolError('NPSN harus terdiri dari 8 digit angka.');
      return;
    }
    setSchoolError('');
    const created: SchoolInstance = {
      id: `school-${Date.now()}`,
      namaSekolah: trimmed,
      npsn: cleanNpsn,
      jenjang: newJenjang,
      workStart: '06:30',
      workEnd: '16:00',
      showTeachersAfterHours: true,
      studentCount: 24,
      uniformTeacher: 'auto',
      uniformPjok: 'pjok',
    };
    onAddSchool(created);
    setAccountSchoolId(created.id);
    setNewSchoolName('');
    setNewNpsn('');
  };

  const handleEditSchoolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = editingSchoolId || activeSchool.id;
    const trimmed = editSchoolName.trim();
    const cleanNpsn = editSchoolNpsn.replace(/\D/g, '').slice(0, 8);
    if (!trimmed) {
      setEditSchoolError('Nama instansi / sekolah wajib diisi.');
      return;
    }
    if (cleanNpsn.length !== 8) {
      setEditSchoolError('NPSN harus terdiri dari 8 digit angka.');
      return;
    }
    setEditSchoolError('');
    onUpdateSchool(targetId, {
      namaSekolah: trimmed,
      npsn: cleanNpsn,
      jenjang: editSchoolJenjang,
    });
    setEditSchoolNotice('Nama instansi diperbarui dan otomatis tampil di gerbang & papan nama sekolah.');
    window.setTimeout(() => setEditSchoolNotice(''), 2800);
  };

  const startEditUser = (u: PublicUserAccount, openIdentityPanel = false) => {
    const linkedTeacher = teachers.find((t) => t.id === u.teacherId);
    setEditingUserId(u.id);
    setAccountSchoolId(u.schoolId);
    setFullName(u.displayName);
    setUsername(u.username);
    setPassword('');
    setTugas(u.roleLabel);
    setAccountRole(u.role);
    setAddTo3DCampus(Boolean(linkedTeacher) || u.role !== 'admin');
    if (linkedTeacher) {
      setGender(linkedTeacher.gender);
      setHijab(linkedTeacher.hijab);
      setHasGlasses(linkedTeacher.hasGlasses ?? true);
      setBuildingId(linkedTeacher.buildingId);
      setNip(linkedTeacher.nip || '');
      setNuptk(linkedTeacher.nuptk || '');
      setPangkat(linkedTeacher.pangkat || '');
      setGolongan(linkedTeacher.golongan || '');
      setEmploymentStatus(linkedTeacher.employmentStatus || 'PNS');
      setEducation(linkedTeacher.education || '');
      setSubjectAmpu(linkedTeacher.subject || '');
      setPhaseAmpu(linkedTeacher.phase || 'Fase B');
      setGradeAmpu(linkedTeacher.gradeLevel || 'Kelas 4 SD');
      setPhone(linkedTeacher.phone || '');
      setEmail(linkedTeacher.email || '');
    } else {
      setNip('');
      setNuptk('');
      setPangkat('');
      setGolongan('');
      setEmploymentStatus('PNS');
      setEducation('');
      setSubjectAmpu('');
      setPhaseAmpu('Fase B');
      setGradeAmpu('Kelas 4 SD');
      setPhone('');
      setEmail('');
    }
    setShowFullIdentity(
      openIdentityPanel ||
        Boolean(linkedTeacher?.nip || linkedTeacher?.pangkat || linkedTeacher?.golongan || linkedTeacher?.nuptk),
    );
    setUserError('');
    setUserNotice('');
  };

  const handleUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError('');
    setUserNotice('');

    if (!authToken || !canManageUsers) {
      setUserError('Masuk sebagai Superadmin atau Admin Sekolah untuk mengelola akun.');
      return;
    }

    const cleanName = fullName.trim();
    const cleanUser = username.trim().toLowerCase().replace(/\s+/g, '');
    const cleanTugas =
      tugas.trim() ||
      (accountRole === 'admin'
        ? 'Admin Sekolah'
        : accountRole === 'kepsek'
          ? 'Kepala Sekolah'
          : 'Guru Kelas');
    const targetSchoolId = isSuperadmin
      ? accountSchoolId || activeSchool.id
      : session.schoolId || activeSchool.id;

    if (!cleanName) {
      setUserError('Nama lengkap wajib diisi.');
      return;
    }
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUser)) {
      setUserError('Username minimal 3 karakter (huruf kecil, angka, titik, garis bawah).');
      return;
    }
    if (!editingUserId && password.length < 8) {
      setUserError('Password akun baru minimal 8 karakter.');
      return;
    }
    if (editingUserId && password.length > 0 && password.length < 8) {
      setUserError('Jika diubah, password baru minimal 8 karakter.');
      return;
    }

    setUserBusy(true);
    try {
      const existingUser = editingUserId
        ? serverUsers.find((u) => u.id === editingUserId)
        : undefined;
      let linkedTeacherId = existingUser?.teacherId;

      const isPjok = /pjok|olahraga/i.test(cleanTugas);
      const isPenjaga = /penjaga|kebersihan|tukang\s*kebun|pesuruh|caraka/i.test(cleanTugas);
      const derivedUniform: TeacherProfile['uniformStyle'] =
        accountRole === 'kepsek'
          ? 'kepsek'
          : isPenjaga
            ? 'penjaga'
            : isPjok
              ? 'pjok'
              : gender === 'female'
                ? hijab
                  ? 'pgri'
                  : 'korpri'
                : 'khaki';
      const words = cleanName
        .replace(/,.*$/, '')
        .split(/\s+/)
        .filter((w) => w.length > 0 && !/^(Bu|Pak|Ustadzah|Ustadz|Drs\.|H\.)$/i.test(w));
      const initials =
        words
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('') || 'GR';

      const hasExtendedIdentity = Boolean(
        nip.trim() || nuptk.trim() || pangkat.trim() || golongan.trim() || education.trim() || subjectAmpu.trim() || phone.trim() || email.trim(),
      );

      if (editingUserId) {
        if (!linkedTeacherId && (addTo3DCampus || hasExtendedIdentity)) {
          linkedTeacherId = `guru-${Date.now()}`;
        }

        const res = await fetch(`/api/users/${encodeURIComponent(editingUserId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            username: cleanUser,
            ...(password.length >= 8 ? { password } : {}),
            displayName: cleanName,
            role: accountRole,
            roleLabel: cleanTugas,
            schoolId: targetSchoolId,
            teacherId: linkedTeacherId,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          user?: PublicUserAccount;
          error?: string;
        };
        if (!res.ok || !payload.user) {
          throw new Error(payload.error || 'Gagal memperbarui akun pengguna.');
        }

        if (linkedTeacherId) {
          const existsInTeachers = teachers.some((t) => t.id === linkedTeacherId);
          if (existsInTeachers) {
            onUpdateTeachers(
              teachers.map((t) =>
                t.id === linkedTeacherId
                  ? {
                      ...t,
                      name: cleanName,
                      initials,
                      username: cleanUser,
                      role: cleanTugas,
                      nip: nip.trim(),
                      nuptk: nuptk.trim() || undefined,
                      pangkat: pangkat.trim() || undefined,
                      golongan: golongan.trim() || undefined,
                      employmentStatus,
                      education: education.trim() || undefined,
                      subject: subjectAmpu.trim() || t.subject,
                      phase: phaseAmpu || t.phase,
                      gradeLevel: gradeAmpu.trim() || t.gradeLevel,
                      phone: phone.trim() || undefined,
                      email: email.trim() || undefined,
                      gender,
                      hijab: gender === 'female' ? hijab : false,
                      hasGlasses,
                      accountRole,
                      schoolId: targetSchoolId,
                      buildingId,
                      uniformStyle: derivedUniform,
                    }
                  : t,
              ),
            );
          } else {
            const sameRoomCount = teachers.filter((t) => t.buildingId === buildingId).length;
            const offsetX = ((sameRoomCount % 3) - 1) * 1.5;
            const offsetZ = sameRoomCount % 2 === 0 ? -0.7 : 1.0;
            onUpdateTeachers([
              ...teachers,
              {
                id: linkedTeacherId,
                name: cleanName,
                initials,
                nip: nip.trim(),
                nuptk: nuptk.trim() || undefined,
                pangkat: pangkat.trim() || undefined,
                golongan: golongan.trim() || undefined,
                employmentStatus,
                education: education.trim() || undefined,
                phone: phone.trim() || undefined,
                email: email.trim() || undefined,
                gender,
                hijab: gender === 'female' ? hijab : false,
                role: cleanTugas,
                subject:
                  subjectAmpu.trim() ||
                  (isPjok ? 'Pendidikan Jasmani, Olahraga & Kesehatan' : 'Pembelajaran Terpadu'),
                phase: phaseAmpu || 'Fase B',
                gradeLevel: gradeAmpu.trim() || 'Kelas 4 SD',
                buildingId,
                deskX: offsetX,
                deskZ: offsetZ,
                deskFacing: offsetZ < 0 ? 1 : -1,
                outfitColor:
                  derivedUniform === 'korpri'
                    ? '#254c8a'
                    : derivedUniform === 'pgri'
                      ? '#f2efe8'
                      : derivedUniform === 'pjok'
                        ? '#1d385c'
                        : '#b5986d',
                hairColor: '#362419',
                uniformStyle: derivedUniform,
                hasGlasses,
                schoolId: targetSchoolId,
                username: cleanUser,
                accountRole,
              },
            ]);
          }
        }

        setServerUsers((prev) =>
          prev.map((u) => (u.id === payload.user!.id ? payload.user! : u)),
        );
        setUserNotice(`Akun & identitas "@${payload.user.username}" berhasil diperbarui di server.`);
        resetUserForm();
      } else {
        if (addTo3DCampus || hasExtendedIdentity) {
          linkedTeacherId = `guru-${Date.now()}`;
        }

        const res = await fetch('/api/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            username: cleanUser,
            password,
            displayName: cleanName,
            role: accountRole,
            roleLabel: cleanTugas,
            schoolId: targetSchoolId,
            teacherId: linkedTeacherId,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          user?: PublicUserAccount;
          error?: string;
        };
        if (!res.ok || !payload.user) {
          throw new Error(payload.error || 'Gagal membuat akun pengguna.');
        }

        if ((addTo3DCampus || hasExtendedIdentity) && linkedTeacherId) {
          const sameRoomCount = teachers.filter((t) => t.buildingId === buildingId).length;
          const offsetX = ((sameRoomCount % 3) - 1) * 1.5;
          const offsetZ = sameRoomCount % 2 === 0 ? -0.7 : 1.0;

          const createdProfile: TeacherProfile = {
            id: linkedTeacherId,
            name: cleanName,
            initials,
            nip: nip.trim(),
            nuptk: nuptk.trim() || undefined,
            pangkat: pangkat.trim() || undefined,
            golongan: golongan.trim() || undefined,
            employmentStatus,
            education: education.trim() || undefined,
            phone: phone.trim() || undefined,
            email: email.trim() || undefined,
            gender,
            hijab: gender === 'female' ? hijab : false,
            role: cleanTugas,
            subject:
              subjectAmpu.trim() ||
              (isPjok ? 'Pendidikan Jasmani, Olahraga & Kesehatan' : 'Pembelajaran Terpadu'),
            phase: phaseAmpu || 'Fase B',
            gradeLevel: gradeAmpu.trim() || 'Kelas 4 SD',
            buildingId,
            deskX: offsetX,
            deskZ: offsetZ,
            deskFacing: offsetZ < 0 ? 1 : -1,
            outfitColor:
              derivedUniform === 'korpri'
                ? '#254c8a'
                : derivedUniform === 'pgri'
                  ? '#f2efe8'
                  : derivedUniform === 'pjok'
                    ? '#1d385c'
                    : '#b5986d',
            hairColor: '#362419',
            uniformStyle: derivedUniform,
            hasGlasses,
            schoolId: targetSchoolId,
            username: cleanUser,
            accountRole,
          };
          onUpdateTeachers([...teachers, createdProfile]);
        }

        setServerUsers((prev) => [...prev, payload.user!]);
        const targetSchoolName =
          schools.find((s) => s.id === targetSchoolId)?.namaSekolah || 'Sekolah';
        setUserNotice(
          `Akun ${payload.user.role === 'admin' ? 'Admin Sekolah' : payload.user.role === 'kepsek' ? 'Kepala Sekolah' : 'Guru'} "@${payload.user.username}" untuk ${targetSchoolName} tersimpan aman di server.`,
        );
        resetUserForm();
      }
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Gagal menyimpan akun.');
    } finally {
      setUserBusy(false);
    }
  };

  const handleDeleteUser = async (u: PublicUserAccount) => {
    if (!authToken || !canManageUsers) return;
    setUserError('');
    setUserNotice('');
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(u.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Gagal menghapus akun pengguna.');
      }
      setServerUsers((prev) => prev.filter((item) => item.id !== u.id));
      if (u.teacherId && teachers.length > 1) {
        onUpdateTeachers(teachers.filter((t) => t.id !== u.teacherId));
      }
      if (editingUserId === u.id) resetUserForm();
      setUserNotice(`Akun "@${u.username}" telah dihapus.`);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Gagal menghapus akun.');
    }
  };

  const handleLogoFile = async (
    side: 'dinas' | 'tutwuri' | 'sekolah',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    setLogoNotice(null);
    try {
      const dataUrl = await processLogoFile(file);
      if (side === 'dinas') {
        onUpdateSchool(activeSchool.id, { logoDinasUrl: dataUrl });
        setLogoNotice('Logo Dinas (kiri) diperbarui dan langsung tampil di Gerbang, Papan Nama & Kop Surat.');
      } else if (side === 'tutwuri') {
        onUpdateSchool(activeSchool.id, { logoTutWuriUrl: dataUrl });
        setLogoNotice('Logo Tut Wuri Handayani diperbarui di mahkota tengah Gerbang 3D.');
      } else {
        onUpdateSchool(activeSchool.id, { logoSekolahUrl: dataUrl });
        setLogoNotice('Logo Sekolah (kanan) diperbarui dan langsung tampil di Gerbang, Papan Nama & Kop Surat.');
      }
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Gagal mengunggah logo.');
    }
  };

  const normalizeDriveUrl = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  };

  const handleSaveDriveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setDriveError('');
    setDriveNotice('');
    const normalized = normalizeDriveUrl(driveUrlInput);
    if (normalized) {
      try {
        const parsed = new URL(normalized);
        if (!/^https?:$/i.test(parsed.protocol)) {
          setDriveError('Gunakan tautan https:// Google Drive yang valid.');
          return;
        }
      } catch {
        setDriveError('Format tautan Google Drive tidak valid.');
        return;
      }
    }
    onUpdateSchool(activeSchool.id, {
      googleDriveFolderUrl: normalized || undefined,
    });
    setDriveUrlInput(normalized);
    setDriveNotice(
      normalized
        ? 'Tautan Google Drive sekolah tersimpan & terhubung ke seluruh akun guru.'
        : 'Tautan Google Drive sekolah dihapus.',
    );
    window.setTimeout(() => setDriveNotice(''), 3000);
  };

  const handleSaveSettings = () => {
    const clampedStudents = Math.max(0, Math.min(60, Math.round(Number(studentCount) || 0)));
    setStudentCount(clampedStudents);
    onUpdateSchool(activeSchool.id, {
      workStart,
      workEnd,
      showTeachersAfterHours,
      studentCount: clampedStudents,
    });
    setSettingsSaved(true);
    window.setTimeout(() => setSettingsSaved(false), 2200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-0 sm:p-4 no-print">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#1e2230]">
                Kelola Instansi &amp; Akun Pengguna
              </h2>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#b9d0c2] bg-[#e8f3ec] px-2 py-0.5 text-[10px] font-bold text-[#224733]">
                <ShieldCheck className="h-3 w-3" />
                {isSuperadmin ? 'Superadmin Pusat' : 'Admin Sekolah'}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-[#5c554b]">
              {isSuperadmin
                ? 'Kelola seluruh sekolah, buat akun Admin Sekolah & Guru tiap sekolah, logo, jam kerja, dan Drive.'
                : 'Kelola profil sekolah, akun guru di sekolah Anda, logo gerbang, jam kerja, serta tautan Drive.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kelola instansi"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2c4f8a] text-white hover:bg-[#213e6e]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-6">
          {/* Superadmin-Only Gemini AI Engine Selector */}
          {isSuperadmin && (
            <section className="rounded-xl border border-[#233246] bg-[#0d1420] p-4 sm:p-5 text-white shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold text-white">
                    <Cpu className="h-4 w-4 text-[#84cc16] shrink-0" />
                    Mesin AI Gemini (Estafet &amp; Pilihan Model)
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[#94a3b8]">
                    Sistem otomatis berpindah ke model cadangan Google Gemini jika salah satu sedang padat dipakai banyak guru secara bersamaan.
                  </p>
                </div>
                <span className="rounded border border-[#365314] bg-[#1a2e05] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#a3e635] shrink-0">
                  Khusus Superadmin
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94a3b8]">
                  PILIH MESIN / MODEL AI
                </label>
                <select
                  value={aiModelMode}
                  disabled={aiConfigSaving}
                  onChange={async (e) => {
                    const next = e.target.value as 'auto' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
                    setAiModelMode(next);
                    setAiConfigNotice(null);
                    setAiConfigError(null);
                    if (!authToken) return;
                    setAiConfigSaving(true);
                    try {
                      const res = await fetch('/api/ai-config', {
                        method: 'PUT',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${authToken}`,
                        },
                        body: JSON.stringify({ aiModelMode: next }),
                      });
                      const payload = (await res.json().catch(() => ({}))) as { error?: string };
                      if (!res.ok) {
                        throw new Error(payload.error || 'Gagal menyimpan mode AI.');
                      }
                      setAiConfigNotice('Mode mesin Google Gemini berhasil diperbarui di server.');
                    } catch (err) {
                      setAiConfigError(err instanceof Error ? err.message : 'Gagal menyimpan mode AI.');
                    } finally {
                      setAiConfigSaving(false);
                    }
                  }}
                  className="w-full rounded-lg border-2 border-[#84cc16] bg-[#111927] px-3.5 py-2.5 text-xs sm:text-sm font-medium text-white outline-none focus:ring-2 focus:ring-[#84cc16]/40 disabled:opacity-60"
                >
                  <option value="auto">
                    Otomatis Estafet Anti-Limit (Ikuti Prioritas Server Admin)
                  </option>
                  <optgroup label="Google Gemini — Seri Terbaru &amp; Stabil">
                    <option value="gemini-4-hydrogen">
                      Gemini 4 Flash (Hydrogen) — Cepat &amp; Akurat (Disarankan)
                    </option>
                    <option value="gemini-3.5-flash-lite">
                      Gemini 3.5 Flash-Lite — Super Ringan &amp; Kuota Besar
                    </option>
                  </optgroup>
                </select>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-[#1e293b] bg-[#111824] px-3 py-2 text-[11px] text-[#cbd5e1]">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#84cc16]" />
                <span>
                  {aiModelMode === 'auto'
                    ? 'Mode Otomatis Aktif: Server menjalankan estafet otomatis antar model Google Gemini (Hydrogen -> Flash-Lite) agar bebas antrean saat dipakai banyak guru.'
                    : aiModelMode === 'gemini-3.5-flash-lite'
                      ? 'Prioritas Utama Aktif: Server memprioritaskan Gemini 3.5 Flash-Lite untuk respons cepat & kuota hemat dengan estafet darurat otomatis.'
                      : 'Prioritas Utama Aktif: Server memprioritaskan Gemini 4 Flash (Hydrogen) untuk penyusunan perangkat ajar & bank soal lengkap dengan estafet cadangan otomatis.'}
                </span>
              </div>

              {aiConfigNotice && (
                <p className="text-[11px] font-medium text-[#a3e635]">{aiConfigNotice}</p>
              )}
              {aiConfigError && (
                <p className="text-[11px] font-medium text-[#fca5a5]">{aiConfigError}</p>
              )}
            </section>
          )}

          {/* Section 1: INSTANSI */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1e2230]">
              <Building2 className="h-3.5 w-3.5 text-[#385747]" />
              Instansi Sekolah ({visibleSchools.length})
            </h3>

            <div className="space-y-2">
              {visibleSchools.map((sch) => {
                const countAdmin = serverUsers.filter(
                  (u) => u.schoolId === sch.id && u.role === 'admin',
                ).length;
                const countUser = serverUsers.filter(
                  (u) => u.schoolId === sch.id && u.role !== 'admin',
                ).length;
                const isActive = sch.id === activeSchool.id;
                return (
                  <div
                    key={sch.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors ${
                      isActive
                        ? 'border-[#2563eb] bg-[#f5f9ff]'
                        : 'border-[#dfd8ca] bg-white hover:bg-[#f7f3eb]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSchool(sch.id);
                        setAccountSchoolId(sch.id);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="text-sm font-bold text-[#1e2230] truncate">{sch.namaSekolah}</p>
                      <p className="mt-0.5 text-xs text-[#5c554b]">
                        {sch.jenjang} · NPSN {sch.npsn} · Admin Sekolah: {countAdmin} · Pengguna lain: {countUser}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSchool(sch.id);
                        setAccountSchoolId(sch.id);
                        setEditingSchoolId(sch.id);
                        setEditSchoolName(sch.namaSekolah);
                        setEditSchoolNpsn(sch.npsn);
                        setEditSchoolJenjang(sch.jenjang);
                        setEditSchoolError('');
                        setEditSchoolNotice('');
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                    >
                      <Pencil className="h-3 w-3" />
                      Ubah Nama
                    </button>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleEditSchoolSubmit}
              className="rounded-xl border border-[#dfd8ca] bg-[#f9f7f2] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#1e2230]">
                  Edit Nama Instansi Terpilih
                </p>
                <span className="text-[11px] text-[#5c554b]">
                  Tampil di Gerbang &amp; Papan Sekolah 3D
                </span>
              </div>
              <input
                type="text"
                value={editSchoolName}
                onChange={(e) => setEditSchoolName(e.target.value)}
                placeholder="Nama sekolah / instansi"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm font-semibold text-[#1e2230]"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={editSchoolNpsn}
                  onChange={(e) => setEditSchoolNpsn(e.target.value.replace(/\D/g, ''))}
                  placeholder="NPSN (8 digit)"
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm font-mono text-[#1e2230]"
                />
                <select
                  value={editSchoolJenjang}
                  onChange={(e) => setEditSchoolJenjang(e.target.value as SchoolJenjang)}
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm text-[#1e2230]"
                >
                  <option value="SD">SD</option>
                  <option value="SMP">SMP</option>
                  <option value="SMA">SMA</option>
                  <option value="SMK">SMK</option>
                </select>
              </div>
              {editSchoolError && (
                <p className="text-xs font-medium text-[#b91c1c]">{editSchoolError}</p>
              )}
              {editSchoolNotice && (
                <p className="text-xs font-medium text-[#224733]">{editSchoolNotice}</p>
              )}
              <button
                type="submit"
                className="w-full rounded-lg bg-[#385747] px-4 py-2 text-xs font-bold text-white hover:bg-[#2c4438] transition-colors"
              >
                Simpan Nama Instansi
              </button>
            </form>

            {isSuperadmin && (
              <form onSubmit={handleAddSchoolSubmit} className="space-y-2.5 pt-1">
                <p className="text-xs font-bold text-[#5c554b]">
                  Tambah Instansi Sekolah Baru (Khusus Superadmin)
                </p>
                <input
                  type="text"
                  value={newSchoolName}
                  onChange={(e) => setNewSchoolName(e.target.value)}
                  placeholder="Nama sekolah"
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm text-[#1e2230]"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={newNpsn}
                    onChange={(e) => setNewNpsn(e.target.value.replace(/\D/g, ''))}
                    placeholder="NPSN (8 digit)"
                    className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm font-mono text-[#1e2230]"
                  />
                  <select
                    value={newJenjang}
                    onChange={(e) => setNewJenjang(e.target.value as SchoolJenjang)}
                    className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm text-[#1e2230]"
                  >
                    <option value="SD">SD</option>
                    <option value="SMP">SMP</option>
                    <option value="SMA">SMA</option>
                    <option value="SMK">SMK</option>
                  </select>
                </div>
                {schoolError && (
                  <p className="text-xs font-medium text-[#b91c1c]">{schoolError}</p>
                )}
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#f3c42f] px-4 py-2.5 text-sm font-bold text-[#1e2230] hover:bg-[#e5b620] transition-colors"
                >
                  Tambah instansi
                </button>
              </form>
            )}
          </section>

          <hr className="border-[#e5dfd2]" />

          {/* Section 2: AKUN PENGGUNA SEKOLAH (Server-Verified) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1e2230]">
                <Users className="h-3.5 w-3.5 text-[#385747]" />
                Akun Pengguna Sekolah ({scopedUsers.length})
              </h3>
              {isSuperadmin && (
                <select
                  value={accountSchoolId}
                  onChange={(e) => {
                    setAccountSchoolId(e.target.value);
                    onSelectSchool(e.target.value);
                  }}
                  aria-label="Filter sekolah untuk akun"
                  className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1 text-xs font-semibold text-[#1e2230]"
                >
                  {schools.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.namaSekolah}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!isSuperadmin && (
              <p className="text-[11px] text-[#5c554b]">
                Admin Sekolah dapat membuat &amp; mengelola akun Guru serta Kepala Sekolah di instansi Anda. Akun Admin Sekolah dibuat oleh Superadmin Pusat.
              </p>
            )}

            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {loadingUsers ? (
                <p className="text-xs text-[#5c554b] py-2">Memuat daftar akun dari server...</p>
              ) : scopedUsers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#cfc8b8] bg-[#faf7f0] px-4 py-3 text-xs text-[#5c554b]">
                  Belum ada akun login terdaftar di server untuk sekolah ini. Gunakan formulir di bawah untuk membuat akun Admin Sekolah atau Guru.
                </div>
              ) : (
                scopedUsers.map((u) => {
                  const canEditTarget = isSuperadmin || u.role !== 'admin';
                  const linked = teachers.find((t) => t.id === u.teacherId);
                  return (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd8ca] bg-[#f9f7f2] px-4 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[#1e2230]">
                          {u.displayName}
                        </p>
                        <p className="truncate text-xs text-[#5c554b]">
                          <span className="font-mono">@{u.username}</span> ·{' '}
                          <span
                            className={
                              u.role === 'admin'
                                ? 'font-bold text-[#224733]'
                                : 'font-medium text-[#1e2230]'
                            }
                          >
                            {u.role === 'admin'
                              ? 'Admin Sekolah'
                              : u.role === 'kepsek'
                                ? 'Kepala Sekolah'
                                : 'Guru'}
                          </span>{' '}
                          · {u.roleLabel}
                        </p>
                        {linked && (linked.nip || linked.pangkat || linked.golongan || linked.employmentStatus) && (
                          <p className="mt-0.5 truncate text-[11px] text-[#385747]">
                            {linked.employmentStatus ? `${linked.employmentStatus} · ` : ''}
                            {linked.nip ? `NIP ${linked.nip}` : ''}
                            {linked.pangkat || linked.golongan
                              ? ` · ${[linked.pangkat, linked.golongan].filter(Boolean).join(' / ')}`
                              : ''}
                          </p>
                        )}
                      </div>
                      {canEditTarget && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditUser(u, true)}
                            title="Lengkapi NIP, NUPTK, Pangkat, Golongan & Identitas Guru"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#385747] bg-[#e8f3ec] px-2.5 py-1 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf]"
                          >
                            <IdCard className="h-3 w-3" />
                            Identitas
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditUser(u, false)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                          >
                            <Pencil className="h-3 w-3" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteUser(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#ebd0ca] bg-white px-2.5 py-1 text-xs font-semibold text-[#b91c1c] hover:bg-[#fdeee9]"
                          >
                            <Trash2 className="h-3 w-3" />
                            Hapus
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleUserSubmit} className="space-y-2.5 pt-1">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {isSuperadmin && (
                  <select
                    value={accountSchoolId}
                    onChange={(e) => setAccountSchoolId(e.target.value)}
                    className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm text-[#1e2230] sm:col-span-2"
                  >
                    {schools.map((sch) => (
                      <option key={sch.id} value={sch.id}>
                        Sekolah: {sch.namaSekolah}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama lengkap (beserta gelar)"
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm text-[#1e2230] sm:col-span-2"
                />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username login (mis. admin.sdn01)"
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm font-mono text-[#1e2230]"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    editingUserId
                      ? 'Password baru (kosongkan jika tetap)'
                      : 'Password (min. 8 karakter)'
                  }
                  className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm text-[#1e2230]"
                />
              </div>

              <input
                type="text"
                value={tugas}
                onChange={(e) => setTugas(e.target.value)}
                placeholder="Jabatan / Tugas (mis. Admin Sekolah, Wali kelas 3, PJOK)"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-sm text-[#1e2230]"
              />

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <select
                  value={accountRole}
                  onChange={(e) =>
                    setAccountRole(e.target.value as 'guru' | 'kepsek' | 'admin')
                  }
                  className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm text-[#1e2230]"
                >
                  {isSuperadmin && <option value="admin">Admin Sekolah</option>}
                  <option value="kepsek">Kepala Sekolah</option>
                  <option value="guru">Guru</option>
                </select>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'male' | 'female')}
                  className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm text-[#1e2230]"
                >
                  <option value="male">Laki-laki</option>
                  <option value="female">Perempuan</option>
                </select>
                <select
                  value={buildingId}
                  onChange={(e) => setBuildingId(e.target.value)}
                  className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm text-[#1e2230]"
                >
                  {teacherBuildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-0.5 text-xs text-[#1e2230]">
                {!editingUserId && (
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={addTo3DCampus}
                      onChange={(e) => setAddTo3DCampus(e.target.checked)}
                      className="h-4 w-4 accent-[#385747]"
                    />
                    Tampilkan karakter di Kampus 3D
                  </label>
                )}
                {gender === 'female' && (
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hijab}
                      onChange={(e) => setHijab(e.target.checked)}
                      className="h-4 w-4 accent-[#385747]"
                    />
                    Berhijab (tampilan 3D)
                  </label>
                )}
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasGlasses}
                    onChange={(e) => setHasGlasses(e.target.checked)}
                    className="h-4 w-4 accent-[#385747]"
                  />
                  Berkacamata
                </label>
              </div>

              {/* Button & Panel: Identitas Kepegawaian Guru Lengkap */}
              <div className="rounded-xl border border-[#cfd9d2] bg-[#f4f8f5] p-3 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowFullIdentity((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[#1e2230]">
                    <IdCard className="h-4 w-4 text-[#385747] shrink-0" />
                    <span>
                      Identitas Lengkap Guru (NIP, NUPTK, Pangkat, Golongan, Pendidikan, dll.)
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#385747] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#224733] shrink-0">
                    {showFullIdentity ? (
                      <>
                        Tutup
                        <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Isi / Edit Identitas
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </span>
                </button>

                {showFullIdentity && (
                  <div className="grid grid-cols-1 gap-2.5 border-t border-[#d8e3db] pt-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                        NIP
                      </label>
                      <input
                        type="text"
                        value={nip}
                        onChange={(e) => setNip(e.target.value)}
                        placeholder="Contoh: 19850412 201001 1 012"
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs font-mono text-[#1e2230]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                        NUPTK
                      </label>
                      <input
                        type="text"
                        value={nuptk}
                        onChange={(e) => setNuptk(e.target.value)}
                        placeholder="16 digit NUPTK (opsional)"
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs font-mono text-[#1e2230]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                        Status Kepegawaian
                      </label>
                      <select
                        value={employmentStatus}
                        onChange={(e) =>
                          setEmploymentStatus(
                            e.target.value as 'PNS' | 'PPPK' | 'GTY' | 'GTT / Honorer',
                          )
                        }
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs text-[#1e2230]"
                      >
                        <option value="PNS">PNS</option>
                        <option value="PPPK">PPPK</option>
                        <option value="GTY">GTY (Guru Tetap Yayasan)</option>
                        <option value="GTT / Honorer">GTT / Honorer</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                        Pendidikan Terakhir
                      </label>
                      <input
                        type="text"
                        value={education}
                        onChange={(e) => setEducation(e.target.value)}
                        placeholder="Contoh: S1 PGSD / S2 Pendidikan"
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs text-[#1e2230]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                        Pangkat
                      </label>
                      <input
                        type="text"
                        list="pangkat-presets"
                        value={pangkat}
                        onChange={(e) => setPangkat(e.target.value)}
                        placeholder="Contoh: Penata Muda Tk. I / Pembina"
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs text-[#1e2230]"
                      />
                      <datalist id="pangkat-presets">
                        <option value="Penata Muda" />
                        <option value="Penata Muda Tk. I" />
                        <option value="Penata" />
                        <option value="Penata Tk. I" />
                        <option value="Pembina" />
                        <option value="Pembina Tk. I" />
                        <option value="Pembina Utama Muda" />
                        <option value="Ahli Pertama (PPPK)" />
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                        Golongan / Ruang
                      </label>
                      <input
                        type="text"
                        list="golongan-presets"
                        value={golongan}
                        onChange={(e) => setGolongan(e.target.value)}
                        placeholder="Contoh: III/b, IV/a, Gol. IX"
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs font-mono text-[#1e2230]"
                      />
                      <datalist id="golongan-presets">
                        <option value="III/a" />
                        <option value="III/b" />
                        <option value="III/c" />
                        <option value="III/d" />
                        <option value="IV/a" />
                        <option value="IV/b" />
                        <option value="IV/c" />
                        <option value="Gol. IX" />
                        <option value="Honorer" />
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                        Mata Pelajaran Ampu
                      </label>
                      <input
                        type="text"
                        value={subjectAmpu}
                        onChange={(e) => setSubjectAmpu(e.target.value)}
                        placeholder="Contoh: Matematika / Guru Kelas IV"
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs text-[#1e2230]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                          Fase Ampu
                        </label>
                        <select
                          value={phaseAmpu}
                          onChange={(e) => setPhaseAmpu(e.target.value)}
                          className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs text-[#1e2230]"
                        >
                          <option value="Fase A">Fase A</option>
                          <option value="Fase B">Fase B</option>
                          <option value="Fase C">Fase C</option>
                          <option value="Fase D">Fase D</option>
                          <option value="Fase E">Fase E</option>
                          <option value="Fase F">Fase F</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                          Kelas Ampu
                        </label>
                        <input
                          type="text"
                          value={gradeAmpu}
                          onChange={(e) => setGradeAmpu(e.target.value)}
                          placeholder="Kelas 4 SD"
                          className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1.5 text-xs text-[#1e2230]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                        No. HP / WhatsApp
                      </label>
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="08xxxxxxxxxx (opsional)"
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs font-mono text-[#1e2230]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3d4252] mb-1">
                        Email Guru
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nama@sekolah.sch.id (opsional)"
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs text-[#1e2230]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {userError && (
                <p className="text-xs font-medium text-[#b91c1c]">{userError}</p>
              )}
              {userNotice && (
                <p className="text-xs font-medium text-[#224733]">{userNotice}</p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={userBusy}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#f3c42f] px-4 py-2.5 text-sm font-bold text-[#1e2230] hover:bg-[#e5b620] transition-colors disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {userBusy
                    ? 'Menyimpan...'
                    : editingUserId
                      ? 'Simpan perubahan akun'
                      : 'Buat akun pengguna'}
                </button>
                {editingUserId && (
                  <button
                    type="button"
                    onClick={resetUserForm}
                    className="rounded-lg border border-[#cfc8b8] bg-white px-4 py-2.5 text-sm font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                  >
                    Batal ubah
                  </button>
                )}
              </div>
            </form>
          </section>

          <hr className="border-[#e5dfd2]" />

          {/* Section 3: LOGO GERBANG DAN PAPAN NAMA */}
          <section className="space-y-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1e2230]">
                <ImageIcon className="h-3.5 w-3.5 text-[#385747]" />
                Logo Gerbang dan Papan Nama
              </h3>
              <p className="mt-0.5 text-xs text-[#5c554b]">
                Logo dinas tampil di kiri, Tut Wuri Handayani di tengah atas gerbang, dan logo instansi di kanan. Format PNG, JPG, WebP, atau SVG.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[#d4a23c] bg-white">
                  {activeSchool.logoDinasUrl ? (
                    <img
                      src={activeSchool.logoDinasUrl}
                      alt="Logo dinas"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-[11px] font-bold text-[#5c554b]">DINAS</span>
                  )}
                </div>
                <p className="text-xs font-bold text-[#1e2230]">Logo dinas (kiri)</p>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={(e) => void handleLogoFile('dinas', e)}
                  className="block w-full text-xs text-[#5c554b] file:mr-2 file:rounded-md file:border file:border-[#cfc8b8] file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[#1e2230]"
                />
                {activeSchool.logoDinasUrl && (
                  <button
                    type="button"
                    onClick={() => onUpdateSchool(activeSchool.id, { logoDinasUrl: undefined })}
                    className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                  >
                    Hapus
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[#1ca0e8] bg-[#e9f6fd]">
                  {activeSchool.logoTutWuriUrl ? (
                    <img
                      src={activeSchool.logoTutWuriUrl}
                      alt="Logo Tut Wuri Handayani"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-[10px] font-bold text-[#145d8c] text-center leading-tight px-1">
                      TUT WURI
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-[#1e2230]">Tut Wuri Handayani (tengah)</p>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={(e) => void handleLogoFile('tutwuri', e)}
                  className="block w-full text-xs text-[#5c554b] file:mr-2 file:rounded-md file:border file:border-[#cfc8b8] file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[#1e2230]"
                />
                {activeSchool.logoTutWuriUrl && (
                  <button
                    type="button"
                    onClick={() => onUpdateSchool(activeSchool.id, { logoTutWuriUrl: undefined })}
                    className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                  >
                    Hapus
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[#d4a23c] bg-white">
                  {activeSchool.logoSekolahUrl ? (
                    <img
                      src={activeSchool.logoSekolahUrl}
                      alt="Logo instansi"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-[11px] font-bold text-[#5c554b]">SEKOLAH</span>
                  )}
                </div>
                <p className="text-xs font-bold text-[#1e2230]">Logo instansi (kanan)</p>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={(e) => void handleLogoFile('sekolah', e)}
                  className="block w-full text-xs text-[#5c554b] file:mr-2 file:rounded-md file:border file:border-[#cfc8b8] file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[#1e2230]"
                />
                {activeSchool.logoSekolahUrl && (
                  <button
                    type="button"
                    onClick={() => onUpdateSchool(activeSchool.id, { logoSekolahUrl: undefined })}
                    className="rounded-lg border border-[#cfc8b8] bg-white px-3 py-1 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
            {logoNotice && (
              <p className="rounded-lg border border-[#b7dcc3] bg-[#e8f5ec] px-3 py-1.5 text-xs font-medium text-[#1f5733]">
                {logoNotice}
              </p>
            )}
            {logoError && (
              <p className="rounded-lg border border-[#ebd0ca] bg-[#fdeee9] px-3 py-1.5 text-xs font-medium text-[#8b3a2b]">
                {logoError}
              </p>
            )}
          </section>

          <hr className="border-[#e5dfd2]" />

          {/* Section 4: JAM KERJA DAN SISWA */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1e2230]">
              <Clock className="h-3.5 w-3.5 text-[#385747]" />
              Jam Kerja dan Siswa
            </h3>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1e2230]">
                Mulai
                <input
                  type="time"
                  value={workStart}
                  onChange={(e) => setWorkStart(e.target.value)}
                  className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1e2230]">
                Selesai
                <input
                  type="time"
                  value={workEnd}
                  onChange={(e) => setWorkEnd(e.target.value)}
                  className="rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </label>
            </div>

            <div className="rounded-lg border border-[#dfd8ca] bg-[#faf7f0] p-3 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showTeachersAfterHours}
                  onChange={(e) => setShowTeachersAfterHours(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#cfc8b8] text-[#385747] accent-[#385747]"
                />
                <span className="text-xs text-[#1e2230] leading-snug">
                  <strong className="block font-semibold">
                    Tetap tampilkan guru di luar jam kerja
                  </strong>
                  <span className="text-[11px] text-[#5c554b]">
                    Saat melewati jam selesai ({workEnd}), siswa otomatis pulang sehingga halaman kosong. Nonaktifkan opsi ini jika ingin seluruh kampus benar-benar kosong tanpa guru.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1e2230]">
                Jumlah siswa yang tampil (0–60)
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={studentCount}
                  onChange={(e) => setStudentCount(Number(e.target.value))}
                  className="w-20 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </label>
              {settingsSaved && (
                <span className="text-xs font-semibold text-[#224733]">
                  Pengaturan disimpan.
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleSaveSettings}
              className="w-full rounded-lg bg-[#f3c42f] px-4 py-2.5 text-sm font-bold text-[#1e2230] hover:bg-[#e5b620] transition-colors"
            >
              Simpan pengaturan
            </button>
          </section>

          <hr className="border-[#e5dfd2]" />

          {/* Section 5: GOOGLE DRIVE SEKOLAH (Terhubung ke Semua Guru) */}
          <section className="space-y-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1e2230]">
                <FolderOpen className="h-3.5 w-3.5 text-[#385747]" />
                Folder Google Drive Sekolah
              </h3>
              <p className="mt-0.5 text-xs text-[#5c554b]">
                Tempel tautan folder Google Drive bersama sekolah. Tautan ini otomatis terhubung ke semua akun guru dengan tombol buka langsung ke folder Drive sekolah setelah mengunduh PDF/Word.
              </p>
            </div>

            <form onSubmit={handleSaveDriveUrl} className="space-y-2.5">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="url"
                  value={driveUrlInput}
                  onChange={(e) => setDriveUrlInput(e.target.value)}
                  placeholder="https://drive.google.com/drive/folders/..."
                  className="flex-1 rounded-lg border border-[#cfc8b8] bg-white px-3.5 py-2 text-xs text-[#1e2230] placeholder:text-[#8c8478]"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#385747] px-4 py-2 text-xs font-bold text-white hover:bg-[#2c4438] whitespace-nowrap"
                >
                  Simpan Link Drive
                </button>
                {activeSchool.googleDriveFolderUrl && (
                  <a
                    href={activeSchool.googleDriveFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#385747] bg-[#e8f3ec] px-3.5 py-2 text-xs font-semibold text-[#224733] hover:bg-[#d8ebdf] whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Buka Google Drive
                  </a>
                )}
              </div>
              {driveError && (
                <p className="text-xs font-medium text-[#b91c1c]">{driveError}</p>
              )}
              {driveNotice && (
                <p className="text-xs font-medium text-[#224733]">{driveNotice}</p>
              )}
            </form>

            {onOpenEmployeeFiles && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#b7dcc3] bg-[#eef7f1] px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1f5733]">
                    Bank Identitas &amp; Administrasi Karyawan ({activeSchool.namaSekolah})
                  </p>
                  <p className="text-[11px] text-[#385747]">
                    Kelola folder KTP, KK, SK, Ijazah, NUPTK, dan berkas kepegawaian langsung ke Google Drive instansi ini.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEmployeeFiles();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#385747] px-3 py-2 text-xs font-bold text-white hover:bg-[#2c4438] whitespace-nowrap"
                >
                  <IdCard className="h-3.5 w-3.5" />
                  <span>Buka Bank Berkas Karyawan</span>
                </button>
              </div>
            )}
          </section>

          <hr className="border-[#e5dfd2]" />

          {/* Section 6: CADANGAN FILE (.JSON) & CLOUD SYNC PERMANEN */}
          <section className="space-y-4">
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1e2230]">
                <Cloud className="h-3.5 w-3.5 text-[#385747]" />
                Cadangan Data (.json) & Sinkronisasi Cloud
              </h3>
              <p className="mt-0.5 text-xs text-[#5c554b]">
                Simpan seluruh data sekolah, kop &amp; logo, guru, jadwal, tata letak 3D, dan perangkat ajar agar tidak hilang jika server direset atau dibuka dari perangkat lain.
              </p>
            </div>

            {/* Cloud Firestore Sync Box */}
            <div className="rounded-xl border border-[#cfc8b8] bg-[#faf7f0] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#1e2230]">
                    Penyimpanan Cloud Permanen (Firestore)
                  </p>
                  <p className="text-[11px] text-[#5c554b]">
                    {cloudUser
                      ? `Terhubung sebagai ${cloudUser.email || cloudUser.displayName || 'Akun Google'}${lastCloudSyncAt ? ` · Sinkron terakhir ${lastCloudSyncAt}` : ''}`
                      : 'Belum terhubung ke Cloud. Hubungkan akun Google agar data otomatis tersimpan di cloud.'}
                  </p>
                </div>
                {cloudUser ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#b7dcc3] bg-[#e8f5ec] px-2.5 py-1 text-[11px] font-semibold text-[#1f5733]">
                    <Cloud className="h-3.5 w-3.5" />
                    Cloud Aktif
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#dfd8ca] bg-white px-2.5 py-1 text-[11px] font-medium text-[#5c554b]">
                    <CloudOff className="h-3.5 w-3.5" />
                    Lokal Saja
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {!cloudUser ? (
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={onConnectCloud}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#385747] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#2c4438] disabled:opacity-60"
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    {cloudBusy ? 'Menghubungkan...' : 'Hubungkan Google untuk Cloud Sync'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={onSyncNowToCloud}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#385747] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2c4438] disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${cloudBusy ? 'animate-spin' : ''}`} />
                      {cloudBusy ? 'Menyimpan...' : 'Simpan ke Cloud'}
                    </button>
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={onPullFromCloud}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#385747] bg-white px-3 py-1.5 text-xs font-semibold text-[#224733] hover:bg-[#e8f3ec] disabled:opacity-60"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Muat dari Cloud
                    </button>
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={onDisconnectCloud}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs font-medium text-[#5c554b] hover:bg-[#f3efe6] disabled:opacity-60"
                    >
                      Putuskan Google
                    </button>
                  </>
                )}
              </div>

              {cloudNotice && (
                <p className="rounded-lg border border-[#b7dcc3] bg-[#e8f5ec] px-3 py-1.5 text-xs font-medium text-[#1f5733]">
                  {cloudNotice}
                </p>
              )}
              {cloudError && (
                <div className="rounded-lg border border-[#ebd0ca] bg-[#fdeee9] px-3 py-2 text-xs font-medium text-[#8b3a2b] space-y-1">
                  <p>{cloudError}</p>
                  {cloudQuotaUrl && (
                    <a
                      href={cloudQuotaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      Buka Konsol Firestore
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Offline JSON Backup & Restore Box */}
            <div className="rounded-xl border border-[#cfc8b8] bg-white p-4 space-y-3">
              <div>
                <p className="text-xs font-bold text-[#1e2230]">
                  Cadangan File Manual (`.json`)
                </p>
                <p className="text-[11px] text-[#5c554b]">
                  Unduh seluruh data menjadi 1 file `.json` di perangkat Anda, atau pulihkan data dari file cadangan sebelumnya.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1f2433] bg-[#1f2433] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2c3346]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh Cadangan (.json)
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-[#faf7f0] px-3.5 py-2 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]">
                  <Upload className="h-3.5 w-3.5 text-[#385747]" />
                  <span>{restoreBusy ? 'Memulihkan...' : 'Pulihkan dari File (.json)'}</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    disabled={restoreBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setRestoreBusy(true);
                      setRestoreNotice(null);
                      setRestoreError(null);
                      onRestoreBackupFile(file)
                        .then(() => {
                          setRestoreNotice('Cadangan data berhasil dipulihkan dan disimpan ke server.');
                        })
                        .catch((err) => {
                          setRestoreError(
                            err instanceof Error ? err.message : 'Gagal memulihkan file cadangan.',
                          );
                        })
                        .finally(() => {
                          setRestoreBusy(false);
                        });
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              {restoreNotice && (
                <p className="rounded-lg border border-[#b7dcc3] bg-[#e8f5ec] px-3 py-1.5 text-xs font-medium text-[#1f5733]">
                  {restoreNotice}
                </p>
              )}
              {restoreError && (
                <p className="rounded-lg border border-[#ebd0ca] bg-[#fdeee9] px-3 py-1.5 text-xs font-medium text-[#8b3a2b]">
                  {restoreError}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
