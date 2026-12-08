import React, { useState } from 'react';
import {
  Activity,
  User,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  AlertCircle,
  Phone,
  UserPlus,
  LogIn,
  CheckCircle2,
  Building2,
  Mail,
  Briefcase
} from 'lucide-react';
import { AccountType, PartnerCompany, PatientProfile, PatientUser } from '../types';
import { defaultPatientProfilesList } from '../utils/mockImagingData';
import { getPartnerCompanies, registerPartnerCompany } from '../utils/corporateStore';

interface LoginProps {
  onLoginSuccess: (user: PatientUser) => void;
}

const mockPatients: PatientUser[] = [
  {
    id: 'pat-01-hung',
    username: 'patient',
    accountType: 'INDIVIDUAL',
    fullName: 'Lê Văn Hùng',
    patientCode: 'BN-20261111',
    visitId: 'VK-20261111-001',
    queueNumber: '#001',
    gender: 'Nam',
    age: 38,
    phone: '0909 123 456'
  },
  {
    id: 'pat-02-lan',
    username: 'pat-02',
    accountType: 'INDIVIDUAL',
    fullName: 'Phạm Thị Lan',
    patientCode: 'BN-20261112',
    visitId: 'VK-20261111-002',
    queueNumber: '#002',
    gender: 'Nữ',
    age: 28,
    phone: '0908 654 321'
  }
];

const mockCorporateAccounts: PatientUser[] = [
  {
    id: 'corp-acc-smartopd',
    username: 'smartopd',
    accountType: 'CORPORATE',
    fullName: 'Nguyễn Văn Minh (Trưởng phòng HR)',
    patientCode: 'DN-SMARTOPD',
    visitId: 'CORP-SMARTOPD',
    queueNumber: 'DN-01',
    gender: 'Nam',
    age: 35,
    phone: '0912 345 678',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    taxCode: '0315678901',
    email: 'hr@smartopd.vn'
  },
  {
    id: 'corp-acc-techvina',
    username: 'techvina',
    accountType: 'CORPORATE',
    fullName: 'Trần Thị Hương (Phụ trách Phúc lợi)',
    patientCode: 'DN-TECHVINA',
    visitId: 'CORP-TECHVINA',
    queueNumber: 'DN-02',
    gender: 'Nữ',
    age: 32,
    phone: '0918 222 333',
    companyId: 'comp-techvina',
    companyName: 'Công ty TNHH Điện tử TechVina',
    taxCode: '0312345678',
    email: 'hr@techvina.vn'
  }
];

