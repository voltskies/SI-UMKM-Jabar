from datetime import datetime
from sqlalchemy import Column, Integer, String, Text, ForeignKey, DateTime, Boolean
from sqlalchemy.orm import relationship
from database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    nik = Column(String(16), unique=True, index=True, nullable=False)
    nama_lengkap = Column(String(150), nullable=False)
    email = Column(String(100), unique=True, index=True, nullable=False)
    password = Column(String(255), nullable=False)
    nomor_whatsapp = Column(String(20), nullable=False)
    role = Column(String(20), default="umum")  # umum / admin
    created_at = Column(DateTime, default=datetime.utcnow)

    # Otomatis
    is_verified = Column(Boolean, default=True, nullable=False)
    
    # Kolom OTP digunakan saat Lupa Password
    otp_code = Column(String(6), nullable=True)
    otp_expires_at = Column(DateTime, nullable=True)

    # Relasi
    pengajuan = relationship("PengajuanBantuan", back_populates="pemohon")
    sertifikasi = relationship("PengajuanSertifikasi", back_populates="pemohon")


class LoginAttempt(Base):
    __tablename__ = "login_attempts"

    identifier = Column(String(64), primary_key=True)
    failed_attempts = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class UserProfilePhoto(Base):
    __tablename__ = "user_profile_photos"

    user_id = Column(Integer, ForeignKey("users.id"), primary_key=True)
    photo_url = Column(String(1000), nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class UMKM(Base):
    __tablename__ = "umkm"

    id = Column(Integer, primary_key=True, index=True)
    nama_usaha = Column(String(150), nullable=False)
    kategori = Column(String(100), index=True, nullable=False)
    kabupaten_kota = Column(String(100), index=True, nullable=False)
    alamat = Column(Text, nullable=True)
    latitude = Column(String(50), nullable=True)
    longitude = Column(String(50), nullable=True)


class PengajuanBantuan(Base):
    __tablename__ = "pengajuan_bantuan"

    id = Column(Integer, primary_key=True, index=True)
    nomor_pengajuan = Column(String(50), unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    nama_usaha = Column(String(150), nullable=False)
    kategori_usaha = Column(String(100), nullable=False)
    nib = Column(String(50), nullable=True)
    jumlah_dana = Column(String(50), nullable=False)
    tujuan_penggunaan = Column(Text, nullable=False)
    file_ktp = Column(String(255), nullable=False)
    file_kk = Column(String(255), nullable=True)
    file_nib = Column(String(255), nullable=True)
    file_proposal = Column(String(255), nullable=True)
    status = Column(String(50), default="Menunggu Verifikasi")
    catatan_admin = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    pemohon = relationship("User", back_populates="pengajuan")


class PendaftaranPelatihan(Base):
    __tablename__ = "pendaftaran_pelatihan"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, nullable=False)
    id_pelatihan = Column(Integer, nullable=False)
    judul_pelatihan = Column(String(255), nullable=False)
    kategori = Column(String(100), nullable=True)
    penyelenggara = Column(String(150), nullable=True)
    metode_belajar = Column(String(100), default="Daring Terpadu & Mandiri")
    status = Column(String(50), default="Terdaftar")
    file_syarat = Column(String(500), nullable=True)
    tanggal_daftar = Column(DateTime, default=datetime.utcnow)


class PengajuanSertifikasi(Base):
    __tablename__ = "pengajuan_sertifikasi"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    nomor_registrasi = Column(String(50), unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    nama_usaha = Column(String(150), nullable=False)
    nama_produk = Column(String(150), nullable=False)
    jenis_sertifikasi = Column(String(100), nullable=False)
    deskripsi_produk = Column(Text, nullable=True)
    nib = Column(String(50), nullable=True)
    file_ktp = Column(String(255), nullable=True)
    file_foto_produk = Column(String(255), nullable=True)
    file_dokumen_pendukung = Column(String(255), nullable=True)
    status = Column(String(50), default="Menunggu Verifikasi")
    catatan_admin = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    pemohon = relationship("User", back_populates="sertifikasi")


class RiwayatStatusPengajuan(Base):
    __tablename__ = "riwayat_status_pengajuan"

    id = Column(Integer, primary_key=True, index=True)
    jenis_pengajuan = Column(String(30), nullable=False, index=True)
    pengajuan_id = Column(Integer, nullable=False, index=True)
    status_sebelumnya = Column(String(50), nullable=True)
    status_baru = Column(String(50), nullable=False)
    catatan_admin = Column(Text, nullable=True)
    changed_at = Column(DateTime, default=datetime.utcnow, nullable=False)