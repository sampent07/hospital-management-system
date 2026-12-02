import React, { useState } from 'react';
import {
  Building2,
  MapPin,
  Phone,
  Mail,
  ShieldCheck,
  Users,
  CalendarCheck,
  Clock,
  Briefcase,
  Edit3,
  Send,
  X,
  AlertCircle
} from 'lucide-react';
import { CompanyProfileUpdateRequest, PatientUser } from '../types';
import {
  cancelCompanyProfileUpdateRequest,
  getCompanyMemberships,
  getCorporateBookings,
  getCorporateParticipants,
  getPartnerCompanies,
  getPendingCompanyProfileRequest,
  submitCompanyProfileUpdateRequest
} from '../utils/corporateStore';

interface CorporateProfileViewProps {
  currentUser: PatientUser;
  onNotify?: (message: string, title?: string) => void;
}

/** Định dạng thời gian gửi yêu cầu UTC (ISO 8601) sang giờ địa phương */
function formatSubmittedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

export const CorporateProfileView: React.FC<CorporateProfileViewProps> = ({
  currentUser,
  onNotify
}) => {
  const companyId = currentUser.companyId || 'comp-smartopd';
  const company = getPartnerCompanies().find((c) => c.id === companyId);
  const memberships = getCompanyMemberships().filter((m) => m.companyId === companyId);
  const approvedCount = memberships.filter((m) => m.status === 'APPROVED').length;
  const pendingCount = memberships.filter((m) => m.status === 'PENDING').length;

  const bookings = getCorporateBookings(companyId);
  const bookingCodes = new Set(bookings.map((b) => b.bookingCode));
  const participants = getCorporateParticipants().filter((p) => bookingCodes.has(p.bookingCode));
  const examinedCount = participants.filter((p) => p.examStatus === 'EXAMINED').length;

  const defaultCompanyName =
    currentUser.companyName || company?.name || 'Doanh Nghiệp Đối Tác Smart OPD';
  const defaultTaxCode = currentUser.taxCode || company?.taxCode || '0315678901';
  const defaultIndustry = company?.industry || 'Công nghệ thông tin & Dịch vụ';
  const defaultContactPerson = currentUser.fullName || company?.contactPerson || '';
  const defaultContactPhone = currentUser.phone || company?.contactPhone || '';
  const defaultContactEmail = currentUser.email || company?.contactEmail || 'hr@smartopd.vn';
  const defaultAddress = company?.address || 'Quận 7, TP. Hồ Chí Minh';

  const [pendingRequest, setPendingRequest] = useState<CompanyProfileUpdateRequest | null>(() =>
    getPendingCompanyProfileRequest(companyId)
  );
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // State biểu mẫu chỉnh sửa gửi Admin xét duyệt
  const [companyName, setCompanyName] = useState<string>(defaultCompanyName);
  const [taxCode, setTaxCode] = useState<string>(defaultTaxCode);
  const [industry, setIndustry] = useState<string>(defaultIndustry);
  const [contactPerson, setContactPerson] = useState<string>(defaultContactPerson);
  const [contactPhone, setContactPhone] = useState<string>(defaultContactPhone);
  const [contactEmail, setContactEmail] = useState<string>(defaultContactEmail);
  const [address, setAddress] = useState<string>(defaultAddress);
  const [reasonNote, setReasonNote] = useState<string>('');

  const handleOpenEdit = () => {
    setFormError(null);
    // Nếu đang có yêu cầu chờ duyệt thì nạp lại nội dung đã gửi để tiện chỉnh sửa tiếp
    setCompanyName(pendingRequest?.companyName || defaultCompanyName);
    setTaxCode(pendingRequest?.taxCode || defaultTaxCode);
    setIndustry(pendingRequest?.industry || defaultIndustry);
    setContactPerson(pendingRequest?.contactPerson || defaultContactPerson);
    setContactPhone(pendingRequest?.contactPhone || defaultContactPhone);
    setContactEmail(pendingRequest?.contactEmail || defaultContactEmail);
    setAddress(pendingRequest?.address || defaultAddress);
    setReasonNote(pendingRequest?.reasonNote || '');
    setIsEditing(true);
  };

  const handleSubmitUpdateRequest = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (
      !companyName.trim() ||
      !taxCode.trim() ||
      !industry.trim() ||
      !contactPerson.trim() ||
      !contactPhone.trim() ||
      !contactEmail.trim() ||
      !address.trim()
    ) {
      setFormError('Vui lòng điền đầy đủ các thông tin doanh nghiệp bắt buộc.');
      return;
    }

    const req = submitCompanyProfileUpdateRequest({
      companyId,
      companyName: companyName.trim(),
      taxCode: taxCode.trim(),
      industry: industry.trim(),
      contactPerson: contactPerson.trim(),
      contactPhone: contactPhone.trim(),
      contactEmail: contactEmail.trim(),
      address: address.trim(),
      reasonNote: reasonNote.trim() || undefined,
      submittedBy: currentUser.fullName
    });

    setPendingRequest(req);
    setIsEditing(false);
    onNotify?.(
      'Đã ghi nhận chỉnh sửa và gửi yêu cầu cập nhật thông tin doanh nghiệp tới Admin bệnh viện xét duyệt.',
      'Đã Gửi Yêu Cầu Tới Admin'
    );
  };

  const handleCancelPendingRequest = () => {
    cancelCompanyProfileUpdateRequest(companyId);
    setPendingRequest(null);
    onNotify?.('Đã hủy yêu cầu chỉnh sửa thông tin doanh nghiệp đang chờ duyệt.', 'Đã Hủy Yêu Cầu');
  };

  return (
    <div className="space-y-6 font-sans animate-in fade-in duration-200">
      {/* Header Thông Tin Doanh Nghiệp (Đã bỏ 4 nút điều hướng) */}
      <div className="bg-gradient-to-r from-indigo-700 via-blue-700 to-indigo-800 text-white p-6 sm:p-8 rounded-3xl shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/15 rounded-full text-xs font-bold border border-white/25">
            <Building2 className="w-3.5 h-3.5 text-amber-300" />
            <span>Tài Khoản Doanh Nghiệp Đối Tác</span>
          </div>
          <span className="font-mono text-xs font-bold bg-white/20 px-3 py-1 rounded-xl">
            Mã DN: {currentUser.patientCode}
          </span>
        </div>

        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            {defaultCompanyName}
          </h1>
          <p className="text-xs sm:text-sm text-blue-100 mt-1">
            {company?.description || 'Quản lý chương trình khám sức khỏe định kỳ và thành viên doanh nghiệp.'}
          </p>
        </div>
      </div>

      {/* Thống kê tổng quan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-blue-600" />
            <span>Nhân Viên Đã Tham Gia</span>
          </div>
          <div className="text-2xl font-black text-slate-900">{approvedCount}</div>
          <div className="text-[11px] text-emerald-600 font-semibold">Đã được HR phê duyệt</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>Chờ Phê Duyệt</span>
          </div>
          <div className="text-2xl font-black text-amber-600">{pendingCount}</div>
          <div className="text-[11px] text-slate-500">Yêu cầu xin tham gia</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
            <CalendarCheck className="w-3.5 h-3.5 text-indigo-600" />
            <span>Đợt Khám Đã Đăng Ký</span>
          </div>
          <div className="text-2xl font-black text-indigo-700">{bookings.length}</div>
          <div className="text-[11px] text-slate-500">Gói khám đoàn Smart OPD</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Lượt Nhân Viên Đã Khám</span>
          </div>
          <div className="text-2xl font-black text-emerald-600">
            {examinedCount}/{participants.length}
          </div>
          <div className="text-[11px] text-slate-500">Trên tổng số đã gán vào đợt</div>
        </div>
      </div>

      {/* Thông báo yêu cầu chỉnh sửa đang chờ Admin phê duyệt */}
      {pendingRequest && !isEditing && (
        <div className="bg-amber-50 border-2 border-amber-300 p-5 rounded-3xl space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 font-black text-sm">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Yêu Cầu Chỉnh Sửa Thông Tin Đang Chờ Admin Phê Duyệt</span>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 self-start sm:self-center">
              Đã gửi lúc: {formatSubmittedAt(pendingRequest.submittedAt)}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 bg-white/80 p-3.5 rounded-2xl border border-amber-200 text-slate-700">
            <div>
              <span className="text-slate-400">Tên DN đề xuất: </span>
              <strong className="text-slate-900">{pendingRequest.companyName}</strong>
            </div>
            <div>
              <span className="text-slate-400">Mã số thuế: </span>
              <strong className="font-mono text-slate-900">{pendingRequest.taxCode}</strong>
            </div>
            <div>
              <span className="text-slate-400">Lĩnh vực: </span>
              <strong className="text-slate-900">{pendingRequest.industry}</strong>
            </div>
            <div>
              <span className="text-slate-400">Đại diện HR & SĐT: </span>
              <strong className="text-slate-900">
                {pendingRequest.contactPerson} ({pendingRequest.contactPhone})
              </strong>
            </div>
            <div>
              <span className="text-slate-400">Email: </span>
              <strong className="text-slate-900">{pendingRequest.contactEmail}</strong>
            </div>
            <div>
              <span className="text-slate-400">Địa chỉ: </span>
              <strong className="text-slate-900">{pendingRequest.address}</strong>
            </div>
            {pendingRequest.reasonNote && (
              <div className="md:col-span-2 text-amber-900">
                <span className="text-slate-500">Ghi chú gửi Admin: </span>
                <strong>{pendingRequest.reasonNote}</strong>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCancelPendingRequest}
              className="px-3.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-xl font-bold cursor-pointer"
            >
              Rút Lại Yêu Cầu
            </button>
            <button
              type="button"
              onClick={handleOpenEdit}
              className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold cursor-pointer"
            >
              Chỉnh Sửa Lại Yêu Cầu
            </button>
          </div>
        </div>
      )}

      {/* Chi tiết & Chỉnh sửa thông tin pháp lý doanh nghiệp */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
            Thông Tin Hồ Sơ Doanh Nghiệp
          </h3>

          {!isEditing && (
            <button
              type="button"
              onClick={handleOpenEdit}
              className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Chỉnh Sửa Thông Tin Doanh Nghiệp</span>
            </button>
          )}
        </div>

        {isEditing ? (
          <form onSubmit={handleSubmitUpdateRequest} className="space-y-4 text-xs">
            <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-2xl text-indigo-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                Sau khi chỉnh sửa xong, bấm <strong>"Xác Nhận và Gửi Yêu Cầu Tới Admin"</strong>. Hồ sơ chính thức sẽ được cập nhật ngay khi Admin bệnh viện phê duyệt.
              </span>
            </div>

            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 font-semibold">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">
                  Tên Doanh Nghiệp <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Mã Số Thuế <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="text"
                  value={taxCode}
                  onChange={(e) => setTaxCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Lĩnh Vực Hoạt Động <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Đại Diện Phụ Trách (HR) <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="text"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Số Điện Thoại Liên Hệ <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Email Liên Hệ & Nhận Báo Cáo <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Địa Chỉ Trụ Sở Doanh Nghiệp <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  required
                />
              </div>

              <div className="md:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">
                  Ghi Chú / Lý Do Chỉnh Sửa Gửi Admin (tùy chọn):
                </label>
                <input
                  type="text"
                  value={reasonNote}
                  onChange={(e) => setReasonNote(e.target.value)}
                  placeholder="Ví dụ: Cập nhật người phụ trách HR và địa chỉ văn phòng mới..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Hủy</span>
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Send className="w-4 h-4" />
                <span>Xác Nhận và Gửi Yêu Cầu Tới Admin</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
              <span className="text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                Mã Số Thuế:
              </span>
              <strong className="text-sm font-mono text-slate-900 block">
                {defaultTaxCode}
              </strong>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
                Lĩnh Vực Hoạt Động:
              </span>
              <strong className="text-sm text-slate-900 block">
                {defaultIndustry}
              </strong>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-emerald-600" />
                Đại Diện Phụ Trách (HR):
              </span>
              <strong className="text-sm text-slate-900 block">{defaultContactPerson}</strong>
              <span className="text-blue-700 font-semibold">{defaultContactPhone}</span>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-indigo-600" />
                Email Liên Hệ & Nhận Báo Cáo:
              </span>
              <strong className="text-sm text-slate-900 block">
                {defaultContactEmail}
              </strong>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 space-y-1 md:col-span-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-500" />
                Địa Chỉ Trụ Sở Doanh Nghiệp:
              </span>
              <strong className="text-sm text-slate-900 block">
                {defaultAddress}
              </strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