export const Login: React.FC<LoginProps> = ({ onLoginSuccess }) => {
  // Loại tài khoản: 'INDIVIDUAL' (Cá nhân) hoặc 'CORPORATE' (Doanh nghiệp)
  const [accountType, setAccountType] = useState<AccountType>('INDIVIDUAL');

  // Chế độ: 'LOGIN' (Đăng Nhập) hoặc 'REGISTER' (Đăng Ký Tài Khoản Mới)
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');

  // State cho Form Đăng Nhập
  const [username, setUsername] = useState<string>('patient');
  const [password, setPassword] = useState<string>('Patient@123');
  const [showPassword, setShowPassword] = useState<boolean>(false);

  // State Đăng ký Cá nhân
  const [regFullName, setRegFullName] = useState<string>('');
  const [regPhone, setRegPhone] = useState<string>('');
  const [regAge, setRegAge] = useState<number>(30);
  const [regGender, setRegGender] = useState<'MALE' | 'FEMALE'>('MALE');
  const [regIdCard, setRegIdCard] = useState<string>('');
  const [regAddress, setRegAddress] = useState<string>('TP. Hồ Chí Minh');

  // State Đăng ký Doanh nghiệp
  const [regCompanyName, setRegCompanyName] = useState<string>('');
  const [regTaxCode, setRegTaxCode] = useState<string>('');
  const [regIndustry, setRegIndustry] = useState<string>('Công nghệ / Văn phòng');
  const [regContactPerson, setRegContactPerson] = useState<string>('');
  const [regCompanyEmail, setRegCompanyEmail] = useState<string>('');

  // Mật khẩu đăng ký chung
  const [regPassword, setRegPassword] = useState<string>('');
  const [regConfirmPassword, setRegConfirmPassword] = useState<string>('');
  const [showRegPassword, setShowRegPassword] = useState<boolean>(false);

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Bước xác thực OTP trực tiếp sau khi điền form đăng ký (không chờ Admin duyệt)
  const [otpStep, setOtpStep] = useState<boolean>(false);
  const [otpInput, setOtpInput] = useState<string>('');
  const [generatedOtp, setGeneratedOtp] = useState<string>('');

  const handleSwitchAccountType = (type: AccountType) => {
    setAccountType(type);
    setError(null);
    setSuccessMessage(null);
    setOtpStep(false);
    setOtpInput('');
    if (type === 'CORPORATE') {
      setUsername('smartopd');
      setPassword('Company@123');
    } else {
      setUsername('patient');
      setPassword('Patient@123');
    }
  };

  // Xử lý Đăng Nhập
  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setIsLoading(true);

    setTimeout(() => {
      const cleanUser = username.trim().toLowerCase();

      if (accountType === 'CORPORATE') {
        const matchedCorp = mockCorporateAccounts.find(
          (c) =>
            c.username.toLowerCase() === cleanUser ||
            c.companyName?.toLowerCase() === cleanUser ||
            c.taxCode === username.trim()
        );
        if (matchedCorp) {
          onLoginSuccess(matchedCorp);
          setIsLoading(false);
          return;
        }

        // Kiểm tra xem có khớp với doanh nghiệp trong danh mục đối tác không
        const partnerMatch = getPartnerCompanies().find(
          (p) =>
            p.code.toLowerCase() === cleanUser ||
            p.taxCode === username.trim() ||
            p.name.toLowerCase().includes(cleanUser)
        );
        if (partnerMatch && password.trim()) {
          const corpUser: PatientUser = {
            id: `corp-acc-${partnerMatch.id}`,
            username: username.trim(),
            accountType: 'CORPORATE',
            fullName: partnerMatch.contactPerson,
            patientCode: partnerMatch.code,
            visitId: `CORP-${partnerMatch.code}`,
            queueNumber: 'DN',
            gender: 'Nam',
            age: 35,
            phone: partnerMatch.contactPhone,
            companyId: partnerMatch.id,
            companyName: partnerMatch.name,
            taxCode: partnerMatch.taxCode,
            email: partnerMatch.contactEmail
          };
          onLoginSuccess(corpUser);
          setIsLoading(false);
          return;
        }

        if (username.trim() && password.trim()) {
          const dynamicCorp: PatientUser = {
            ...mockCorporateAccounts[0],
            username: username.trim()
          };
          onLoginSuccess(dynamicCorp);
        } else {
          setError('Tên đăng nhập hoặc mật khẩu doanh nghiệp không chính xác!');
        }
        setIsLoading(false);
        return;
      }

      // Tài khoản Cá nhân
      const matched = mockPatients.find(
        (p) =>
          p.username.toLowerCase() === cleanUser ||
          p.fullName.toLowerCase() === cleanUser
      );

      if (matched && password === 'Patient@123') {
        onLoginSuccess(matched);
      } else if (username.trim() && password.trim()) {
        const dynamicUser: PatientUser = {
          id: `pat-${Date.now()}`,
          username: username.trim(),
          accountType: 'INDIVIDUAL',
          fullName: username.trim() === 'patient' ? 'Lê Văn Hùng' : username.trim(),
          patientCode: 'BN-20261111',
          visitId: 'VK-20261111-001',
          queueNumber: '#001',
          gender: 'Nam',
          age: 38,
          phone: '0909 123 456'
        };
        onLoginSuccess(dynamicUser);
      } else {
        setError('Tên đăng nhập hoặc mật khẩu không chính xác!');
      }
      setIsLoading(false);
    }, 350);
  };

  // Bước 1 của Đăng Ký: kiểm tra form và chuyển thẳng sang xác nhận mã OTP trực tiếp (không chờ Admin duyệt)
  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (accountType === 'CORPORATE') {
      if (!regCompanyName.trim()) {
        setError('Vui lòng nhập Tên Doanh Nghiệp / Cơ Quan!');
        return;
      }
      if (!regTaxCode.trim()) {
        setError('Vui lòng nhập Mã số thuế doanh nghiệp!');
        return;
      }
      if (!regContactPerson.trim()) {
        setError('Vui lòng nhập tên Người đại diện / HR!');
        return;
      }
      if (!regPhone.trim()) {
        setError('Vui lòng nhập Số điện thoại liên hệ doanh nghiệp!');
        return;
      }
      if (regPassword.length < 6) {
        setError('Mật khẩu phải có tối thiểu 6 ký tự!');
        return;
      }
      if (regPassword !== regConfirmPassword) {
        setError('Mật khẩu xác nhận không khớp!');
        return;
      }
    } else {
      if (!regFullName.trim()) {
        setError('Vui lòng nhập họ và tên bệnh nhân!');
        return;
      }
      if (!regPhone.trim()) {
        setError('Vui lòng nhập số điện thoại liên hệ!');
        return;
      }
      if (!regAge || regAge <= 0 || regAge > 120) {
        setError('Vui lòng nhập độ tuổi hợp lệ!');
        return;
      }
      if (regPassword.length < 6) {
        setError('Mật khẩu phải có tối thiểu 6 ký tự!');
        return;
      }
      if (regPassword !== regConfirmPassword) {
        setError('Mật khẩu xác nhận không khớp! Vui lòng kiểm tra lại.');
        return;
      }
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    setGeneratedOtp(code);
    setOtpInput('');
    setOtpStep(true);
    setSuccessMessage(
      `Đã gửi mã xác thực OTP tới số ${regPhone.trim()}. Nhập mã để kích hoạt tài khoản ngay.`
    );
  };

  // Gửi lại mã OTP trực tiếp
  const handleResendOtp = () => {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    setGeneratedOtp(code);
    setOtpInput('');
    setError(null);
    setSuccessMessage(`Đã cấp lại mã OTP mới cho số ${regPhone.trim()}.`);
  };

  // Bước 2 của Đăng Ký: xác nhận mã OTP -> kích hoạt ACTIVE và đăng nhập ngay lập tức
  const handleVerifyOtpAndActivate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (otpInput.trim() !== generatedOtp) {
      setError('Mã OTP không chính xác. Vui lòng kiểm tra lại!');
      return;
    }

    setIsLoading(true);

    if (accountType === 'CORPORATE') {
      setTimeout(() => {
        const compId = `comp-${Date.now()}`;
        const compCode = `DN-${Date.now().toString().slice(-6)}`;

        const newCompany: PartnerCompany = {
          id: compId,
          code: compCode,
          name: regCompanyName.trim(),
          taxCode: regTaxCode.trim(),
          industry: regIndustry.trim() || 'Doanh nghiệp liên kết',
          address: regAddress.trim() || 'TP. Hồ Chí Minh',
          contactPerson: regContactPerson.trim(),
          contactPhone: regPhone.trim(),
          contactEmail: regCompanyEmail.trim() || 'hr@company.vn',
          employeeCount: 50,
          contractStatus: 'ACTIVE',
          description: 'Doanh nghiệp vừa đăng ký và kích hoạt trực tiếp qua OTP trên Smart OPD.'
        };
        registerPartnerCompany(newCompany);

        const corpUser: PatientUser = {
          id: `corp-acc-${compId}`,
          username: regPhone.trim(),
          accountType: 'CORPORATE',
          fullName: regContactPerson.trim(),
          patientCode: compCode,
          visitId: `CORP-${compCode}`,
          queueNumber: compCode,
          gender: 'Nam',
          age: 35,
          phone: regPhone.trim(),
          companyId: compId,
          companyName: regCompanyName.trim(),
          taxCode: regTaxCode.trim(),
          email: regCompanyEmail.trim() || 'hr@company.vn'
        };

        try {
          localStorage.setItem('smart_opd_patient_user', JSON.stringify(corpUser));
        } catch {
          // ignore
        }

        setSuccessMessage('Xác thực OTP thành công! Tài khoản Doanh nghiệp đã kích hoạt (ACTIVE) và đang đăng nhập...');
        setTimeout(() => {
          setIsLoading(false);
          onLoginSuccess(corpUser);
        }, 550);
      }, 350);
      return;
    }

    setTimeout(() => {
      const generatedCode = `BN-${Date.now().toString().slice(-8)}`;
      const generatedQueue = `#${Math.floor(100 + Math.random() * 900)}`;

      const newUser: PatientUser = {
        id: `pat-${Date.now()}`,
        username: regPhone.trim(),
        accountType: 'INDIVIDUAL',
        fullName: regFullName.trim(),
        patientCode: generatedCode,
        visitId: `VK-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-001`,
        queueNumber: generatedQueue,
        gender: regGender === 'FEMALE' ? 'Nữ' : 'Nam',
        age: Number(regAge),
        phone: regPhone.trim()
      };

      const newProfile: PatientProfile = {
        id: `prof-self-${Date.now()}`,
        relationship: 'SELF',
        relationshipLabel: 'Bản thân',
        isDefault: true,
        fullName: regFullName.trim(),
        phone: regPhone.trim(),
        age: Number(regAge),
        gender: regGender,
        insuranceCard: regIdCard.trim() || 'DN 4 79 20261111',
        idCardNumber: regIdCard.trim(),
        selectedDiseases: [],
        medicalHistoryDetail: '',
        maritalStatus: 'MARRIED',
        address: regAddress.trim() || 'TP. Hồ Chí Minh',
        personalNotes: ''
      };

      try {
        localStorage.setItem('smart_opd_patient_user', JSON.stringify(newUser));
        localStorage.setItem('smart_opd_patient_profile', JSON.stringify(newProfile));

        const currentProfilesJson = localStorage.getItem('smart_opd_patient_profiles_list');
        const profilesList: PatientProfile[] = currentProfilesJson
          ? JSON.parse(currentProfilesJson)
          : defaultPatientProfilesList;
        const updatedProfiles = [newProfile, ...profilesList.filter((p) => !p.isDefault)];
        localStorage.setItem('smart_opd_patient_profiles_list', JSON.stringify(updatedProfiles));
      } catch {
        // ignore
      }

      setSuccessMessage('Xác thực OTP thành công! Tài khoản Cá nhân đã kích hoạt (ACTIVE) và đang đăng nhập...');
      setTimeout(() => {
        setIsLoading(false);
        onLoginSuccess(newUser);
      }, 550);
    }, 350);
  };

  const handleQuickLogin = (user: PatientUser) => {
    setError(null);
    onLoginSuccess(user);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4 sm:p-6 font-sans">
      <div className="max-w-md w-full space-y-5">
        {/* Logo & Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-700 to-indigo-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-blue-500/20">
            <Activity className="w-8 h-8" />
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Cổng Smart OPD
          </h1>
          <p className="text-xs text-slate-500">
            Điều phối khám ngoại trú cho Bệnh nhân Cá nhân &amp; Đối tác Doanh nghiệp
          </p>
        </div>

        {/* Khung Xác Thực Chính */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border-2 border-blue-200 shadow-xl space-y-4">
          {/* BỘ CHỌN LOẠI TÀI KHOẢN: CÁ NHÂN HOẶC DOANH NGHIỆP */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block text-center">
              Chọn Loại Tài Khoản
            </span>
            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
              <button
                type="button"
                onClick={() => handleSwitchAccountType('INDIVIDUAL')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  accountType === 'INDIVIDUAL'
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>{authMode === 'REGISTER' ? 'Khách Hàng Cá Nhân' : 'Tài Khoản Cá Nhân'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSwitchAccountType('CORPORATE')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  accountType === 'CORPORATE'
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>{authMode === 'REGISTER' ? 'Khách Hàng Doanh Nghiệp' : 'Tài Khoản Doanh Nghiệp'}</span>
              </button>
            </div>
          </div>

          {/* Nút chuyển đổi Đăng Nhập / Đăng Ký Tài Khoản */}
          <div className="flex bg-slate-100 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setAuthMode('LOGIN');
                setOtpStep(false);
                setOtpInput('');
                setError(null);
                setSuccessMessage(null);
              }}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                authMode === 'LOGIN'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Đăng Nhập</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('REGISTER');
                setOtpStep(false);
                setOtpInput('');
                setError(null);
                setSuccessMessage(null);
              }}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                authMode === 'REGISTER'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Đăng Ký Mới</span>
            </button>
          </div>

          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              {authMode === 'LOGIN'
                ? accountType === 'CORPORATE'
                  ? 'Đăng Nhập Tài Khoản Doanh Nghiệp'
                  : 'Đăng Nhập Tài Khoản Cá Nhân'
                : accountType === 'CORPORATE'
                  ? 'Đăng Ký Tài Khoản Doanh Nghiệp'
                  : 'Đăng Ký Tài Khoản Bệnh Nhân Mới'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {accountType === 'CORPORATE'
                ? 'Quản lý nhân sự tham gia, đăng ký gói khám đoàn & theo dõi lịch sử khám'
                : 'Đặt lịch khám, xem lộ trình, theo dõi kết quả & liên kết doanh nghiệp'}
            </p>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 text-xs flex items-center gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-xs flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* ================= FORM 1: ĐĂNG NHẬP ================= */}
          {authMode === 'LOGIN' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  {accountType === 'CORPORATE'
                    ? 'Tên đăng nhập / Mã DN / Mã số thuế'
                    : 'Tên đăng nhập / Số điện thoại'}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    {accountType === 'CORPORATE' ? (
                      <Building2 className="w-4 h-4" />
                    ) : (
                      <User className="w-4 h-4" />
                    )}
                  </div>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={
                      accountType === 'CORPORATE'
                        ? 'Ví dụ: smartopd hoặc 0315678901'
                        : 'Ví dụ: patient hoặc 0909 123 456'
                    }
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition-all"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Mật khẩu
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition-all"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className={`w-full py-3 text-white font-bold rounded-2xl text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer mt-2 ${
                  accountType === 'CORPORATE'
                    ? 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-500/20'
                    : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20'
                }`}
              >
                <span>{isLoading ? 'Đang xác thực...' : 'Đăng Nhập Vào Hệ Thống'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="text-center pt-1">
                <span className="text-xs text-slate-500">Chưa có tài khoản? </span>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('REGISTER');
                    setError(null);
                  }}
                  className="text-xs font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                >
                  Đăng ký ngay
                </button>
              </div>

              {/* Khối Tài Khoản Mẫu Nhanh (1-Click Demo Login) */}
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-500" />
                    {accountType === 'CORPORATE'
                      ? 'Tài Khoản Doanh Nghiệp Mẫu'
                      : 'Tài Khoản Cá Nhân Mẫu'}
                  </span>
                  <span className="text-[10px] text-blue-600 font-medium">Bấm để vào ngay</span>
                </div>

                <div className="space-y-2">
                  {accountType === 'CORPORATE'
                    ? mockCorporateAccounts.map((corp) => (
                        <button
                          key={corp.id}
                          type="button"
                          onClick={() => handleQuickLogin(corp)}
                          className="w-full p-2.5 bg-indigo-50/50 hover:bg-indigo-100/70 border border-indigo-200 hover:border-indigo-400 rounded-2xl flex items-center justify-between text-left transition-all group cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 group-hover:text-indigo-700 truncate">
                                {corp.companyName}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                User: {corp.username} • HR: {corp.fullName}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-2 py-0.5 rounded-full shrink-0 ml-2">
                            {corp.patientCode}
                          </span>
                        </button>
                      ))
                    : mockPatients.map((patient) => (
                        <button
                          key={patient.id}
                          type="button"
                          onClick={() => handleQuickLogin(patient)}
                          className="w-full p-2.5 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-2xl flex items-center justify-between text-left transition-all group cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold shrink-0">
                              {patient.fullName.charAt(0)}
                            </div>
                            <div>
                              <div className="text-xs font-bold text-slate-800 group-hover:text-blue-700 transition-colors">
                                {patient.fullName}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono">
                                User: {patient.username} • MK: Patient@123
                              </div>
                            </div>
                          </div>

                          <span className="text-[10px] bg-blue-100 text-blue-700 font-bold px-2 py-0.5 rounded-full">
                            {patient.queueNumber}
                          </span>
                        </button>
                      ))}
                </div>
              </div>
            </form>
          ) : otpStep ? (
            /* ================= BƯỚC XÁC NHẬN OTP TRỰC TIẾP (KÍCH HOẠT ACTIVE NGAY) ================= */
            <form onSubmit={handleVerifyOtpAndActivate} className="space-y-4">
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-1 text-xs">
                <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Xác thực trực tiếp ({accountType === 'CORPORATE' ? 'Khách hàng Doanh nghiệp' : 'Khách hàng Cá nhân'})
                  </span>
                </div>
                <p className="text-emerald-800 leading-relaxed">
                  Nhập mã OTP 6 chữ số để kích hoạt tài khoản <strong>ACTIVE</strong> và đăng nhập ngay, không cần chờ Admin duyệt.
                </p>
                <div className="pt-1 text-[11px] font-mono text-emerald-900">
                  Mã OTP xác thực (demo): <strong className="bg-white px-2 py-0.5 rounded border border-emerald-300 tracking-widest">{generatedOtp}</strong>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                  Nhập Mã OTP 6 Số <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Nhập 6 chữ số OTP..."
                  className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-300 rounded-2xl text-center text-lg font-mono font-black tracking-[0.35em] text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                  required
                />
              </div>

              <div className="flex items-center justify-between text-xs px-1">
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep(false);
                    setError(null);
                    setSuccessMessage(null);
                  }}
                  className="text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                >
                  ← Quay lại sửa thông tin
                </button>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  className="text-blue-600 hover:text-blue-800 font-bold cursor-pointer"
                >
                  Gửi lại mã OTP
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading || otpInput.length < 6}
                className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 text-white font-bold rounded-2xl text-xs shadow-md shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isLoading ? 'Đang kích hoạt ACTIVE...' : 'Xác Nhận OTP & Đăng Nhập Ngay'}</span>
              </button>
            </form>
          ) : accountType === 'CORPORATE' ? (
            /* ================= FORM 2A: ĐĂNG KÝ TÀI KHOẢN DOANH NGHIỆP ================= */
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Tên Doanh Nghiệp / Cơ Quan <span className="text-rose-500">*</span>:
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 absolute left-3.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={regCompanyName}
                    onChange={(e) => setRegCompanyName(e.target.value)}
                    placeholder="Ví dụ: Công ty TNHH ABC Việt Nam"
                    className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Mã Số Thuế <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="text"
                    value={regTaxCode}
                    onChange={(e) => setRegTaxCode(e.target.value)}
                    placeholder="0312345678"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-mono font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Lĩnh Vực Hoạt Động:
                  </label>
                  <div className="relative">
                    <Briefcase className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      value={regIndustry}
                      onChange={(e) => setRegIndustry(e.target.value)}
                      placeholder="Công nghệ / Sản xuất"
                      className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Người Liên Hệ (HR / Quản Lý) <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="text"
                  value={regContactPerson}
                  onChange={(e) => setRegContactPerson(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn Minh (Trưởng phòng HR)"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    SĐT Doanh Nghiệp <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="0912 345 678"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Email HR:</label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="email"
                      value={regCompanyEmail}
                      onChange={(e) => setRegCompanyEmail(e.target.value)}
                      placeholder="hr@congty.vn"
                      className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Địa Chỉ Trụ Sở:</label>
                <input
                  type="text"
                  value={regAddress}
                  onChange={(e) => setRegAddress(e.target.value)}
                  placeholder="Quận 7, TP. Hồ Chí Minh"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Mật Khẩu <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Xác Nhận Mật Khẩu <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] px-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-600">
                  <input
                    type="checkbox"
                    checked={showRegPassword}
                    onChange={(e) => setShowRegPassword(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-indigo-600 accent-indigo-600 cursor-pointer"
                  />
                  <span>Hiển thị mật khẩu</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-bold rounded-2xl text-xs shadow-md shadow-indigo-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
              >
                <Building2 className="w-4 h-4" />
                <span>{isLoading ? 'Đang tạo tài khoản doanh nghiệp...' : 'Hoàn Tất Đăng Ký Doanh Nghiệp'}</span>
              </button>
            </form>
          ) : (
            /* ================= FORM 2B: ĐĂNG KÝ TÀI KHOẢN CÁ NHÂN ================= */
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Họ và Tên Bệnh Nhân <span className="text-rose-500">*</span>:
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    placeholder="Ví dụ: Nguyễn Văn An"
                    className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Số Điện Thoại Liên Hệ (Tên Đăng Nhập) <span className="text-rose-500">*</span>:
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Phone className="w-4 h-4" />
                  </div>
                  <input
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="Ví dụ: 0987 654 321"
                    className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Độ Tuổi <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={regAge}
                    onChange={(e) => setRegAge(parseInt(e.target.value) || 0)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Giới Tính:</label>
                  <select
                    value={regGender}
                    onChange={(e) => setRegGender(e.target.value as 'MALE' | 'FEMALE')}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white cursor-pointer"
                  >
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Số CCCD / CMND hoặc Thẻ BHYT:
                </label>
                <input
                  type="text"
                  value={regIdCard}
                  onChange={(e) => setRegIdCard(e.target.value)}
                  placeholder="079095012345 hoặc mã BHYT"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-mono font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Địa Chỉ Nơi Cư Trú:
                </label>
                <input
                  type="text"
                  value={regAddress}
                  onChange={(e) => setRegAddress(e.target.value)}
                  placeholder="Ví dụ: Phường 11, Quận 5, TP. Hồ Chí Minh"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Mật Khẩu <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Xác Nhận Mật Khẩu <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] px-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-600">
                  <input
                    type="checkbox"
                    checked={showRegPassword}
                    onChange={(e) => setShowRegPassword(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-blue-600 accent-blue-600 cursor-pointer"
                  />
                  <span>Hiển thị mật khẩu</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-2xl text-xs shadow-md shadow-blue-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer mt-3"
              >
                <UserPlus className="w-4 h-4" />
                <span>{isLoading ? 'Đang tạo tài khoản...' : 'Hoàn Tất Đăng Ký Tài Khoản'}</span>
              </button>

              <div className="text-center pt-2">
                <span className="text-xs text-slate-500">Đã có tài khoản? </span>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('LOGIN');
                    setError(null);
                  }}
                  className="text-xs font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                >
                  Đăng nhập ngay
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer bảo mật */}
        <div className="text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>Hệ thống bảo mật tài khoản và quyền riêng tư Smart OPD</span>
        </div>
      </div>
    </div>
  );
};
