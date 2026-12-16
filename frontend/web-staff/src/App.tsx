import { apiFetch as fetch, getAccessToken } from './session';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { MyServicePoint } from './pages/MyServicePoint';
import { DoctorConsultation } from './pages/DoctorConsultation';
import { Reception } from './pages/Reception';
import { Appointments } from './pages/Appointments';
import { AuthorizationPage } from './pages/Authorization';
import { AdminOverview } from './pages/AdminOverview';
import { ProfileModal } from './components/ProfileModal';
import { PrintVisitModal } from './components/PrintVisitModal';
import { NotificationDetailModal } from './components/NotificationDetailModal';
import { FollowUpDraft, VisitSummary, Account, ServicePoint, ServicePointQueueSummary, ExamService, Package, QueuePatient } from './types';
import { useWebSocket, WebSocketEventMessage } from './hooks/useWebSocket';
import { useNotifications } from './hooks/useNotifications';
import { vi } from './i18n/vi';

interface QueuePatientPayload {
  progressId?: QueuePatient['progressId'];
  progress_id: QueuePatient['progressId'];
  visitId?: QueuePatient['visitId'];
  visit_id: QueuePatient['visitId'];
  visitCode?: QueuePatient['visitCode'];
  visit_code: QueuePatient['visitCode'];
  patientName?: QueuePatient['patientName'];
  patient_name: QueuePatient['patientName'];
  isPriority?: QueuePatient['isPriority'];
  is_priority: QueuePatient['isPriority'];
  queueNumber?: QueuePatient['queueNumber'];
  queue_number: QueuePatient['queueNumber'];
  queuedAt?: QueuePatient['queuedAt'];
  queued_at: QueuePatient['queuedAt'];
  patientArrivedAt?: QueuePatient['patientArrivedAt'];
  patient_arrived_at?: QueuePatient['patientArrivedAt'];
  status: QueuePatient['status'];
  version: QueuePatient['version'];
}

interface ServicePointQueueSummaryPayload {
  servicePointId?: ServicePointQueueSummary['servicePointId'];
  service_point_id: ServicePointQueueSummary['servicePointId'];
  servicePointCode?: ServicePointQueueSummary['servicePointCode'];
  service_point_code: ServicePointQueueSummary['servicePointCode'];
  servicePointName?: ServicePointQueueSummary['servicePointName'];
  service_point_name: ServicePointQueueSummary['servicePointName'];
  roomNumber?: ServicePointQueueSummary['roomNumber'];
  room_number: ServicePointQueueSummary['roomNumber'];
  resourceCount?: ServicePointQueueSummary['resourceCount'];
  resource_count: ServicePointQueueSummary['resourceCount'];
  avgServiceDurationSeconds?: ServicePointQueueSummary['avgServiceDurationSeconds'];
  avg_service_duration_seconds: ServicePointQueueSummary['avgServiceDurationSeconds'];
  queueCapacity?: ServicePointQueueSummary['queueCapacity'];
  queue_capacity: ServicePointQueueSummary['queueCapacity'];
  waitingCount?: ServicePointQueueSummary['waitingCount'];
  waiting_count: ServicePointQueueSummary['waitingCount'];
  inProgressCount?: ServicePointQueueSummary['inProgressCount'];
  in_progress_count: ServicePointQueueSummary['inProgressCount'];
  estimatedWaitSeconds?: ServicePointQueueSummary['estimatedWaitSeconds'];
  estimated_wait_seconds: ServicePointQueueSummary['estimatedWaitSeconds'];
  isFull?: ServicePointQueueSummary['isFull'];
  is_full: ServicePointQueueSummary['isFull'];
  waitingPatients?: QueuePatientPayload[];
  waiting_patients?: QueuePatientPayload[];
  inProgressPatients?: QueuePatientPayload[];
  in_progress_patients?: QueuePatientPayload[];
  recentlyCompletedPatients?: QueuePatientPayload[];
  recently_completed_patients?: QueuePatientPayload[];
}

interface ExamServicePayload {
  id: ExamService['id'];
  code: ExamService['code'];
  name: ExamService['name'];
  category: ExamService['category'];
  hasResultWaiting?: ExamService['hasResultWaiting'];
  has_result_waiting: ExamService['hasResultWaiting'];
  stage_level?: ExamService['stageLevel'];
  parallel_group?: ExamService['parallelGroup'];
  defaultServicePointId?: ExamService['defaultServicePointId'];
  default_service_point_id: ExamService['defaultServicePointId'];
}

