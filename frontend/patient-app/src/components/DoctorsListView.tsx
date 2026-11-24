import React, { useState } from 'react';
import {
  Stethoscope,
  Calendar,
  Clock,
  MapPin,
  Star,
  Award,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  Building2,
  CheckCircle2,
  UserCheck
} from 'lucide-react';
import { DoctorItem, DayOfWeek } from '../types';

interface DoctorsListViewProps {
  onBookDoctor?: (doctor: DoctorItem) => void;
}

// Danh sách bác sĩ tiêu biểu của bệnh viện
export const mockDoctors: DoctorItem[] = [
  {
    id: 'doc-nam',
    fullName: 'BSCKII. Trần Hoàng Nam',
    title: 'Bác sĩ Chuyên Khoa II • Trưởng Khoa Tiêu Hóa & Gan Mật',
    age: 48,
    gender: 'Nam',
    specialty: 'Tiêu Hóa, Gan Mật & Nội Soi Can Thiệp',
    specialtyCode: 'GASTRO',
    roomNumber: 'Phòng 204 (Tầng 2 - Khoa Tiêu Hóa)',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    facilityId: 'CS1',
    experienceYears: 22,
    previousWorkplace: 'Nguyên Phó Trưởng Khoa Tiêu Hóa - BV Chợ Rẫy',
    strengths: [
      'Viêm loét dạ dày - tá tràng & vi khuẩn HP',
      'Nội soi tiêu hóa không đau KTS',
      'Tầm soát ung thư dạ dày - đại tràng sớm',
      'Bệnh lý viêm gan B/C & xơ gan'
    ],
    scheduledDays: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
    scheduledHours: 'Sáng: 07:30 - 11:30 • Chiều: 13:30 - 16:30',
    rating: 4.95,
    consultationFee: 300000,
    avatarIcon: '👨‍⚕️'
  },
  {
    id: 'doc-hau',
    fullName: 'TS.BS. Nguyễn Văn Hậu',
    title: 'Tiến sĩ Y Khoa • Trưởng Khoa Tim Mạch Can Thiệp',
    age: 52,
    gender: 'Nam',
    specialty: 'Tim Mạch, Huyết Áp & Lồng Ngực',
    specialtyCode: 'CARDIO',
    roomNumber: 'Phòng 105 (Tầng 1 - Khoa Tim Mạch)',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    facilityId: 'CS1',
    experienceYears: 26,
    previousWorkplace: 'Tu nghiệp Tim Mạch Can Thiệp tại Viện Tim TP.HCM & BV Đại học Paris',
    strengths: [
      'Tăng huyết áp kháng trị & rối loạn nhịp tim',
      'Bệnh mạch vành & tầm soát nguy cơ đột quỵ',
      'Siêu âm tim Doppler màu 4D',
      'Hồi sức cấp cứu tim mạch kỹ thuật cao'
    ],
    scheduledDays: ['MONDAY', 'THURSDAY', 'SATURDAY'],
    scheduledHours: 'Sáng: 07:30 - 11:30 • Chiều: 13:30 - 16:30 (Thứ 7: Khám Sáng)',
    rating: 4.98,
    consultationFee: 350000,
    avatarIcon: '👨‍⚕️'
  },
  {
    id: 'doc-vinh',
    fullName: 'ThS.BS. Lê Quang Vinh',
    title: 'Thạc sĩ Bác sĩ • Phó Trưởng Khoa Chẩn Đoán Hình Ảnh',
    age: 42,
    gender: 'Nam',
    specialty: 'Chẩn Đoán Hình Ảnh & Siêu Âm Kỹ Thuật Cao',
    specialtyCode: 'IMAGING',
    roomNumber: 'Phòng CĐHA-01 (Tầng 1 - Khu Chẩn Đoán)',
    facilityName: 'Cơ sở 1 (Quận 7) & Cơ sở 2 (Quận 3)',
    facilityId: 'CS1',
    experienceYears: 17,
    previousWorkplace: 'Giảng viên Bộ môn Chẩn đoán Hình ảnh - ĐHYD TP.HCM',
    strengths: [
      'Siêu âm đàn hồi mô gan, tuyến giáp & tuyến vú',
      'Đọc & phân tích phim CT đa dãy, MRI 1.5 Tesla',
      'Chụp X-quang kỹ thuật số liều tia thấp PACS',
      'Siêu âm mạch máu chi dưới & Doppler động mạch cảnh'
    ],
    scheduledDays: ['TUESDAY', 'THURSDAY', 'SUNDAY'],
    scheduledHours: 'Sáng: 07:30 - 11:30 • Chiều: 13:30 - 16:30 (Chủ Nhật: Khám Sáng)',
    rating: 4.92,
    consultationFee: 250000,
    avatarIcon: '👨‍⚕️'
  },
  {
    id: 'doc-lan',
    fullName: 'BSCKI. Nguyễn Thị Lan',
    title: 'Bác sĩ Chuyên Khoa I • Bác sĩ Điều Trị Khoa Nội Tiết & Chuyển Hóa',
    age: 40,
    gender: 'Nữ',
    specialty: 'Nội Tiết, Đái Tháo Đường & Tuyến Giáp',
    specialtyCode: 'ENDOCRINE',
    roomNumber: 'Phòng 102 (Tầng 1 - Khoa Khám Tổng Quát)',
    facilityName: 'Cơ sở 2 (Quận 3) - Bệnh viện Đa khoa Trung tâm',
    facilityId: 'CS2',
    experienceYears: 15,
    previousWorkplace: 'Nguyên Bác sĩ Nội tiết BV Nhân Dân Gia Định',
    strengths: [
      'Kiểm soát & điều trị đái tháo đường Type 1, Type 2',
      'Rối loạn chuyển hóa mỡ máu & béo phì',
      'Bệnh lý tuyến giáp: Bướu nhân giáp, suy giáp, cường giáp',
      'Tư vấn dinh dưỡng y khoa chuyên sâu'
    ],
    scheduledDays: ['TUESDAY', 'FRIDAY'],
    scheduledHours: 'Sáng: 07:30 - 11:30 • Chiều: 13:30 - 16:30',
    rating: 4.94,
    consultationFee: 250000,
    avatarIcon: '👩‍⚕️'
  },
  {
    id: 'doc-thao',
    fullName: 'BSCKII. Lê Thị Thu Thảo',
    title: 'Bác sĩ Chuyên Khoa II • Trưởng Khoa Khám Sức Khỏe Doanh Nghiệp',
    age: 46,
    gender: 'Nữ',
    specialty: 'Nội Tổng Quát & Y Học Lao Động - Doanh Nghiệp',
    specialtyCode: 'OCCUPATIONAL',
    roomNumber: 'Phòng 201 (Tầng 2 - Khoa Khám Sức Khỏe Đoàn)',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    facilityId: 'CS1',
    experienceYears: 20,
    previousWorkplace: 'Trưởng ban Hội đồng Giám định Y khoa & Bệnh nghề nghiệp',
    strengths: [
      'Khám sức khỏe tổng quát định kỳ TT32/BYT',
      'Tầm soát bệnh lý văn phòng: Cột sống, mắt, căng thẳng',
      'Tầm soát sớm ung thư đa cơ quan',
      'Tư vấn gói khám sức khỏe phúc lợi cho doanh nghiệp'
    ],
    scheduledDays: ['WEDNESDAY', 'SATURDAY', 'SUNDAY'],
    scheduledHours: 'Sáng: 07:30 - 11:30 • Chiều: 13:30 - 16:30 (Cuối tuần: Sáng)',
    rating: 4.96,
    consultationFee: 280000,
    avatarIcon: '👩‍⚕️'
  }
];

