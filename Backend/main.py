import os
import re
import uuid
import asyncio
import random
import hashlib
import math
from datetime import datetime, timedelta
from typing import Optional

import bcrypt
from fastapi import FastAPI, Depends, Query, Form, UploadFile, File, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import case
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.orm import Session

import models
from database import engine, get_db
from supabase_client import (
    BUCKET_NAME,
    SUPABASE_URL,
    delete_file_from_supabase,
    upload_file_to_supabase,
)
from email_service import send_otp_email

# 1. Hashing password
def hash_password(password: str) -> str:
    pwd_bytes = password.encode('utf-8')[:71]
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(pwd_bytes, salt).decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    pwd_bytes = plain_password.encode('utf-8')[:71]
    hash_bytes = hashed_password.encode('utf-8')
    return bcrypt.checkpw(pwd_bytes, hash_bytes)

# Buat tabel otomatis jika belum ada
models.Base.metadata.create_all(bind=engine)

tags_metadata = [
    {"name": "Umum", "description": "Endpoint autentikasi akun, pemulihan password, dan status server API SI-UMKM Jabar."},
    {"name": "Pelaku UMKM", "description": "Layanan direktori UMKM, pendaftaran pelatihan, permohonan bantuan, dan sertifikasi."},
    {"name": "Pelatihan", "description": "Layanan khusus katalog dan pendaftaran pelatihan bersertifikat."},
    {"name": "Sertifikasi", "description": "Layanan pengajuan dan upload berkas sertifikasi legalitas."},
    {"name": "Admin Dinas", "description": "Panel dinas untuk pemantauan, verifikasi berkas, dan autentikasi admin."},
]

app = FastAPI(
    title="SI-UMKM Jabar API",
    description="Backend API untuk Platform SI-UMKM Jawa Barat",
    version="1.0.0",
    openapi_tags=tags_metadata
)

PELATIHAN_KAPASITAS = {
    1: {"kuota": 250, "peserta_awal": 180},
    2: {"kuota": 150, "peserta_awal": 95},
    3: {"kuota": 300, "peserta_awal": 240},
    4: {"kuota": 120, "peserta_awal": 70},
    5: {"kuota": 80, "peserta_awal": 60},
    6: {"kuota": 200, "peserta_awal": 165},
}

# CORS
origins = [
    "http://localhost:5173",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
    "https://si-umkm-prov-jabar.vercel.app",
    "https://si-umkm-jabar.vercel.app",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Skema Request Pydantic
class RegisterUserRequest(BaseModel):
    nik: str
    nama_lengkap: str
    email: str
    nomor_whatsapp: str
    password: str

class RegisterAdminRequest(BaseModel):
    nama: str
    nip: str
    jabatan: str
    email: str
    password: str

class LoginUserRequest(BaseModel):
    email: str
    password: str

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    email: str
    otp: str
    new_password: str

class VerifikasiRequest(BaseModel):
    status: str
    catatan_admin: Optional[str] = None


class UpdatePelatihanStatusRequest(BaseModel):
    status: str


def catat_riwayat_status(
    db: Session,
    jenis_pengajuan: str,
    pengajuan_id: int,
    status_sebelumnya: Optional[str],
    status_baru: str,
    catatan_admin: Optional[str],
):
    db.add(models.RiwayatStatusPengajuan(
        jenis_pengajuan=jenis_pengajuan,
        pengajuan_id=pengajuan_id,
        status_sebelumnya=status_sebelumnya,
        status_baru=status_baru,
        catatan_admin=catatan_admin,
    ))


# 1. UMUM & AUTENTIKASI PENGGUNA

LOGIN_MAX_FAILED_ATTEMPTS = 5
LOGIN_LOCKOUT_DURATION = timedelta(minutes=5)


def _login_attempt_identifier(email: str, role: str) -> str:
    value = f"{role}:{email.strip().lower()}"
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _raise_login_locked(locked_until: datetime):
    seconds_remaining = max(1, math.ceil((locked_until - datetime.utcnow()).total_seconds()))
    minutes_remaining = math.ceil(seconds_remaining / 60)
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=f"Terlalu banyak percobaan login. Silakan coba kembali dalam {minutes_remaining} menit.",
        headers={"Retry-After": str(seconds_remaining)}
    )


def _check_login_lockout(identifier: str, db: Session):
    attempt = db.query(models.LoginAttempt).filter(
        models.LoginAttempt.identifier == identifier
    ).with_for_update().first()

    if not attempt or not attempt.locked_until:
        return

    now = datetime.utcnow()
    if attempt.locked_until > now:
        _raise_login_locked(attempt.locked_until)

    attempt.failed_attempts = 0
    attempt.locked_until = None
    attempt.updated_at = now
    db.commit()


def _record_failed_login(identifier: str, db: Session):
    now = datetime.utcnow()
    lock_until = now + LOGIN_LOCKOUT_DURATION
    statement = mysql_insert(models.LoginAttempt).values(
        identifier=identifier,
        failed_attempts=1,
        locked_until=None,
        updated_at=now
    ).on_duplicate_key_update(
        failed_attempts=models.LoginAttempt.failed_attempts + 1,
        locked_until=case(
            (models.LoginAttempt.failed_attempts >= LOGIN_MAX_FAILED_ATTEMPTS - 1, lock_until),
            else_=models.LoginAttempt.locked_until
        ),
        updated_at=now
    )
    db.execute(statement)
    db.commit()

    attempt = db.query(models.LoginAttempt).filter(
        models.LoginAttempt.identifier == identifier
    ).first()
    if attempt and attempt.locked_until and attempt.locked_until > datetime.utcnow():
        _raise_login_locked(attempt.locked_until)