interface PackagePayload {
  id: Package['id'];
  code: Package['code'];
  name: Package['name'];
  packageType?: Package['packageType'];
  package_type: Package['packageType'];
  targetGroup?: Package['targetGroup'];
  target_group: Package['targetGroup'];
  basePrice?: Package['basePrice'];
  base_price?: Package['basePrice'];
  tierName?: Package['tierName'];
  tier_name: Package['tierName'];
  services?: ExamServicePayload[];
}

function normalizeQueuePatient(p: QueuePatientPayload): QueuePatient {
  return {
    progressId: p.progressId || p.progress_id,
    visitId: p.visitId || p.visit_id,
    visitCode: p.visitCode || p.visit_code,
    patientName: p.patientName || p.patient_name,
    isPriority: p.isPriority !== undefined ? p.isPriority : p.is_priority,
    queueNumber: p.queueNumber ?? p.queue_number,
    queuedAt: p.queuedAt || p.queued_at,
    patientArrivedAt: p.patientArrivedAt ?? p.patient_arrived_at ?? null,
    status: p.status,
    version: p.version ?? 1,
  };
}

function normalizeQueueSummary(q: ServicePointQueueSummaryPayload): ServicePointQueueSummary {
  return {
    servicePointId: q.servicePointId || q.service_point_id,
    servicePointCode: q.servicePointCode || q.service_point_code,
    servicePointName: q.servicePointName || q.service_point_name,
    roomNumber: q.roomNumber || q.room_number,
    resourceCount: q.resourceCount ?? q.resource_count,
    avgServiceDurationSeconds: q.avgServiceDurationSeconds ?? q.avg_service_duration_seconds,
    queueCapacity: q.queueCapacity ?? q.queue_capacity,
    waitingCount: q.waitingCount ?? q.waiting_count,
    inProgressCount: q.inProgressCount ?? q.in_progress_count,
    estimatedWaitSeconds: q.estimatedWaitSeconds ?? q.estimated_wait_seconds,
    isFull: q.isFull !== undefined ? q.isFull : q.is_full,
    waitingPatients: (q.waitingPatients || q.waiting_patients || []).map(normalizeQueuePatient),
    inProgressPatients: (q.inProgressPatients || q.in_progress_patients || []).map(normalizeQueuePatient),
    recentlyCompletedPatients: (q.recentlyCompletedPatients || q.recently_completed_patients || []).map(normalizeQueuePatient),
  };
}

function normalizeExamService(s: ExamServicePayload): ExamService {
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    category: s.category,
    hasResultWaiting: s.hasResultWaiting !== undefined ? s.hasResultWaiting : s.has_result_waiting,
    stageLevel: s.stage_level || 2,
    parallelGroup: s.parallel_group || null,
    defaultServicePointId: s.defaultServicePointId || s.default_service_point_id,
  };
}

function normalizePackage(p: PackagePayload): Package {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    packageType: p.packageType || p.package_type,
    targetGroup: p.targetGroup || p.target_group,
    basePrice: p.basePrice ?? p.base_price ?? 0,
    tierName: p.tierName || p.tier_name,
    services: (p.services || []).map(normalizeExamService),
  };
}

async function loadOrderServices(): Promise<ExamService[]> {
  const pageSize = 100;
  const services: ExamService[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const response = await fetch(`/api/v1/service-orders/available-services?offset=${offset}&limit=${pageSize}`);
    if (!response.ok) throw new Error('Không thể tải danh mục dịch vụ chỉ định.');
    const page: ExamServicePayload[] = await response.json();
    services.push(...page.map(normalizeExamService));
    if (page.length < pageSize) return services;
  }
}