// Danh mục các ngày trong tuần
const daysOfWeekList: Array<{ key: DayOfWeek; label: string; shortLabel: string; desc: string }> = [
  { key: 'MONDAY', label: 'Thứ Hai', shortLabel: 'T2', desc: 'Đầu tuần - Khám Tiêu Hóa & Tim Mạch' },
  { key: 'TUESDAY', label: 'Thứ Ba', shortLabel: 'T3', desc: 'Chẩn Đoán Hình Ảnh & Nội Tiết' },
  { key: 'WEDNESDAY', label: 'Thứ Tư', shortLabel: 'T4', desc: 'Tiêu Hóa & Khám Doanh Nghiệp' },
  { key: 'THURSDAY', label: 'Thứ Năm', shortLabel: 'T5', desc: 'Tim Mạch Can Thiệp & CĐHA' },
  { key: 'FRIDAY', label: 'Thứ Sáu', shortLabel: 'T6', desc: 'Tiêu Hóa, Gan Mật & Đái Tháo Đường' },
  { key: 'SATURDAY', label: 'Thứ Bảy', shortLabel: 'T7', desc: 'Tim Mạch & Khám Tổng Quát Cuối Tuần' },
  { key: 'SUNDAY', label: 'Chủ Nhật', shortLabel: 'CN', desc: 'Siêu Âm KTS & Tầm Soát Định Kỳ' }
];

