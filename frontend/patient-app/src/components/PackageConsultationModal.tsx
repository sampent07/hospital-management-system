import React, { useState } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  CalendarCheck,
  ChevronRight,
  Layers,
  Check
} from 'lucide-react';
import { PackageDetail } from '../types';

export interface PatientBasicInfo {
  fullName: string;
  phone: string;
  age: number;
  gender: string;
  insuranceCard?: string;
  initialNotes?: string;
  selectedDiseases?: string[];
  medicalHistoryDetail?: string;
  maritalStatus?: string;
  purpose?: string;
}

export interface CorporateBasicInfo {
  companyName: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail?: string;
  employeeScale?: string;
  maleEmployees?: number;
  femaleEmployees?: number;
  totalEmployees?: number;
  workEnvironment?: string;
  corporatePackageNeed?: string;
  corporateNotes?: string;
}

interface PackageConsultationModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetType?: 'INDIVIDUAL' | 'CORPORATE';
  patientInfo?: PatientBasicInfo;
  corporateInfo?: CorporateBasicInfo;
  onProceedToBooking: (selectedPackage: PackageDetail) => void;
  mockPackages: Record<string, PackageDetail>;
}

// 5 gói khám phổ biến cho Khám Cá Nhân
const individualPopularKeys = [
  'male-general',
  'female-general',
  'basic-general',
  'digestive-gastro',
  'senior-comprehensive'
];

// 5 gói khám phổ biến cho Khám Doanh Nghiệp
const corporatePopularKeys = [
  'corp-std',
  'corp-adv',
  'corp-office',
  'corp-occupational',
  'corp-vip'
];

