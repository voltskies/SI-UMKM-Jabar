import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import { 
  Menu, User, Bell, ChevronDown, LogOut, LogIn, 
  UserCheck, X, Shield, CheckCircle2, Clock, AlertCircle, FileText,
  Trash2
} from 'lucide-react';
import NotifikasiToast from './notifikasiToast';

const POLL_INTERVAL_MS = 10000;

function ProfileAvatar({ user, size = 24, iconSize = 14 }) {
  const initials = (user?.nama || user?.nama_lengkap || user?.email || 'U').charAt(0).toUpperCase();

  return (
    <div style={{
      width: size,
      height: size,
      flexShrink: 0,
      borderRadius: '50%',
      backgroundColor: user ? '#0b2b36' : '#E2E8F0',
      color: user ? '#FFFFFF' : '#64748B',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      fontSize: Math.max(10, Math.round(size * 0.48)),
      fontWeight: '700'
    }}>
      {user?.foto_profil ? (
        <img
          src={user.foto_profil}
          alt=""
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : user ? (
        initials
      ) : (
        <User size={iconSize} />
      )}
    </div>
  );
}

export default function Navbar({ halamanAktif, setHalaman, user, onLogout, mode, onPilihNotif }) {
  const [isScrolled, setIsScrolled] = useState(() => window.scrollY >= 20);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dropdownLayanan, setDropdownLayanan] = useState(false);
  const [dropdownUser, setDropdownUser] = useState(false);
  const [sidebarNotifOpen, setSidebarNotifOpen] = useState(false);
  const [daftarNotif, setDaftarNotif] = useState([]);
  const [loadingNotif, setLoadingNotif] = useState(false);
  const [errorNotif, setErrorNotif] = useState('');
  const [toast, setToast] = useState({ show: false, message: '' });
  const [versiDibaca, setVersiDibaca] = useState(0);
  const [filterNotif, setFilterNotif] = useState('Semua'); // 'Semua' | 'pelatihan' | 'bantuan' | 'sertifikasi'

  const layananRef = useRef(null);
  const userMenuRef = useRef(null);
  const keyTerlihat = useRef(new Set());
  const sudahMuatPertama = useRef(false);
  const sedangFetch = useRef(false);

  const API_BASE_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname || '127.0.0.1'}:8000`;
  const storageKey = user ? `notif_dibaca_${user.role}_${user.id}` : null;
  const storageDeletedKey = user ? `notif_deleted_${user.role}_${user.id}` : null;
  const isDashboardMode = mode === 'dashboard';
  const isSolidSticky = mode === 'solid-sticky' || isDashboardMode;

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!mobile) setMobileMenuOpen(false);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isSolidSticky) return undefined;
    const handleScroll = () => setIsScrolled(window.scrollY >= 20);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isSolidSticky]);

  // Membaca status notifikasi yang sudah dibaca
  const bacaKeysTersimpan = useCallback(() => {
    if (!storageKey) return new Set();
    try {
      return new Set(JSON.parse(localStorage.getItem(storageKey) || '[]'));
    } catch {
      return new Set();
    }
  }, [storageKey]);

  // Membaca daftar notifikasi yang dihapus user
  const bacaDeletedKeys = useCallback(() => {
    if (!storageDeletedKey) return new Set();
    try {
      return new Set(JSON.parse(localStorage.getItem(storageDeletedKey) || '[]'));
    } catch {
      return new Set();
    }
  }, [storageDeletedKey]);

  const dibacaKeys = useMemo(() => bacaKeysTersimpan(), [bacaKeysTersimpan, versiDibaca]);
  const deletedKeys = useMemo(() => bacaDeletedKeys(), [bacaDeletedKeys, versiDibaca]);

  // Filter notifikasi aktif (tidak termasuk yang dihapus)
  const notifAktif = useMemo(() => {
    return daftarNotif.filter((n) => !deletedKeys.has(n.key));
  }, [daftarNotif, deletedKeys]);

  const daftarNotifTampil = useMemo(() => {
    return notifAktif.map((n) => ({
      ...n,
      dibaca: !n.perluPerhatian || dibacaKeys.has(n.key)
    }));
  }, [notifAktif, dibacaKeys]);

  const jumlahBelumDibaca = daftarNotifTampil.filter((n) => !n.dibaca).length;

  // Filter berdasarkan kategori yang dipilih
  const notifTerfilter = useMemo(() => {
    if (filterNotif === 'Semua') return daftarNotifTampil;
    return daftarNotifTampil.filter((n) => n.tipe?.toLowerCase() === filterNotif.toLowerCase());
  }, [daftarNotifTampil, filterNotif]);

  useEffect(() => {
    sudahMuatPertama.current = false;
    keyTerlihat.current = new Set();
  }, [storageKey]);

  const tandaiDibaca = useCallback((keys) => {
    if (!storageKey) return;
    const next = bacaKeysTersimpan();
    keys.forEach((k) => next.add(k));
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch { /* ignore */ }
    setVersiDibaca((v) => v + 1);
  }, [storageKey, bacaKeysTersimpan]);

  // Menghapus 1 notifikasi
  const handleHapusNotif = (e, notifKey) => {
    e.stopPropagation();
    if (!storageDeletedKey) return;
    const current = bacaDeletedKeys();
    current.add(notifKey);
    try {
      localStorage.setItem(storageDeletedKey, JSON.stringify([...current]));
    } catch { /* ignore */ }
    setVersiDibaca((v) => v + 1);
  };

  // Menghapus semua notifikasi pada kategori yang aktif
  const handleHapusSemua = () => {
    if (!storageDeletedKey || notifTerfilter.length === 0) return;
    const current = bacaDeletedKeys();
    notifTerfilter.forEach((n) => current.add(n.key));
    try {
      localStorage.setItem(storageDeletedKey, JSON.stringify([...current]));
    } catch { /* ignore */ }
    setVersiDibaca((v) => v + 1);
  };

  const tutupToast = useCallback(() => setToast({ show: false, message: '' }), []);

  const fetchNotifikasiReal = useCallback(async (silent = false) => {
    if (!user) {
      setDaftarNotif([]);
      setErrorNotif('');
      return;
    }
    if (sedangFetch.current) return;
    sedangFetch.current = true;

    try {
      if (!silent) setLoadingNotif(true);
      const items = [];

      const ambil = async (path) => {
        const response = await axios.get(`${API_BASE_URL}${path}`);
        if (!Array.isArray(response.data?.data)) {
          throw new Error(`Respons notifikasi tidak valid dari ${path}.`);
        }
        return response.data.data;
      };
      const requests = [
        { label: 'bantuan', promise: ambil('/api/v1/admin/pengajuan') },
        { label: 'sertifikasi', promise: ambil('/api/v1/admin/sertifikasi') }
      ];
      if (user.role !== 'admin' && user.id) {
        requests.push({
          label: 'pelatihan',
          promise: ambil(`/api/v1/layanan/pendaftaran-pelatihan/user/${user.id}`)
        });
      }

      const results = await Promise.allSettled(requests.map((request) => request.promise));
      const failedRequests = results
        .map((result, index) => ({ result, request: requests[index] }))
        .filter(({ result }) => result.status === 'rejected');
      failedRequests.forEach(({ result, request }) => {
        console.error(`Gagal mengambil notifikasi ${request.label}:`, result.reason);
      });
      setErrorNotif(failedRequests.length
        ? 'Sebagian status pengajuan belum berhasil dimuat. Coba muat ulang beberapa saat lagi.'
        : '');
      if (failedRequests.length === requests.length) return;

      const dataByLabel = {};
      results.forEach((result, index) => {
        dataByLabel[requests[index].label] = result.status === 'fulfilled' ? result.value : [];
      });
      const listBantuan = dataByLabel.bantuan || [];
      const listSertifikasi = dataByLabel.sertifikasi || [];
      const listPelatihan = dataByLabel.pelatihan || [];

      if (user.role === 'admin') {
        listBantuan
          .filter((b) => b.status === 'Menunggu Verifikasi')
          .forEach((b) => {
            items.push({
              id: `adm-bantuan-${b.id}`,
              key: `adm-bantuan-${b.id}|${b.status}`,
              tipe: 'bantuan',
              judul: 'Permohonan Bantuan Masuk',
              pesan: `${b.nama_usaha} mengajukan bantuan modal sebesar Rp ${Number(String(b.jumlah_dana).replace(/\D/g, '') || 0).toLocaleString('id-ID')}.`,
              waktu: b.created_at ? new Date(b.created_at).toLocaleDateString('id-ID') : 'Baru saja',
              status: b.status,
              targetHalaman: 'admin',
              perluPerhatian: true
            });
          });

        listSertifikasi
          .filter((s) => s.status === 'Menunggu Verifikasi')
          .forEach((s) => {
            items.push({
              id: `adm-sertif-${s.id}`,
              key: `adm-sertif-${s.id}|${s.status}`,
              tipe: 'sertifikasi',
              judul: 'Pengajuan Sertifikasi Baru',
              pesan: `${s.nama_usaha} mendaftarkan produk "${s.nama_produk}" (${s.jenis_sertifikasi}).`,
              waktu: s.created_at ? new Date(s.created_at).toLocaleDateString('id-ID') : 'Baru saja',
              status: s.status,
              targetHalaman: 'admin',
              perluPerhatian: true
            });
          });
      } else {
        listBantuan
          .filter((b) => b.user_id === user.id)
          .forEach((b) => {
            let pesan = `Status saat ini: ${b.status}.`;
            if (b.catatan_admin) pesan += ` Catatan Admin: "${b.catatan_admin}"`;

            items.push({
              id: `user-bantuan-${b.id}`,
              key: `user-bantuan-${b.id}|${b.status}|${b.catatan_admin || ''}`,
              recordId: b.id,
              recordType: 'bantuan',
              tipe: 'bantuan',
              judul: `Permohonan Bantuan (${b.nomor_pengajuan})`,
              pesan,
              waktu: b.created_at ? new Date(b.created_at).toLocaleDateString('id-ID') : 'Terkini',
              status: b.status,
              targetHalaman: 'bantuan',
              perluPerhatian: b.status !== 'Menunggu Verifikasi'
            });
          });

        listSertifikasi
          .filter((s) => s.user_id === user.id)
          .forEach((s) => {
            let pesan = `Pengajuan produk ${s.nama_produk} berstatus: ${s.status}.`;
            if (s.catatan_admin) pesan += ` Pesan: "${s.catatan_admin}"`;

            items.push({
              id: `user-sertif-${s.id}`,
              key: `user-sertif-${s.id}|${s.status}|${s.catatan_admin || ''}`,
              recordId: s.id,
              recordType: 'sertifikasi',
              tipe: 'sertifikasi',
              judul: `Legalitas & Sertifikasi (${s.nomor_registrasi})`,
              pesan,
              waktu: s.created_at ? new Date(s.created_at).toLocaleDateString('id-ID') : 'Terkini',
              status: s.status,
              targetHalaman: 'sertifikasi',
              perluPerhatian: s.status !== 'Menunggu Verifikasi'
            });
          });

        listPelatihan.forEach((p) => {
          items.push({
            id: `user-pelatihan-${p.id}`,
            key: `user-pelatihan-${p.id}|${p.status}`,
            recordId: p.id,
            recordType: 'pelatihan',
            tipe: 'pelatihan',
            judul: `Pelatihan: ${p.judul_pelatihan}`,
            pesan: `Pendaftaran terkirim. Penyelenggara: ${p.penyelenggara || 'Dinas KUK Jabar'}. Status: ${p.status}.`,
            waktu: p.tanggal_daftar ? new Date(p.tanggal_daftar).toLocaleDateString('id-ID') : 'Terkini',
            status: p.status || 'Terdaftar',
            targetHalaman: 'pelatihan',
            perluPerhatian: true
          });
        });
      }

      const baru = items.filter((n) => n.perluPerhatian && !keyTerlihat.current.has(n.key));
      items.forEach((n) => keyTerlihat.current.add(n.key));
      if (sudahMuatPertama.current && baru.length > 0) {
        setToast({
          show: true,
          message: baru.length === 1
            ? `${baru[0].judul}: ${baru[0].status}`
            : `${baru.length} notifikasi baru`
        });
      }
      sudahMuatPertama.current = true;
      setDaftarNotif(items);
    } catch (err) {
      console.error('Gagal mengambil data notifikasi:', err);
      setErrorNotif('Notifikasi gagal diperbarui dari server. Coba muat ulang beberapa saat lagi.');
    } finally {
      sedangFetch.current = false;
      setLoadingNotif(false);
    }
  }, [user, API_BASE_URL]);

  useEffect(() => {
    fetchNotifikasiReal();
  }, [fetchNotifikasiReal]);

  useEffect(() => {
    if (!user) return;
    const cek = () => {
      if (!document.hidden) fetchNotifikasiReal(true);
    };
    const timer = setInterval(cek, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', cek);
    window.addEventListener('update_notifikasi', cek);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', cek);
      window.removeEventListener('update_notifikasi', cek);
    };
  }, [user, fetchNotifikasiReal]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setDropdownUser(false);
      }
      if (layananRef.current && !layananRef.current.contains(event.target)) {
        setDropdownLayanan(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const tandaiSemuaDibaca = () => {
    tandaiDibaca(notifTerfilter.filter((n) => n.perluPerhatian).map((n) => n.key));
  };

  const klikNotifikasi = (notif) => {
    tandaiDibaca([notif.key]);
    setSidebarNotifOpen(false);
    if (typeof onPilihNotif === 'function') {
      onPilihNotif(notif);
    } else if (notif.targetHalaman && typeof setHalaman === 'function') {
      setHalaman(notif.targetHalaman);
    }
  };

  const getStatusIcon = (status) => {
    if (status === 'Disetujui' || status === 'Selesai' || status === 'Terdaftar') return <CheckCircle2 size={16} color="#0b2b36" />;
    if (status === 'Ditolak' || status === 'Perlu Perbaikan') return <AlertCircle size={16} color="#DC2626" />;
    return <Clock size={16} color="#D97706" />;
  };

  return (
    <>
      <NotifikasiToast show={toast.show} message={toast.message} onClose={tutupToast} />

      <nav style={{
        backgroundColor: '#0b2b36',
        color: '#FFFFFF',
        padding: isSolidSticky
          ? (isMobile ? '12px 16px' : '12px max(16px, calc((100vw - 1200px) / 2))')
          : (isMobile ? '12px 20px' : '12px 32px'),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        left: 0,
        right: 0,
        width: '100%',
        boxSizing: 'border-box',
        borderBottomLeftRadius: '24px',
        borderBottomRightRadius: '24px',
        borderTopLeftRadius: '0px',
        borderTopRightRadius: '0px',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.18)',
        fontFamily: 'Inter, system-ui, sans-serif',
        zIndex: 1000
      }}>
        <div 
          onClick={() => setHalaman('dashboard')}
          style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', whiteSpace: 'nowrap' }}
        >
          <span style={{ fontSize: isMobile ? '1.1rem' : '1.25rem', fontWeight: '800', letterSpacing: '0.5px' }}>
            SI-UMKM JABAR
          </span>
        </div>

        {/* Menu Desktop */}
        {!isMobile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '28px', fontSize: '0.9rem', fontWeight: '500' }}>
            <span
              className="nav-category"
              onClick={() => setHalaman('dashboard')}
              style={{
                cursor: 'pointer',
                opacity: halamanAktif === 'dashboard' ? 1 : 0.85,
                fontWeight: halamanAktif === 'dashboard' ? '700' : '500'
              }}
            >
              Beranda
            </span>

            <span
              className="nav-category"
              onClick={() => setHalaman('pelatihan')}
              style={{
                cursor: 'pointer',
                opacity: halamanAktif === 'pelatihan' ? 1 : 0.85,
                fontWeight: halamanAktif === 'pelatihan' ? '700' : '500'
              }}
            >
              Pelatihan
            </span>

            <div style={{ position: 'relative' }} ref={layananRef}>
              <div
                className="nav-category"
                onClick={() => setDropdownLayanan(!dropdownLayanan)}
                style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', opacity: 0.85 }}
              >
                Layanan <ChevronDown size={14} />
              </div>

              {dropdownLayanan && (
                <div style={{
                  position: 'absolute',
                  top: '32px',
                  left: 0,
                  backgroundColor: '#FFFFFF',
                  color: '#0F172A',
                  borderRadius: '10px',
                  boxShadow: '0 10px 20px rgba(0,0,0,0.1)',
                  border: '1px solid #E2E8F0',
                  padding: '8px 0',
                  minWidth: '180px',
                  zIndex: 100
                }}>
                  <div 
                    onClick={() => { setHalaman('bantuan'); setDropdownLayanan(false); }}
                    style={{ padding: '8px 16px', cursor: 'pointer', fontSize: '0.85rem' }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#F1F5F9'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                  >
                    Bantuan UMKM
                  </div>
                  <div 
                    onClick={() => { setHalaman('sertifikasi'); setDropdownLayanan(false); }}
                    style={{ padding: '8px 16px', cursor: 'pointer', fontSize: '0.85rem' }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#F1F5F9'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                  >
                    Sertifikasi Produk
                  </div>
                </div>
              )}
            </div>

            <a
              href="https://www.facebook.com/waroenkUMKM"
              target="_blank"
              rel="noopener noreferrer"
              className="nav-category"
              style={{ cursor: 'pointer', opacity: 0.85, textDecoration: 'none', color: 'inherit' }}
            >
              Gabung Komunitas
            </a>
          </div>
        )}
        
        {/* Lonceng & Profil */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '8px' : '16px' }} ref={userMenuRef}>
          <button
            type="button"
            className="notification-bell"
            onClick={() => {
              setSidebarNotifOpen(true);
              fetchNotifikasiReal();
            }}
            title="Lihat Notifikasi Terkini"
            style={{
              background: 'none',
              border: 'none',
              color: '#FFFFFF',
              cursor: 'pointer',
              display: 'flex',
              position: 'relative',
              padding: '6px'
            }}
          >
            <span
              className="bell-icon"
              style={{
                display: 'inline-flex',
                transformOrigin: '50% 0'
              }}
            >
              <Bell size={isMobile ? 18 : 20} />
            </span>
            {jumlahBelumDibaca > 0 && (
              <span style={{
                position: 'absolute',
                top: '0px',
                right: '0px',
                backgroundColor: '#DC2626',
                color: '#FFF',
                borderRadius: '999px',
                fontSize: '0.62rem',
                fontWeight: '800',
                minWidth: '16px',
                height: '16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 3px'
              }}>
                {jumlahBelumDibaca}
              </span>
            )}
          </button>

          {/* Tombol Profil */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="navbar-menu-button"
              aria-controls={isMobile ? 'mobile-navigation' : undefined}
              aria-label={isMobile ? (mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi') : 'Buka menu profil'}
              aria-expanded={isMobile ? mobileMenuOpen : dropdownUser}
              onClick={() => {
                if (isMobile) {
                  setMobileMenuOpen(!mobileMenuOpen);
                } else {
                  setDropdownUser(!dropdownUser);
                }
              }}
              style={{
                backgroundColor: '#FFFFFF',
                color: '#0b2b36',
                border: 'none',
                borderRadius: '999px',
                padding: '5px 10px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                boxShadow: '0 2px 5px rgba(0,0,0,0.15)',
                minWidth: isMobile ? '44px' : undefined,
                minHeight: isMobile ? '44px' : undefined,
                justifyContent: 'center'
              }}
            >
              {isMobile && mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
              <ProfileAvatar user={user} />
            </button>

            {/* Dropdown Desktop */}
            {!isMobile && dropdownUser && (
              <div style={{
                position: 'absolute',
                top: '46px',
                right: 0,
                backgroundColor: '#FFFFFF',
                borderRadius: '12px',
                boxShadow: '0 12px 24px -4px rgba(0,0,0,0.12)',
                border: '1px solid #E2E8F0',
                minWidth: '240px',
                color: '#0F172A',
                padding: '12px',
                zIndex: 100
              }}>
                {user ? (
                  <>
                    <div 
                      onClick={() => {
                        setDropdownUser(false);
                        if (typeof setHalaman === 'function') {
                          setHalaman('profil');
                        }
                      }}
                      style={{ 
                        borderBottom: '1px solid #F1F5F9', 
                        padding: '6px 8px 10px 8px', 
                        marginBottom: '8px',
                        cursor: 'pointer',
                        borderRadius: '8px',
                        transition: 'background-color 0.15s ease'
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F8FAFC')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                      title="Klik untuk melihat detail profil saya"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.72rem', color: '#0b2b36', fontWeight: '700' }}>
                        <UserCheck size={14} /> Terverifikasi ({user.role})
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '8px' }}>
                        <ProfileAvatar user={user} size={38} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: '700', fontSize: '0.92rem', color: '#0F172A' }}>
                            {user.nama || user.nama_lengkap}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: '#64748B' }}>{user.email}</div>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDropdownUser(false);
                        localStorage.removeItem('user_umkm');
                        localStorage.removeItem('token');
                        sessionStorage.clear();
                        if (onLogout) onLogout();
                        else window.location.reload();
                      }}
                      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', background: 'none', border: 'none', color: '#DC2626', padding: '8px 10px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '600' }}
                    >
                      <LogOut size={15} /> Keluar Akun
                    </button>
                  </>
                ) : (
                  <>
                    <div style={{ padding: '6px 8px 12px', borderBottom: '1px solid #F1F5F9' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: '600', color: '#0F172A' }}>Selamat Datang!</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748B' }}>Masuk untuk layanan terpadu UMKM.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setDropdownUser(false); setHalaman('login'); }}
                      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: '#0b2b36', color: '#FFFFFF', border: 'none', borderRadius: '8px', padding: '9px 12px', fontSize: '0.85rem', fontWeight: '700', cursor: 'pointer', marginTop: '10px' }}
                    >
                      <LogIn size={15} /> Masuk / Daftar
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </nav>

      {/* Menu Mobile */}
      {isMobile && mobileMenuOpen && (
        <div id="mobile-navigation" className="mobile-nav-panel" style={{
          position: 'fixed',
          top: '56px',
          left: 0,
          right: 0,
          backgroundColor: '#0b2b36',
          borderTop: '1px solid rgba(255,255,255,0.15)',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          zIndex: 999,
          boxShadow: '0 12px 24px rgba(0,0,0,0.2)'
        }}>
          <div
            className="nav-category"
            onClick={() => { setHalaman('dashboard'); setMobileMenuOpen(false); }}
            style={{ color: '#FFFFFF', padding: '8px 0', fontWeight: '600', fontSize: '0.92rem', cursor: 'pointer' }}
          >
            Beranda
          </div>
          <div
            className="nav-category"
            onClick={() => { setHalaman('pelatihan'); setMobileMenuOpen(false); }}
            style={{ color: '#FFFFFF', padding: '8px 0', fontWeight: '600', fontSize: '0.92rem', cursor: 'pointer' }}
          >
            Pelatihan
          </div>
          <div
            className="nav-category"
            onClick={() => { setHalaman('bantuan'); setMobileMenuOpen(false); }}
            style={{ color: '#FFFFFF', padding: '8px 0', fontWeight: '600', fontSize: '0.92rem', cursor: 'pointer' }}
          >
            Layanan Bantuan UMKM
          </div>
          <div
            className="nav-category"
            onClick={() => { setHalaman('sertifikasi'); setMobileMenuOpen(false); }}
            style={{ color: '#FFFFFF', padding: '8px 0', fontWeight: '600', fontSize: '0.92rem', cursor: 'pointer' }}
          >
            Layanan Sertifikasi Produk
          </div>
          <a
            href="https://www.facebook.com/waroenkUMKM"
            target="_blank"
            rel="noopener noreferrer"
            className="nav-category"
            style={{ color: '#FFFFFF', padding: '8px 0', fontWeight: '600', fontSize: '0.92rem', textDecoration: 'none' }}
          >
            Gabung Komunitas
          </a>

          <div style={{ borderTop: '1px solid rgba(255,255,255,0.15)', paddingTop: '12px', marginTop: '4px' }}>
            {user ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                {/* Bagian Nama Pengguna Mobile: Sekarang bisa diklik menuju Profil */}
                <div
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (typeof setHalaman === 'function') {
                      setHalaman('profil');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                    color: '#FFFFFF',
                    fontSize: '0.88rem',
                    fontWeight: '700',
                    padding: '4px 6px',
                    borderRadius: '6px',
                    transition: 'background-color 0.15s ease'
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.1)')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  title="Lihat detail profil saya"
                >
                  <ProfileAvatar user={user} size={28} iconSize={15} />
                  <span>{user.nama || user.nama_lengkap || user.email}</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    localStorage.removeItem('user_umkm');
                    localStorage.removeItem('token');
                    sessionStorage.clear();
                    if (onLogout) onLogout();
                    else window.location.reload();
                  }}
                  style={{ background: 'none', border: 'none', color: '#FCA5A5', fontWeight: '700', fontSize: '0.84rem', cursor: 'pointer', padding: '6px 8px' }}
                >
                  Keluar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); setHalaman('login'); }}
                style={{ width: '100%', padding: '10px', backgroundColor: '#D97706', color: '#FFF', border: 'none', borderRadius: '8px', fontWeight: '700', cursor: 'pointer' }}
              >
                Masuk / Daftar Akun
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sidebar Drawer Notifikasi dengan Filter & Fitur Hapus */}
      {sidebarNotifOpen && (
        <>
          <div
            onClick={() => setSidebarNotifOpen(false)}
            style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.4)', zIndex: 1100 }}
          />
          <div style={{
            position: 'fixed',
            top: 0,
            right: 0,
            height: '100svh',
            width: isMobile ? '88vw' : '380px',
            maxWidth: '400px',
            backgroundColor: '#FFFFFF',
            boxShadow: '-8px 0 24px rgba(0,0,0,0.15)',
            zIndex: 1101,
            display: 'flex',
            flexDirection: 'column',
            fontFamily: 'Inter, system-ui, sans-serif'
          }}>
            {/* Header Drawer */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800', color: '#0F172A' }}>Pemberitahuan</h3>
                  <span style={{ fontSize: '0.74rem', color: '#64748B' }}>
                    {user ? (user.role === 'admin' ? 'Antrean Verifikasi Dinas' : 'Status Pengajuan Berkas') : 'Notifikasi Pengguna'}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  {jumlahBelumDibaca > 0 && (
                    <button
                      type="button"
                      onClick={tandaiSemuaDibaca}
                      style={{ background: 'none', border: 'none', color: '#0b2b36', fontSize: '0.75rem', fontWeight: '700', cursor: 'pointer', padding: 0 }}
                    >
                      Tandai dibaca
                    </button>
                  )}
                  {notifTerfilter.length > 0 && (
                    <button
                      type="button"
                      onClick={handleHapusSemua}
                      title="Bersihkan notifikasi pada filter ini"
                      style={{ background: 'none', border: 'none', color: '#EF4444', fontSize: '0.75rem', fontWeight: '700', cursor: 'pointer', padding: 0 }}
                    >
                      Hapus semua
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSidebarNotifOpen(false)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B', display: 'flex', padding: 0 }}
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* Tabs Filter Notifikasi */}
              <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px' }}>
                {['Semua', 'Pelatihan', 'Bantuan', 'Sertifikasi'].map((kat) => (
                  <button
                    key={kat}
                    type="button"
                    onClick={() => setFilterNotif(kat)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '999px',
                      border: '1px solid',
                      borderColor: filterNotif === kat ? '#0b2b36' : '#E2E8F0',
                      backgroundColor: filterNotif === kat ? '#0b2b36' : '#F8FAFC',
                      color: filterNotif === kat ? '#FFFFFF' : '#475569',
                      fontSize: '0.74rem',
                      fontWeight: filterNotif === kat ? '700' : '500',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {kat}
                  </button>
                ))}
              </div>
            </div>

            {/* List Notifikasi */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
              {!user ? (
                <div style={{ textAlign: 'center', padding: '50px 20px', color: '#64748B' }}>
                  <FileText size={36} color="#CBD5E1" style={{ margin: '0 auto 12px' }} />
                  <p style={{ margin: 0, fontSize: '0.86rem', fontWeight: '600' }}>Silakan masuk ke akun Anda</p>
                </div>
              ) : (
                <>
                  {errorNotif && (
                    <div role="alert" style={{ margin: '12px 16px', padding: '12px', borderRadius: '8px', backgroundColor: '#FEF2F2', color: '#991B1B', fontSize: '0.8rem' }}>
                      {errorNotif}
                    </div>
                  )}
                  {loadingNotif ? (
                <p style={{ textAlign: 'center', color: '#94A3B8', fontSize: '0.85rem', marginTop: '40px' }}>Memeriksa notifikasi...</p>
              ) : notifTerfilter.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '50px 20px', color: '#64748B' }}>
                  <CheckCircle2 size={36} color="#CBD5E1" style={{ margin: '0 auto 12px' }} />
                  <p style={{ margin: 0, fontSize: '0.86rem', fontWeight: '600' }}>Tidak ada notifikasi {filterNotif !== 'Semua' ? filterNotif.toLowerCase() : ''}</p>
                </div>
              ) : (
                notifTerfilter.map((notif) => (
                  <div
                    key={notif.id}
                    onClick={() => klikNotifikasi(notif)}
                    style={{
                      padding: '14px 18px',
                      borderBottom: '1px solid #F1F5F9',
                      backgroundColor: notif.dibaca ? '#FFFFFF' : '#eef4f4',
                      display: 'flex',
                      gap: '12px',
                      cursor: 'pointer',
                      transition: 'background-color 0.15s ease',
                      position: 'relative'
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F8FAFC')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = notif.dibaca ? '#FFFFFF' : '#eef4f4')}
                  >
                    <div style={{ marginTop: '3px', flexShrink: 0 }}>{getStatusIcon(notif.status)}</div>
                    
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                        <span style={{ fontSize: '0.85rem', fontWeight: '700', color: '#0F172A', paddingRight: '20px' }}>
                          {notif.judul}
                        </span>
                        {!notif.dibaca && (
                          <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#0b2b36', flexShrink: 0 }} />
                        )}
                      </div>
                      
                      <div style={{ fontSize: '0.78rem', color: '#475569', lineHeight: '1.45', marginBottom: '6px' }}>
                        {notif.pesan}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', color: '#94A3B8' }}>
                        <span>{notif.waktu}</span>
                        <span style={{ color: '#0b2b36', fontWeight: '600' }}>Lihat detail →</span>
                      </div>
                    </div>

                    {/* Tombol Hapus Satuan */}
                    <button
                      type="button"
                      title="Hapus notifikasi ini"
                      onClick={(e) => handleHapusNotif(e, notif.key)}
                      style={{
                        position: 'absolute',
                        top: '12px',
                        right: '12px',
                        background: 'none',
                        border: 'none',
                        color: '#94A3B8',
                        cursor: 'pointer',
                        padding: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'color 0.15s ease'
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = '#EF4444')}
                      onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}