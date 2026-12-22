import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Lock, User, Eye, EyeOff, LogIn, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';

const ROLE_BUTTON_COLORS = {
  Admin: 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100',
  Owner: 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100',
  Apoteker: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
  Kasir: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100',
  Purchasing: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100',
  Gudang: 'bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100',
  Finance: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100',
};

function PharmacyLogo() {
  return (
    <img
      src="/logo-farmasi.jpg"
      alt="Logo Farmasi"
      className="mx-auto h-16 w-16 rounded-2xl object-cover shadow-lg shadow-emerald-600/30 ring-4 ring-emerald-50"
    />
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [quickUsers, setQuickUsers] = useState([]);

  useEffect(() => {
    api
      .get('/auth/quick-users')
      .then(({ data }) => {
        if (Array.isArray(data)) setQuickUsers(data);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      toast.error('Username dan password wajib diisi');
      return;
    }

    setLoading(true);
    try {
      const user = await login(username.trim(), password);
      toast.success(`Selamat datang, ${user.name} (${user.role})`);
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login gagal. Periksa username dan password Anda.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-indigo-950 to-emerald-950 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-white shadow-2xl">
        <div className="bg-gradient-to-b from-emerald-50/80 to-white px-8 pt-8 pb-6 text-center">
          <PharmacyLogo />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">Apotek Nisa Farma</h1>
          <p className="mt-1 text-xs font-medium text-emerald-700">
            Sistem Informasi Manajemen Apotek &amp; Alkes Modern
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-8 pb-8">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Username
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Masukkan username"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Password</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-10 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Tampilkan password"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-600/25 transition hover:from-emerald-700 hover:to-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            {loading ? 'Memverifikasi...' : 'Masuk ke Sistem'}
          </button>

          {quickUsers.length > 0 && (
            <div className="pt-2">
              <p className="mb-2 text-center text-[11px] font-medium text-slate-400">
                Isi Cepat Akun (dari Master Pengguna)
              </p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {quickUsers.map((u) => {
                  const color =
                    ROLE_BUTTON_COLORS[u.role] ||
                    'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100';
                  return (
                    <button
                      key={u.id}
                      type="button"
                      title={`${u.name} (${u.username})`}
                      onClick={() => {
                        setUsername(u.username);
                        setPassword('123456');
                      }}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${color}`}
                    >
                      {u.role}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Hak akses menu otomatis menyesuaikan jabatan (RBAC)</span>
          </div>
        </form>
      </div>
    </div>
  );
}