def _authenticate_login(payload: LoginUserRequest, role: str, db: Session):
    email_clean = payload.email.strip().lower()
    identifier = _login_attempt_identifier(email_clean, role)
    _check_login_lockout(identifier, db)

    user = db.query(models.User).filter(
        models.User.email == email_clean,
        models.User.role == role
    ).first()

    if not user or not verify_password(payload.password, user.password):
        _record_failed_login(identifier, db)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email atau kata sandi tidak cocok."
        )

    db.query(models.LoginAttempt).filter(
        models.LoginAttempt.identifier == identifier
    ).delete(synchronize_session=False)
    db.commit()
    return user


@app.get("/", tags=["Umum"], summary="Cek Kesiapan Server API")
def read_root():
    return {"status": "success", "message": "API SI-UMKM Jabar siap digunakan!"}


@app.post("/api/v1/auth/register", tags=["Umum"], status_code=status.HTTP_201_CREATED, summary="Registrasi Akun Baru (Langsung Aktif)")
def register_user(payload: RegisterUserRequest, db: Session = Depends(get_db)):
    nik_clean = payload.nik.strip()
    email_clean = payload.email.strip().lower()
    wa_clean = payload.nomor_whatsapp.strip()

    if not re.fullmatch(r"^\d{16}$", nik_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="NIK tidak valid. Harus tepat 16 digit angka."
        )

    if not re.fullmatch(r"^\d{10,13}$", wa_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nomor WhatsApp tidak valid. Harus 10 sampai 13 digit angka."
        )

    if not re.fullmatch(r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$", email_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Format email tidak valid."
        )

    if len(payload.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kata sandi terlalu pendek. Minimal 6 karakter."
        )

    user_exist = db.query(models.User).filter(
        (models.User.nik == nik_clean) | (models.User.email == email_clean)
    ).first()

    if user_exist:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="NIK atau Email sudah terdaftar di sistem. Silakan langsung masuk."
        )

    hashed_pwd = hash_password(payload.password)

    user_baru = models.User(
        nik=nik_clean,
        nama_lengkap=payload.nama_lengkap.strip(),
        email=email_clean,
        nomor_whatsapp=wa_clean,
        password=hashed_pwd,
        role="umum",
        is_verified=True,
        otp_code=None,
        otp_expires_at=None
    )

    db.add(user_baru)
    db.commit()
    db.refresh(user_baru)

    return {
        "status": "success",
        "message": "Pendaftaran akun berhasil! Anda dapat langsung masuk.",
        "data": {
            "id": user_baru.id,
            "nik": user_baru.nik,
            "nama": user_baru.nama_lengkap,
            "email": user_baru.email
        }
    }


@app.post("/api/v1/auth/login", tags=["Umum"], summary="Masuk ke Akun")
def login_user(payload: LoginUserRequest, db: Session = Depends(get_db)):
    user = _authenticate_login(payload, "umum", db)

    return {
        "status": "success",
        "message": "Login berhasil",
        "data": {
            "id": user.id,
            "nik": user.nik,
            "nama": user.nama_lengkap,
            "email": user.email,
            "nomor_whatsapp": user.nomor_whatsapp,
            "role": user.role,
        },
    }


@app.get("/api/v1/users/{user_id}", tags=["Umum"], summary="Ambil Profil Pengguna")
def get_user_profile(user_id: int, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(
        models.User.id == user_id,
        models.User.role == "umum"
    ).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profil pengguna tidak ditemukan."
        )

    profile_photo = db.query(models.UserProfilePhoto).filter(
        models.UserProfilePhoto.user_id == user_id
    ).first()

    return {
        "status": "success",
        "data": {
            "id": user.id,
            "nik": user.nik,
            "nama": user.nama_lengkap,
            "nama_lengkap": user.nama_lengkap,
            "email": user.email,
            "nomor_whatsapp": user.nomor_whatsapp,
            "role": user.role,
            "foto_profil": profile_photo.photo_url if profile_photo else None,
        },
    }


def _get_user_for_profile_photo(user_id: int, role: str, db: Session):
    user = db.query(models.User).filter(
        models.User.id == user_id,
        models.User.role == role
    ).first()
    if not user:
        profile_name = "admin" if role == "admin" else "pengguna"
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Profil {profile_name} tidak ditemukan."
        )
    return user


async def _save_profile_photo(user_id: int, role: str, folder: str, file: UploadFile, db: Session):
    _get_user_for_profile_photo(user_id, role, db)

    content_type = (file.content_type or "").lower()
    file_signature = await file.read(8)
    await file.seek(0)
    is_jpeg = content_type == "image/jpeg" and file_signature.startswith(b"\xff\xd8\xff")
    is_png = content_type == "image/png" and file_signature.startswith(b"\x89PNG\r\n\x1a\n")
    if not (is_jpeg or is_png):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Foto profil harus berupa gambar JPEG atau PNG yang valid."
        )

    photo_url = await upload_file_to_supabase(
        file,
        folder=folder,
        max_size=5 * 1024 * 1024
    )
    profile_photo = db.query(models.UserProfilePhoto).filter(
        models.UserProfilePhoto.user_id == user_id
    ).first()
    if profile_photo:
        profile_photo.photo_url = photo_url
        profile_photo.updated_at = datetime.utcnow()
    else:
        db.add(models.UserProfilePhoto(user_id=user_id, photo_url=photo_url))
    db.commit()
    return photo_url


