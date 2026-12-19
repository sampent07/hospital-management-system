import { useMemo, useState } from 'react';
import { Building2, CalendarDays, CheckCircle2, RotateCw, XCircle } from 'lucide-react';
import { patientApi } from '../services/api';
import { AppointmentQr } from './AppointmentQr';
import { FeedbackModal } from './FeedbackModal';
import { vi } from '../i18n/vi';
import type { DoctorScheduleSlot, PackageAvailableSchedules, PatientCompanyBatchSummary } from '../types/api';
import {
  facilityLocalInputToUtc,
  formatFacilityDate,
  formatFacilityDateTime,
  isFacilitySlotExpired,
} from '../utils/facilityTime';

type CompanyPackageTab = 'AVAILABLE' | 'BOOKED' | 'USED' | 'EXPIRED';

interface CompanyPackageBookingsProps {
  token: string;
  facilityTimezone: string;
  assignments: PatientCompanyBatchSummary[];
  onRefresh: () => Promise<void>;
}

const TAB_ITEMS: Array<{ key: CompanyPackageTab; label: string }> = [
  { key: 'AVAILABLE', label: vi.companyPackagesAvailable },
  { key: 'BOOKED', label: vi.companyPackagesBooked },
  { key: 'USED', label: vi.companyPackagesUsed },
  { key: 'EXPIRED', label: vi.companyPackagesExpired },
];