export const PackageConsultationModal: React.FC<PackageConsultationModalProps> = ({
  isOpen,
  onClose,
  targetType = 'INDIVIDUAL',
  corporateInfo,
  onProceedToBooking,
  mockPackages,
}) => {
  // Gói khám đang được chọn
  const [selectedPkgId, setSelectedPkgId] = useState<string>('male-general');

  // Xem chi tiết danh mục dịch vụ của gói nào
  const [expandedPkgId, setExpandedPkgId] = useState<string | null>(null);

  // Lấy danh sách 5 gói khám phổ biến tương ứng với loại khám
  const popularKeys = targetType === 'CORPORATE' ? corporatePopularKeys : individualPopularKeys;
  const packagesList: PackageDetail[] = popularKeys
    .map((k) => mockPackages[k])
    .filter(Boolean);

  // Reset khi mở modal
  React.useEffect(() => {
    if (isOpen) {
      const keys = targetType === 'CORPORATE' ? corporatePopularKeys : individualPopularKeys;
      setSelectedPkgId(keys[0]);
      setExpandedPkgId(keys[0]);
    }
  }, [isOpen, targetType]);

  if (!isOpen) return null;

  const activePackage = mockPackages[selectedPkgId] || packagesList[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl border-2 border-blue-200 shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 font-sans">
        
        {/* Header Cửa Sổ */}
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-3 bg-gradient-to-r from-blue-50/90 via-white to-indigo-50/90">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200 flex items-center gap-1">
                <Layers className="w-3 h-3 text-blue-600" />
                <span>
                  {targetType === 'CORPORATE'
                    ? 'Cửa Sổ Chọn Gói Khám Doanh Nghiệp'
                    : 'Cửa Sổ Chọn Gói Khám Cá Nhân'}
                </span>
              </span>
              <span className="text-[11px] text-slate-400 font-medium">Smart OPD</span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
              {targetType === 'CORPORATE'
                ? '5 Gói Khám Doanh Nghiệp Phổ Biến Nhất Hiện Nay'
                : '5 Gói Khám Sức Khỏe Phổ Biến Nhất Hiện Nay'}
            </h3>
            <p className="text-xs text-slate-500">
              {targetType === 'CORPORATE'
                ? `Doanh nghiệp: ${corporateInfo?.companyName || ''} • Quy mô khám: Nam: ${corporateInfo?.maleEmployees ?? 60} ; Nữ: ${corporateInfo?.femaleEmployees ?? 40} (Tổng: ${corporateInfo?.totalEmployees ?? 100} người)`
                : 'Vui lòng lựa chọn một trong các gói khám sức khỏe phù hợp bên dưới để tiếp tục đặt lịch.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-2xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
            title="Đóng cửa sổ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thanh công cụ: Cảnh báo y khoa (Đã bỏ nút gợi ý AI) */}
        <div className="p-3 sm:px-6 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 text-amber-900 leading-tight">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="text-[11px]">
              <strong>Lưu ý:</strong> Gói khám mang tính chất tham khảo, không thay thế chẩn đoán của Bác sĩ.
            </span>
          </div>
          <span className="text-[11px] text-slate-500 hidden sm:inline">
            5 gói khám tiêu chuẩn được thiết kế theo tiêu chuẩn Bộ Y Tế
          </span>
        </div>

        {/* Thân Cửa Sổ: Danh sách 5 gói khám phổ biến */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3.5">
          {/* Danh sách 5 gói khám */}
          <div className="space-y-3">
            {packagesList.map((pkg, idx) => {
              const isSelected = selectedPkgId === pkg.id;
              const isExpanded = expandedPkgId === pkg.id;

              return (
                <div
                  key={pkg.id}
                  onClick={() => setSelectedPkgId(pkg.id)}
                  className={`rounded-2xl transition-all cursor-pointer relative overflow-hidden ${
                    isSelected
                      ? 'border-2 border-blue-500 shadow-md shadow-blue-500/10 bg-blue-50/40'
                      : 'border border-slate-200 hover:border-blue-300 bg-white hover:bg-slate-50/70 shadow-xs'
                  }`}
                >
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      {/* Tiêu đề & Mã gói */}
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-400">#{idx + 1}</span>
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border bg-blue-50 text-blue-700 border-blue-200">
                            {pkg.code}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {pkg.targetAudienceText}
                          </span>
                        </div>
                        <h4 className="text-base font-extrabold text-slate-900">
                          {pkg.name}
                        </h4>
                      </div>

                      {/* Giá tiền & Chỉ thị chọn gói */}
                      <div className="flex items-center justify-between sm:justify-end gap-3.5 sm:shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                        <div className="sm:text-right">
                          <div className="text-lg sm:text-xl font-black text-blue-600">
                            {pkg.basePrice.toLocaleString('vi-VN')} VNĐ
                          </div>
                          <div className="text-[10px] text-slate-400 font-medium">
                            {pkg.priceUnitText || (targetType === 'CORPORATE' ? '/ nhân sự' : '/ người')}
                          </div>
                        </div>

                        {/* Vòng tròn chỉ thị chọn gói */}
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center border-2 transition-all shrink-0 ${
                            isSelected
                              ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                      </div>
                    </div>

                    {/* Mô tả ngắn */}
                    <p className="text-xs leading-relaxed line-clamp-2 text-slate-600">
                      {pkg.description}
                    </p>

                    {/* Nút bấm xem danh mục dịch vụ chi tiết của gói */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedPkgId(isExpanded ? null : pkg.id);
                        }}
                        className="text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <span>
                          {isExpanded ? 'Thu gọn danh mục dịch vụ ▲' : 'Xem chi tiết các dịch vụ trong gói ▼'}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 text-[11px] text-slate-500">
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Bao gồm khám, X-quang, siêu âm & xét nghiệm</span>
                      </div>
                    </div>

                    {/* Khung chi tiết danh mục dịch vụ khi mở rộng */}
                    {isExpanded && (
                      <div className="pt-2.5 space-y-2 text-xs animate-in fade-in duration-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                          {[
                            ...pkg.clinicalServices,
                            ...pkg.imagingServices,
                            ...pkg.laboratoryServices,
                            ...pkg.functionalServices
                          ].map((srv, srvIdx) => (
                            <div
                              key={srvIdx}
                              className="p-2 bg-white rounded-xl border border-slate-200/90 flex items-center gap-2 text-[11px]"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="text-slate-800 font-medium truncate">{srv}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Cửa Sổ: Nút Đăng Ký Gói Khám */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end">
          <button
            type="button"
            onClick={() => {
              onProceedToBooking(activePackage);
              onClose();
            }}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white shadow-md shadow-blue-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer hover:scale-[1.01]"
          >
            <CalendarCheck className="w-4 h-4" />
            <span>
              {targetType === 'CORPORATE'
                ? 'Đăng Ký Gói Khám Doanh Nghiệp'
                : 'Đăng Ký Gói Khám'}
            </span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

      </div>
    </div>
  );
};
