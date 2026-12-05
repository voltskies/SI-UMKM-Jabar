import { useEffect, useState } from 'react';
import axios from 'axios';
import { 
  ArrowLeft, ArrowRight, Mail, Lock, User, CreditCard, 
  Briefcase, Eye, EyeOff, X 
} from 'lucide-react';
import { offerPasswordSave } from '../utils/passwordManager';
import bgLogin from '../assets/diskuk.jpg';

// Konfigurasi URL Backend FastAPI yang benar
const getApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && !envUrl.includes('127.0.0.1') && !envUrl.includes('localhost')) {
    return envUrl.replace(/\/+$/, '').replace(/^http:\/\//i, 'https://');
  }
  return 'https://si-umkm-jabar.vercel.app';
};

const API_BASE_URL = getApiBaseUrl();

const inputStyle = {
  width: '100%',
  height: '46px',
  padding: '10px 42px',
  borderRadius: '10px',
  border: '1px solid rgba(255,255,255,0.55)',
  backgroundColor: 'rgba(255,255,255,0.92)',
  color: '#0F172A',
  fontSize: '0.9rem',
  boxSizing: 'border-box'
};

const labelStyle = {
  display: 'block',
  fontSize: '0.8rem',
  fontWeight: '700',
  color: '#FFFFFF',
  marginBottom: '7px'
};

function Field({ label, icon: Icon, children }) {
  return (
    <div>
      <label style={labelStyle}>{label}</label>
      <div style={{ position: 'relative' }}>
        <Icon size={17} color="#64748B" style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)' }} />
        {children}
      </div>
    </div>
  );
}

