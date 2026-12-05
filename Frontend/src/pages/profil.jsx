import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ArrowLeft, User, Mail, CreditCard, Phone, ShieldCheck, Camera, LoaderCircle, Trash2 } from 'lucide-react';
import Navbar from '../component/navbar';
import Footer from '../component/footer';

export default function Profil({ user, onUserUpdated, setHalaman, onKembali, onPilihNotif }) {
  const [fotoLoading, setFotoLoading] = useState(false);
  const [fotoError, setFotoError] = useState('');
  const [fotoBerhasil, setFotoBerhasil] = useState('');
  const fotoInputRef = useRef(null);
  const [dataUser, setDataUser] = useState(() => {
    if (user && Object.keys(user).length > 0) return user;
    try {
      return JSON.parse(localStorage.getItem('user_umkm') || '{}');
    } catch {
      return {};
    }
  });

  const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://si-umkm-jabar.vercel.app';

  // Ambil data profil terbaru langsung dari backend jika ada ID user
  useEffect(() => {
    const userId = dataUser?.id;
    if (!userId) return;

    axios.get(`${API_BASE_URL}/api/v1/users/${userId}`)
      .then((res) => {
        const userFresh = res.data?.data || res.data;
        if (userFresh) {
          const storedUser = (() => {
            try {
              return JSON.parse(localStorage.getItem('user_umkm') || '{}');
            } catch {
              return {};
            }
          })();
          const userUpdated = { ...storedUser, ...userFresh };
          setDataUser(userUpdated);
          if (typeof onUserUpdated === 'function') onUserUpdated(userUpdated);
          localStorage.setItem('user_umkm', JSON.stringify(userUpdated));
        }
      })
      .catch((error) => {
        console.error('Gagal memuat data profil terbaru:', error);
      });
  }, [dataUser?.id, API_BASE_URL, onUserUpdated]);

  const handlePilihFoto = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFotoError('');
    setFotoBerhasil('');
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setFotoError('Pilih foto berformat JPG atau PNG.');
      event.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFotoError('Ukuran foto maksimal 5 MB.');
      event.target.value = '';
      return;
    }
    if (!dataUser?.id) {
      setFotoError('Tidak dapat menemukan akun pengguna. Silakan masuk kembali.');
      event.target.value = '';
      return;
    }

    setFotoLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await axios.post(
        `${API_BASE_URL}/api/v1/users/${dataUser.id}/profile-photo`,
        formData
      );
      const photoUrl = response.data?.data?.foto_profil;
      if (!photoUrl) {
        throw new Error('Server tidak mengembalikan URL foto profil.');
      }

      const userUpdated = { ...dataUser, foto_profil: photoUrl };
      setDataUser(userUpdated);
      if (typeof onUserUpdated === 'function') onUserUpdated(userUpdated);
      localStorage.setItem('user_umkm', JSON.stringify(userUpdated));
      setFotoBerhasil('Foto profil berhasil diperbarui.');
    } catch (error) {
      setFotoError(error.response?.data?.detail || error.message || 'Gagal mengunggah foto profil.');
    } finally {
      setFotoLoading(false);
      event.target.value = '';
    }
  };

  const handleHapusFoto = async () => {
    if (!dataUser?.id) {
      setFotoError('Tidak dapat menemukan akun pengguna. Silakan masuk kembali.');
      setFotoBerhasil('');
      return;
    }

    setFotoError('');
    setFotoBerhasil('');
    setFotoLoading(true);
    try {
      await axios.delete(`${API_BASE_URL}/api/v1/users/${dataUser.id}/profile-photo`);
      const userUpdated = { ...dataUser, foto_profil: null };
      setDataUser(userUpdated);
      if (typeof onUserUpdated === 'function') onUserUpdated(userUpdated);
      localStorage.setItem('user_umkm', JSON.stringify(userUpdated));
      setFotoBerhasil('Foto profil berhasil dihapus.');
    } catch (error) {
      setFotoError(error.response?.data?.detail || error.message || 'Gagal menghapus foto profil.');
    } finally {
      setFotoLoading(false);
    }
  };

  // Ekstraksi nilai nomor WhatsApp dari semua kemungkinan nama variabel
  const nomorWaTampil = 
    dataUser?.nomor_whatsapp || 
    dataUser?.nomor_wa || 
    dataUser?.no_wa || 
    dataUser?.whatsapp || 
    dataUser?.phone || 
    '-';

  // Ekstraksi NIK
  const nikTampil = dataUser?.nik || '-';

  return (
    <div style={{ backgroundColor: '#F8FAFC', minHeight: '100svh', display: 'flex', flexDirection: 'column', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <Navbar setHalaman={setHalaman} user={dataUser} mode="solid-sticky" onPilihNotif={onPilihNotif} />

      <main style={{ flex: 1, maxWidth: '780px', width: '100%', margin: '0 auto', padding: '36px 20px 60px', boxSizing: 'border-box', textAlign: 'left' }}>
        
        {/* Tombol Kembali */}
        <button
          type="button"
          onClick={() => (typeof onKembali === 'function' ? onKembali() : setHalaman('dashboard'))}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: 'none',
            border: 'none',
            color: '#255456',
            fontWeight: '700',
            fontSize: '0.88rem',
            cursor: 'pointer',
            marginBottom: '20px',
            padding: 0
          }}
        >
          <ArrowLeft size={18} /> Kembali ke Beranda
        </button>

        {/* Card Profil Utama */}
        <div style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '16px',
          border: '1px solid #E2E8F0',
          boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)',
          padding: '32px'
        }}>
          {/* Header Profil */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '18px', borderBottom: '1px solid #F1F5F9', paddingBottom: '24px', marginBottom: '24px' }}>
            <div style={{ position: 'relative', width: '72px', height: '72px', flexShrink: 0 }}>
              <div style={{
                width: '100%',
                height: '100%',
                borderRadius: '50%',
                backgroundColor: '#0b2b36',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.4rem',
                fontWeight: '800',
                overflow: 'hidden'
              }}>
                {dataUser?.foto_profil ? (
                  <img
                    src={dataUser.foto_profil}
                    alt="Foto profil"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  (dataUser?.nama || dataUser?.nama_lengkap || 'U').charAt(0).toUpperCase()
                )}
              </div>
              <button
                type="button"
                onClick={() => fotoInputRef.current?.click()}
                disabled={fotoLoading}
                aria-label="Ganti foto profil"
                title="Ganti foto profil"
                style={{
                  position: 'absolute',
                  right: '-2px',
                  bottom: '-2px',
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  border: '2px solid #FFFFFF',
                  backgroundColor: '#0F766E',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: fotoLoading ? 'wait' : 'pointer'
                }}
              >
                {fotoLoading ? <LoaderCircle size={15} className="animate-spin" /> : <Camera size={15} />}
              </button>
              <input
                ref={fotoInputRef}
                type="file"
                accept="image/jpeg,image/png"
                onChange={handlePilihFoto}
                disabled={fotoLoading}
                style={{ display: 'none' }}
              />
            </div>
            <div>
              <h1 style={{ margin: '0 0 6px', fontSize: '1.35rem', fontWeight: '800', color: '#0F172A' }}>
                {dataUser?.nama || dataUser?.nama_lengkap || 'Pengguna UMKM'}
              </h1>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#DCFCE7', color: '#166534', padding: '4px 10px', borderRadius: '999px', fontSize: '0.74rem', fontWeight: '700' }}>
                <ShieldCheck size={14} /> Terverifikasi ({dataUser?.role || 'umum'})
              </div>
              <div style={{ marginTop: '6px', fontSize: '0.72rem', color: '#64748B' }}>
                Foto JPG/PNG, maksimal 5 MB
              </div>
              {dataUser?.foto_profil && (
                <button
                  type="button"
                  onClick={handleHapusFoto}
                  disabled={fotoLoading}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    marginTop: '8px',
                    padding: 0,
                    border: 'none',
                    background: 'none',
                    color: '#B91C1C',
                    fontSize: '0.76rem',
                    fontWeight: '700',
                    cursor: fotoLoading ? 'wait' : 'pointer'
                  }}
                >
                  <Trash2 size={14} /> Hapus foto
                </button>
              )}
            </div>
          </div>
          {(fotoError || fotoBerhasil) && (
            <div
              role={fotoError ? 'alert' : 'status'}
              style={{
                marginBottom: '20px',
                color: fotoError ? '#B91C1C' : '#166534',
                fontSize: '0.84rem',
                fontWeight: '600'
              }}
            >
              {fotoError || fotoBerhasil}
            </div>
          )}

          {/* Rincian Identitas Akun */}
          <h3 style={{ fontSize: '0.92rem', fontWeight: '800', color: '#334155', marginBottom: '16px' }}>
            Informasi Akun Terdaftar
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
            <div style={{ backgroundColor: '#F8FAFC', padding: '14px 16px', borderRadius: '10px', border: '1px solid #F1F5F9' }}>
              <div style={{ fontSize: '0.74rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <User size={14} /> Nama Lengkap
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: '700', color: '#0F172A' }}>
                {dataUser?.nama || dataUser?.nama_lengkap || '-'}
              </div>
            </div>

            <div style={{ backgroundColor: '#F8FAFC', padding: '14px 16px', borderRadius: '10px', border: '1px solid #F1F5F9' }}>
              <div style={{ fontSize: '0.74rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <Mail size={14} /> Alamat Email
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: '700', color: '#0F172A' }}>
                {dataUser?.email || '-'}
              </div>
            </div>

            <div style={{ backgroundColor: '#F8FAFC', padding: '14px 16px', borderRadius: '10px', border: '1px solid #F1F5F9' }}>
              <div style={{ fontSize: '0.74rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <CreditCard size={14} /> Nomor Induk Kependudukan (NIK)
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: '700', color: '#0F172A' }}>
                {nikTampil}
              </div>
            </div>

            <div style={{ backgroundColor: '#F8FAFC', padding: '14px 16px', borderRadius: '10px', border: '1px solid #F1F5F9' }}>
              <div style={{ fontSize: '0.74rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <Phone size={14} /> Nomor WhatsApp
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: '700', color: '#0F172A' }}>
                {nomorWaTampil}
              </div>
            </div>
          </div>
        </div>

      </main>

      <Footer setHalaman={setHalaman} />
    </div>
  );
}