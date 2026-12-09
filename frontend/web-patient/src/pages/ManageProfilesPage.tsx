import { useCallback, useEffect, useState } from 'react';
import {
  Pencil, Trash2, User, Save, X, ChevronDown, ChevronUp,
} from 'lucide-react';
import { patientApi } from '../services/api';
import type { PatientProfile, PatientProfileUpdate } from '../types/api';

interface ManageProfilesPageProps {
  token: string;
}

type EditState = {
  patientId: string;
  full_name: string;
  phone_number: string;
  date_of_birth: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  address: string;
  email: string;
  id_card_number: string;
};

const GENDER_LABEL: Record<string, string> = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' };

/** Trang quản lý hồ sơ người thân: xem, chỉnh sửa, xóa hồ sơ không phải chính chủ. */
export function ManageProfilesPage({ token }: ManageProfilesPageProps) {
  const [profiles, setProfiles] = useState<PatientProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Tải danh sách hồ sơ
  const loadProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const all = await patientApi.profiles(token);
      // Chỉ hiển thị hồ sơ người thân (không phải chính chủ)
      setProfiles(all.filter((p) => !p.is_account_owner));
    } catch {
      setError('Không tải được danh sách hồ sơ. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void loadProfiles(); }, [loadProfiles]);

  // Mở form chỉnh sửa cho hồ sơ
  const startEdit = (p: PatientProfile) => {
    setEditState({
      patientId: p.id,
      full_name: p.full_name,
      phone_number: p.phone_number,
      date_of_birth: p.date_of_birth,
      gender: p.gender,
      address: p.address ?? '',
      email: p.email ?? '',
      id_card_number: p.id_card_number ?? '',
    });
    setError(null);
  };

  const cancelEdit = () => setEditState(null);

  // Lưu chỉnh sửa
  const handleSave = async () => {
    if (!editState) return;
    setSaving(true);
    setError(null);
    try {
      const payload: PatientProfileUpdate = {
        full_name: editState.full_name.trim() || undefined,
        phone_number: editState.phone_number.trim() || undefined,
        date_of_birth: editState.date_of_birth || undefined,
        gender: editState.gender,
        address: editState.address.trim() || undefined,
        email: editState.email.trim() || undefined,
        id_card_number: editState.id_card_number.trim() || undefined,
      };
      await patientApi.updateRelativeProfile(token, editState.patientId, payload);
      setEditState(null);
      void loadProfiles();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message;
      setError(msg ?? 'Lưu thất bại. Vui lòng kiểm tra lại.');
    } finally {
      setSaving(false);
    }
  };

  // Xóa hồ sơ
  const handleDelete = async (patientId: string) => {
    setDeletingId(patientId);
    setError(null);
    try {
      await patientApi.deleteRelativeProfile(token, patientId);
      setConfirmDeleteId(null);
      void loadProfiles();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message;
      setError(msg ?? 'Xóa thất bại. Hồ sơ có thể còn lịch hẹn chưa hoàn thành.');
    } finally {
      setDeletingId(null);
    }
  };

  const toggleExpand = (id: string) =>
    setExpandedId((prev) => (prev === id ? null : id));

  return (
    <div className="space-y-5">
      {/* Tiêu đề trang */}
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Quản lý hồ sơ người thân</h1>
        <p className="text-xs text-slate-500 mt-0.5">Chỉnh sửa hoặc xóa hồ sơ người thân trong tài khoản</p>
      </div>

      {/* Thông báo lỗi chung */}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex items-start gap-2">
          <span className="mt-0.5 shrink-0">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      )}

      {/* Trống */}
      {!loading && profiles.length === 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center">
          <User size={36} className="mx-auto mb-3 text-slate-300" />
          <p className="font-semibold text-slate-700">Chưa có hồ sơ người thân</p>
          <p className="mt-1 text-xs text-slate-500">
            Thêm hồ sơ người thân từ mục <strong>Hồ sơ sức khoẻ</strong>.
          </p>
        </div>
      )}

      {/* Danh sách hồ sơ */}
      {!loading && profiles.map((p) => {
        const isExpanded = expandedId === p.id;
        const isEditing = editState?.patientId === p.id;

        return (
          <div
            key={p.id}
            className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
          >
            {/* Header card — click để mở/đóng */}
            <button
              type="button"
              className="flex w-full items-center gap-3 p-4 text-left"
              onClick={() => !isEditing && toggleExpand(p.id)}
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
                <User size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900 truncate">{p.full_name}</p>
                <p className="text-xs text-slate-500">
                  {GENDER_LABEL[p.gender] ?? p.gender} · {p.date_of_birth} · {p.phone_number}
                </p>
                <p className="text-xs font-mono text-blue-700">{p.patient_code}</p>
              </div>
              {!isEditing && (
                isExpanded ? <ChevronUp size={18} className="text-slate-400 shrink-0" /> : <ChevronDown size={18} className="text-slate-400 shrink-0" />
              )}
            </button>

            {/* Form chỉnh sửa */}
            {isEditing && editState && (
              <div className="border-t border-slate-100 p-4 space-y-3">
                <LabelInput label="Họ và tên" value={editState.full_name}
                  onChange={(v) => setEditState({ ...editState, full_name: v })} />
                <LabelInput label="Số điện thoại" type="tel" value={editState.phone_number}
                  onChange={(v) => setEditState({ ...editState, phone_number: v })} />
                <LabelInput label="Ngày sinh" type="date" value={editState.date_of_birth}
                  onChange={(v) => setEditState({ ...editState, date_of_birth: v })} />
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Giới tính</label>
                  <select
                    value={editState.gender}
                    onChange={(e) => setEditState({ ...editState, gender: e.target.value as EditState['gender'] })}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                    <option value="OTHER">Khác</option>
                  </select>
                </div>
                <LabelInput label="Địa chỉ" value={editState.address}
                  onChange={(v) => setEditState({ ...editState, address: v })} />
                <LabelInput label="Email" type="email" value={editState.email}
                  onChange={(v) => setEditState({ ...editState, email: v })} />
                <LabelInput label="Số CCCD / Hộ chiếu" value={editState.id_card_number}
                  onChange={(v) => setEditState({ ...editState, id_card_number: v })} />
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="primary-button flex-1"
                  >
                    <Save size={15} />
                    <span>{saving ? 'Đang lưu…' : 'Lưu thay đổi'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cancelEdit}
                    disabled={saving}
                    className="secondary-button"
                  >
                    <X size={15} />
                    <span>Huỷ</span>
                  </button>
                </div>
              </div>
            )}

            {/* Chi tiết mở rộng (không đang edit) */}
            {isExpanded && !isEditing && (
              <div className="border-t border-slate-100 p-4 space-y-1 text-sm text-slate-600">
                {p.id_card_number && <p><span className="font-medium">CCCD:</span> {p.id_card_number}</p>}
                {p.address && <p><span className="font-medium">Địa chỉ:</span> {p.address}</p>}
                {p.email && <p><span className="font-medium">Email:</span> {p.email}</p>}

                {/* Xác nhận xóa */}
                {confirmDeleteId === p.id ? (
                  <div className="mt-3 rounded-xl bg-red-50 border border-red-200 p-3 space-y-2">
                    <p className="text-sm font-semibold text-red-700">
                      Xác nhận xóa hồ sơ <strong>{p.full_name}</strong>?
                    </p>
                    <p className="text-xs text-red-600">Hành động này không thể hoàn tác. Hồ sơ có lịch hẹn còn hiệu lực sẽ không xóa được.</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDelete(p.id)}
                        disabled={deletingId === p.id}
                        className="flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                        {deletingId === p.id ? 'Đang xóa…' : 'Xác nhận xóa'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="secondary-button"
                      >
                        Huỷ
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(p)}
                      className="secondary-button"
                    >
                      <Pencil size={14} />
                      <span>Chỉnh sửa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(p.id)}
                      className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-100"
                    >
                      <Trash2 size={14} />
                      <span>Xóa hồ sơ</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Component input có nhãn tái sử dụng nội bộ. */
function LabelInput({
  label, value, onChange, type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
    </div>
  );
}
