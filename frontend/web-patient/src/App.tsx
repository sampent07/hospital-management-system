import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  Bell,
  Building2,
  CircleUserRound,
  Compass,
  Home,
  KeyRound,
  LogOut,
  Smartphone,
  Shapes,
  Users,
  X,
} from 'lucide-react';
import { AuthPage } from './pages/AuthPage';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { BookingPage } from './pages/BookingPage';
import { BookingHistoryPage } from './pages/BookingHistoryPage';
import { FeaturesPage } from './pages/FeaturesPage';
import { DemoInvoicesPage } from './pages/DemoInvoicesPage';
import { DemoPaymentPage } from './pages/DemoPaymentPage';
import { FeaturePreviewPage } from './pages/FeaturePreviewPage';
import { GuidePage } from './pages/GuidePage';
import { HomePage } from './pages/HomePage';
import { HospitalMapPage } from './pages/HospitalMapPage';
import { JourneyPage } from './pages/JourneyPage';
import { PackagesPage } from './pages/PackagesPage';
import { ProfilePage } from './pages/ProfilePage';
import { QueuePage } from './pages/QueuePage';
import { NotificationsPage } from './pages/NotificationsPage';
import { HealthRecordHubPage } from './pages/HealthRecordHubPage';
import { ManageProfilesPage } from './pages/ManageProfilesPage';
import { EnterpriseHomePage, type HomeView } from './pages/EnterpriseHomePage';
import { EnterpriseMembersPage } from './pages/EnterpriseMembersPage';
import { EnterpriseProfilePage } from './pages/EnterpriseProfilePage';
import { EnterpriseNotificationsPage } from './pages/EnterpriseNotificationsPage';
import { HospitalWebFooter } from './components/HospitalWebFooter';
import { HospitalPromotionCarousel } from './components/HospitalPromotionCarousel';
import { AppGuidePage } from './pages/AppGuidePage';
import { clearSession, patientApi, readSession, saveSession } from './services/api';
import type {
  AuthSession,
  CompanySummary,
  CompanyExamBatchItem,
  CompanyMemberItem,
  HealthSummaryItem,
  CompanyPackageOption,
  PatientVisit,
  NotificationItem,
} from './types/api';
import type { PatientPage, PreviewFeature } from './types/navigation';
import { vi } from './i18n/vi';
import { DEFAULT_FACILITY_TIMEZONE } from './utils/facilityTime';
import { useNotificationWebSocket } from './hooks/useNotificationWebSocket';

/** Các trang gốc của cổng bệnh nhân cá nhân */
const ROOT_PATIENT_PAGES: ReadonlySet<PatientPage> = new Set(['home', 'features', 'notifications', 'profile', 'appGuide', 'hospitalMap']);

