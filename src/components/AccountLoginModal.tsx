import React, { useState } from 'react';
import { KeyRound, LogIn, LogOut, ShieldCheck, UserCheck, X } from 'lucide-react';
import { AuthSessionUser } from '../types/school';

export interface ActiveSession {
  authenticated: boolean;
  role: 'guest' | 'superadmin' | 'admin' | 'kepsek' | 'guru';
  userId?: string;
  username?: string;
  schoolId?: string;
  teacherId?: string;
  displayName: string;
  roleLabel: string;
}

export interface AuthServerStatus {
  loaded: boolean;
  superadminConfigured: boolean;
  superadminViaEnv: boolean;
}

interface AccountLoginModalProps {
  open: boolean;
  session: ActiveSession;
  authStatus: AuthServerStatus;
  promptNotice?: string | null;
  onAuthenticated: (token: string, user: AuthSessionUser) => void;
  onLogout: () => void;
  onRefreshStatus: () => Promise<void>;
  onClose: () => void;
}

export function AccountLoginModal({
  open,
  session,
  authStatus,
  promptNotice,
  onAuthenticated,
  onLogout,
  onRefreshStatus,
  onClose,
}: AccountLoginModalProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [setupUsername, setSetupUsername] = useState('superadmin');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const needsBootstrap = authStatus.loaded && !authStatus.superadminConfigured;

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanUser = setupUsername.trim().toLowerCase().replace(/\s+/g, '');
    if (cleanUser.length < 3) {
      setError('Username Superadmin minimal 3 karakter.');
      return;
    }
    if (setupPassword.length < 8) {
      setError('Password Superadmin minimal 8 karakter.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Konfirmasi password belum cocok.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/auth/bootstrap-superadmin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUser,
          password: setupPassword,
          displayName: 'Superadmin Pusat',
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthSessionUser;
        error?: string;
      };
      if (!res.ok || !payload.token || !payload.user) {
        await onRefreshStatus();
        throw new Error(payload.error || 'Gagal mengaktifkan akun Superadmin.');
      }
      setSetupPassword('');
      setSetupConfirm('');
      await onRefreshStatus();
      onAuthenticated(payload.token, payload.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengaktifkan Superadmin.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      setError('Masukkan username dan password akun.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUser,
          password,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthSessionUser;
        error?: string;
      };
      if (!res.ok || !payload.token || !payload.user) {
        throw new Error(payload.error || 'Username atau password salah.');
      }
      setUsername('');
      setPassword('');
      onAuthenticated(payload.token, payload.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-3 sm:p-4 no-print">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-4 sm:p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#1e2230]">
              {needsBootstrap ? 'Aktivasi Superadmin Pusat' : 'Masuk Akun Sekolah'}
            </h2>
            <p className="text-xs text-[#5c554b]">
              {session.authenticated ? (
                <>
                  Aktif:{' '}
                  <span className="font-semibold text-[#1e2230]">
                    {session.displayName}
                  </span>{' '}
                  ({session.roleLabel})
                </>
              ) : (
                'Verifikasi akun dilakukan aman melalui server.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog akun"
            className="rounded-lg p-1 text-[#5c554b] hover:bg-[#f3efe6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {promptNotice && (
          <div className="rounded-lg border border-[#e3c794] bg-[#fef7e6] px-3 py-2 text-xs text-[#7c4d0f]">
            {promptNotice}
          </div>
        )}

        {session.authenticated && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#cfe0d5] bg-[#eef7f1] px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              {session.role === 'superadmin' || session.role === 'admin' ? (
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#224733]" />
              ) : (
                <UserCheck className="h-4 w-4 shrink-0 text-[#224733]" />
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#224733]">
                  {session.displayName} (@{session.username})
                </p>
                <p className="truncate text-[11px] text-[#385747]">
                  {session.roleLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onLogout();
                setError('');
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#b9d0c2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#b91c1c] hover:bg-[#fdeee9]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar (Logout)
            </button>
          </div>
        )}

        {needsBootstrap ? (
          <form onSubmit={handleBootstrap} className="space-y-3">
            <div className="rounded-lg border border-[#d6cfc0] bg-[#f7f3eb] px-3 py-2.5 text-xs text-[#3f3a32] leading-relaxed">
              <p className="font-semibold text-[#1e2230] flex items-center gap-1.5 mb-1">
                <KeyRound className="h-3.5 w-3.5 text-[#385747]" />
                Klaim Akun Superadmin Pertama Kali
              </p>
              Tetapkan username dan password Superadmin untuk mengelola seluruh sekolah serta membuat akun Admin Sekolah &amp; Guru. Password langsung diacak aman di server dan tidak disimpan dalam teks biasa.
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Username Superadmin
              </label>
              <input
                type="text"
                value={setupUsername}
                onChange={(e) => setSetupUsername(e.target.value)}
                placeholder="superadmin"
                autoComplete="username"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm font-mono text-[#1e2230]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Password Superadmin (min. 8 karakter)
              </label>
              <input
                type="password"
                value={setupPassword}
                onChange={(e) => setSetupPassword(e.target.value)}
                placeholder="Masukkan password Superadmin"
                autoComplete="new-password"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm text-[#1e2230]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Ulangi Password
              </label>
              <input
                type="password"
                value={setupConfirm}
                onChange={(e) => setSetupConfirm(e.target.value)}
                placeholder="Ketik ulang password"
                autoComplete="new-password"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm text-[#1e2230]"
              />
            </div>
            {error && <p className="text-xs font-medium text-[#b91c1c]">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#385747] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#2c4438] disabled:opacity-60"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {busy ? 'Menyimpan...' : 'Aktifkan & Masuk sebagai Superadmin'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Contoh: superadmin atau admin.sdn01"
                autoComplete="username"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm font-mono text-[#1e2230]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1e2230] mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password akun"
                autoComplete="current-password"
                className="w-full rounded-lg border border-[#cfc8b8] bg-white px-3 py-2 text-sm text-[#1e2230]"
              />
            </div>
            {error && <p className="text-xs font-medium text-[#b91c1c]">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1f2433] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#2c3346] disabled:opacity-60"
            >
              <LogIn className="h-3.5 w-3.5" />
              {busy
                ? 'Memverifikasi...'
                : session.authenticated
                  ? 'Ganti ke Akun Ini'
                  : 'Masuk dengan Akun'}
            </button>
            <p className="text-[11px] text-[#5c554b] leading-snug">
              Akun Admin Sekolah, Kepala Sekolah, dan Guru dibuat oleh Superadmin (atau Admin Sekolah terkait) di menu <span className="font-semibold text-[#1e2230]">Kelola Sekolah</span>.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
