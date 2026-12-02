import {
  DoctorItem,
  DoctorSpecialtyCode,
  PackageDetail,
  ServiceCategoryGroup,
  SingleServiceItem
} from '../types';

/**
 * Bản đồ ánh xạ chặt chẽ từ chuyên khoa của Bác sĩ sang các nhóm dịch vụ khám lẻ được phép hiển thị.
 * Mục tiêu: tránh tình trạng bệnh nhân đặt bác sĩ Chuyên khoa Mắt nhưng lại chọn dịch vụ Răng - Hàm - Mặt.
 */
const ALLOWED_SERVICE_IDS_BY_SPECIALTY: Record<DoctorSpecialtyCode, string[] | null> = {
  EYE: ['srv-kham-mat', 'srv-do-nhan-ap', 'srv-soi-day-mat'],
  GASTRO: ['srv-kham-daday', 'srv-sieu-am-bung', 'srv-test-hp'],
  CARDIO: ['srv-kham-tim', 'srv-xq-nguc', 'srv-ecg'],
  IMAGING: ['srv-sieu-am-bung', 'srv-xq-nguc', 'srv-xq-xuong', 'srv-do-mat-do-xuong', 'srv-xq-rang'],
  ENDOCRINE: ['srv-kham-noitiet', 'srv-xn-mau', 'srv-xn-sinhhoa', 'srv-xn-than-mo'],
  DENTAL: ['srv-kham-rhm', 'srv-cao-rang', 'srv-xq-rang'],
  GENERAL: null, // Bác sĩ đa khoa tổng quát được phép tất cả
  OCCUPATIONAL: null // Bác sĩ khám tổng quát & doanh nghiệp được phép tất cả
};

/**
 * Lọc danh sách dịch vụ khám lẻ phù hợp với chuyên ngành của bác sĩ đã chọn.
 */
export function filterSingleServicesByDoctor(
  services: SingleServiceItem[],
  doctor: DoctorItem | null | undefined
): SingleServiceItem[] {
  if (!doctor) return services;

  const allowedIds = ALLOWED_SERVICE_IDS_BY_SPECIALTY[doctor.specialtyCode];
  if (!allowedIds) return services;

  return services.filter((srv) => allowedIds.includes(srv.id));
}

/**
 * Lọc danh mục chuyên khoa hiển thị trong cửa sổ Khám Lẻ dựa trên các dịch vụ hợp lệ của bác sĩ.
 */
export function filterCategoriesByDoctor(
  categories: ServiceCategoryGroup[],
  services: SingleServiceItem[],
  doctor: DoctorItem | null | undefined
): ServiceCategoryGroup[] {
  if (!doctor) return categories;

  const validServices = filterSingleServicesByDoctor(services, doctor);
  const validCategoryIds = new Set(validServices.map((s) => s.categoryId).filter(Boolean));
  return categories.filter((c) => validCategoryIds.has(c.id));
}

/**
 * Lọc danh sách gói khám theo chuyên ngành của bác sĩ đã chọn.
 */
export function filterPackagesByDoctor(
  packages: PackageDetail[],
  doctor: DoctorItem | null | undefined
): PackageDetail[] {
  if (!doctor) return packages;

  const matched = packages.filter((pkg) => {
    if (!pkg.specialtyCodes || pkg.specialtyCodes.length === 0) {
      return false;
    }
    return pkg.specialtyCodes.includes(doctor.specialtyCode);
  });

  return matched;
}

/**
 * Lấy danh sách ID dịch vụ mặc định phù hợp với chuyên ngành của bác sĩ.
 */
export function getDefaultServiceIdsForDoctor(
  services: SingleServiceItem[],
  doctor: DoctorItem | null | undefined
): string[] {
  if (!doctor) return ['srv-xq-nguc', 'srv-kham-daday'];

  const filtered = filterSingleServicesByDoctor(services, doctor);
  if (filtered.length === 0) return [];
  return [filtered[0].id];
}