export const DoctorsListView: React.FC<DoctorsListViewProps> = ({ onBookDoctor }) => {
  // Xác định thứ hiện tại trong tuần (Chủ nhật = 0, Thứ 2 = 1,...)
  const currentDayIndex = new Date().getDay();
  const defaultDayKey: DayOfWeek =
    currentDayIndex === 1 ? 'MONDAY' :
    currentDayIndex === 2 ? 'TUESDAY' :
    currentDayIndex === 3 ? 'WEDNESDAY' :
    currentDayIndex === 4 ? 'THURSDAY' :
    currentDayIndex === 5 ? 'FRIDAY' :
    currentDayIndex === 6 ? 'SATURDAY' : 'SUNDAY';

  // State chọn ngày xem lịch trực bác sĩ
  const [selectedDay, setSelectedDay] = useState<DayOfWeek | 'ALL'>(defaultDayKey);
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>('ALL');

  // Lọc danh sách bác sĩ tiêu biểu theo ngày (1 - 2 bác sĩ / ngày theo yêu cầu)
  const filteredDoctors = mockDoctors.filter((doc) => {
    const matchDay = selectedDay === 'ALL' ? true : doc.scheduledDays.includes(selectedDay);
    const matchSpecialty = selectedSpecialty === 'ALL' ? true : doc.specialtyCode === selectedSpecialty;
    return matchDay && matchSpecialty;
  });

  const activeDayInfo = daysOfWeekList.find((d) => d.key === selectedDay);

  return (
    <div className="space-y-6 font-sans animate-in fade-in duration-200">
      {/* 1. Header Giới Thiệu Chuyên Gia */}
      <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 text-white p-6 sm:p-8 rounded-3xl shadow-lg relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-80 opacity-10 pointer-events-none flex items-center justify-center">
          <Stethoscope className="w-64 h-64 text-white" />
        </div>

        <div className="relative z-10 max-w-2xl space-y-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider bg-white/20 backdrop-blur-md px-3 py-1 rounded-full flex items-center gap-1.5 border border-white/25">
              <Award className="w-3.5 h-3.5 text-yellow-300" />
              Đội Ngũ Bác Sĩ Tiêu Biểu Smart OPD
            </span>
            <span className="text-[11px] font-medium bg-emerald-500/80 px-2.5 py-1 rounded-full flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Trực Khám 7 Ngày Trong Tuần
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight leading-snug">
            Danh Sách Bác Sĩ & Lịch Trực Trong Tuần
          </h2>

          <p className="text-xs sm:text-sm text-blue-100 leading-relaxed">
            Mỗi ngày trong tuần, Bệnh viện bố trí từ <strong>1 - 2 Bác sĩ tiêu biểu</strong> thuộc các chuyên khoa trọng điểm (Tiêu hóa, Tim mạch, Nội tiết, CĐHA) trực tiếp thăm khám và tư vấn điều phối lộ trình cho bệnh nhân.
          </p>
        </div>
      </div>

      {/* 2. Bộ Lọc Theo Ngày Trong Tuần (Thứ 2 đến Chủ Nhật) */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border-2 border-blue-200 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-blue-100 text-blue-700 rounded-xl">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                Lịch Trực Bác Sĩ Tiêu Biểu Theo Ngày
              </h3>
              <p className="text-[11px] text-slate-500">
                Chọn ngày để xem 1 - 2 Bác sĩ chuyên khoa tiêu biểu đón tiếp trong ngày đó
              </p>
            </div>
          </div>

          {/* Nút xem tất cả */}
          <button
            type="button"
            onClick={() => setSelectedDay('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              selectedDay === 'ALL'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Xem Toàn Bộ Bác Sĩ
          </button>
        </div>

        {/* Thanh chọn 7 ngày trong tuần */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {daysOfWeekList.map((day) => {
            const isDaySelected = selectedDay === day.key;
            const isToday = defaultDayKey === day.key;
            // Đếm bác sĩ trực trong ngày
            const docsInDay = mockDoctors.filter((d) => d.scheduledDays.includes(day.key));

            return (
              <button
                key={day.key}
                type="button"
                onClick={() => setSelectedDay(day.key)}
                className={`p-3 rounded-2xl border-2 transition-all cursor-pointer text-left flex flex-col justify-between space-y-1.5 relative ${
                  isDaySelected
                    ? 'border-blue-600 bg-blue-50/80 shadow-md ring-2 ring-blue-500/20'
                    : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-black ${
                      isDaySelected ? 'text-blue-700' : 'text-slate-800'
                    }`}
                  >
                    {day.label}
                  </span>
                  {isToday && (
                    <span className="text-[9px] font-black bg-rose-500 text-white px-1.5 py-0.2 rounded-md">
                      Hôm nay
                    </span>
                  )}
                </div>

                <div className="text-[10px] text-slate-500 line-clamp-1 leading-tight">
                  {docsInDay.map((d) => d.fullName.replace(/^.*?\.\s*/, '')).join(', ')}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                  <span className="text-[10px] font-bold text-blue-900 bg-blue-100/70 px-1.5 py-0.5 rounded">
                    {docsInDay.length} Bác Sĩ
                  </span>
                  {isDaySelected && <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                </div>
              </button>
            );
          })}
        </div>

        {/* Bộ lọc chuyên khoa */}
        <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
          <span className="text-[11px] font-bold text-slate-400 mr-1">Chuyên khoa:</span>
          {[
            { code: 'ALL', label: 'Tất Cả Chuyên Khoa' },
            { code: 'GASTRO', label: 'Tiêu Hóa & Gan Mật' },
            { code: 'CARDIO', label: 'Tim Mạch Can Thiệp' },
            { code: 'IMAGING', label: 'Chẩn Đoán Hình Ảnh' },
            { code: 'ENDOCRINE', label: 'Nội Tiết & Đái Tháo Đường' },
            { code: 'OCCUPATIONAL', label: 'Khám Doanh Nghiệp' }
          ].map((sp) => (
            <button
              key={sp.code}
              type="button"
              onClick={() => setSelectedSpecialty(sp.code)}
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-xl transition-all cursor-pointer ${
                selectedSpecialty === sp.code
                  ? 'bg-blue-600 text-white shadow-2xs font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {sp.label}
            </button>
          ))}
        </div>

        {/* Lời dẫn ngày đang xem */}
        {selectedDay !== 'ALL' && activeDayInfo && (
          <div className="p-3 bg-blue-50/80 rounded-2xl border border-blue-200 text-xs text-blue-950 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                Đang xem bác sĩ tiêu biểu ngày <strong>{activeDayInfo.label}</strong> ({activeDayInfo.desc})
              </span>
            </div>
            <span className="text-[11px] font-bold text-blue-700 bg-white px-2.5 py-1 rounded-xl border border-blue-200 shrink-0 shadow-2xs">
              {filteredDoctors.length} Chuyên Gia Trực Tiếp Khám
            </span>
          </div>
        )}
      </div>

      {/* 3. Danh Sách Thẻ Bác Sĩ Tiêu Biểu */}
      <div className="space-y-4">
        {filteredDoctors.length === 0 ? (
          <div className="p-10 bg-white rounded-3xl border-2 border-slate-200 text-center space-y-2">
            <div className="text-3xl">🩺</div>
            <div className="text-sm font-bold text-slate-800">Không tìm thấy bác sĩ phù hợp</div>
            <p className="text-xs text-slate-500">
              Vui lòng chọn ngày khác trong tuần hoặc chọn Xem Toàn Bộ Bác Sĩ.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredDoctors.map((doc) => {
              return (
                <div
                  key={doc.id}
                  className="bg-white rounded-3xl border-2 border-blue-200 hover:border-blue-400 p-5 sm:p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4 group relative overflow-hidden"
                >
                  {/* Dải màu trang trí phía trên */}
                  <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-500" />

                  <div className="space-y-3.5">
                    {/* Hàng 1: Avatar + Tên + Học vị + Đánh giá */}
                    <div className="flex items-start gap-3.5">
                      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-100 border-2 border-blue-200 flex items-center justify-center text-2xl shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                        {doc.avatarIcon || '👨‍⚕️'}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-black uppercase tracking-wider text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-md">
                            Bác Sĩ Tiêu Biểu
                          </span>
                          <div className="flex items-center gap-1 text-[11px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                            <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                            <span>{doc.rating || 4.9}</span>
                          </div>
                        </div>

                        <h3 className="text-base font-black text-slate-900 group-hover:text-blue-700 transition-colors leading-tight">
                          {doc.fullName}
                        </h3>

                        <div className="text-xs text-slate-500 font-medium">
                          {doc.title}
                        </div>
                      </div>
                    </div>

                    {/* Hàng 2: Tuổi, Giới tính, Kinh nghiệm */}
                    <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-50 rounded-2xl border border-slate-200 text-center text-xs">
                      <div className="space-y-0.5">
                        <span className="text-[10px] text-slate-400 block font-medium">Độ tuổi:</span>
                        <strong className="text-slate-800 text-xs">{doc.age} tuổi</strong>
                      </div>
                      <div className="space-y-0.5 border-x border-slate-200">
                        <span className="text-[10px] text-slate-400 block font-medium">Giới tính:</span>
                        <strong className="text-slate-800 text-xs">{doc.gender}</strong>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[10px] text-slate-400 block font-medium">Kinh nghiệm:</span>
                        <strong className="text-blue-700 text-xs">{doc.experienceYears} năm</strong>
                      </div>
                    </div>

                    {/* Hàng 3: Vị trí phòng khám & Cơ sở */}
                    <div className="space-y-1.5 text-xs text-slate-600">
                      <div className="flex items-center gap-2 text-slate-800 font-bold">
                        <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                        <span>Vị trí phòng: <span className="text-blue-700">{doc.roomNumber}</span></span>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{doc.facilityName}</span>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-700 bg-blue-50/70 p-2 rounded-xl border border-blue-100">
                        <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>Giờ khám: <strong>{doc.scheduledHours}</strong></span>
                      </div>
                    </div>

                    {/* Hàng 4: Các ngày trực trong tuần */}
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                        Lịch trực các ngày trong tuần:
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {daysOfWeekList.map((d) => {
                          const isWorking = doc.scheduledDays.includes(d.key);
                          return (
                            <span
                              key={d.key}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${
                                isWorking
                                  ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                  : 'bg-slate-100 text-slate-300 border-slate-200 line-through'
                              }`}
                            >
                              {d.shortLabel}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {/* Hàng 5: Thế mạnh chuyên môn */}
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                        Thế mạnh điều trị chuyên sâu:
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {doc.strengths.map((str, sIdx) => (
                          <span
                            key={sIdx}
                            className="text-[10px] font-medium bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md border border-slate-200"
                          >
                            ✓ {str}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Nơi công tác trước đây */}
                    {doc.previousWorkplace && (
                      <div className="text-[11px] text-slate-500 flex items-start gap-1.5 pt-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span className="italic">{doc.previousWorkplace}</span>
                      </div>
                    )}
                  </div>

                  {/* Footer Thẻ: Nút Đăng Ký Khám */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Phí khám chuyên gia:</span>
                      <span className="text-xs font-black text-slate-900">
                        {doc.consultationFee ? `${doc.consultationFee.toLocaleString('vi-VN')} đ` : 'Theo gói khám'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onBookDoctor && onBookDoctor(doc)}
                      className="py-2.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-500/20 transition-all flex items-center gap-1.5 cursor-pointer hover:scale-[1.02]"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Đặt Khám Bác Sĩ Này</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