export default function LoginAdmin({ setHalaman, onLoginSukses }) {
  const [isCompact, setIsCompact] = useState(() => window.innerWidth < 768);
  const [isRegister, setIsRegister] = useState(false);
  const [loading, setLoading] = useState(false);
  const [nama, setNama] = useState('');
  const [nip, setNip] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [email, setEmail] = useState(() => localStorage.getItem('remembered_admin_email') || '');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem('remembered_admin_email')));
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // State Modal Lupa Password Admin
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState(1);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  useEffect(() => {
    const handleResize = () => setIsCompact(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isRegister) {
      if (!/^\d{18}$/.test(nip.trim())) {
        alert('NIP wajib tepat 18 digit angka sesuai standar pegawai!');
        return;
      }
      if (password.length < 8) {
        alert('Kata sandi admin minimal 8 karakter!');
        return;
      }
      if (password !== confirmPassword) {
        alert('Konfirmasi kata sandi tidak cocok!');
        return;
      }
    }

    setLoading(true);

    try {
      if (isRegister) {
        const res = await axios.post(`${API_BASE_URL}/api/v1/auth/admin/register`, {
          nama: nama.trim(),
          nip: nip.trim(),
          jabatan: jabatan.trim(),
          email: email.trim().toLowerCase(),
          password: password
        }, {
          headers: { 'Content-Type': 'application/json' }
        });

        alert(res.data?.message || 'Pendaftaran admin dinas berhasil! Silakan masuk dengan akun baru Anda.');
        setIsRegister(false);
        setPassword('');
        setConfirmPassword('');
      } else {
        const res = await axios.post(`${API_BASE_URL}/api/v1/auth/admin/login`, {
          email: email.trim().toLowerCase(),
          password: password
        }, {
          headers: { 'Content-Type': 'application/json' }
        });

        const userData = res.data?.data || res.data?.user || res.data;
        if (rememberMe) {
          localStorage.setItem('remembered_admin_email', email.trim().toLowerCase());
          try {
            await offerPasswordSave(email.trim().toLowerCase(), password, userData.nama || 'Administrator');
          } catch (credentialError) {
            console.warn('Browser tidak dapat menyimpan password melalui password manager.', credentialError);
          }
        } else {
          localStorage.removeItem('remembered_admin_email');
        }

        localStorage.setItem('admin_umkm', JSON.stringify(userData));
        localStorage.setItem('token_admin', res.data?.token || 'session-token-admin-dinas');

        alert(`Login berhasil! Selamat datang, ${userData.nama || 'Administrator'}`);

        if (typeof onLoginSukses === 'function') {
          onLoginSukses(userData);
        } else if (typeof setHalaman === 'function') {
          setHalaman('admin');
        }
      }
    } catch (err) {
      console.error('Error Admin Auth:', err);
      let detail = 'Gagal terhubung ke server backend (Network Error). Pastikan backend aktif dan endpoint CORS telah dikonfigurasi.';
      
      if (err.response?.data) {
        const errData = err.response.data;
        if (typeof errData.detail === 'string') {
          detail = errData.detail;
        } else if (Array.isArray(errData.detail)) {
          detail = errData.detail.map((d) => d.msg).join(', ');
        } else if (errData.message) {
          detail = errData.message;
        }
      } else if (err.message && err.message !== 'Network Error') {
        detail = err.message;
      }

      alert(`Gagal: ${detail}`);
    } finally {
      setLoading(false);
    }
  };

  // Handler Lupa Password Admin
  const handleKirimOtpAdmin = async (e) => {
    e.preventDefault();
    const targetEmail = forgotEmail.trim().toLowerCase();
    if (!targetEmail) {
      alert('Masukkan email instansi Anda terlebih dahulu.');
      return;
    }

    setForgotLoading(true);
    try {
      const res = await axios.post(`${API_BASE_URL}/api/v1/auth/admin/forgot-password`, {
        email: targetEmail
      }, {
        headers: { 'Content-Type': 'application/json' }
      });
      alert(res.data?.message || `Kode OTP pemulihan berhasil dikirim ke email ${targetEmail}!`);
      setForgotStep(2);
    } catch (err) {
      const detail = err.response?.data?.detail || err.message;
      alert(`Gagal mengirim kode verifikasi: ${detail}`);
    } finally {
      setForgotLoading(false);
    }
  };

  // Handler Reset Password Admin
  const handleResetPasswordAdmin = async (e) => {
    e.preventDefault();
    const targetEmail = forgotEmail.trim().toLowerCase();

    if (!forgotOtp.trim()) {
      alert('Masukkan 6 digit kode OTP yang diterima di email!');
      return;
    }
    if (newPassword.length < 8) {
      alert('Kata sandi baru admin minimal 8 karakter!');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      alert('Konfirmasi kata sandi baru tidak cocok!');
      return;
    }

    if (!/^\d{6}$/.test(forgotOtp.trim())) {
      alert('Kode OTP harus terdiri dari 6 digit angka.');
      return;
    }

    setForgotLoading(true);
    try {
      const res = await axios.post(`${API_BASE_URL}/api/v1/auth/admin/reset-password`, {
        email: targetEmail,
        otp: forgotOtp.trim(),
        new_password: newPassword
      }, {
        headers: { 'Content-Type': 'application/json' }
      });

      alert(res.data?.message || 'Kata sandi akun admin berhasil diperbarui! Silakan masuk.');

      setShowForgotModal(false);
      setForgotStep(1);
      setForgotOtp('');
      setNewPassword('');
      setConfirmNewPassword('');
      setEmail(targetEmail);
    } catch (err) {
      const detail = err.response?.data?.detail || err.message;
      alert(`Gagal: ${detail}`);
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div style={{
      width: '100%',
      minHeight: '100svh',
      boxSizing: 'border-box',
      position: 'relative',
      backgroundImage: `url(${bgLogin})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      fontFamily: 'Inter, system-ui, sans-serif',
      textAlign: 'left'
    }}>
      <div style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(15, 53, 46, 0.65)' }} />
      <div style={{
        position: 'relative',
        zIndex: 1,
        width: '100%',
        maxWidth: '1440px',
        minHeight: '100svh',
        margin: '0 auto',
        padding: isCompact ? '82px 16px 20px' : '24px',
        boxSizing: 'border-box',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 0,
        alignItems: 'center'
      }}>
        <div style={{
          position: 'absolute',
          top: isCompact ? '18px' : '24px',
          left: isCompact ? '16px' : '24px',
          display: 'flex',
          alignItems: 'flex-start',
          flexDirection: 'column',
          color: '#FFFFFF',
          textAlign: 'left'
        }}>
          <div>
            {!isCompact && (
              <button
                type="button"
                onClick={() => setHalaman('login')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', color: '#FFFFFF', cursor: 'pointer', fontSize: '0.9rem', fontWeight: '600', padding: 0 }}
              >
                <ArrowLeft size={17} /> Kembali ke Login Pengguna
              </button>
            )}
          </div>
          {isCompact && (
            <button
              type="button"
              onClick={() => setHalaman('login')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', color: '#FFFFFF', cursor: 'pointer', fontSize: '0.78rem', fontWeight: '600', padding: 0 }}
            >
              <ArrowLeft size={16} /> Kembali
            </button>
          )}
        </div>

        <div className="responsive-auth-panel" style={{ height: isCompact ? 'auto' : 'calc(100svh - 48px - 0.5cm)', minHeight: 0, width: '100%', maxWidth: '500px', margin: '0 auto', display: 'flex', flexDirection: 'column' }}>
          <div style={{ backgroundColor: 'rgba(225,240,170,0.10)', backdropFilter: 'blur(14px) brightness(1.25)', WebkitBackdropFilter: 'blur(14px) brightness(1.25)', border: '1px solid rgba(255,255,255,0.30)', borderRadius: '20px', padding: isCompact ? '24px' : '32px', boxShadow: '0 18px 50px rgba(0,0,0,0.24)', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, boxSizing: 'border-box' }}>
            <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: isRegister ? 'flex-start' : 'center', padding: '2px' }}>
              <div style={{ marginBottom: '24px' }}>
                <h2 style={{ fontSize: '1.65rem', fontWeight: '800', color: '#FFFFFF', margin: '0 0 8px', lineHeight: 1.2 }}>
                  {isRegister ? 'Registrasi Admin Dinas' : 'Login Admin Dinas'}
                </h2>
                <p style={{ fontSize: '0.88rem', color: 'rgba(255,255,255,0.85)', fontWeight: 500, margin: 0, lineHeight: 1.5 }}>
                  {isRegister ? 'Lengkapi data pegawai untuk mendaftarkan akun admin.' : 'Masuk ke panel pengelolaan Dinas KUK Jawa Barat.'}
                </p>
              </div>

              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {isRegister && (
                  <>
                    <Field label="NAMA LENGKAP" icon={User}>
                      <input type="text" required value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Nama lengkap pegawai" style={inputStyle} />
                    </Field>
                    <Field label="NIP" icon={CreditCard}>
                      <input type="text" required maxLength={18} value={nip} onChange={(e) => setNip(e.target.value.replace(/\D/g, ''))} placeholder="18 digit angka" style={inputStyle} />
                    </Field>
                    <Field label="JABATAN / BIDANG" icon={Briefcase}>
                      <input type="text" required value={jabatan} onChange={(e) => setJabatan(e.target.value)} placeholder="Contoh: Staf Bidang Legalitas" style={inputStyle} />
                    </Field>
                  </>
                )}

                <Field label="EMAIL" icon={Mail}>
                  <input
                    type="email"
                    name={isRegister ? 'email' : 'username'}
                    autoComplete={isRegister ? 'email' : 'username'}
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email instansi"
                    style={inputStyle}
                  />
                </Field>

                <Field label="PASSWORD" icon={Lock}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    style={{ ...inputStyle, paddingRight: '42px' }}
                  />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: '13px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#475569', padding: 0, display: 'flex' }}>
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </Field>

                {!isRegister && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '-4px' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'rgba(255,255,255,0.9)', fontSize: '0.82rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => {
                          setRememberMe(e.target.checked);
                          if (!e.target.checked) {
                            localStorage.removeItem('remembered_admin_email');
                          }
                        }}
                        style={{ accentColor: '#164E43', width: '16px', height: '16px', margin: 0 }}
                      />
                      Ingat saya
                    </label>
                    <span
                      onClick={() => {
                        setForgotEmail(email);
                        setForgotStep(1);
                        setShowForgotModal(true);
                      }}
                      style={{ fontSize: '0.82rem', color: '#FDE68A', fontWeight: '700', cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      Lupa password?
                    </span>
                  </div>
                )}

                {isRegister && (
                  <>
                    <Field label="KONFIRMASI PASSWORD" icon={Lock}>
                      <input type={showConfirmPassword ? 'text' : 'password'} required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Ulangi kata sandi" style={{ ...inputStyle, paddingRight: '42px' }} />
                      <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} style={{ position: 'absolute', right: '13px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#475569', padding: 0, display: 'flex' }}>
                        {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </Field>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    backgroundColor: '#164E43',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '999px',
                    minHeight: '48px',
                    padding: '12px 18px',
                    fontSize: '0.95rem',
                    fontWeight: '700',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    marginTop: '4px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    boxShadow: '0 5px 14px rgba(22,78,67,0.2)'
                  }}
                >
                  {loading ? 'Menyimpan...' : isRegister ? 'Daftar' : 'Masuk'}
                  <ArrowRight size={17} />
                </button>
              </form>

              <div style={{ textAlign: 'center', marginTop: '22px', fontSize: '0.84rem', color: 'rgba(255,255,255,0.85)' }}>
                {isRegister ? 'Sudah punya akun admin?' : 'Belum punya akun admin?'}{' '}
                <span onClick={() => setIsRegister(!isRegister)} style={{ color: '#FDE68A', fontWeight: '700', cursor: 'pointer', textDecoration: 'underline' }}>
                  {isRegister ? 'Masuk di sini' : 'Daftar di sini'}
                </span>
              </div>
            </div>
          </div>
          <div style={{ textAlign: 'center', marginTop: '10px', fontSize: '0.78rem', color: '#FFFFFF' }}>
            Panel SI-UMKM Jabar
          </div>
        </div>
      </div>

      {/* MODAL LUPA PASSWORD ADMIN */}
      {showForgotModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100svh',
          backgroundColor: 'rgba(15, 23, 42, 0.6)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 9999,
          padding: '16px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '20px',
            maxWidth: '440px',
            width: '100%',
            padding: '28px 26px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
            position: 'relative'
          }}>
            <button
              type="button"
              onClick={() => setShowForgotModal(false)}
              style={{
                position: 'absolute',
                top: '18px',
                right: '18px',
                background: '#F1F5F9',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#64748B'
              }}
            >
              <X size={16} />
            </button>

            <div style={{ marginBottom: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800', color: '#0F172A' }}>
                {forgotStep === 1 ? 'Pemulihan Kata Sandi' : 'Verifikasi OTP & Reset'}
              </h3>
            </div>
            
            <p style={{ fontSize: '0.82rem', color: '#64748B', margin: '0 0 20px 0', lineHeight: 1.5 }}>
              {forgotStep === 1 
                ? 'Masukkan alamat email instansi yang terdaftar untuk menerima kode verifikasi OTP pemulihan kata sandi.'
                : `Kode OTP 6 digit telah dikirimkan ke email ${forgotEmail}. Silakan periksa kotak masuk atau folder spam Anda.`}
            </p>

            {forgotStep === 1 ? (
              <form onSubmit={handleKirimOtpAdmin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                    ALAMAT EMAIL TERDAFTAR <span style={{ color: '#DC2626' }}>*</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={16} color="#94A3B8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
                    <input
                      type="email"
                      required
                      placeholder="contoh: nama@gmail.com"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      style={{ width: '100%', padding: '10px 12px 10px 38px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.84rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={forgotLoading}
                  style={{
                    backgroundColor: '#164E43',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '11px',
                    fontSize: '0.86rem',
                    fontWeight: '700',
                    cursor: forgotLoading ? 'not-allowed' : 'pointer',
                    marginTop: '6px'
                  }}
                >
                  {forgotLoading ? 'Mengirim Kode OTP...' : 'Kirim Kode Verifikasi'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetPasswordAdmin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                    KODE VERIFIKASI OTP (6 DIGIT) <span style={{ color: '#DC2626' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    placeholder="Contoh: 123456"
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, ''))}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '2px solid #164E43',
                      fontSize: '1.1rem',
                      letterSpacing: '4px',
                      textAlign: 'center',
                      fontWeight: '800',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                    KATA SANDI BARU <span style={{ color: '#DC2626' }}>*</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Lock size={15} color="#94A3B8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      placeholder="Minimal 8 karakter"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      style={{ width: '100%', padding: '10px 34px 10px 36px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.84rem', boxSizing: 'border-box' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', padding: 0 }}
                    >
                      {showNewPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                    KONFIRMASI KATA SANDI BARU <span style={{ color: '#DC2626' }}>*</span>
                  </label>
                  <input
                    type="password"
                    required
                    placeholder="Ulangi kata sandi baru"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.84rem', boxSizing: 'border-box' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setForgotStep(1)}
                    style={{
                      flex: 1,
                      backgroundColor: '#F1F5F9',
                      color: '#475569',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '11px',
                      fontSize: '0.84rem',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    Kirim Ulang
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    style={{
                      flex: 2,
                      backgroundColor: '#164E43',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '11px',
                      fontSize: '0.84rem',
                      fontWeight: '700',
                      cursor: forgotLoading ? 'not-allowed' : 'pointer'
                    }}
                  >
                    {forgotLoading ? 'Memperbarui...' : 'Simpan Kata Sandi'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}