export const StaffWorkspace: React.FC<{ account: Account; onLogout: () => void }> = ({ account, onLogout }) => {
  const [currentAccount, setCurrentAccount] = useState<Account>(account);
  const isDoctorView = currentAccount.role === 'DOCTOR' || Boolean(currentAccount.actingDoctorId);
  const effectiveRole = isDoctorView ? 'DOCTOR' : currentAccount.role;

  const [currentTab, setCurrentTab] = useState<string>(account.role === 'ADMIN' ? 'admin-overview' : 'my-service-point');
  const [servicePoints, setServicePoints] = useState<ServicePoint[]>([]);
  const [selectedServicePointId, setSelectedServicePointId] = useState<string>(account.effectiveServicePointId || account.assignedServicePointId || '');
  const [allQueues, setAllQueues] = useState<ServicePointQueueSummary[]>([]);
  const [availableServices, setAvailableServices] = useState<ExamService[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [showProfileModal, setShowProfileModal] = useState<boolean>(false);

  const {
    notifications,
    unreadCount: unreadNotificationCount,
    total: totalNotifications,
    filter: notificationFilter,
    setFilter: setNotificationFilter,
    isLoading: isNotificationsLoading,
    error: notificationsError,
    selectedNotification,
    isDetailLoading: isNotificationDetailLoading,
    fetchNotifications,
    openNotificationDetail,
    closeDetail: closeNotificationDetail,
    markAllRead: markAllNotificationsRead,
    handleRealtimeEvent: handleRealtimeNotification,
  } = useNotifications(currentAccount.id);

  const printingRef = useRef(false);
  const [followUpDraft, setFollowUpDraft] = useState<FollowUpDraft | undefined>();
  const [savedSheet, setSavedSheet] = useState<{ summary: VisitSummary; sheetType: 'ORDER' | 'RESULT'; followUp?: FollowUpDraft } | null>(null);
  const [showReprint, setShowReprint] = useState(false);
  const [consultation, setConsultation] = useState<{ id: string; visit_id: string; version: number } | null>(null);
  const [consultationError, setConsultationError] = useState('');
  const refreshConsultation = useCallback(async () => {
    if (printingRef.current) return;
    if (!isDoctorView) { setConsultation(null); return; }
    try {
      const response = await fetch('/api/v1/visits/current-consultation');
      if (!response.ok) { const data = await response.json(); throw new Error(data.message || 'Cannot load consultation'); }
      setConsultation(await response.json()); setConsultationError('');
    } catch (error) { setConsultation(null); setConsultationError(error instanceof Error ? error.message : 'Cannot load consultation'); }
  }, [isDoctorView]);
  useEffect(() => {
    const timer = window.setTimeout(refreshConsultation, 0);
    return () => window.clearTimeout(timer);
  }, [refreshConsultation, currentAccount.actingDoctorId]);

  const [draftConsultationId, setDraftConsultationId] = useState(consultation?.id);
  if (draftConsultationId !== consultation?.id) {
    setDraftConsultationId(consultation?.id);
    setFollowUpDraft(undefined);
  }

  // Lấy dữ liệu ban đầu từ REST API
  const fetchInitialData = useCallback(async () => {
    try {
      setIsLoading(true);
      const authHeader = { Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}` };
      const [rawQueues, rawPackages] = await Promise.all([
        fetch('/api/v1/queues', { headers: authHeader }).then((r) => (r.ok ? r.json() : [])),
        fetch('/api/v1/packages', { headers: authHeader }).then((r) => (r.ok ? r.json() : []))
      ]);

      const queuesRes = rawQueues.map(normalizeQueueSummary);
      const packagesRes = rawPackages.map(normalizePackage);

      setAllQueues(queuesRes);
      setPackages(packagesRes);

      // Trích xuất danh sách ServicePoints và ExamServices từ kết quả
      if (queuesRes.length > 0) {
        const sps: ServicePoint[] = queuesRes.map((q: ServicePointQueueSummary) => ({
          id: q.servicePointId,
          code: q.servicePointCode,
          name: q.servicePointName,
          roomNumber: q.roomNumber,
          resourceCount: q.resourceCount,
          avgServiceDurationSeconds: q.avgServiceDurationSeconds,
          queueCapacity: q.queueCapacity
        }));
        setServicePoints(sps);
        if (currentAccount.role === 'ADMIN' && !selectedServicePointId && sps.length > 0) {
          setSelectedServicePointId(sps[0].id);
        }
      }

      // Trích xuất danh mục dịch vụ khám
      const servicesMap = new Map<string, ExamService>();
      packagesRes.forEach((pkg: Package) => {
        pkg.services.forEach((s) => {
          servicesMap.set(s.id, s);
        });
      });
      setAvailableServices(Array.from(servicesMap.values()));
      if (currentAccount.role === 'DOCTOR') {
        const orderServices = await loadOrderServices();
        setAvailableServices(orderServices);
      }
    } catch {
      // API fallback
    } finally {
      setIsLoading(false);
    }
  }, [selectedServicePointId, currentAccount.id, currentAccount.role]);

  useEffect(() => {
    const timer = window.setTimeout(fetchInitialData, 0);
    return () => window.clearTimeout(timer);
  }, [fetchInitialData]);

  const refreshProfile = useCallback(async () => {
    const response = await fetch('/api/v1/auth/me');
    if (response.ok) {
      const profile = await response.json();
      setCurrentAccount(previous => ({ ...previous, fullName: profile.full_name,
        phoneNumber: profile.phone_number, email: profile.email,
        assignedServicePointId: profile.assigned_service_point_id, actingDoctorId: profile.acting_doctor_id, actingDoctorName: profile.acting_doctor_name, authorizationId: profile.authorization_id, delegationExpiresAt: profile.delegation_expires_at, effectiveServicePointId: profile.effective_service_point_id }));
      if (['DOCTOR', 'COORDINATOR'].includes(profile.role)) setSelectedServicePointId(profile.effective_service_point_id || profile.assigned_service_point_id || '');
    }
  }, []);
  useEffect(() => {
    window.addEventListener('focus', refreshProfile);
    window.addEventListener('authorization-changed', refreshProfile);
    return () => { window.removeEventListener('focus', refreshProfile); window.removeEventListener('authorization-changed', refreshProfile); };
  }, [refreshProfile]);

  // Hook WebSocket tự động làm mới hàng đợi và thông báo khi có sự kiện
  const handleWebSocketEvent = useCallback((event: WebSocketEventMessage) => {
    if (event.event_type === 'notification.created') {
      if (String(event.payload.notification_type).startsWith('AUTHORIZATION_')) void refreshProfile();
      handleRealtimeNotification(event.payload);
    }
    if (event.event_type === 'staff.assignment_changed') {
      void fetch('/api/v1/auth/me').then(r => r.json()).then(profile => {
        setCurrentAccount(previous => ({ ...previous, assignedServicePointId: profile.assigned_service_point_id, actingDoctorId: profile.acting_doctor_id, actingDoctorName: profile.acting_doctor_name, authorizationId: profile.authorization_id, delegationExpiresAt: profile.delegation_expires_at, effectiveServicePointId: profile.effective_service_point_id }));
        if (['DOCTOR', 'COORDINATOR'].includes(profile.role)) setSelectedServicePointId(profile.effective_service_point_id || profile.assigned_service_point_id || '');
      });
    }
    if (event.event_type.startsWith('visit_progress.')) void refreshConsultation();
    if (event.event_type.startsWith('queue.') || event.event_type.startsWith('visit_progress.')) {
      const authHeader = { Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}` };
      fetch('/api/v1/queues', { headers: authHeader })
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => setAllQueues(data.map(normalizeQueueSummary)))
        .catch(() => {});
    }
  }, [currentAccount, handleRealtimeNotification, refreshConsultation, refreshProfile]);

  const { isConnected } = useWebSocket(handleWebSocketEvent, getAccessToken() ?? undefined, fetchInitialData, true, 'staff');


  const [previousDoctorView, setPreviousDoctorView] = useState<boolean>();
  const [previousActingDoctorId, setPreviousActingDoctorId] = useState<string>();
  if (previousDoctorView !== isDoctorView || previousActingDoctorId !== currentAccount.actingDoctorId) {
    setPreviousDoctorView(isDoctorView);
    setPreviousActingDoctorId(currentAccount.actingDoctorId);
    if (!isDoctorView && currentTab === 'doctor-consultation') setCurrentTab('my-service-point');
    else if (currentAccount.actingDoctorId) setCurrentTab('doctor-consultation');
  }

  useEffect(() => {
    if (!currentAccount.delegationExpiresAt) return;
    const remaining = new Date(currentAccount.delegationExpiresAt).getTime() - Date.now();
    const timer = window.setTimeout(() => void refreshProfile(), Math.max(0, Math.min(remaining + 100, 2147483647)));
    return () => window.clearTimeout(timer);
  }, [currentAccount.delegationExpiresAt, refreshProfile]);

  const selectedQueue =
    allQueues.find((q) => q.servicePointId === selectedServicePointId) ||
    (currentAccount.role === 'ADMIN' ? allQueues[0] : null) ||
    null;

  // Cập nhật trạng thái dịch vụ (Vòng đời: NOT_STARTED -> WAITING -> IN_PROGRESS -> COMPLETED)
  const handleUpdateStatus = async (progressId: string, newStatus: string, expectedVersion: number) => {
    const authHeader = { Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}` };
    const res = await fetch(`/api/v1/visits/progress/${progressId}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}` // Phân quyền kiểm tra ở Backend
      },
      body: JSON.stringify({
        new_status: newStatus,
        expected_version: expectedVersion
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Lỗi khi cập nhật trạng thái.');
    }

    await refreshConsultation();
    if (isDoctorView && newStatus === 'IN_PROGRESS') setCurrentTab('doctor-consultation');
    // Refresh queues
    const updated = await fetch('/api/v1/queues', { headers: authHeader }).then((r) => r.json());
    setAllQueues((updated || []).map(normalizeQueueSummary));
  };

  // Hoàn tác trong 60 giây
  const handleUndoStatus = async (progressId: string) => {
    const authHeader = { Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}` };
    const res = await fetch(`/api/v1/visits/progress/${progressId}/undo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}`
      }
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Không thể hoàn tác thao tác.');
    }

    const updated = await fetch('/api/v1/queues', { headers: authHeader }).then((r) => r.json());
    setAllQueues((updated || []).map(normalizeQueueSummary));
  };

  const handleCancelStatus = async (progressId: string, reason: string) => {
    const res = await fetch(`/api/v1/visits/progress/${progressId}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Không thể hủy lượt khám.');
    }
    await refreshConsultation();
    const updated = await fetch('/api/v1/queues').then(r => r.json());
    setAllQueues((updated || []).map(normalizeQueueSummary));
  };

  // Chỉ định dịch vụ bổ sung (Doctor Only)
  const handleOrderServices = async (visitId: string, serviceIds: string[]) => {
    const authHeader = { Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}` };
    const res = await fetch(`/api/v1/service-orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}`
      },
      body: JSON.stringify({
        visit_id: visitId,
        service_ids: serviceIds
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Lỗi khi tạo chỉ định.');
    }

    const updated = await fetch('/api/v1/queues', { headers: authHeader }).then((r) => r.json());
    setAllQueues((updated || []).map(normalizeQueueSummary));
  };

  // Tiếp nhận bệnh nhân
  const handleCreateVisit = async (patientId: string, packageId?: string, isPriority?: boolean) => {
    const authHeader = { Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}` };
    const res = await fetch(`/api/v1/visits`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer mock-token:${currentAccount.role}:${currentAccount.id}`
      },
      body: JSON.stringify({
        patient_id: patientId,
        package_id: packageId,
        is_priority: isPriority,
        reception_channel: 'COUNTER'
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Lỗi tiếp nhận bệnh nhân.');
    }

    const visit = await res.json() as { id: string };
    const route = await fetch(`/api/v1/routes/visits/${visit.id}/initial`, { method: 'POST' });
    if (!route.ok) {
      const err = await route.json();
      throw new Error(err.message || 'Đã tạo lượt khám nhưng chưa thể tạo lộ trình ban đầu.');
    }

    const updated = await fetch('/api/v1/queues', { headers: authHeader }).then((r) => r.json());
    setAllQueues((updated || []).map(normalizeQueueSummary));
    return visit.id;
  };

  const initializeAppointmentRoute = async (visitId: string): Promise<string | null> => {
    try {
      const response = await fetch(`/api/v1/routes/visits/${visitId}/initial`, { method: 'POST' });
      if (response.ok) return null;
      const error = await response.json() as { message?: string };
      return error.message || vi.receptionCheckIn.routeUnavailable;
    } catch {
      return vi.receptionCheckIn.routeUnavailable;
    }
  };

  const handleCheckInAppointment = async (appointmentCode: string) => {
    const res = await fetch('/api/v1/appointments/check-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appointment_code: appointmentCode }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Không thể check-in lịch hẹn.');
    }
    const visit = await res.json() as { id: string; patient_name?: string | null };
    const routeError = await initializeAppointmentRoute(visit.id);
    void fetchInitialData();
    return { id: visit.id, patientName: visit.patient_name ?? '', routeError };
  };

  // Chuyển đổi nhanh tài khoản mẫu

  return (
    <div className="staff-root min-h-screen flex flex-col font-sans">
      {currentAccount.actingDoctorId && <div className="bg-amber-100 text-amber-900 px-6 py-3 font-semibold">
        {currentAccount.fullName} — đại diện Bác sĩ {currentAccount.actingDoctorName}
      </div>}
      <Header
        currentAccount={currentAccount}
        onLogout={onLogout}
        servicePoints={servicePoints}
        selectedServicePointId={selectedServicePointId}
        onSelectServicePoint={setSelectedServicePointId}
        isWsConnected={isConnected}
        onOpenProfile={() => setShowProfileModal(true)}
        notifications={notifications}
        unreadNotificationCount={unreadNotificationCount}
        totalNotifications={totalNotifications}
        notificationFilter={notificationFilter}
        onNotificationFilterChange={setNotificationFilter}
        isNotificationsLoading={isNotificationsLoading}
        notificationsError={notificationsError}
        onRefreshNotifications={() => { void fetchNotifications(); }}
        onMarkAllNotificationsRead={() => { void markAllNotificationsRead(); }}
        onSelectNotification={(item) => { void openNotificationDetail(item); }}
      />

      <div className="staff-workarea flex flex-1">
        <Sidebar
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          userRole={effectiveRole}
        />

        <main className="staff-content flex-1 pb-12">
          {currentTab === 'my-service-point' && savedSheet && isDoctorView && (
            <div className="px-6 pt-5">
              <button className="rounded-lg border bg-white px-4 py-2 text-primary-700" onClick={() => setShowReprint(true)}>
                In lại phiếu vừa lưu — {savedSheet.summary.patientName} ({savedSheet.summary.visitCode})
              </button>
            </div>
          )}
          {currentTab === 'my-service-point' && (
            <MyServicePoint
              queueSummary={selectedQueue}
              services={availableServices}
              canTreat={isDoctorView}
              onUpdateStatus={handleUpdateStatus}
              onUndoStatus={handleUndoStatus}
              onCancelStatus={isDoctorView ? handleCancelStatus : undefined}
              isLoading={isLoading}
            />
          )}

          {currentTab === 'reception' && (
            <Reception
              packages={packages}
              services={availableServices}
              onCreateVisit={handleCreateVisit}
              onCheckInAppointment={handleCheckInAppointment}
              onRetryAppointmentRoute={initializeAppointmentRoute}
              currentAccount={currentAccount}
            />
          )}

          {isDoctorView && (
            <section hidden={currentTab !== 'doctor-consultation'}>
            <DoctorConsultation
              key={consultation?.id || 'no-consultation'}
              currentVersion={consultation?.version}
              followUp={followUpDraft}
              onPrintingChange={value => { printingRef.current = value; }}
              onSheetSaved={setSavedSheet}
              onPrinted={async () => {
                printingRef.current = false;
                await refreshConsultation();
                await fetchInitialData();
                setCurrentTab('my-service-point');
              }}
              currentVisitId={consultation?.visit_id}
              currentProgressId={consultation?.id}
              consultationError={consultationError}
              packages={packages}
              onRefresh={refreshConsultation}
              onEndConsultation={async () => {
                if (consultation) await handleUpdateStatus(consultation.id, 'COMPLETED', consultation.version);
                setCurrentTab('my-service-point');
              }}
              availableServices={availableServices}
              onOrderServices={handleOrderServices}
              currentAccount={currentAccount}
            />
            </section>
          )}

          <section hidden={currentTab !== 'appointments'}>
          {(
            <Appointments
              packages={packages}
              onDirectCheckIn={async (patientId, packageId) => { await handleCreateVisit(patientId, packageId); }}
              currentAccount={currentAccount}
              currentVisitId={isDoctorView ? consultation?.visit_id : undefined}
              followUpDraft={followUpDraft}
              onFollowUpDraft={setFollowUpDraft}
            />
          )}
          </section>

          {currentTab === 'authorization' && (
            <AuthorizationPage
              currentAccount={currentAccount}
            />
          )}

          {currentTab === 'admin-overview' && (
            <AdminOverview allQueues={allQueues} />
          )}
        </main>
      </div>

      {/* Modal hồ sơ nhân viên */}
      <PrintVisitModal isOpen={showReprint && isDoctorView} onClose={() => setShowReprint(false)}
        summary={savedSheet?.summary || null} sheetType={savedSheet?.sheetType} followUp={savedSheet?.followUp}
        followUpPackageName={packages.find(p => p.id === savedSheet?.followUp?.package_id)?.name}
        onAfterPrint={() => setShowReprint(false)} />
      <ProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        currentAccount={currentAccount}
        servicePoints={servicePoints}
        onAccountUpdate={(updated) => setCurrentAccount(updated)}
      />

      {/* Modal chi tiết thông báo */}
      <NotificationDetailModal
        notification={selectedNotification}
        isLoading={isNotificationDetailLoading}
        userRole={effectiveRole}
        onClose={closeNotificationDetail}
        onNavigateTab={(tab, servicePointId) => {
          setCurrentTab(tab);
          if (servicePointId && currentAccount.role === 'ADMIN') {
            setSelectedServicePointId(servicePointId);
          }
        }}
      />
    </div>
  );
};

export { LoginApp as App } from './LoginApp';