def _delete_profile_photo(user_id: int, role: str, db: Session):
    _get_user_for_profile_photo(user_id, role, db)
    profile_photo = db.query(models.UserProfilePhoto).filter(
        models.UserProfilePhoto.user_id == user_id
    ).first()
    if profile_photo:
        delete_file_from_supabase(profile_photo.photo_url)
        db.delete(profile_photo)
        db.commit()


@app.post("/api/v1/users/{user_id}/profile-photo", tags=["Umum"], summary="Unggah Foto Profil Pengguna")
async def upload_user_profile_photo(
    user_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    photo_url = await _save_profile_photo(user_id, "umum", "profil_user", file, db)

    return {
        "status": "success",
        "message": "Foto profil berhasil diperbarui.",
        "data": {"foto_profil": photo_url},
    }


@app.delete("/api/v1/users/{user_id}/profile-photo", tags=["Umum"], summary="Hapus Foto Profil Pengguna")
def delete_user_profile_photo(user_id: int, db: Session = Depends(get_db)):
    _delete_profile_photo(user_id, "umum", db)

    return {
        "status": "success",
        "message": "Foto profil berhasil dihapus.",
        "data": {"foto_profil": None},
    }


@app.get("/api/v1/admin/users/{user_id}/profile-photo", tags=["Admin Dinas"], summary="Ambil Foto Profil Admin")
def get_admin_profile_photo(user_id: int, db: Session = Depends(get_db)):
    _get_user_for_profile_photo(user_id, "admin", db)
    profile_photo = db.query(models.UserProfilePhoto).filter(
        models.UserProfilePhoto.user_id == user_id
    ).first()
    return {
        "status": "success",
        "data": {"foto_profil": profile_photo.photo_url if profile_photo else None},
    }


@app.post("/api/v1/admin/users/{user_id}/profile-photo", tags=["Admin Dinas"], summary="Unggah Foto Profil Admin")
async def upload_admin_profile_photo(
    user_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    photo_url = await _save_profile_photo(user_id, "admin", "profil_admin", file, db)
    return {
        "status": "success",
        "message": "Foto profil admin berhasil diperbarui.",
        "data": {"foto_profil": photo_url},
    }


@app.delete("/api/v1/admin/users/{user_id}/profile-photo", tags=["Admin Dinas"], summary="Hapus Foto Profil Admin")
def delete_admin_profile_photo(user_id: int, db: Session = Depends(get_db)):
    _delete_profile_photo(user_id, "admin", db)
    return {
        "status": "success",
        "message": "Foto profil admin berhasil dihapus.",
        "data": {"foto_profil": None},
    }


# 2. ALUR LUPA PASSWORD

def _send_password_reset_otp(email: str, role: str, db: Session):
    email_clean = email.strip().lower()
    user = db.query(models.User).filter(
        models.User.email == email_clean,
        models.User.role == role
    ).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Email tidak terdaftar pada jalur akun ini."
        )

    otp_code = str(random.randint(100000, 999999))
    user.otp_code = otp_code
    user.otp_expires_at = datetime.utcnow() + timedelta(minutes=5)

    try:
        send_otp_email(email_clean, otp_code)
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Gagal mengirimkan kode OTP ke email: {str(e)}"
        )

    return {
        "status": "success",
        "message": "Kode OTP pemulihan kata sandi telah dikirim ke email Anda."
    }


@app.post("/api/v1/auth/forgot-password", tags=["Umum"], summary="Kirim Kode OTP Lupa Password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    return _send_password_reset_otp(payload.email, "umum", db)


@app.post("/api/v1/auth/admin/forgot-password", tags=["Admin Dinas"], summary="Kirim Kode OTP Lupa Password Admin")
def forgot_password_admin(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    return _send_password_reset_otp(payload.email, "admin", db)


def _reset_password(payload: ResetPasswordRequest, role: str, db: Session):
    email_clean = payload.email.strip().lower()
    otp_clean = payload.otp.strip()

    user = db.query(models.User).filter(
        models.User.email == email_clean,
        models.User.role == role
    ).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pengguna tidak ditemukan pada jalur akun ini."
        )

    if not re.fullmatch(r"\d{6}", otp_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kode OTP harus berupa 6 digit angka."
        )

    if not user.otp_code or user.otp_code != otp_clean:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kode OTP tidak valid. Silakan minta kode baru."
        )

    if not user.otp_expires_at or datetime.utcnow() > user.otp_expires_at:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kode OTP telah kedaluwarsa. Silakan minta kode baru."
        )

    minimum_password_length = 8 if role == "admin" else 6
    if len(payload.new_password) < minimum_password_length:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Kata sandi baru minimal {minimum_password_length} karakter."
        )

    user.password = hash_password(payload.new_password)
    user.otp_code = None
    user.otp_expires_at = None
    db.commit()

    return {
        "status": "success",
        "message": "Kata sandi Anda berhasil diperbarui. Silakan masuk menggunakan kata sandi baru."
    }


@app.post("/api/v1/auth/reset-password", tags=["Umum"], summary="Reset Kata Sandi")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    return _reset_password(payload, "umum", db)


