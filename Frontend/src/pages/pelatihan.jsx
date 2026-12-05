import { useEffect, useState } from 'react';
import axios from 'axios';
import { Users, Search, ExternalLink } from 'lucide-react';

import Navbar from '../component/navbar';
import Footer from '../component/footer';
import PageHero from '../component/pageHero';

import fotoPelatihan5 from '../assets/pelatihan5.jpg';
import fotoPelatihan6 from '../assets/pelatihan6.jpg';

export default function Pelatihan({ onKembali, onPilihPelatihan, setHalaman, user, onPilihNotif }) {
  const [keyword, setKeyword] = useState('');
  const [filterKategori, setFilterKategori] = useState('Semua');
  const [statusKuota, setStatusKuota] = useState({});

  useEffect(() => {
    const envUrl = import.meta.env.VITE_API_URL;
    let apiUrl = (envUrl && !envUrl.includes('127.0.0.1') && !envUrl.includes('localhost'))
      ? envUrl
      : 'https://si-umkm-jabar.vercel.app';
    if (apiUrl.startsWith('http://')) apiUrl = apiUrl.replace('http://', 'https://');

    axios.get(`${apiUrl}/api/v1/layanan/pelatihan-kuota`)
      .then((response) => {
        const daftarKuota = Array.isArray(response.data?.data) ? response.data.data : [];
        setStatusKuota(Object.fromEntries(
          daftarKuota.map((item) => [item.id_pelatihan, item])
        ));
      })
      .catch((error) => {
        console.error('Gagal memuat status kuota pelatihan:', error);
      });
  }, []);

  // Navigasi kembali ke beranda
  const handleKembaliKeBeranda = () => {
    if (typeof setHalaman === 'function') {
      setHalaman('dashboard');
    } else if (typeof onKembali === 'function') {
      onKembali();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Navigasi saat kartu pelatihan diklik
  const handleKlikPelatihan = (item) => {
    const token = localStorage.getItem('token');
    const userStorage = localStorage.getItem('user_umkm');
    const isLoggedIn = Boolean(user || token || userStorage);

    if (!isLoggedIn) {
      alert('Silakan masuk ke akun UMKM Anda terlebih dahulu untuk mendaftar pelatihan ini.');
      if (typeof setHalaman === 'function') {
        setHalaman('login');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (typeof onPilihPelatihan === 'function') {
      onPilihPelatihan(item);
    } else if (typeof setHalaman === 'function') {
      setHalaman('detailPelatihan');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const listPelatihan = [
    {
      id: 1,
      kategori: 'Pemasaran Digital',
      judul: 'Pelatihan Digitalisasi dan Pemasaran Online',
      kuota: 250,
      peserta: 180,
      banner: '/pelatihan1.jpeg',
      tag: 'Pemasaran & E-Commerce',
      penyelenggara: 'Dinas KUK Jawa Barat',
      deskripsi: 'Strategi optimasi media sosial, live selling, dan onboarding marketplace untuk ekspansi pasar produk UMKM Jawa Barat.'
    },
    {
      id: 2,
      kategori: 'Keuangan & Akuntansi',
      judul: 'Pelatihan Manajemen Keuangan dan Administrasi Kas Usaha',
      kuota: 150,
      peserta: 95,
      banner: '/pelatihan2.jpg',
      tag: 'Tata Kelola Kas',
      penyelenggara: 'Pusat Layanan Usaha Terpadu (PLUT)',
      deskripsi: 'Penyusunan laporan arus kas sederhana, pemisahan keuangan pribadi dan modal usaha, serta mitigasi kredit pembiayaan.'
    },
    {
      id: 3,
      kategori: 'Legalitas Usaha',
      judul: 'Pelatihan Legalitas Perizinan NIB dan Standarisasi Sertifikasi Halal',
      kuota: 300,
      peserta: 240,
      banner: '/pelatihan3.jpg',
      tag: 'NIB & Sertifikasi Halal',
      penyelenggara: 'Dinas Penanaman Modal & KUK',
      deskripsi: 'Fasilitasi teknis pengurusan Nomor Induk Berusaha (NIB) berbasis OSS, SPP-IRT, serta panduan sertifikasi halal self-declare.'
    },
    {
      id: 4,
      kategori: 'Inovasi Produk',
      judul: 'Pelatihan Inovasi Mutu dan Kurasi Standardisasi Kemasan Produk',
      kuota: 120,
      peserta: 70,
      banner: '/pelatihan4.jpg',
      tag: 'Kemasan & Nilai Tambah',
      penyelenggara: 'Balai Standardisasi Industri Jabar',
      deskripsi: 'Peningkatan daya tarik kemasan komoditas kriya dan makanan olahan agar higienis, berdaya saing ritel modern, dan ramah lingkungan.'
    },
    {
      id: 5,
      kategori: 'Ekspor Komoditas',
      judul: 'Akselerasi UMKM Siap Ekspor: Prosedur dan Standar Pasar Global',
      kuota: 80,
      peserta: 60,
      banner: fotoPelatihan5,
      tag: 'Perdagangan Global',
      penyelenggara: 'Dinas Perindustrian dan Perdagangan',
      deskripsi: 'Pemahaman regulasi bea cukai, dokumen legalitas ekspor kriya dan olahan pangan, serta pemenuhan mutu pasar internasional.'
    },
    {
      id: 6,
      kategori: 'Pemasaran Digital',
      judul: 'Copywriting dan Pembuatan Konten Kreatif Promosi Produk Lokal',
      kuota: 200,
      peserta: 165,
      banner: fotoPelatihan6,
      tag: 'Konten Visual',
      penyelenggara: 'Kreatif Jabar Hub',
      deskripsi: 'Teknik penulisan promosi persuasif dan pembuatan katalog visual berbasis smartphone bagi pelaku usaha mikro.'
    }
  ];

  const filtered = listPelatihan.filter((item) => {
    const pencarian = keyword.toLowerCase();
    const cocokKataKunci =
      item.judul.toLowerCase().includes(pencarian) ||
      item.tag.toLowerCase().includes(pencarian) ||
      item.penyelenggara.toLowerCase().includes(pencarian);
    const cocokKategori = filterKategori === 'Semua' || item.kategori === filterKategori;
    return cocokKataKunci && cocokKategori;
  });

  return (
    <div className="page-catalog-root" style={{ backgroundColor: '#F8FAFC', minHeight: '100svh', display: 'flex', flexDirection: 'column', fontFamily: 'Inter, system-ui, sans-serif', isolation: 'isolate' }}>
      
      {/* 1. Navbar Atas */}
      <Navbar setHalaman={setHalaman} user={user} mode="solid-sticky" onPilihNotif={onPilihNotif} />

      <PageHero
        variant="catalog"
        label="Kembali ke Beranda"
        onBack={handleKembaliKeBeranda}
        title="Katalog Pelatihan & Pendampingan UMKM Jawa Barat"
        actions={
          <div className="responsive-search" style={{ position: 'relative', width: '360px' }}>
            <Search size={18} color="#94A3B8" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Cari tema pelatihan, sertifikasi, materi..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 16px 10px 42px',
                borderRadius: '999px',
                border: '1px solid #CBD5E1',
                fontSize: '0.85rem',
                outline: 'none',
                backgroundColor: '#FFFFFF',
                color: '#0F172A',
                boxShadow: '0 2px 4px rgba(0,0,0,0.02)',
                boxSizing: 'border-box'
              }}
            />
          </div>
        }
      />

      {/* 2. Konten Utama */}
      <main className="page-font-scope page-catalog-content">

        {/* Deskripsi Katalog */}
        <div style={{ marginBottom: '24px', textAlign: 'left' }}>
          <p style={{ 
            color: '#64748B', 
            fontSize: '0.9rem', 
            maxWidth: '780px', 
            margin: 0, 
            lineHeight: '1.5',
            textAlign: 'left'
          }}>

          </p>
        </div>

        {/* Filter Kategori */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '28px' }}>
          {['Semua', 'Pemasaran Digital', 'Keuangan & Akuntansi', 'Legalitas Usaha', 'Inovasi Produk', 'Ekspor Komoditas'].map((kat) => (
            <button
              key={kat}
              type="button"
              onClick={() => setFilterKategori(kat)}
              style={{
                padding: '7px 16px',
                borderRadius: '999px',
                border: '1px solid',
                borderColor: filterKategori === kat ? '#255456' : '#E2E8F0',
                backgroundColor: filterKategori === kat ? '#255456' : '#FFFFFF',
                color: filterKategori === kat ? '#FFFFFF' : '#475569',
                fontSize: '0.82rem',
                fontWeight: filterKategori === kat ? '700' : '500',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              {kat}
            </button>
          ))}
        </div>

        {/* Grid Kartu Pelatihan */}
        <div className="responsive-card-grid" style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
          gap: '24px'
        }}>
          {filtered.map((item) => {
            const kuotaAktif = statusKuota[item.id];
            const pesertaAktif = kuotaAktif?.peserta ?? item.peserta ?? 0;
            const kuotaPenuh = pesertaAktif >= item.kuota;
            const hampirPenuh = !kuotaPenuh && (pesertaAktif / item.kuota) >= 0.8;

            return (
            <div
              key={item.id}
              onClick={() => handleKlikPelatihan(item)}
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: '16px',
                overflow: 'hidden',
                border: '1px solid #E2E8F0',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                boxShadow: '0 4px 6px -1px rgba(0,0,0,0.03)',
                transition: 'transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-4px)';
                e.currentTarget.style.boxShadow = '0 12px 20px -3px rgba(37, 84, 86, 0.12)';
                e.currentTarget.style.borderColor = '#255456';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = '0 4px 6px -1px rgba(0,0,0,0.03)';
                e.currentTarget.style.borderColor = '#E2E8F0';
              }}
            >
              {/* Thumbnail Foto */}
              <div style={{ position: 'relative', height: '180px', backgroundColor: '#F1F5F9', overflow: 'hidden' }}>
                <img
                  src={item.banner}
                  alt={item.judul}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <div style={{
                  position: 'absolute',
                  top: '12px',
                  left: '12px',
                  backgroundColor: 'rgba(37, 84, 86, 0.90)',
                  backdropFilter: 'blur(4px)',
                  color: '#FFFFFF',
                  padding: '4px 12px',
                  borderRadius: '6px',
                  fontSize: '0.72rem',
                  fontWeight: '700',
                  border: '1px solid rgba(255,255,255,0.2)'
                }}>
                  {item.kategori}
                </div>
                {(kuotaPenuh || hampirPenuh) && (
                  <div style={{
                    position: 'absolute',
                    top: '12px',
                    right: '12px',
                    backgroundColor: kuotaPenuh ? '#B91C1C' : '#B45309',
                    color: '#FFFFFF',
                    padding: '4px 10px',
                    borderRadius: '999px',
                    fontSize: '0.72rem',
                    fontWeight: '800',
                    boxShadow: '0 2px 8px rgba(15,23,42,0.18)'
                  }}>
                    {kuotaPenuh ? 'Kuota Penuh' : 'Hampir Penuh'}
                  </div>
                )}
                <div style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  backgroundColor: 'rgba(15, 23, 42, 0.78)',
                  color: '#FFFFFF',
                  fontSize: '0.72rem',
                  padding: '5px 14px',
                  fontWeight: '500'
                }}>
                  {item.penyelenggara}
                </div>
              </div>

              {/* Isi Konten Kartu */}
              <div style={{ padding: '20px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'left' }}>
                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '800', color: '#255456', textTransform: 'uppercase', letterSpacing: '0.4px', display: 'block', marginBottom: '6px' }}>
                    {item.tag}
                  </span>
                  <h3 style={{
                    fontSize: '1.02rem',
                    fontWeight: '800',
                    color: '#0F172A',
                    margin: '0 0 8px 0',
                    lineHeight: 1.4,
                    minHeight: '44px'
                  }}>
                    {item.judul}
                  </h3>
                  <p style={{ fontSize: '0.82rem', color: '#64748B', lineHeight: '1.5', margin: '0 0 16px 0' }}>
                    {item.deskripsi}
                  </p>
                </div>

                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderTop: '1px solid #F1F5F9',
                  paddingTop: '14px',
                  fontSize: '0.82rem',
                  color: '#64748B'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Users size={16} color="#255456" />
                    <span>
                      {kuotaPenuh
                        ? <strong>Kuota sudah penuh</strong>
                        : <>Kuota: <strong>{item.kuota.toLocaleString('id-ID')} Peserta</strong></>}
                    </span>
                  </div>
                  <span style={{ color: '#255456', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Detail & Daftar <ExternalLink size={14} />
                  </span>
                </div>
              </div>
            </div>
            );
          })}
        </div>

      </main>

      {/* 3. Footer Bawah */}
      <Footer setHalaman={setHalaman} />

    </div>
  );
}