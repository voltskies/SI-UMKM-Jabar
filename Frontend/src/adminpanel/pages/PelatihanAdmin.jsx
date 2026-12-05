import { useEffect, useState } from 'react';
import axios from 'axios';
import { ExternalLink } from 'lucide-react';
import { API_BASE_URL, Badge, Btn, Card, Chips, C, DataTable, Header, Row, SearchBox } from '../components/common';

const FILTER = ['Semua', 'Terdaftar', 'Diproses', 'Disetujui', 'Ditolak'];

const getRegistrations = (response) => {
  const registrations = response.data?.data;
  if (!Array.isArray(registrations)) {
    throw new Error('Format data pendaftaran pelatihan dari server tidak valid.');
  }
  return registrations;
};

export default function PelatihanAdmin({ selectedId }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('Terdaftar');
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState(selectedId || null);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 640 : false));

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get(`${API_BASE_URL}/api/v1/admin/pelatihan`);
      setData(getRegistrations(response));
    } catch (requestError) {
      console.error('Gagal memuat pendaftaran pelatihan:', requestError);
      setError(requestError.response?.data?.detail || requestError.message || 'Gagal memuat pendaftaran pelatihan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    axios.get(`${API_BASE_URL}/api/v1/admin/pelatihan`)
      .then((response) => {
        if (active) setData(getRegistrations(response));
      })
      .catch((requestError) => {
        if (!active) return;
        console.error('Gagal memuat pendaftaran pelatihan:', requestError);
        setError(requestError.response?.data?.detail || requestError.message || 'Gagal memuat pendaftaran pelatihan.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const updateStatus = async (newStatus) => {
    if (!active) return;
    setSaving(true);
    setError('');
    try {
      await axios.patch(`${API_BASE_URL}/api/v1/admin/pelatihan/${active.id}`, { status: newStatus });
      setData((registrations) => registrations.map((registration) => (
        registration.id === active.id ? { ...registration, status: newStatus } : registration
      )));
    } catch (requestError) {
      console.error('Gagal memperbarui status pendaftaran pelatihan:', requestError);
      setError(requestError.response?.data?.detail || requestError.message || 'Gagal memperbarui status pendaftaran.');
    } finally {
      setSaving(false);
    }
  };

  const filteredData = data.filter((registration) => {
    const matchesStatus = filter === 'Semua' || registration.status === filter;
    const searchText = [
      registration.judul_pelatihan,
      registration.nama_pemohon,
      registration.email,
      registration.kategori,
      registration.penyelenggara,
    ].filter(Boolean).join(' ').toLowerCase();
    return matchesStatus && searchText.includes(query.toLowerCase());
  });
  const preferredId = selectedId || activeId || data.find((registration) => registration.status === 'Terdaftar')?.id || data[0]?.id;
  const active = data.find((registration) => registration.id === preferredId);
  const countFor = (status) => status === 'Semua'
    ? data.length
    : data.filter((registration) => registration.status === status).length;

  const bukaBerkas = (path) => {
    if (!path) return;
    const url = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <>
      <Header
        crumbs={['Portal Layanan', 'Layanan', 'Pendaftaran Pelatihan']}
        title="Pendaftaran Pelatihan UMKM"
        desc="Tinjau pendaftaran pelatihan yang masuk dan perbarui statusnya."
        right={<Btn onClick={loadData} disabled={loading || saving}>Muat Ulang</Btn>}
      />

      {error && (
        <div role="alert" style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: '#FEE2E2', color: '#991B1B', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 340px', gap: 16, alignItems: 'start' }}>
        <Card title="Daftar Pendaftar" style={isMobile ? { padding: 14 } : {}}>
          <div style={{ display: 'grid', gap: 12, marginBottom: 14 }}>
            <Chips items={FILTER.map((status) => [status, countFor(status)])} value={filter} onChange={setFilter} />
            <SearchBox value={query} onChange={setQuery} placeholder="Cari nama, email, atau pelatihan" />
          </div>

          {loading ? (
            <div style={{ padding: 30, textAlign: 'center', color: C.mute }}>Memuat pendaftaran dari database...</div>
          ) : filteredData.length === 0 ? (
            <div style={{ padding: 30, textAlign: 'center', color: C.mute }}>
              {data.length === 0 ? 'Belum ada pendaftaran pelatihan.' : 'Tidak ada pendaftaran yang cocok dengan filter.'}
            </div>
          ) : isMobile ? (
            <div style={{ display: 'grid', gap: 10 }}>
              {filteredData.map((registration) => (
                <button
                  key={registration.id}
                  type="button"
                  onClick={() => setActiveId(registration.id)}
                  style={{
                    display: 'grid',
                    gap: 7,
                    padding: 14,
                    border: `1px solid ${activeId === registration.id ? C.dark : C.line}`,
                    borderRadius: 10,
                    background: activeId === registration.id ? C.soft : '#fff',
                    textAlign: 'left',
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <b style={{ color: C.ink }}>{registration.judul_pelatihan}</b>
                    <Badge>{registration.status}</Badge>
                  </span>
                  <span style={{ color: C.mute, fontSize: '0.8rem' }}>{registration.nama_pemohon || `Akun #${registration.user_id}`}</span>
                  <span style={{ color: C.mute, fontSize: '0.74rem' }}>
                    {registration.tanggal_daftar ? new Date(registration.tanggal_daftar).toLocaleDateString('id-ID') : '-'}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <DataTable
              rows={filteredData}
              activeId={activeId}
              onRow={(registration) => setActiveId(registration.id)}
              cols={[
                { h: 'Pelatihan', r: (registration) => <b style={{ color: C.ink }}>{registration.judul_pelatihan}</b> },
                {
                  h: 'Pendaftar',
                  r: (registration) => (
                    <>
                      <div style={{ fontWeight: 600, color: C.ink }}>{registration.nama_pemohon || `Akun #${registration.user_id}`}</div>
                      <div style={{ color: C.mute, fontSize: '0.75rem' }}>{registration.email || '-'}</div>
                    </>
                  ),
                },
                { h: 'Tanggal', r: (registration) => (registration.tanggal_daftar ? new Date(registration.tanggal_daftar).toLocaleDateString('id-ID') : '-') },
                { h: 'Status', r: (registration) => <Badge>{registration.status}</Badge> },
              ]}
            />
          )}
        </Card>

        {active && (
          <Card title="Detail Pendaftaran">
            <div style={{ display: 'grid', gap: 2 }}>
              <Row label="Pelatihan" value={active.judul_pelatihan} />
              <Row label="Kategori" value={active.kategori || '-'} />
              <Row label="Penyelenggara" value={active.penyelenggara || '-'} />
              <Row label="Metode" value={active.metode_belajar || '-'} />
              <Row label="Nama pendaftar" value={active.nama_pemohon || `Akun #${active.user_id}`} />
              <Row label="Email" value={active.email || '-'} />
              <Row label="WhatsApp" value={active.nomor_whatsapp || '-'} />
              <Row label="Tanggal daftar" value={active.tanggal_daftar ? new Date(active.tanggal_daftar).toLocaleString('id-ID') : '-'} />
              <Row label="Status" value={active.status} />
            </div>

            {active.file_syarat ? (
              <Btn
                onClick={() => bukaBerkas(active.file_syarat)}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginTop: 14 }}
              >
                Buka Berkas Persyaratan <ExternalLink size={14} />
              </Btn>
            ) : (
              <div style={{ marginTop: 14, color: C.mute, fontSize: '0.8rem' }}>Tidak ada berkas persyaratan terlampir.</div>
            )}

            <div style={{ display: 'grid', gap: 8, marginTop: 16, borderTop: `1px solid ${C.line}`, paddingTop: 14 }}>
              <Btn dark disabled={saving || active.status === 'Diproses'} onClick={() => updateStatus('Diproses')}>
                Tandai Sedang Diproses
              </Btn>
              <Btn dark disabled={saving || active.status === 'Disetujui'} onClick={() => updateStatus('Disetujui')}>
                Setujui Pendaftaran
              </Btn>
              <Btn danger disabled={saving || active.status === 'Ditolak'} onClick={() => updateStatus('Ditolak')}>
                Tolak Pendaftaran
              </Btn>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