function facilityToday(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function initialMonth(timezone: string): string {
  return facilityToday(timezone).slice(0, 7);
}

function Card({
  item,
  tab,
  timezone,
  token,
  onRefresh,
}: {
  item: PatientCompanyBatchSummary;
  tab: CompanyPackageTab;
  timezone: string;
  token: string;
  onRefresh: () => Promise<void>;
}) {
  const [month, setMonth] = useState(() => initialMonth(timezone));
  const [scheduleData, setScheduleData] = useState<PackageAvailableSchedules | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const availableDays = useMemo(
    () =>
      (scheduleData?.days ?? []).filter(
        (day) =>
          day.status === 'AVAILABLE' &&
          day.date >= item.start_date &&
          day.date <= item.end_date &&
          day.slots.some(
            (slot) =>
              slot.remaining_slots > 0 &&
              slot.status !== 'FULL' &&
              slot.status !== 'CANCELLED' &&
              slot.status !== 'OFF' &&
              !isFacilitySlotExpired(day.date, slot.start_time, timezone),
          ),
      ),
    [item.end_date, item.start_date, scheduleData, timezone],
  );
  const selectedDay = availableDays.find((day) => day.date === selectedDate) ?? availableDays[0];
  const availableSlots = (selectedDay?.slots ?? []).filter(
    (slot) =>
      slot.remaining_slots > 0 &&
      slot.status !== 'FULL' &&
      slot.status !== 'CANCELLED' &&
      slot.status !== 'OFF' &&
      (!selectedDay || !isFacilitySlotExpired(selectedDay.date, slot.start_time, timezone)),
  );

  async function loadSchedules() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await patientApi.packageSchedules(item.package_id, month);
      setScheduleData(result);
      const firstDay = result.days.find(
        (day) =>
          day.status === 'AVAILABLE' &&
          day.date >= item.start_date &&
          day.date <= item.end_date &&
          day.slots.some(
            (slot) =>
              slot.remaining_slots > 0 &&
              slot.status !== 'FULL' &&
              slot.status !== 'CANCELLED' &&
              slot.status !== 'OFF' &&
              !isFacilitySlotExpired(day.date, slot.start_time, timezone),
          ),
      );
      setSelectedDate(firstDay?.date ?? '');
      setSelectedSlotId('');
      setIsEditing(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : vi.companyPackagesLoadError);
    } finally {
      setBusy(false);
    }
  }

  async function saveAppointment() {
    if (!selectedDay || !selectedSlotId) {
      setError(vi.companyPackagesSlotRequired);
      return;
    }
    const slot = availableSlots.find((candidate) => candidate.id === selectedSlotId);
    if (!slot) {
      setError(vi.companyPackagesSlotRequired);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await patientApi.bookCompanyBatchAppointment(
        token,
        item.assignment_id,
        slot.id,
        facilityLocalInputToUtc(`${selectedDay.date}T${slot.start_time}`, timezone),
      );
      setNotice(vi.companyPackagesBookingSuccess);
      setIsEditing(false);
      setScheduleData(null);
      await onRefresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : vi.networkIssue);
      await loadSchedules();
    } finally {
      setBusy(false);
    }
  }

  async function cancelAppointment() {
    if (!window.confirm(vi.companyPackagesCancelConfirm)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await patientApi.cancelCompanyBatchAppointment(token, item.assignment_id);
      setNotice(vi.companyPackagesCancelSuccess);
      await onRefresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : vi.networkIssue);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="surface-card space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800">
            <Building2 size={13} />{item.company_name}
          </span>
          <h3 className="mt-2 text-base font-extrabold text-slate-900">{item.package_name}</h3>
          <p className="mt-1 text-sm text-slate-600">{item.batch_name}</p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
          {item.approval_status === 'APPROVED' ? TAB_ITEMS.find((tabItem) => tabItem.key === tab)?.label : vi.companyPackagesAwaitingApproval}
        </span>
      </div>

      <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-2">
        <p><span className="text-slate-500">{vi.companyPackagesValidity}: </span><strong>{item.start_date} → {item.end_date}</strong></p>
        {item.appointment_time && <p><span className="text-slate-500">{vi.appointmentDay}: </span><strong>{formatFacilityDateTime(item.appointment_time, timezone)}</strong></p>}
      </div>

      {tab === 'BOOKED' && item.appointment_time && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-4 sm:flex-row">
          {item.qr_payload && <AppointmentQr value={item.qr_payload} />}
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{vi.appointmentCode}</p>
            <p className="mt-1 break-all font-mono text-lg font-black text-slate-900">{item.appointment_code || vi.companyPackagesNoPackageCode}</p>
            <p className="mt-1 text-xs text-slate-600">{formatFacilityDate(item.appointment_time, timezone)}</p>
          </div>
        </div>
      )}

      {tab === 'AVAILABLE' && item.approval_status === 'APPROVED' && !isEditing && (
        <button type="button" disabled={busy} onClick={() => void loadSchedules()} className="primary-button w-full sm:w-auto">
          <CalendarDays size={17} />{busy ? vi.loading : vi.companyPackagesLoadSlots}
        </button>
      )}
      {tab === 'BOOKED' && !isEditing && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void loadSchedules()} className="secondary-button">
            <RotateCw size={16} />{vi.companyPackagesReschedule}
          </button>
          <button type="button" disabled={busy} onClick={() => void cancelAppointment()} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-800 disabled:opacity-50">
            <XCircle size={16} className="mr-2 inline" />{vi.companyPackagesCancel}
          </button>
        </div>
      )}

      {isEditing && (
        <div className="space-y-3 rounded-xl border border-blue-100 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold text-slate-700">
              {vi.companyPackagesMonth}
              <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className="form-control mt-1" />
            </label>
            <label className="text-xs font-bold text-slate-700">
              {vi.companyPackagesSelectDate}
              <select value={selectedDay?.date ?? ''} onChange={(event) => { setSelectedDate(event.target.value); setSelectedSlotId(''); }} className="form-control mt-1" disabled={!availableDays.length}>
                {availableDays.map((day) => <option key={day.date} value={day.date}>{formatFacilityDate(`${day.date}T00:00:00Z`, timezone)}</option>)}
              </select>
            </label>
          </div>
          <button type="button" disabled={busy} onClick={() => void loadSchedules()} className="secondary-button">{vi.refresh}</button>
          {availableSlots.length ? (
            <fieldset>
              <legend className="mb-2 text-xs font-bold text-slate-700">{vi.companyPackagesSelectSlot}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {availableSlots.map((slot: DoctorScheduleSlot) => (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setSelectedSlotId(slot.id)}
                    className={`rounded-xl border p-3 text-left text-xs ${selectedSlotId === slot.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}
                  >
                    <span className="block font-bold text-slate-900">{slot.start_time}–{slot.end_time} · {slot.doctor_name}</span>
                    <span className="mt-1 block text-slate-500">{slot.room_name || slot.room_number || vi.roomLabel} · {slot.remaining_slots} {vi.companyInvoicesQuantity}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          ) : <p className="text-sm text-slate-500">{vi.companyPackagesNoSlots}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !selectedSlotId} onClick={() => void saveAppointment()} className="primary-button disabled:opacity-50">
              <CheckCircle2 size={16} />{busy ? vi.loading : vi.companyPackagesBook}
            </button>
            <button type="button" disabled={busy} onClick={() => setIsEditing(false)} className="secondary-button">{vi.cancel}</button>
          </div>
        </div>
      )}

      {tab === 'USED' && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{vi.companyPackagesUsedNote}</p>}
      {tab === 'EXPIRED' && <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700">{vi.companyPackagesExpiredNote}</p>}
      <FeedbackModal
        error={error}
        notice={notice}
        onClearError={() => setError(null)}
        onClearNotice={() => setNotice(null)}
      />
    </article>
  );
}

export function CompanyPackageBookings({ token, facilityTimezone, assignments, onRefresh }: CompanyPackageBookingsProps) {
  const [activeTab, setActiveTab] = useState<CompanyPackageTab>('AVAILABLE');
  const filteredAssignments = assignments.filter((item) => item.assignment_status === activeTab);
  const counts = useMemo(() => Object.fromEntries(
    TAB_ITEMS.map((tab) => [tab.key, assignments.filter((item) => item.assignment_status === tab.key).length]),
  ) as Record<CompanyPackageTab, number>, [assignments]);

  return (
    <section className="space-y-4">
      <header>
        <p className="section-eyebrow">{vi.navAppointments}</p>
        <h2 className="mt-1 text-xl font-extrabold text-slate-900">{vi.companyPackagesTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">{vi.companyPackagesSubtitle}</p>
      </header>
      <div role="tablist" aria-label={vi.companyPackagesTitle} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TAB_ITEMS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`rounded-xl border px-3 py-2.5 text-sm font-bold ${activeTab === tab.key ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}
          >
            {tab.label} <span className="ml-1 opacity-75">{counts[tab.key]}</span>
          </button>
        ))}
      </div>
      {filteredAssignments.length === 0 ? (
        <p className="surface-card p-6 text-center text-sm text-slate-500">{vi.companyPackagesNoItems}</p>
      ) : (
        <div className="space-y-3">
          {filteredAssignments.map((item) => (
            <Card key={item.assignment_id} item={item} tab={activeTab} timezone={facilityTimezone} token={token} onRefresh={onRefresh} />
          ))}
        </div>
      )}
    </section>
  );
}