@app.post("/api/v1/auth/admin/reset-password", tags=["Admin Dinas"], summary="Reset Kata Sandi Admin")
def reset_password_admin(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    return _reset_password(payload, "admin", db)


# 3. PELAKU UMKM DAN LAYANAN

@app.get("/api/v1/umkm", tags=["Pelaku UMKM"], summary="Ambil Direktori Data UMKM")
def get_all_umkm(
    kategori: Optional[str] = Query(None),
    wilayah: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    query = db.query(models.UMKM)
    if kategori:
        query = query.filter(models.UMKM.kategori.ilike(f"%{kategori}%"))
    if wilayah:
        query = query.filter(models.UMKM.kabupaten_kota.ilike(f"%{wilayah}%"))
    data = query.all()
    return {"status": "success", "total": len(data), "data": data}


@app.post("/api/v1/layanan/pendaftaran-pelatihan", tags=["Pelaku UMKM"], status_code=status.HTTP_201_CREATED, summary="Daftar Pelatihan")
async def daftar_pelatihan(
    user_id: int = Form(...),
    id_pelatihan: int = Form(...),
    judul_pelatihan: str = Form(...),
    kategori: Optional[str] = Form(None),
    penyelenggara: Optional[str] = Form(None),
    file_syarat: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db)
):
    try:
        kapasitas = PELATIHAN_KAPASITAS.get(id_pelatihan)
        if kapasitas:
            peserta_baru = db.query(models.PendaftaranPelatihan).filter(
                models.PendaftaranPelatihan.id_pelatihan == id_pelatihan,
                models.PendaftaranPelatihan.status.in_(["Terdaftar", "Diproses", "Disetujui"])
            ).count()
            peserta_saat_ini = kapasitas["peserta_awal"] + peserta_baru
            if peserta_saat_ini >= kapasitas["kuota"]:
                raise HTTPException(status_code=400, detail="Maaf, kuota pelatihan ini sudah penuh.")

        sudah_daftar = db.query(models.PendaftaranPelatihan).filter(
            models.PendaftaranPelatihan.user_id == user_id,
            models.PendaftaranPelatihan.id_pelatihan == id_pelatihan
        ).first()

        if sudah_daftar:
            raise HTTPException(status_code=400, detail="Anda sudah mendaftar di pelatihan ini.")

        url_berkas = None
        if file_syarat:
            try:
                url_berkas = await upload_file_to_supabase(file_syarat, folder="pelatihan")
            except Exception as up_err:
                print(f"Warning upload supabase gagal: {up_err}")
                url_berkas = None

        last_item = db.query(models.PendaftaranPelatihan).order_by(models.PendaftaranPelatihan.id.desc()).first()
        next_id = (last_item.id + 1) if (last_item and last_item.id) else 1

        pendaftaran = models.PendaftaranPelatihan(
            id=next_id,
            user_id=user_id,
            id_pelatihan=id_pelatihan,
            judul_pelatihan=judul_pelatihan,
            kategori=kategori or "Fasilitasi UMKM",
            penyelenggara=penyelenggara or "Dinas KUK Jawa Barat",
            metode_belajar="Daring Terpadu & Mandiri",
            status="Terdaftar",
            file_syarat=url_berkas or ""
        )

        db.add(pendaftaran)
        db.commit()
        db.refresh(pendaftaran)

        return {
            "status": "success",
            "message": "Pendaftaran pelatihan berhasil dikirim!",
            "data": pendaftaran
        }

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        print(f"DEBUG DB ERROR: {str(e)}")
        raise HTTPException(
            status_code=400,
            detail=f"Gagal menyimpan pendaftaran ke database: {str(e)}"
        )


@app.get("/api/v1/layanan/pelatihan-kuota", tags=["Pelatihan"], summary="Ambil Status Kuota Pelatihan")
def get_status_kuota_pelatihan(db: Session = Depends(get_db)):
    active_registrations = db.query(models.PendaftaranPelatihan).filter(
        models.PendaftaranPelatihan.status.in_(["Terdaftar", "Diproses", "Disetujui"])
    ).all()

    jumlah_per_pelatihan = {}
    for pendaftaran in active_registrations:
        jumlah_per_pelatihan[pendaftaran.id_pelatihan] = jumlah_per_pelatihan.get(pendaftaran.id_pelatihan, 0) + 1

    data = []
    for id_pelatihan, kapasitas in PELATIHAN_KAPASITAS.items():
        peserta = kapasitas["peserta_awal"] + jumlah_per_pelatihan.get(id_pelatihan, 0)
        kuota = kapasitas["kuota"]
        persentase = round((peserta / kuota) * 100) if kuota > 0 else 100
        status_kuota = "Penuh" if peserta >= kuota else ("Hampir Penuh" if persentase >= 80 else None)
        data.append({
            "id_pelatihan": id_pelatihan,
            "kuota": kuota,
            "peserta": min(peserta, kuota),
            "sisa": max(kuota - peserta, 0),
            "persentase": min(persentase, 100),
            "status_kuota": status_kuota,
        })

    return {"status": "success", "data": data}


@app.get("/api/v1/layanan/pendaftaran-pelatihan/user/{user_id}", tags=["Pelaku UMKM"], summary="Ambil Riwayat Pelatihan User")
def get_riwayat_pelatihan(user_id: int, db: Session = Depends(get_db)):
    try:
        data = db.query(models.PendaftaranPelatihan).filter(
            models.PendaftaranPelatihan.user_id == user_id
        ).order_by(models.PendaftaranPelatihan.id.desc()).all()
        return {"status": "success", "data": data}
    except Exception as e:
        return {"status": "error", "message": str(e), "data": []}


@app.post("/api/v1/layanan/upload-berkas-bantuan", tags=["Pelaku UMKM"], summary="Unggah Satu Berkas Bantuan")
async def upload_berkas_bantuan(file: UploadFile = File(...)):
    try:
        file_url = await upload_file_to_supabase(
            file,
            folder="bantuan",
            max_size=4 * 1024 * 1024,
        )
        return {
            "status": "success",
            "url": file_url,
            "data": {"file_url": file_url},
        }
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error Upload Berkas Bantuan: {str(e)}")
        raise HTTPException(
            status_code=400,
            detail=f"Gagal mengunggah berkas bantuan: {str(e)}"
        )


@app.post("/api/v1/layanan/pengajuan-bantuan", tags=["Pelaku UMKM"], status_code=status.HTTP_201_CREATED, summary="Ajukan Bantuan")
async def ajukan_bantuan(
    nik: str = Form(...),
    nama_lengkap: str = Form(...),
    email: str = Form(...),
    nomor_whatsapp: str = Form(...),
    nama_usaha: str = Form(...),
    kategori_usaha: str = Form(...),
    jumlah_dana: str = Form(...),
    tujuan_penggunaan: str = Form(...),
    nib: Optional[str] = Form(None),
    file_ktp: Optional[UploadFile] = File(None),
    file_kk: Optional[UploadFile] = File(None),
    file_nib: Optional[UploadFile] = File(None),
    file_proposal: Optional[UploadFile] = File(None),
    file_ktp_url: Optional[str] = Form(None),
    file_kk_url: Optional[str] = Form(None),
    file_nib_url: Optional[str] = Form(None),
    file_proposal_url: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    if not re.fullmatch(r"^\d{16}$", nik):
        raise HTTPException(status_code=400, detail="NIK harus 16 digit angka.")

    prefix_url_bantuan = (
        f"{SUPABASE_URL.rstrip('/')}/storage/v1/object/public/{BUCKET_NAME}/bantuan/"
    )
    berkas_masuk = {
        "file_ktp": (file_ktp, file_ktp_url, True),
        "file_kk": (file_kk, file_kk_url, False),
        "file_nib": (file_nib, file_nib_url, False),
        "file_proposal": (file_proposal, file_proposal_url, False),
    }
    for nama_berkas, (file, file_url, wajib) in berkas_masuk.items():
        if wajib and not file and not file_url:
            raise HTTPException(status_code=400, detail=f"Berkas {nama_berkas} wajib diunggah.")
        if file_url and not file_url.startswith(prefix_url_bantuan):
            raise HTTPException(status_code=400, detail=f"URL {nama_berkas} bukan berkas bantuan yang valid.")

    try:
        user = db.query(models.User).filter(models.User.nik == nik).first()
        if not user:
            last_u = db.query(models.User).order_by(models.User.id.desc()).first()
            next_user_id = (last_u.id + 1) if (last_u and last_u.id) else 1

            user = models.User(
                id=next_user_id,
                nik=nik,
                nama_lengkap=nama_lengkap,
                email=email,
                password=hash_password("default12345"),
                nomor_whatsapp=nomor_whatsapp,
                role="umum",
                is_verified=True
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        async def url_berkas_bantuan(nama_berkas):
            file, file_url, wajib = berkas_masuk[nama_berkas]
            if file_url:
                return file_url
            if file:
                return await upload_file_to_supabase(file, folder="bantuan")
            return "" if not wajib else None

        url_ktp, url_kk, url_nib, url_proposal = await asyncio.gather(
            url_berkas_bantuan("file_ktp"),
            url_berkas_bantuan("file_kk"),
            url_berkas_bantuan("file_nib"),
            url_berkas_bantuan("file_proposal"),
        )

        last_bantuan = db.query(models.PengajuanBantuan).order_by(models.PengajuanBantuan.id.desc()).first()
        next_bantuan_id = (last_bantuan.id + 1) if (last_bantuan and last_bantuan.id) else 1

        no_pengajuan = f"ONT-2026-{uuid.uuid4().hex[:4].upper()}"
        pengajuan = models.PengajuanBantuan(
            id=next_bantuan_id,
            nomor_pengajuan=no_pengajuan,
            user_id=user.id,
            nama_usaha=nama_usaha,
            kategori_usaha=kategori_usaha,
            nib=nib or "",
            jumlah_dana=str(jumlah_dana),
            tujuan_penggunaan=tujuan_penggunaan,
            file_ktp=url_ktp or "",
            file_kk=url_kk or "",
            file_nib=url_nib or "",
            file_proposal=url_proposal or "",
            status="Menunggu Verifikasi"
        )
        db.add(pengajuan)
        db.commit()
        db.refresh(pengajuan)

        return {
            "status": "success",
            "message": "Permohonan bantuan berhasil diajukan!",
            "nomor_pengajuan": no_pengajuan
        }

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        print(f"Error Pengajuan Bantuan: {str(e)}")
        raise HTTPException(status_code=400, detail=f"Gagal memproses permohonan bantuan: {str(e)}")


@app.post("/api/v1/layanan/upload-berkas-sertifikasi", tags=["Pelaku UMKM"], summary="Unggah Satu Berkas Sertifikasi")
async def upload_berkas_sertifikasi_v1(file: UploadFile = File(...)):
    try:
        file_url = await upload_file_to_supabase(
            file,
            folder="sertifikasi",
            max_size=4 * 1024 * 1024,
        )
        return {
            "status": "success",
            "url": file_url,
            "data": {"file_url": file_url},
        }
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error Upload Berkas Sertifikasi: {str(e)}")
        raise HTTPException(
            status_code=400,
            detail=f"Gagal mengunggah berkas sertifikasi: {str(e)}"
        )


@app.post("/api/v1/layanan/pengajuan-sertifikasi", tags=["Pelaku UMKM"], status_code=status.HTTP_201_CREATED, summary="Ajukan Sertifikasi")
async def ajukan_sertifikasi(
    nik: str = Form(...),
    nama_lengkap: str = Form(...),
    email: str = Form(...),
    nomor_whatsapp: str = Form(...),
    nama_usaha: str = Form(...),
    nama_produk: str = Form(...),
    jenis_sertifikasi: str = Form(...),
    deskripsi_produk: str = Form(...),
    nib: Optional[str] = Form(None),
    file_ktp: Optional[UploadFile] = File(None),
    file_foto_produk: Optional[UploadFile] = File(None),
    file_dokumen_pendukung: Optional[UploadFile] = File(None),
    file_ktp_url: Optional[str] = Form(None),
    file_foto_produk_url: Optional[str] = Form(None),
    file_dokumen_pendukung_url: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    if not re.fullmatch(r"^\d{16}$", nik):
        raise HTTPException(status_code=400, detail="NIK harus 16 digit angka.")

    prefix_url_sertif = (
        f"{SUPABASE_URL.rstrip('/')}/storage/v1/object/public/{BUCKET_NAME}/sertifikasi/"
    )
    berkas_masuk = {
        "file_ktp": (file_ktp, file_ktp_url, True),
        "file_foto_produk": (file_foto_produk, file_foto_produk_url, True),
        "file_dokumen_pendukung": (file_dokumen_pendukung, file_dokumen_pendukung_url, False),
    }
    for nama_berkas, (file, file_url, wajib) in berkas_masuk.items():
        if wajib and not file and not file_url:
            raise HTTPException(status_code=400, detail=f"Berkas {nama_berkas} wajib diunggah.")
        if file_url and not file_url.startswith(prefix_url_sertif):
            raise HTTPException(status_code=400, detail=f"URL {nama_berkas} bukan berkas sertifikasi yang valid.")

    try:
        user = db.query(models.User).filter(models.User.nik == nik).first()
        if not user:
            last_u = db.query(models.User).order_by(models.User.id.desc()).first()
            next_user_id = (last_u.id + 1) if (last_u and last_u.id) else 1

            user = models.User(
                id=next_user_id,
                nik=nik,
                nama_lengkap=nama_lengkap,
                email=email,
                password=hash_password("default12345"),
                nomor_whatsapp=nomor_whatsapp,
                role="umum",
                is_verified=True
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        async def url_berkas_sertif(nama_berkas):
            file, file_url, wajib = berkas_masuk[nama_berkas]
            if file_url:
                return file_url
            if file:
                return await upload_file_to_supabase(file, folder="sertifikasi")
            return "" if not wajib else None

        url_ktp, url_foto_produk, url_pendukung = await asyncio.gather(
            url_berkas_sertif("file_ktp"),
            url_berkas_sertif("file_foto_produk"),
            url_berkas_sertif("file_dokumen_pendukung"),
        )

        last_sertif = db.query(models.PengajuanSertifikasi).order_by(models.PengajuanSertifikasi.id.desc()).first()
        next_sertif_id = (last_sertif.id + 1) if (last_sertif and last_sertif.id) else 1

        no_reg = f"SRT-2026-{uuid.uuid4().hex[:4].upper()}"
        sertifikasi = models.PengajuanSertifikasi(
            id=next_sertif_id,
            nomor_registrasi=no_reg,
            user_id=user.id,
            nama_usaha=nama_usaha,
            nama_produk=nama_produk,
            jenis_sertifikasi=jenis_sertifikasi,
            deskripsi_produk=deskripsi_produk,
            nib=nib or "",
            file_ktp=url_ktp or "",
            file_foto_produk=url_foto_produk or "",
            file_dokumen_pendukung=url_pendukung or "",
            status="Menunggu Verifikasi"
        )
        db.add(sertifikasi)
        db.commit()
        db.refresh(sertifikasi)

        return {"status": "success", "message": "Pengajuan sertifikasi berhasil!", "nomor_registrasi": no_reg}

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        print(f"Error Pengajuan Sertifikasi: {str(e)}")
        raise HTTPException(status_code=400, detail=f"Gagal memproses pendaftaran sertifikasi: {str(e)}")


# 4. UPLOAD STANDALONE

@app.post("/api/pelatihan/upload", tags=["Pelatihan"], summary="Upload Mandiri Berkas Pelatihan")
async def upload_berkas_pelatihan(file: UploadFile = File(...)):
    file_url = await upload_file_to_supabase(file, folder="pelatihan")
    return {
        "status": "success",
        "message": "Berkas pelatihan berhasil diunggah",
        "file_url": file_url
    }


@app.post("/api/sertifikasi/upload", tags=["Sertifikasi"], summary="Upload Mandiri Berkas Sertifikasi")
async def upload_berkas_sertifikasi(file: UploadFile = File(...)):
    file_url = await upload_file_to_supabase(file, folder="sertifikasi")
    return {
        "status": "success",
        "message": "Berkas sertifikasi berhasil diunggah",
        "file_url": file_url
    }


# 5. ADMIN DINAS & AUTENTIKASI ADMIN

@app.post("/api/v1/auth/admin/register", tags=["Admin Dinas"], status_code=status.HTTP_201_CREATED, summary="Registrasi Admin Dinas")
def register_admin(payload: RegisterAdminRequest, db: Session = Depends(get_db)):
    nip_clean = payload.nip.strip()
    email_clean = payload.email.strip().lower()

    if not re.fullmatch(r"^\d{18}$", nip_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="NIP tidak valid. Harus tepat 18 digit angka."
        )

    if not re.fullmatch(r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$", email_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Format email instansi tidak valid."
        )

    if len(payload.password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kata sandi admin minimal 8 karakter."
        )

    user_exist = db.query(models.User).filter(
        (models.User.nik == nip_clean) | (models.User.email == email_clean)
    ).first()

    if user_exist:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="NIP atau Email sudah terdaftar di sistem. Silakan langsung masuk."
        )

    try:
        last_u = db.query(models.User).order_by(models.User.id.desc()).first()
        next_user_id = (last_u.id + 1) if (last_u and last_u.id) else 1

        hashed_pwd = hash_password(payload.password)

        admin_baru = models.User(
            id=next_user_id,
            nik=nip_clean,
            nama_lengkap=f"{payload.nama.strip()} ({payload.jabatan.strip()})",
            email=email_clean,
            nomor_whatsapp="-",
            password=hashed_pwd,
            role="admin",
            is_verified=True,
            otp_code=None,
            otp_expires_at=None
        )

        db.add(admin_baru)
        db.commit()
        db.refresh(admin_baru)

        return {
            "status": "success",
            "message": "Pendaftaran akun Admin Dinas berhasil! Silakan masuk.",
            "data": {
                "id": admin_baru.id,
                "nip": admin_baru.nik,
                "nama": admin_baru.nama_lengkap,
                "email": admin_baru.email
            }
        }
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Gagal menyimpan akun admin ke database: {str(e)}"
        )


@app.post("/api/v1/auth/admin/login", tags=["Admin Dinas"], summary="Login Admin Dinas")
def login_admin(payload: LoginUserRequest, db: Session = Depends(get_db)):
    user = _authenticate_login(payload, "admin", db)

    return {
        "status": "success",
        "message": "Login Admin berhasil!",
        "data": {
            "id": user.id,
            "nip": user.nik,
            "nama": user.nama_lengkap,
            "email": user.email,
            "role": user.role
        }
    }


@app.get("/api/v1/admin/pengajuan", tags=["Admin Dinas"], summary="Get Semua Pengajuan")
def get_semua_pengajuan(status_filter: Optional[str] = Query(None), db: Session = Depends(get_db)):
    q = db.query(models.PengajuanBantuan)
    if status_filter:
        q = q.filter(models.PengajuanBantuan.status.ilike(f"%{status_filter}%"))
    return {"status": "success", "data": q.order_by(models.PengajuanBantuan.created_at.desc()).all()}


@app.get("/api/v1/admin/notifikasi", tags=["Admin Dinas"], summary="Get Jumlah Notifikasi Pengajuan Baru")
def get_notifikasi_admin(db: Session = Depends(get_db)):
    pelatihan = db.query(models.PendaftaranPelatihan).filter(
        models.PendaftaranPelatihan.status == "Terdaftar"
    ).count()
    bantuan = db.query(models.PengajuanBantuan).filter(
        models.PengajuanBantuan.status == "Menunggu Verifikasi"
    ).count()
    sertifikasi = db.query(models.PengajuanSertifikasi).filter(
        models.PengajuanSertifikasi.status == "Menunggu Verifikasi"
    ).count()

    return {
        "status": "success",
        "data": {
            "pelatihan": pelatihan,
            "bantuan": bantuan,
            "sertifikasi": sertifikasi,
            "total": pelatihan + bantuan + sertifikasi,
        },
    }


@app.get("/api/v1/admin/pelatihan", tags=["Admin Dinas"], summary="Get Semua Pendaftaran Pelatihan")
def get_semua_pendaftaran_pelatihan(db: Session = Depends(get_db)):
    rows = db.query(
        models.PendaftaranPelatihan,
        models.User.nama_lengkap,
        models.User.email,
        models.User.nomor_whatsapp,
    ).outerjoin(
        models.User,
        models.PendaftaranPelatihan.user_id == models.User.id
    ).order_by(
        models.PendaftaranPelatihan.tanggal_daftar.desc(),
        models.PendaftaranPelatihan.id.desc(),
    ).all()

    data = [
        {
            "id": pendaftaran.id,
            "user_id": pendaftaran.user_id,
            "nama_pemohon": nama_pemohon,
            "email": email,
            "nomor_whatsapp": nomor_whatsapp,
            "id_pelatihan": pendaftaran.id_pelatihan,
            "judul_pelatihan": pendaftaran.judul_pelatihan,
            "kategori": pendaftaran.kategori,
            "penyelenggara": pendaftaran.penyelenggara,
            "metode_belajar": pendaftaran.metode_belajar,
            "status": pendaftaran.status,
            "file_syarat": pendaftaran.file_syarat,
            "tanggal_daftar": pendaftaran.tanggal_daftar,
        }
        for pendaftaran, nama_pemohon, email, nomor_whatsapp in rows
    ]
    return {"status": "success", "data": data}


@app.patch("/api/v1/admin/pelatihan/{pendaftaran_id}", tags=["Admin Dinas"], summary="Perbarui Status Pendaftaran Pelatihan")
def perbarui_status_pendaftaran_pelatihan(
    pendaftaran_id: int,
    payload: UpdatePelatihanStatusRequest,
    db: Session = Depends(get_db),
):
    allowed_statuses = {"Terdaftar", "Diproses", "Disetujui", "Ditolak"}
    if payload.status not in allowed_statuses:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Status pendaftaran pelatihan tidak valid."
        )

    pendaftaran = db.query(models.PendaftaranPelatihan).filter(
        models.PendaftaranPelatihan.id == pendaftaran_id
    ).first()
    if not pendaftaran:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pendaftaran pelatihan tidak ditemukan."
        )

    pendaftaran.status = payload.status
    db.commit()
    return {
        "status": "success",
        "message": "Status pendaftaran pelatihan berhasil diperbarui.",
        "data": {"id": pendaftaran.id, "status": pendaftaran.status},
    }


@app.patch("/api/v1/admin/pengajuan/{pengajuan_id}", tags=["Admin Dinas"], summary="Verifikasi Pengajuan")
def verifikasi_pengajuan(pengajuan_id: int, payload: VerifikasiRequest, db: Session = Depends(get_db)):
    pengajuan = db.query(models.PengajuanBantuan).filter(models.PengajuanBantuan.id == pengajuan_id).first()
    if not pengajuan:
        raise HTTPException(status_code=404, detail="Data tidak ditemukan.")
    status_sebelumnya = pengajuan.status
    catatan_sebelumnya = pengajuan.catatan_admin
    pengajuan.status = payload.status
    pengajuan.catatan_admin = payload.catatan_admin
    if status_sebelumnya != payload.status or catatan_sebelumnya != payload.catatan_admin:
        catat_riwayat_status(
            db, "bantuan", pengajuan.id, status_sebelumnya, payload.status, payload.catatan_admin
        )
    db.commit()
    return {"status": "success", "message": "Status berhasil diperbarui."}


@app.get("/api/v1/admin/sertifikasi", tags=["Admin Dinas"], summary="Get Semua Sertifikasi")
def get_semua_sertifikasi(status_filter: Optional[str] = Query(None), db: Session = Depends(get_db)):
    q = db.query(models.PengajuanSertifikasi)
    if status_filter:
        q = q.filter(models.PengajuanSertifikasi.status.ilike(f"%{status_filter}%"))
    return {"status": "success", "data": q.order_by(models.PengajuanSertifikasi.created_at.desc()).all()}


@app.patch("/api/v1/admin/sertifikasi/{sertifikasi_id}", tags=["Admin Dinas"], summary="Verifikasi Sertifikasi")
def verifikasi_sertifikasi(sertifikasi_id: int, payload: VerifikasiRequest, db: Session = Depends(get_db)):
    sertifikasi = db.query(models.PengajuanSertifikasi).filter(models.PengajuanSertifikasi.id == sertifikasi_id).first()
    if not sertifikasi:
        raise HTTPException(status_code=404, detail="Data tidak ditemukan.")
    status_sebelumnya = sertifikasi.status
    catatan_sebelumnya = sertifikasi.catatan_admin
    sertifikasi.status = payload.status
    sertifikasi.catatan_admin = payload.catatan_admin
    if status_sebelumnya != payload.status or catatan_sebelumnya != payload.catatan_admin:
        catat_riwayat_status(
            db, "sertifikasi", sertifikasi.id, status_sebelumnya, payload.status, payload.catatan_admin
        )
    db.commit()
    return {"status": "success", "message": "Status sertifikasi berhasil diperbarui."}


@app.get("/api/v1/layanan/riwayat/{jenis_pengajuan}/{pengajuan_id}", tags=["Pelaku UMKM"], summary="Ambil Status dan Riwayat Pengajuan")
def get_riwayat_pengajuan(
    jenis_pengajuan: str,
    pengajuan_id: int,
    user_id: int = Query(...),
    db: Session = Depends(get_db),
):
    model_by_type = {
        "bantuan": models.PengajuanBantuan,
        "sertifikasi": models.PengajuanSertifikasi,
        "pelatihan": models.PendaftaranPelatihan,
    }
    model = model_by_type.get(jenis_pengajuan)
    if model is None:
        raise HTTPException(status_code=404, detail="Jenis pengajuan tidak ditemukan.")

    pengajuan = db.query(model).filter(
        model.id == pengajuan_id,
        model.user_id == user_id,
    ).first()
    if pengajuan is None:
        raise HTTPException(status_code=404, detail="Pengajuan tidak ditemukan.")

    riwayat = []
    if jenis_pengajuan in {"bantuan", "sertifikasi"}:
        riwayat = db.query(models.RiwayatStatusPengajuan).filter(
            models.RiwayatStatusPengajuan.jenis_pengajuan == jenis_pengajuan,
            models.RiwayatStatusPengajuan.pengajuan_id == pengajuan_id,
        ).order_by(models.RiwayatStatusPengajuan.changed_at.asc()).all()

    data_pengajuan = {
        "id": pengajuan.id,
        "status": pengajuan.status,
        "catatan_admin": getattr(pengajuan, "catatan_admin", None),
        "created_at": getattr(pengajuan, "created_at", None),
        "tanggal_daftar": getattr(pengajuan, "tanggal_daftar", None),
        "nomor_pengajuan": getattr(pengajuan, "nomor_pengajuan", None),
        "nomor_registrasi": getattr(pengajuan, "nomor_registrasi", None),
    }

    return {
        "status": "success",
        "data": {
            "pengajuan": data_pengajuan,
            "riwayat": riwayat,
        },
    }


@app.get("/api/v1/admin/users", tags=["Admin Dinas"], summary="Get Semua Akun Pengguna")
def get_semua_user(db: Session = Depends(get_db)):
    users = db.query(models.User).order_by(models.User.id.desc()).all()
    data = []
    for u in users:
        data.append({
            "id": u.id,
            "nik": u.nik,
            "nama": u.nama_lengkap,
            "email": u.email,
            "telp": u.nomor_whatsapp,
            "role": u.role or "umum",
            "is_verified": getattr(u, "is_verified", True),
            "instansi": "Pelaku UMKM Jawa Barat" if u.role == "umum" else "Dinas"
        })
    return {"status": "success", "data": data}


app = app