export function App() {
  const [session, setSession] = useState<AuthSession | null>(() => readSession());
  const [page, setPage] = useState<PatientPage>('home');
  const [previewFeature, setPreviewFeature] = useState<PreviewFeature>('results');
  const [activeVisitId, setActiveVisitId] = useState<string | null>(null);
  const [mapTargetServicePointCode, setMapTargetServicePointCode] = useState<string | null>(null);
  const [homeSubView, setHomeSubView] = useState<HomeView>('menu');
  const [signedOut, setSignedOut] = useState(false);
  const [facilityTimezone, setFacilityTimezone] = useState(DEFAULT_FACILITY_TIMEZONE);

  // Dữ liệu doanh nghiệp
  const [company, setCompany] = useState<CompanySummary | null>(null);
  const [batches, setBatches] = useState<CompanyExamBatchItem[]>([]);
  const [members, setMembers] = useState<CompanyMemberItem[]>([]);
  const [summaries, setSummaries] = useState<HealthSummaryItem[]>([]);
  const [packages, setPackages] = useState<CompanyPackageOption[]>([]);
  const [enterpriseNotifications, setEnterpriseNotifications] = useState<NotificationItem[]>([]);
  const [enterpriseNotificationsError, setEnterpriseNotificationsError] = useState<string | null>(null);
  const [loadingCompany, setLoadingCompany] = useState(false);
  const [enterpriseDataError, setEnterpriseDataError] = useState<string | null>(null);
  const seenEnterpriseNotificationIdsRef = useRef<Set<string>>(new Set());

  // Số lượng thông báo chưa đọc của bệnh nhân cá nhân
  const [patientUnreadNotifsCount, setPatientUnreadNotifsCount] = useState<number>(0);
  const [patientNotificationToast, setPatientNotificationToast] = useState<NotificationItem | null>(null);

  // Navigation history stack
  const pageHistoryRef = useRef<PatientPage[]>([]);

  // Handler tuỳ chỉnh được trang con đăng ký để xử lý nút Back nội bộ
  // (ví dụ: lùi step đặt khám, đóng modal bác sĩ, lùi section hồ sơ)
  const customBackHandlerRef = useRef<(() => boolean) | null>(null);

  const registerBackHandler = useCallback((handler: (() => boolean) | null) => {
    customBackHandlerRef.current = handler;
  }, []);

  // Xác định người dùng có phải là tài khoản quản lý Doanh nghiệp hay không
  const isEnterpriseUser = Boolean(company) || session?.username === 'fpt_enterprise';

  const navigateTo = useCallback((nextPage: PatientPage) => {
    if (isEnterpriseUser) {
      if (nextPage === 'joinCodes') {
        setHomeSubView('joinCodes');
        setPage('home');
        return;
      }
      if (nextPage === 'batches') {
        setHomeSubView('openBatch');
        setPage('home');
        return;
      }
      if (nextPage === 'summaries') {
        setHomeSubView('healthReport');
        setPage('home');
        return;
      }
      if (nextPage === 'packages') {
        setHomeSubView('packageHistory');
        setPage('home');
        return;
      }
      if (nextPage === 'booking') {
        setHomeSubView('orderPackage');
        setPage('home');
        return;
      }
      if (nextPage === 'home') {
        setHomeSubView('menu');
        pageHistoryRef.current = [];
      } else {
        const history = pageHistoryRef.current;
        if (history.length === 0 || history[history.length - 1] !== nextPage) {
          history.push(nextPage);
        }
        if (history.length > 20) history.shift();
      }
      setPage(nextPage);
      return;
    }

    // Điều hướng cho cổng Bệnh nhân cá nhân
    setPage((currentPage) => {
      if (ROOT_PATIENT_PAGES.has(nextPage)) {
        pageHistoryRef.current = [];
      } else {
        const history = pageHistoryRef.current;
        if (history.length === 0 || history[history.length - 1] !== currentPage) {
          history.push(currentPage);
        }
        if (history.length > 20) history.shift();
      }
      return nextPage;
    });
  }, [isEnterpriseUser]);

  const goBack = useCallback(() => {
    // Nếu trang con đăng ký custom handler, thử dùng trước (lùi step, đóng modal...)
    if (customBackHandlerRef.current) {
      const handled = customBackHandlerRef.current();
      if (handled) return; // handler đã xử lý nội bộ, không pop history
    }
    const history = pageHistoryRef.current;
    const previousPage = history.pop() ?? 'home';
    setPage(previousPage);
  }, []);

  const selectVisit = useCallback((visitId: string) => setActiveVisitId(visitId), []);
  const checkedIn = useCallback((visit: PatientVisit) => {
    setActiveVisitId(visit.id);
    navigateTo('journey');
  }, [navigateTo]);

  const preview = useCallback((feature: PreviewFeature) => {
    setPreviewFeature(feature);
    navigateTo('featurePreview');
  }, [navigateTo]);

  // Xoá custom back handler mỗi khi chuyển trang để handler cũ không bị giữ lại
  useEffect(() => {
    customBackHandlerRef.current = null;
  }, [page]);

  useEffect(() => {
    void patientApi
      .publicConfig()
      .then((config) => setFacilityTimezone(config.facility_timezone))
      .catch(() => undefined);
  }, []);

  // Lắng nghe sự kiện token hết hạn
  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession();
      setSession(null);
      setCompany(null);
      setActiveVisitId(null);
      setPage('home');
      pageHistoryRef.current = [];
      setSignedOut(true);
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

  // Tải thông tin lượt khám cho bệnh nhân
  useEffect(() => {
    if (!session || isEnterpriseUser) return;
    void patientApi.visits(session.access_token).then((vList) => {
      if (vList[0]) setActiveVisitId((curr) => curr ?? vList[0].id);
    }).catch(() => undefined);
  }, [session, isEnterpriseUser]);

  // Tải số lượng thông báo chưa đọc cho bệnh nhân cá nhân
  const loadPatientNotificationsCount = useCallback(async () => {
    if (!session || isEnterpriseUser) return;
    try {
      const notifs = await patientApi.myNotifications(session.access_token);
      const unread = notifs.filter((n) => !n.is_read).length;
      setPatientUnreadNotifsCount(unread);
    } catch {
      // Bỏ qua lỗi
    }
  }, [session, isEnterpriseUser]);

  const handlePatientNotificationCreated = useCallback(async (event: { payload: { notification_id: string } }) => {
    if (!session || isEnterpriseUser) return;
    try {
      const notifications = await patientApi.myNotifications(session.access_token);
      setPatientUnreadNotifsCount(notifications.filter((notification) => !notification.is_read).length);
      const created = notifications.find((notification) => notification.id === event.payload.notification_id);
      if (created) setPatientNotificationToast(created);
    } catch {
      void loadPatientNotificationsCount();
    }
  }, [session, isEnterpriseUser, loadPatientNotificationsCount]);

  useNotificationWebSocket(
    session && !isEnterpriseUser ? session.access_token : undefined,
    handlePatientNotificationCreated,
  );

  useEffect(() => {
    if (!patientNotificationToast) return undefined;
    const timeoutId = window.setTimeout(() => setPatientNotificationToast(null), 9000);
    return () => window.clearTimeout(timeoutId);
  }, [patientNotificationToast]);

  useEffect(() => {
    void loadPatientNotificationsCount();

    const refreshVisibleNotifications = () => {
      if (document.visibilityState === 'visible') {
        void loadPatientNotificationsCount();
      }
    };
    const intervalId = window.setInterval(refreshVisibleNotifications, 15000);
    window.addEventListener('focus', refreshVisibleNotifications);
    document.addEventListener('visibilitychange', refreshVisibleNotifications);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshVisibleNotifications);
      document.removeEventListener('visibilitychange', refreshVisibleNotifications);
    };
  }, [loadPatientNotificationsCount, page]);

  // Tải dữ liệu Doanh nghiệp nếu tài khoản có đại diện công ty
  const loadEnterpriseData = useCallback(async () => {
    if (!session) return;
    setLoadingCompany(true);
    setEnterpriseDataError(null);
    try {
      const comp = await patientApi.managedCompany(session.access_token);
      if (!comp) {
        throw new Error('Tài khoản chưa được liên kết với hồ sơ doanh nghiệp.');
      }
      setCompany(comp);

      const [b, m, s, p] = await Promise.all([
        patientApi.companyBatches(session.access_token, comp.id),
        patientApi.companyMembers(session.access_token, comp.id),
        patientApi.companyHealthSummaries(session.access_token, comp.id),
        patientApi.companyPackages(session.access_token, comp.id),
      ]);
      setBatches(b);
      setMembers(m);
      setSummaries(s);
      setPackages(p);
    } catch (err) {
      console.error('Không thể tải dữ liệu doanh nghiệp:', err);
      setEnterpriseDataError(
        err instanceof Error ? err.message : 'Không thể tải dữ liệu doanh nghiệp.',
      );
    } finally {
      setLoadingCompany(false);
    }
  }, [session]);

  const loadEnterpriseNotifications = useCallback(async () => {
    if (!session) return;
    try {
      const notifications = await patientApi.myNotifications(session.access_token);
      const hasNewApproval = notifications.some(
        (notification) =>
          notification.notification_type === 'COMPANY_BATCH_APPROVED' &&
          !seenEnterpriseNotificationIdsRef.current.has(notification.id),
      );
      seenEnterpriseNotificationIdsRef.current = new Set(notifications.map((notification) => notification.id));
      setEnterpriseNotifications(notifications);
      setEnterpriseNotificationsError(null);

      if (hasNewApproval && company) {
        try {
          setBatches(await patientApi.companyBatches(session.access_token, company.id));
        } catch (err) {
          console.error('Không thể làm mới danh sách đợt khám sau khi được duyệt:', err);
        }
      }
    } catch (err) {
      setEnterpriseNotificationsError(
        err instanceof Error ? err.message : 'Không thể tải thông báo doanh nghiệp.',
      );
    }
  }, [company, session]);

  const markEnterpriseNotificationRead = useCallback(async (notificationId: string) => {
    if (!session) return;
    try {
      await patientApi.markNotificationRead(session.access_token, notificationId);
      setEnterpriseNotifications((current) =>
        current.map((notification) =>
          notification.id === notificationId ? { ...notification, is_read: true } : notification,
        ),
      );
      setEnterpriseNotificationsError(null);
    } catch (err) {
      setEnterpriseNotificationsError(
        err instanceof Error ? err.message : 'Không thể đánh dấu thông báo đã đọc.',
      );
    }
  }, [session]);

  const markAllEnterpriseNotificationsRead = useCallback(async () => {
    if (!session) return;
    try {
      await patientApi.markAllNotificationsRead(session.access_token);
      setEnterpriseNotifications((current) =>
        current.map((notification) => ({ ...notification, is_read: true })),
      );
      setEnterpriseNotificationsError(null);
    } catch (err) {
      setEnterpriseNotificationsError(
        err instanceof Error ? err.message : 'Không thể đánh dấu tất cả thông báo đã đọc.',
      );
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      void loadEnterpriseData();
    }
  }, [session, loadEnterpriseData]);

  useEffect(() => {
    if (!session || !isEnterpriseUser) {
      setEnterpriseNotifications([]);
      setEnterpriseNotificationsError(null);
      seenEnterpriseNotificationIdsRef.current.clear();
      return;
    }

    void loadEnterpriseNotifications();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadEnterpriseNotifications();
    }, 15000);
    window.addEventListener('focus', loadEnterpriseNotifications);
    document.addEventListener('visibilitychange', loadEnterpriseNotifications);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', loadEnterpriseNotifications);
      document.removeEventListener('visibilitychange', loadEnterpriseNotifications);
    };
  }, [session, isEnterpriseUser, loadEnterpriseNotifications]);

  const authenticate = useCallback((nextSession: AuthSession) => {
    saveSession(nextSession);
    setSession(nextSession);
    setPage('home');
    pageHistoryRef.current = [];
    setSignedOut(false);
  }, []);

  function signOut() {
    clearSession();
    setSession(null);
    setCompany(null);
    setActiveVisitId(null);
    setBatches([]);
    setMembers([]);
    setSummaries([]);
    setPackages([]);
    setPage('home');
    pageHistoryRef.current = [];
    setSignedOut(true);
  }

  if (!session) {
    return (
      <>
        <AuthPage onAuthenticated={authenticate} facilityTimezone={facilityTimezone} />
        {signedOut && <p className="sr-only" role="status">{vi.signOutConfirm}</p>}
        <HospitalWebFooter />
      </>
    );
  }

  // =========================================================================
  // GIAO DIỆN 1: CỔNG DOANH NGHIỆP (Tài khoản đại diện doanh nghiệp / fpt_enterprise)
  // =========================================================================
  if (isEnterpriseUser) {
    const pendingCount = members.filter((m) => m.company_join_status === 'CHO_DUYET').length;
    const unreadNotificationCount = enterpriseNotifications.filter((notification) => !notification.is_read).length;

    return (
      <div className="app-backdrop min-h-screen text-slate-900">
        <div className="app-shell min-h-screen bg-[#f7f9fc] pb-[calc(5.4rem+env(safe-area-inset-bottom))]">
          {/* Header Cổng Doanh Nghiệp */}
          <header className="app-header sticky top-0 z-30 px-5 pb-3 pt-[calc(env(safe-area-inset-top)+.8rem)]">
            <div className="flex items-center gap-3">
              {page !== 'home' && (
                <button onClick={goBack} aria-label="Quay lại" title="Quay lại" className="icon-button">
                  <ArrowLeft size={19} aria-hidden="true" />
                </button>
              )}
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm shrink-0">
                <Building2 size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <strong className="block text-[14px] font-extrabold tracking-tight text-slate-950 truncate">
                  {company ? company.name : 'Cổng Doanh Nghiệp'}
                </strong>
                <span className="block truncate text-[11px] font-medium text-slate-500">
                  {company ? `MST: ${company.tax_code} · Quản lý khám đoàn` : 'Smart OPD · Cổng Doanh Nghiệp'}
                </span>
              </div>
              <HeaderNotificationButton count={unreadNotificationCount} active={page === 'notifications'} onClick={() => navigateTo('notifications')} />
              <button onClick={signOut} aria-label={vi.logout} title={vi.logout} className="icon-button">
                <LogOut size={18} aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Nội dung chính Doanh nghiệp */}
          <main className="mx-auto max-w-[28rem] px-5 pb-6 pt-5">
            {page === 'home' && homeSubView === 'menu' && company && (
              <div className="mb-6">
                <HospitalPromotionCarousel audience="enterprise" onAction={(index) => setHomeSubView(index === 0 ? 'examSchedule' : index === 1 ? 'openBatch' : 'healthReport')} />
              </div>
            )}
            {enterpriseDataError && (
              <div role="alert" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p>{enterpriseDataError}</p>
                <button
                  type="button"
                  onClick={() => void loadEnterpriseData()}
                  className="mt-2 font-bold underline underline-offset-2"
                >
                  Thử tải lại dữ liệu
                </button>
              </div>
            )}
            {page === 'home' && company && (
              <EnterpriseHomePage
                token={session.access_token}
                company={company}
                batches={batches}
                packages={packages}
                members={members}
                summaries={summaries}
                facilityTimezone={facilityTimezone}
                initialView={homeSubView}
                onViewChange={(v) => setHomeSubView(v)}
                onRefresh={loadEnterpriseData}
              />
            )}

            {page === 'notifications' && (
              <EnterpriseNotificationsPage
                batches={batches}
                members={members}
                summaries={summaries}
                notifications={enterpriseNotifications}
                notificationsError={enterpriseNotificationsError}
                onNavigate={navigateTo}
                onMarkRead={markEnterpriseNotificationRead}
                onMarkAllRead={markAllEnterpriseNotificationsRead}
              />
            )}

            {page === 'appGuide' && <AppGuidePage onBack={() => navigateTo('home')} />}

            {page === 'members' && company && (
              <EnterpriseMembersPage
                token={session.access_token}
                companyId={company.id}
                members={members}
                onRefresh={loadEnterpriseData}
              />
            )}

            {page === 'profile' && company && (
              <EnterpriseProfilePage
                token={session.access_token}
                company={company}
                packages={packages}
                onCompanyUpdated={(updated) => setCompany(updated)}
              />
            )}

            {!company && loadingCompany && (
              <div className="py-16 text-center text-xs text-slate-400">Đang tải dữ liệu doanh nghiệp...</div>
            )}
            {!company && !loadingCompany && !enterpriseDataError && (
              <div role="alert" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
                <p>{enterpriseDataError || 'Không thể tải thông tin doanh nghiệp.'}</p>
                <button type="button" onClick={() => void loadEnterpriseData()} className="mt-3 font-bold underline underline-offset-2">Thử tải lại</button>
              </div>
            )}
          </main>

          {/* Thanh điều hướng Doanh nghiệp (4 mục: Trang chủ, Thông báo, Nhân sự, Doanh nghiệp) */}
          <nav aria-label="Điều hướng Doanh nghiệp" className="bottom-navigation">
            <NavItem
              page="home"
              active={page}
              onClick={navigateTo}
              icon={<Home size={20} />}
              label="Trang chủ"
            />
            <NavItem
              page="appGuide"
              active={page}
              onClick={navigateTo}
              icon={<Smartphone size={20} />}
              label={vi.appGuideNav}
            />
            <NavItem
              page="joinCodes"
              active={page === 'home' && homeSubView === 'joinCodes' ? 'joinCodes' : page}
              onClick={navigateTo}
              icon={<KeyRound size={20} />}
              label={vi.companyJoinCodesTitle}
            />
            <NavItem
              page="members"
              active={page}
              onClick={navigateTo}
              icon={<Users size={20} />}
              label="Nhân sự"
              badge={pendingCount > 0 ? pendingCount : undefined}
            />
            <NavItem
              page="profile"
              active={page}
              onClick={navigateTo}
              icon={<Building2 size={20} />}
              label="Doanh nghiệp"
            />
          </nav>
        </div>
        <HospitalWebFooter onOpenGuide={() => navigateTo('appGuide')} />
      </div>
    );
  }

  // =========================================================================
  // GIAO DIỆN 2: CỔNG BỆNH NHÂN CÁ NHÂN (Tài khoản bệnh nhân thông thường)
  // =========================================================================
  const prevPage = pageHistoryRef.current.length > 0
    ? pageHistoryRef.current[pageHistoryRef.current.length - 1]
    : 'home';
  const backLabel = prevPage === 'features' ? vi.backToFunctions : vi.backToHome;

  const activePatientTab: PatientPage =
    page === 'profile' ? 'profile' :
    page === 'appGuide' ? 'appGuide' :
    page === 'hospitalMap' ? 'hospitalMap' :
    page === 'home' ? 'home' :
    'features';

  return (
    <div className="app-backdrop min-h-screen text-slate-900">
      <div className="app-shell min-h-screen bg-[#f7f9fc] pb-[calc(5.4rem+env(safe-area-inset-bottom))]">
        <header className="app-header sticky top-0 z-30 px-5 pb-3 pt-[calc(env(safe-area-inset-top)+.8rem)]">
          <div className="flex items-center gap-3">
              {page !== 'home' && (
              <button onClick={goBack} aria-label={backLabel} title={backLabel} className="icon-button">
                <ArrowLeft size={19} aria-hidden="true" />
              </button>
              )}
              <img src="/icons/smart-opd.svg" alt="" className="h-10 w-10 rounded-2xl shadow-sm" />
              <div className="min-w-0 flex-1">
                <strong className="block text-[15px] font-extrabold tracking-tight text-slate-950 truncate">
                  {vi.hospitalDemoName}
                </strong>
                <span className="block truncate text-[11px] font-medium text-slate-500">
                  {vi.appName} · {vi.patientPortal}
                </span>
              </div>
              <HeaderNotificationButton count={patientUnreadNotifsCount} active={page === 'notifications'} onClick={() => navigateTo('notifications')} />
              <button onClick={signOut} aria-label={vi.logout} title={vi.logout} className="icon-button">
                <LogOut size={18} aria-hidden="true" />
              </button>
          </div>
        </header>

        <main className="mx-auto max-w-[28rem] px-5 pb-6 pt-5">
          {page === 'home' && (
            <HomePage token={session.access_token} onNavigate={navigateTo} onPreview={preview} />
          )}
          {page === 'features' && (
            <FeaturesPage onNavigate={navigateTo} onPreview={preview} onRegisterBack={registerBackHandler} />
          )}
          {page === 'booking' && (
            <BookingPage token={session.access_token} facilityTimezone={facilityTimezone} onNavigate={navigateTo} onRegisterBack={registerBackHandler} />
          )}
          {page === 'bookingHistory' && (
            <BookingHistoryPage token={session.access_token} facilityTimezone={facilityTimezone} onNavigate={navigateTo} />
          )}
          {page === 'appointments' && (
            <AppointmentsPage token={session.access_token} facilityTimezone={facilityTimezone} onCheckIn={checkedIn} onNavigate={navigateTo} />
          )}
          {page === 'journey' && (
            <JourneyPage
              token={session.access_token}
              facilityTimezone={facilityTimezone}
              selectedVisitId={activeVisitId}
              onSelectVisit={selectVisit}
              onOpenMap={(servicePointCode) => {
                setMapTargetServicePointCode(servicePointCode ?? null);
                navigateTo('hospitalMap');
              }}
            />
          )}
          {page === 'hospitalMap' && (
            <HospitalMapPage initialTargetCode={mapTargetServicePointCode} />
          )}
          {page === 'queues' && (
            <QueuePage token={session.access_token} visitId={activeVisitId} />
          )}
          {page === 'hospitalFees' && (
            <DemoPaymentPage token={session.access_token} facilityTimezone={facilityTimezone} onNavigate={navigateTo} />
          )}
          {page === 'invoices' && (
            <DemoInvoicesPage token={session.access_token} facilityTimezone={facilityTimezone} onNavigate={navigateTo} />
          )}
          {page === 'packages' && (
            <PackagesPage token={session.access_token} facilityTimezone={facilityTimezone} onNavigate={navigateTo} />
          )}
          {page === 'healthRecordHub' && (
            <HealthRecordHubPage token={session.access_token} facilityTimezone={facilityTimezone} onNavigate={navigateTo} onRegisterBack={registerBackHandler} />
          )}
          {/* Shortcut từ menu Chức năng → mở thẳng màn hình kết quả cận lâm sàng */}
          {page === 'labResultsShortcut' && (
            <HealthRecordHubPage token={session.access_token} facilityTimezone={facilityTimezone} onNavigate={navigateTo} onRegisterBack={registerBackHandler} initialShortcut="lab_results" />
          )}
          {/* Quản lý hồ sơ người thân: chỉnh sửa và xóa */}
          {page === 'manageProfiles' && (
            <ManageProfilesPage token={session.access_token} />
          )}
          {page === 'notifications' && (
            <NotificationsPage
              token={session.access_token}
              onNotificationsRead={loadPatientNotificationsCount}
            />
          )}
          {page === 'profile' && (
            <ProfilePage token={session.access_token} />
          )}
          {page === 'appGuide' && <AppGuidePage onBack={() => navigateTo('home')} />}
          {page === 'guide' && (
            <GuidePage onNavigate={navigateTo} />
          )}
          {page === 'featurePreview' && (
            <FeaturePreviewPage feature={previewFeature} />
          )}
        </main>

        {patientNotificationToast && (
          <div role="status" aria-live="polite" className="fixed bottom-[calc(5.8rem+env(safe-area-inset-bottom))] left-4 right-4 z-50 mx-auto flex max-w-[28rem] items-start gap-3 rounded-2xl border border-blue-200 bg-white p-4 shadow-xl">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700"><Bell size={19} /></span>
            <button type="button" onClick={() => { setPatientNotificationToast(null); navigateTo('notifications'); }} className="min-w-0 flex-1 text-left">
              <strong className="block text-xs font-extrabold text-slate-900">Thông báo mới</strong>
              <span className="mt-1 block text-xs leading-relaxed text-slate-600">{patientNotificationToast.content}</span>
              <span className="mt-2 block text-[11px] font-bold text-blue-700">Xem trong mục Thông báo</span>
            </button>
            <button type="button" aria-label="Đóng thông báo" onClick={() => setPatientNotificationToast(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X size={16} /></button>
          </div>
        )}

        {/* Thanh điều hướng Bệnh nhân cá nhân (Trang chủ, Chức năng, Thông báo, Hồ sơ) */}
        <nav aria-label="Điều hướng chính" className="bottom-navigation">
          <NavItem
            page="home"
            active={activePatientTab}
            onClick={navigateTo}
            icon={<Home size={20} />}
            label="Trang chủ"
          />
          <NavItem
            page="features"
            active={activePatientTab}
            onClick={navigateTo}
            icon={<Shapes size={20} />}
            label="Chức năng"
          />
          <NavItem
            page="appGuide"
            active={activePatientTab}
            onClick={navigateTo}
            icon={<Smartphone size={20} />}
            label={vi.appGuideNav}
          />
          <NavItem
            page="profile"
            active={activePatientTab}
            onClick={navigateTo}
            icon={<CircleUserRound size={20} />}
            label="Hồ sơ"
          />
          <NavItem
            page="hospitalMap"
            active={activePatientTab}
            onClick={navigateTo}
            icon={<Compass size={20} />}
            label={vi.menuHospitalMap}
          />
        </nav>
      </div>
      <HospitalWebFooter onOpenGuide={() => navigateTo('appGuide')} />
    </div>
  );
}

function NavItem({
  page,
  active,
  onClick,
  icon,
  label,
  badge,
  badgeColor = 'bg-rose-600',
}: {
  page: PatientPage;
  active: PatientPage;
  onClick: (page: PatientPage) => void;
  icon: ReactNode;
  label: string;
  badge?: number;
  badgeColor?: string;
}) {
  const isActive = page === active;
  return (
    <button
      onClick={() => onClick(page)}
      aria-current={isActive ? 'page' : undefined}
      className={`nav-item relative ${isActive ? 'nav-item-active' : ''}`}
    >
      <span className="nav-icon relative">
        {icon}
        {badge !== undefined && (
          <span
            className={`absolute -top-1.5 -right-2 flex h-4 min-w-4 px-1 items-center justify-center rounded-full ${badgeColor} text-[9px] font-black text-white shadow-xs`}
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </span>
      <span>{label}</span>
    </button>
  );
}

function HeaderNotificationButton({ count, active, onClick }: { count: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={count > 0 ? vi.webNotifications + ' (' + count + ')' : vi.webNotifications} title={vi.webNotifications} className={`icon-button relative ${active ? 'bg-blue-50 text-blue-700' : ''}`}>
      <Bell size={18} aria-hidden="true" />
      {count > 0 && <span className="notification-count">{count > 99 ? '99+' : count}</span>}
    </button>
  );
}
