import { BookingAppointment, DoctorItem } from '../types';

export const MORNING_SLOTS = ['07:00 - 08:30', '08:30 - 10:00', '10:00 - 11:30'];
export const AFTERNOON_SLOTS = ['13:30 - 15:00', '15:00 - 16:30'];
export const ALL_EXAM_SLOTS = [...MORNING_SLOTS, ...AFTERNOON_SLOTS];

const DOCTOR_SLOTS_KEY = 'smart_opd_doctor_booked_slots';
const PATIENT_BOOKINGS_KEY = 'smart_opd_patient_bookings';

export interface DoctorSlotReservation {
  bookingCode: string;
  doctorId: string;
  doctorName: string;
  appointmentDate: string;
  timeSlot: string;
  status: 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
}

function readGlobalDoctorSlots(): DoctorSlotReservation[] {
  try {
    const saved = localStorage.getItem(DOCTOR_SLOTS_KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }
  return [];
}

function readPatientBookings(): BookingAppointment[] {
  try {
    const saved = localStorage.getItem(PATIENT_BOOKINGS_KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }
  return [];
}

/**
 * Lấy tập các khung giờ đã bị đặt (bận) của một bác sĩ trong một ngày cụ thể.
 * Kiểm tra đồng thời cả danh sách đặt khám hiện hành lẫn kho lịch hẹn bác sĩ dùng chung giữa các tài khoản cá nhân.
 */
export function getBookedSlotsForDoctor(
  doctor: DoctorItem | null | undefined,
  appointmentDate: string
): Set<string> {
  const booked = new Set<string>();
  if (!doctor || !appointmentDate) return booked;

  const matchesDoctor = (docId?: string, docName?: string) =>
    (docId && docId === doctor.id) || (docName && docName === doctor.fullName);

  // 1. Kiểm tra trong danh sách các gói/lịch cá nhân đang lưu
  for (const b of readPatientBookings()) {
    if (
      b.status !== 'CANCELLED' &&
      b.status !== 'COMPLETED' &&
      b.appointmentDate === appointmentDate &&
      matchesDoctor(b.doctorId, b.doctorName) &&
      b.timeSlot
    ) {
      booked.add(b.timeSlot);
    }
  }

  // 2. Kiểm tra trong kho đặt lịch bác sĩ dùng chung giữa tài khoản A, B, ...
  for (const r of readGlobalDoctorSlots()) {
    if (
      r.status !== 'CANCELLED' &&
      r.status !== 'COMPLETED' &&
      r.appointmentDate === appointmentDate &&
      matchesDoctor(r.doctorId, r.doctorName) &&
      r.timeSlot
    ) {
      booked.add(r.timeSlot);
    }
  }

  return booked;
}

/** Ghi nhận khung giờ bác sĩ đã có người đặt để tài khoản khác không đặt trùng */
export function reserveDoctorBookedSlot(booking: BookingAppointment): void {
  if (!booking.doctorId && !booking.doctorName) return;

  const list = readGlobalDoctorSlots().filter(
    (r) => r.bookingCode !== booking.bookingCode
  );
  list.push({
    bookingCode: booking.bookingCode,
    doctorId: booking.doctorId || '',
    doctorName: booking.doctorName || '',
    appointmentDate: booking.appointmentDate,
    timeSlot: booking.timeSlot,
    status: booking.status || 'CONFIRMED'
  });

  try {
    localStorage.setItem(DOCTOR_SLOTS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

/** Giải phóng khung giờ bác sĩ khi bệnh nhân hủy gói khám */
export function releaseDoctorBookedSlot(bookingCode: string): void {
  const list = readGlobalDoctorSlots().filter((r) => r.bookingCode !== bookingCode);
  try {
    localStorage.setItem(DOCTOR_SLOTS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}
