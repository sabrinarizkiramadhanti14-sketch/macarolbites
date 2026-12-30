import { useEffect, useState } from 'react';
import { X, Loader2, ShieldCheck, KeyRound } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import type { User } from '../types';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'admin_setup';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthMode;
  onClose: () => void;
  onAuthenticated: (user: User) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AuthModal({
  open,
  initialMode = 'login',
  onClose,
  onAuthenticated,
  onNotify,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [adminStatus, setAdminStatus] = useState<{
    hasAdmin: boolean;
    requiresPasscode: boolean;
    canClaimInitialAdmin: boolean;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setError('');
    setInfo('');
    apiFetch<{ hasAdmin: boolean; requiresPasscode: boolean; canClaimInitialAdmin: boolean }>(
      '/api/auth/admin-status',
    )
      .then(setAdminStatus)
      .catch(() => setAdminStatus(null));
  }, [open, initialMode]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await apiFetch<{ user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onNotify('success', `Selamat datang kembali, ${res.user.fullName}.`);
        onAuthenticated(res.user);
        onClose();
      } else if (mode === 'register') {
        const res = await apiFetch<{ user: User }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, phone, password }),
        });
        onNotify('success', 'Akun pelanggan berhasil dibuat.');
        onAuthenticated(res.user);
        onClose();
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ message: string; previewResetToken?: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          },
        );
        setInfo(res.message);
        if (res.previewResetToken) {
          setResetToken(res.previewResetToken);
          setMode('reset');
        }
      } else if (mode === 'reset') {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword }),
        });
        onNotify('success', res.message);
        setMode('login');
        setPassword('');
      } else if (mode === 'admin_setup') {
        const res = await apiFetch<{ user: User }>('/api/auth/claim-admin', {
          method: 'POST',
          body: JSON.stringify({
            fullName: fullName || 'Admin MacarolbitesKU',
            email,
            phone: phone || '0800000000',
            password,
            passcode: passcode || undefined,
          }),
        });
        onNotify('success', 'Akun Admin/Reseller berhasil diaktifkan.');
        onAuthenticated(res.user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Terjadi kesalahan. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleClick = async () => {
    setError('');
    setInfo('');
    try {
      await apiFetch('/api/auth/google-notice', { method: 'POST' });
      setInfo('Google OAuth siap dihubungkan ke callback URL aplikasi Anda.');
    } catch (err) {
      setInfo(
        err instanceof ApiError
          ? err.message
          : 'Login Google OAuth memerlukan konfigurasi kredensial eksternal.',
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Autentikasi akun"
    >
      <div className="w-full max-w-md bg-white rounded-xl border border-[#E6DBD0] shadow-xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E6DBD0] bg-[#FCFBF9]">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#2A1F1D]">
              {mode === 'login' && 'Masuk ke Akun'}
              {mode === 'register' && 'Daftar Pelanggan'}
              {mode === 'forgot' && 'Pemulihan Kata Sandi'}
              {mode === 'reset' && 'Atur Ulang Kata Sandi'}
              {mode === 'admin_setup' && 'Penetapan Admin Toko'}
            </h2>
            <p className="text-xs text-[#6C5D56] mt-0.5">
              MacarolbitesKU · Sesi tetap aktif sampai Anda keluar
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#6C5D56] hover:bg-[#F5EFE6] transition-colors"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {(mode === 'login' || mode === 'register') && (
            <div className="flex p-1 bg-[#F5EFE6] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfo('');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-[#6B1626] shadow-xs'
                    : 'text-[#6C5D56] hover:text-[#2A1F1D]'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setInfo('');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-[#6B1626] shadow-xs'
                    : 'text-[#6C5D56] hover:text-[#2A1F1D]'
                }`}
              >
                Daftar Baru
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-[#FBECEF] border border-[#8C1D2C]/25 text-xs text-[#6B1626] leading-relaxed">
              {error}
            </div>
          )}

          {info && (
            <div className="p-3 rounded-lg bg-[#F5EFE6] border border-[#E6DBD0] text-xs text-[#2A1F1D] leading-relaxed">
              {info}
            </div>
          )}

          {mode === 'admin_setup' && (
            <div className="p-3.5 rounded-lg bg-[#F5EFE6] border border-[#E6DBD0] flex items-start gap-2.5 text-xs text-[#2A1F1D]">
              <ShieldCheck className="w-4 h-4 text-[#6B1626] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {adminStatus?.requiresPasscode
                  ? 'Masukkan Kode Akses Admin dari konfigurasi server untuk menetapkan atau memperbarui akun Admin.'
                  : 'Belum ada akun Admin utama. Penetapan ini hanya dapat dilakukan satu kali dan akan langsung mengunci akses pendaftaran Admin.'}
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(mode === 'register' || mode === 'admin_setup') && (
              <div>
                <label className="block text-xs font-medium text-[#2A1F1D] mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Nadia Pratama"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:ring-2 focus:ring-[#6B1626]/20 focus:border-[#6B1626]"
                />
              </div>
            )}

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-medium text-[#2A1F1D] mb-1.5">
                  Alamat Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:ring-2 focus:ring-[#6B1626]/20 focus:border-[#6B1626]"
                />
              </div>
            )}

            {(mode === 'register' || mode === 'admin_setup') && (
              <div>
                <label className="block text-xs font-medium text-[#2A1F1D] mb-1.5">
                  Nomor WhatsApp / Telepon
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:ring-2 focus:ring-[#6B1626]/20 focus:border-[#6B1626]"
                />
              </div>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'admin_setup') && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#2A1F1D]">Kata Sandi</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError('');
                        setInfo('');
                      }}
                      className="text-xs text-[#6B1626] hover:underline"
                    >
                      Lupa kata sandi?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={mode === 'login' ? 1 : 6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'login' ? 'Masukkan kata sandi' : 'Minimal 6 karakter'}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:ring-2 focus:ring-[#6B1626]/20 focus:border-[#6B1626]"
                />
              </div>
            )}

            {mode === 'admin_setup' && adminStatus?.requiresPasscode && (
              <div>
                <label className="block text-xs font-medium text-[#2A1F1D] mb-1.5">
                  Kode Akses Admin
                </label>
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Sesuai variabel ADMIN_PASSCODE"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:ring-2 focus:ring-[#6B1626]/20 focus:border-[#6B1626]"
                />
              </div>
            )}

            {mode === 'reset' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1.5">
                    Token Pemulihan
                  </label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Tempel token pemulihan"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DBD0] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#6B1626]/20 focus:border-[#6B1626]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1.5">
                    Kata Sandi Baru
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:ring-2 focus:ring-[#6B1626]/20 focus:border-[#6B1626]"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'login' && 'Masuk'}
              {mode === 'register' && 'Buat Akun Pelanggan'}
              {mode === 'forgot' && 'Kirim Permintaan Reset'}
              {mode === 'reset' && 'Simpan Kata Sandi Baru'}
              {mode === 'admin_setup' && 'Aktifkan Akun Admin'}
            </button>
          </form>

          {(mode === 'login' || mode === 'register') && (
            <>
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#E6DBD0]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-[#6C5D56]">atau</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleClick}
                className="w-full py-2.5 px-4 rounded-lg border border-[#E6DBD0] hover:bg-[#F5EFE6] text-sm font-medium text-[#2A1F1D] transition-colors flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4 text-[#6B1626]" />
                Lanjutkan dengan Google
              </button>
            </>
          )}

          {(mode === 'forgot' || mode === 'reset' || mode === 'admin_setup') && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfo('');
              }}
              className="w-full text-center text-xs text-[#6B1626] hover:underline py-1"
            >
              Kembali ke halaman Masuk
            </button>
          )}

          {mode === 'login' &&
            adminStatus &&
            (adminStatus.canClaimInitialAdmin || adminStatus.requiresPasscode) && (
              <div className="pt-3 border-t border-[#E6DBD0] text-center">
                <button
                  type="button"
                  onClick={() => {
                    setMode('admin_setup');
                    setError('');
                    setInfo('');
                  }}
                  className="text-xs font-medium text-[#6C5D56] hover:text-[#6B1626] transition-colors"
                >
                  {adminStatus.canClaimInitialAdmin
                    ? 'Pemilik toko? Tetapkan akun Admin pertama'
                    : 'Akses pengaturan Admin'}
                </button>
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
