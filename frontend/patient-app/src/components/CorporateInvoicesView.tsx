import React, { useMemo, useState } from 'react';
import {
  Receipt,
  Download,
  Printer,
  Search,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Building2,
  Eye,
  X,
  Pencil,
  Check
} from 'lucide-react';
import { BookingAppointment, CorporateExamBatch, PatientUser } from '../types';
import { getCorporateBookingLimit, getPartnerCompanies } from '../utils/corporateStore';

interface CorporateInvoicesViewProps {
  currentUser: PatientUser;
  bookings: BookingAppointment[];
  batches: CorporateExamBatch[];
  onNotify?: (message: string, title?: string) => void;
}

interface InvoiceRow {
  invoiceCode: string;
  booking: BookingAppointment;
  issueDate: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  vatAmount: number;
  grandTotal: number;
  isPaid: boolean;
  paymentMethodLabel: string;
  relatedBatches: CorporateExamBatch[];
}

type PaymentFilter = 'ALL' | 'PAID' | 'PENDING';
type VatRateOption = 0 | 8 | 10;

/** Định dạng số tiền VNĐ chuẩn Việt Nam */
function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
}

/** Định dạng ngày ISO/YYYY-MM-DD sang DD/MM/YYYY */
function formatDateVi(raw?: string): string {
  if (!raw) return '—';
  const datePart = raw.slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return raw;
}

/** Escape giá trị ô CSV an toàn */
function csvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Tải xuống file CSV UTF-8 BOM để mở trực tiếp trên Excel không lỗi font tiếng Việt */
function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(','))
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Escape ký tự HTML khi xuất bản in */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** In / Lưu PDF hóa đơn trực tiếp ngay trên tab hiện tại qua iframe ẩn (không mở cửa sổ Chrome mới) */
function openPrintableInvoiceHtml(htmlBody: string, docTitle: string): boolean {
  const existing = document.getElementById('smart-opd-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'smart-opd-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const printWin = iframe.contentWindow;
  const doc = printWin?.document;
  if (!printWin || !doc) {
    iframe.remove();
    return false;
  }

  doc.open();
  doc.write(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: "Segoe UI", Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 28px;
      background: #fff;
      font-size: 13px;
      line-height: 1.5;
    }
    .sheet { max-width: 820px; margin: 0 auto; border: 1px solid #cbd5e1; padding: 28px; border-radius: 8px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e3a8a; padding-bottom: 14px; margin-bottom: 18px; }
    .title { font-size: 20px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; margin: 0; }
    .muted { color: #475569; font-size: 12px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 14px; margin-bottom: 16px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #eff6ff; color: #1e3a8a; font-weight: 700; font-size: 12px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .center { text-align: center; }
    .totals { margin-top: 14px; width: 340px; margin-left: auto; }
    .totals-row { display: flex; justify-content: space-between; padding: 4px 0; }
    .totals-grand { border-top: 2px solid #1e3a8a; margin-top: 6px; padding-top: 8px; font-weight: 800; font-size: 15px; color: #1e3a8a; }
    .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 34px; text-align: center; }
    .sign-space { height: 64px; }
    @media print {
      body { padding: 0; }
      .sheet { border: none; padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="sheet">${htmlBody}</div>
</body>
</html>`);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 300);
  };

  printWin.onafterprint = cleanup;
  setTimeout(() => {
    try {
      printWin.focus();
      printWin.print();
    } catch {
      cleanup();
    }
  }, 150);

  return true;
}

export const CorporateInvoicesView: React.FC<CorporateInvoicesViewProps> = ({
  currentUser,
  bookings,
  batches,
  onNotify
}) => {
  const companyId = currentUser.companyId || 'comp-smartopd';
  const companyMeta = getPartnerCompanies().find((c) => c.id === companyId);

  // Thông tin xuất hóa đơn cho kế toán (mặc định lấy từ hồ sơ công ty)
  const [billingName, setBillingName] = useState<string>(
    currentUser.companyName || companyMeta?.name || 'Công ty Cổ phần Công nghệ Smart OPD'
  );
  const [billingTaxCode, setBillingTaxCode] = useState<string>(
    currentUser.taxCode || companyMeta?.taxCode || '0315678901'
  );
  const [billingAddress, setBillingAddress] = useState<string>(
    companyMeta?.address || 'Tầng 8, Tòa nhà Phú Mỹ Hưng, Quận 7, TP. Hồ Chí Minh'
  );
  const [billingEmail, setBillingEmail] = useState<string>(
    currentUser.email || companyMeta?.contactEmail || 'ketoan@smartopd.vn'
  );
  const [isEditingBilling, setIsEditingBilling] = useState<boolean>(false);

  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [vatRate, setVatRate] = useState<VatRateOption>(0);
  const [previewInvoice, setPreviewInvoice] = useState<InvoiceRow | null>(null);

  const invoiceRows = useMemo<InvoiceRow[]>(() => {
    return bookings.map((pkg) => {
      const quantity = Math.max(1, getCorporateBookingLimit(pkg));
      const unitPrice = pkg.totalPrice || 0;
      const subtotal = unitPrice * quantity;
      const vatAmount = Math.round((subtotal * vatRate) / 100);
      const grandTotal = subtotal + vatAmount;
      const isPaid = pkg.paymentStatus === 'PAID_QR' || pkg.status === 'COMPLETED';
      const paymentMethodLabel =
        pkg.paymentStatus === 'PAID_QR'
          ? 'Chuyển khoản VietQR'
          : pkg.paymentMethod === 'COUNTER' || pkg.paymentStatus === 'PAY_AT_COUNTER'
            ? 'Thanh toán tại quầy'
            : 'Chưa thanh toán';
      const invoiceCode = pkg.bookingCode.startsWith('DK-')
        ? pkg.bookingCode.replace('DK-', 'HD-')
        : `HD-${pkg.bookingCode}`;
      const issueDate = pkg.paidAt || pkg.createdAt || pkg.appointmentDate;
      const relatedBatches = batches.filter((b) => b.parentBookingCode === pkg.bookingCode);

      return {
        invoiceCode,
        booking: pkg,
        issueDate,
        quantity,
        unitPrice,
        subtotal,
        vatAmount,
        grandTotal,
        isPaid,
        paymentMethodLabel,
        relatedBatches
      };
    });
  }, [bookings, batches, vatRate]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoiceRows.filter((row) => {
      const matchPay =
        paymentFilter === 'ALL'
          ? true
          : paymentFilter === 'PAID'
            ? row.isPaid
            : !row.isPaid;
      const matchSearch =
        !q ||
        row.invoiceCode.toLowerCase().includes(q) ||
        row.booking.bookingCode.toLowerCase().includes(q) ||
        row.booking.packageName.toLowerCase().includes(q);
      return matchPay && matchSearch;
    });
  }, [invoiceRows, paymentFilter, searchQuery]);

  const totals = useMemo(() => {
    return invoiceRows.reduce(
      (acc, row) => {
        acc.total += row.grandTotal;
        if (row.isPaid) acc.paid += row.grandTotal;
        else acc.pending += row.grandTotal;
        return acc;
      },
      { total: 0, paid: 0, pending: 0 }
    );
  }, [invoiceRows]);

  const handleExportAllCsv = () => {
    if (filteredInvoices.length === 0) {
      onNotify?.('Không có hóa đơn nào phù hợp để xuất bảng kê.', 'Thông Báo');
      return;
    }

    const headers = [
      'STT',
      'Số Hóa Đơn',
      'Mã Gói Khám',
      'Ngày Lập',
      'Tên Gói Khám',
      'Cơ Sở Khám',
      'Số Lượng NV',
      'Đơn Giá (VNĐ)',
      'Thành Tiền (VNĐ)',
      `Thuế GTGT (${vatRate}%)`,
      'Tổng Thanh Toán (VNĐ)',
      'Hình Thức TT',
      'Trạng Thái TT',
      'Đơn Vị Mua Hàng',
      'Mã Số Thuế',
      'Email Nhận HĐĐT'
    ];

    const rows = filteredInvoices.map((row, idx) => [
      idx + 1,
      row.invoiceCode,
      row.booking.bookingCode,
      formatDateVi(row.issueDate),
      row.booking.packageName,
      row.booking.facilityName,
      row.quantity,
      row.unitPrice,
      row.subtotal,
      row.vatAmount,
      row.grandTotal,
      row.paymentMethodLabel,
      row.isPaid ? 'Đã Thanh Toán' : 'Chờ Thanh Toán',
      billingName,
      billingTaxCode,
      billingEmail
    ]);

    const companySlug = (currentUser.patientCode || companyId).replace(/[^a-zA-Z0-9_-]/g, '');
    downloadCsvFile(`Bang_Ke_Chi_Phi_Kham_${companySlug}.csv`, headers, rows);
    onNotify?.(
      `Đã xuất file bảng kê Excel/CSV gồm ${filteredInvoices.length} hóa đơn chi phí cho Kế toán.`,
      'Xuất Bảng Kê Thành Công'
    );
  };

  const handleExportSingleCsv = (row: InvoiceRow) => {
    const headers = [
      'Số Hóa Đơn',
      'Mã Gói / Mã Đợt',
      'Hạng Mục Chi Phí',
      'Số Lượng NV',
      'Đơn Giá (VNĐ)',
      'Thành Tiền (VNĐ)',
      `Thuế GTGT (${vatRate}%)`,
      'Tổng Thanh Toán (VNĐ)',
      'Trạng Thái TT',
      'Công Ty',
      'MST'
    ];

    const rows: Array<Array<string | number>> = [
      [
        row.invoiceCode,
        row.booking.bookingCode,
        row.booking.packageName,
        row.quantity,
        row.unitPrice,
        row.subtotal,
        row.vatAmount,
        row.grandTotal,
        row.isPaid ? 'Đã Thanh Toán' : 'Chờ Thanh Toán',
        billingName,
        billingTaxCode
      ]
    ];

    row.relatedBatches.forEach((b) => {
      const batchSubtotal = row.unitPrice * b.totalEmployees;
      const batchVat = Math.round((batchSubtotal * vatRate) / 100);
      rows.push([
        row.invoiceCode,
        b.batchCode,
        `Phân bổ đợt: ${b.batchName} (${b.startDate} → ${b.endDate})`,
        b.totalEmployees,
        row.unitPrice,
        batchSubtotal,
        batchVat,
        batchSubtotal + batchVat,
        row.isPaid ? 'Đã Thanh Toán' : 'Chờ Thanh Toán',
        billingName,
        billingTaxCode
      ]);
    });

    downloadCsvFile(`${row.invoiceCode}_ChiTiet_KeToan.csv`, headers, rows);
    onNotify?.(`Đã xuất file chi tiết hóa đơn ${row.invoiceCode} gửi Kế toán.`, 'Đã Tải Hóa Đơn CSV');
  };

  const handlePrintSingleInvoice = (row: InvoiceRow) => {
    const batchLinesHtml =
      row.relatedBatches.length > 0
        ? row.relatedBatches
            .map(
              (b, idx) => `
          <tr>
            <td class="center">${idx + 1}</td>
            <td>
              <strong>${row.booking.packageName}</strong><br/>
              <span class="muted">Đợt chia #${b.batchCode}: ${b.batchName} (${formatDateVi(b.startDate)} – ${formatDateVi(b.endDate)})</span>
            </td>
            <td class="center">Nhân viên</td>
            <td class="num">${b.totalEmployees}</td>
            <td class="num">${formatVnd(row.unitPrice)}</td>
            <td class="num">${formatVnd(row.unitPrice * b.totalEmployees)}</td>
          </tr>`
            )
            .join('')
        : `
          <tr>
            <td class="center">1</td>
            <td>
              <strong>${row.booking.packageName}</strong><br/>
              <span class="muted">Mã gói đăng ký: #${row.booking.bookingCode} • ${row.booking.facilityName}</span>
            </td>
            <td class="center">Nhân viên</td>
            <td class="num">${row.quantity}</td>
            <td class="num">${formatVnd(row.unitPrice)}</td>
            <td class="num">${formatVnd(row.subtotal)}</td>
          </tr>`;

    const remainingUnallocated = Math.max(
      0,
      row.quantity - row.relatedBatches.reduce((sum, b) => sum + b.totalEmployees, 0)
    );
    const unallocatedLineHtml =
      row.relatedBatches.length > 0 && remainingUnallocated > 0
        ? `
          <tr>
            <td class="center">${row.relatedBatches.length + 1}</td>
            <td>
              <strong>${row.booking.packageName}</strong><br/>
              <span class="muted">Suất đã thanh toán theo gói #${row.booking.bookingCode} (chưa chia đợt)</span>
            </td>
            <td class="center">Nhân viên</td>
            <td class="num">${remainingUnallocated}</td>
            <td class="num">${formatVnd(row.unitPrice)}</td>
            <td class="num">${formatVnd(row.unitPrice * remainingUnallocated)}</td>
          </tr>`
        : '';

    const html = `
      <div class="header">
        <div>
          <h1 class="title">Hóa Đơn Chi Phí Khám Doanh Nghiệp</h1>
          <div class="muted">Chứng từ thanh toán dịch vụ y tế dành cho Kế toán</div>
        </div>
        <div style="text-align:right">
          <div><strong>Số HĐ:</strong> ${row.invoiceCode}</div>
          <div class="muted">Ngày lập: ${formatDateVi(row.issueDate)}</div>
          <div class="muted">Trạng thái: <strong>${row.isPaid ? 'ĐÃ THANH TOÁN' : 'CHỜ THANH TOÁN'}</strong></div>
        </div>
      </div>

      <div class="box grid">
        <div>
          <div class="muted">ĐƠN VỊ CUNG CẤP DỊCH VỤ</div>
          <div><strong>Hệ Thống Y Tế Smart OPD</strong></div>
          <div class="muted">MST: 0318889990</div>
          <div class="muted">${escapeHtml(row.booking.facilityName)}</div>
        </div>
        <div>
          <div class="muted">ĐƠN VỊ MUA HÀNG (KHÁCH HÀNG)</div>
          <div><strong>${escapeHtml(billingName)}</strong></div>
          <div class="muted">MST: <strong>${escapeHtml(billingTaxCode)}</strong></div>
          <div class="muted">Địa chỉ: ${escapeHtml(billingAddress)}</div>
          <div class="muted">Email nhận HĐĐT: ${escapeHtml(billingEmail)}</div>
        </div>
      </div>

      <div class="muted" style="margin-bottom:6px">
        Hình thức thanh toán: <strong>${row.paymentMethodLabel}</strong> • Mã gói gốc: <strong>#${row.booking.bookingCode}</strong>
      </div>

      <table>
        <thead>
          <tr>
            <th class="center" style="width:46px">STT</th>
            <th>Tên gói dịch vụ / Đợt khám</th>
            <th class="center" style="width:82px">ĐVT</th>
            <th class="num" style="width:68px">SL</th>
            <th class="num" style="width:120px">Đơn giá</th>
            <th class="num" style="width:130px">Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          ${batchLinesHtml}
          ${unallocatedLineHtml}
        </tbody>
      </table>

      <div class="totals">
        <div class="totals-row"><span>Cộng tiền dịch vụ:</span><strong>${formatVnd(row.subtotal)}</strong></div>
        <div class="totals-row"><span>Thuế suất GTGT (${vatRate === 0 ? 'KCT / 0%' : `${vatRate}%`}):</span><strong>${formatVnd(row.vatAmount)}</strong></div>
        <div class="totals-row totals-grand"><span>Tổng cộng thanh toán:</span><span>${formatVnd(row.grandTotal)}</span></div>
      </div>

      <div class="signs">
        <div>
          <strong>Người đề nghị / Bộ phận HR</strong>
          <div class="muted">(Ký, ghi rõ họ tên)</div>
          <div class="sign-space"></div>
          <div>${currentUser.fullName}</div>
        </div>
        <div>
          <strong>Đại diện Kế toán / Đơn vị tiếp nhận</strong>
          <div class="muted">(Ký, đóng dấu xác nhận)</div>
          <div class="sign-space"></div>
          <div>&nbsp;</div>
        </div>
      </div>
    `;

    const opened = openPrintableInvoiceHtml(html, `${row.invoiceCode} - ${billingName}`);
    if (!opened) {
      onNotify?.('Trình duyệt đang chặn cửa sổ bật lên (pop-up). Vui lòng cho phép pop-up để in/lưu PDF.', 'Không Mở Được Bản In');
    }
  };

  const handlePrintConsolidatedStatement = () => {
    if (filteredInvoices.length === 0) {
      onNotify?.('Không có hóa đơn nào để in bảng tổng hợp.', 'Thông Báo');
      return;
    }

    const totalSubtotal = filteredInvoices.reduce((s, r) => s + r.subtotal, 0);
    const totalVat = filteredInvoices.reduce((s, r) => s + r.vatAmount, 0);
    const totalGrand = filteredInvoices.reduce((s, r) => s + r.grandTotal, 0);

    const rowsHtml = filteredInvoices
      .map(
        (row, idx) => `
      <tr>
        <td class="center">${idx + 1}</td>
        <td><strong>${row.invoiceCode}</strong><br/><span class="muted">#${row.booking.bookingCode}</span></td>
        <td>${formatDateVi(row.issueDate)}</td>
        <td>${row.booking.packageName}</td>
        <td class="num">${row.quantity}</td>
        <td class="num">${formatVnd(row.unitPrice)}</td>
        <td class="num"><strong>${formatVnd(row.grandTotal)}</strong></td>
        <td class="center">${row.isPaid ? 'Đã TT' : 'Chờ TT'}</td>
      </tr>`
      )
      .join('');

    const html = `
      <div class="header">
        <div>
          <h1 class="title">Bảng Kê Tổng Hợp Chi Phí Khám Doanh Nghiệp</h1>
          <div class="muted">Tài liệu đối soát thanh toán cung cấp cho Bộ phận Kế toán</div>
        </div>
        <div style="text-align:right">
          <div class="muted">Ngày xuất: ${new Date().toLocaleDateString('vi-VN')}</div>
          <div class="muted">Tổng số gói/HĐ: <strong>${filteredInvoices.length}</strong></div>
        </div>
      </div>

      <div class="box">
        <div><strong>Đơn vị:</strong> ${escapeHtml(billingName)} — <strong>MST:</strong> ${escapeHtml(billingTaxCode)}</div>
        <div class="muted">Địa chỉ: ${escapeHtml(billingAddress)} • Email nhận HĐĐT: ${escapeHtml(billingEmail)}</div>
      </div>

      <table>
        <thead>
          <tr>
            <th class="center" style="width:42px">STT</th>
            <th>Số HĐ / Mã gói</th>
            <th>Ngày</th>
            <th>Tên gói khám</th>
            <th class="num">SL NV</th>
            <th class="num">Đơn giá</th>
            <th class="num">Tổng tiền</th>
            <th class="center">Trạng thái</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div class="totals">
        <div class="totals-row"><span>Cộng tiền chưa thuế:</span><strong>${formatVnd(totalSubtotal)}</strong></div>
        <div class="totals-row"><span>Thuế GTGT (${vatRate}%):</span><strong>${formatVnd(totalVat)}</strong></div>
        <div class="totals-row totals-grand"><span>Tổng chi phí:</span><span>${formatVnd(totalGrand)}</span></div>
      </div>

      <div class="signs">
        <div>
          <strong>Người lập bảng kê (HR)</strong>
          <div class="sign-space"></div>
          <div>${currentUser.fullName}</div>
        </div>
        <div>
          <strong>Kế toán trưởng / Phê duyệt</strong>
          <div class="sign-space"></div>
          <div>&nbsp;</div>
        </div>
      </div>
    `;

    const opened = openPrintableInvoiceHtml(html, `Bang Ke Chi Phi - ${billingName}`);
    if (!opened) {
      onNotify?.('Trình duyệt đang chặn pop-up. Vui lòng cho phép pop-up để in hoặc lưu PDF.', 'Thông Báo');
    }
  };

  return (
    <>
      <div className="space-y-6 font-sans animate-in fade-in duration-200">
        {/* Header */}
        <div className="bg-white p-5 md:p-6 rounded-3xl border-2 border-indigo-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200 mb-2">
              <Receipt className="w-3.5 h-3.5" />
              <span>Chứng Từ &amp; Hóa Đơn Kế Toán</span>
            </div>
            <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
              Hóa Đơn Chi Phí Công Ty
            </h1>
            <p className="text-xs md:text-sm text-slate-500 mt-1">
              Xuất hóa đơn từng gói khám hoặc bảng kê chi phí tổng hợp (Excel/CSV, In/PDF) để gửi bộ phận Kế toán.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrintConsolidatedStatement}
              className="px-3.5 py-2.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold rounded-2xl transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>In / Lưu PDF Bảng Kê</span>
            </button>
            <button
              type="button"
              onClick={handleExportAllCsv}
              className="px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-indigo-500/20 transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Xuất Excel / CSV Tổng Hợp</span>
            </button>
          </div>
        </div>

        {/* Thông tin pháp lý xuất hóa đơn cho Kế toán */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-700">
              <Building2 className="w-4 h-4 text-indigo-600" />
              <span>Thông Tin Xuất Hóa Đơn (Bên Mua Hàng)</span>
            </div>
            <button
              type="button"
              onClick={() => setIsEditingBilling((prev) => !prev)}
              className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              {isEditingBilling ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Xong</span>
                </>
              ) : (
                <>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Chỉnh Thông Tin Xuất HĐ</span>
                </>
              )}
            </button>
          </div>

          {isEditingBilling ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Tên đơn vị trên hóa đơn:</label>
                <input
                  type="text"
                  value={billingName}
                  onChange={(e) => setBillingName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Mã số thuế (MST):</label>
                <input
                  type="text"
                  value={billingTaxCode}
                  onChange={(e) => setBillingTaxCode(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Địa chỉ xuất hóa đơn:</label>
                <input
                  type="text"
                  value={billingAddress}
                  onChange={(e) => setBillingAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Email nhận hóa đơn điện tử:</label>
                <input
                  type="email"
                  value={billingEmail}
                  onChange={(e) => setBillingEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100">
                <span className="text-[11px] text-slate-400 block">Đơn vị mua hàng</span>
                <strong className="text-slate-900 line-clamp-1">{billingName}</strong>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100">
                <span className="text-[11px] text-slate-400 block">Mã số thuế</span>
                <strong className="font-mono text-indigo-800">{billingTaxCode}</strong>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100">
                <span className="text-[11px] text-slate-400 block">Email kế toán nhận HĐ</span>
                <strong className="text-slate-800">{billingEmail}</strong>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100">
                <span className="text-[11px] text-slate-400 block">Địa chỉ</span>
                <strong className="text-slate-800 line-clamp-1">{billingAddress}</strong>
              </div>
            </div>
          )}
        </div>

        {/* Tổng hợp số liệu chi phí */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-2xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tổng Chi Phí ({invoiceRows.length} gói)
            </div>
            <div className="text-xl font-black text-indigo-700 mt-1 tabular-nums">
              {formatVnd(totals.total)}
            </div>
          </div>
          <div className="bg-white p-4 rounded-3xl border border-emerald-200 shadow-2xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Đã Thanh Toán
            </div>
            <div className="text-xl font-black text-emerald-700 mt-1 tabular-nums">
              {formatVnd(totals.paid)}
            </div>
          </div>
          <div className="bg-white p-4 rounded-3xl border border-amber-200 shadow-2xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
              Chờ Thanh Toán
            </div>
            <div className="text-xl font-black text-amber-700 mt-1 tabular-nums">
              {formatVnd(totals.pending)}
            </div>
          </div>
        </div>

        {/* Bộ lọc & Thuế VAT */}
        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {[
                { key: 'ALL' as const, label: 'Tất Cả' },
                { key: 'PAID' as const, label: 'Đã Thanh Toán' },
                { key: 'PENDING' as const, label: 'Chờ Thanh Toán' }
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPaymentFilter(tab.key)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    paymentFilter === tab.key
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
              <span className="text-[11px] font-semibold text-slate-600">Thuế GTGT:</span>
              <select
                value={vatRate}
                onChange={(e) => setVatRate(Number(e.target.value) as VatRateOption)}
                className="bg-transparent font-bold text-indigo-700 text-[11px] outline-none cursor-pointer"
              >
                <option value={0}>0% (Y tế KCT)</option>
                <option value={8}>8% VAT</option>
                <option value={10}>10% VAT</option>
              </select>
            </div>
          </div>

          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm số hóa đơn #HD-, mã #DK-, tên gói..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>
        </div>

        {/* Danh sách hóa đơn */}
        {filteredInvoices.length === 0 ? (
          <div className="bg-white p-10 rounded-3xl border border-slate-200 text-center space-y-2 text-xs text-slate-500">
            <Receipt className="w-9 h-9 text-slate-300 mx-auto" />
            <div className="font-bold text-slate-700 text-sm">
              Không có hóa đơn chi phí nào phù hợp
            </div>
            <p>Thử đổi bộ lọc thanh toán hoặc đăng ký thêm gói khám doanh nghiệp.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredInvoices.map((row) => (
              <div
                key={row.invoiceCode}
                className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 hover:border-indigo-300 shadow-2xs transition-all space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        #{row.invoiceCode}
                      </span>
                      <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        Gói #{row.booking.bookingCode}
                      </span>
                      {row.isPaid ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Đã Thanh Toán • {row.paymentMethodLabel}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          <Clock className="w-3 h-3" />
                          <span>Chờ Thanh Toán • {row.paymentMethodLabel}</span>
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-black text-slate-900">
                      {row.booking.packageName}
                    </h3>

                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span>Ngày lập: <strong className="text-slate-700">{formatDateVi(row.issueDate)}</strong></span>
                      <span>Số lượng: <strong className="text-slate-700">{row.quantity} NV</strong></span>
                      <span>Đơn giá: <strong className="text-slate-700">{formatVnd(row.unitPrice)}/NV</strong></span>
                      <span>Cơ sở: <strong className="text-slate-700">{row.booking.facilityName}</strong></span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                    <div className="px-4 py-2 bg-indigo-50/70 border border-indigo-100 rounded-2xl text-right">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                        Tổng tiền {vatRate > 0 ? `(gồm VAT ${vatRate}%)` : ''}
                      </div>
                      <div className="text-base font-black text-indigo-900 tabular-nums">
                        {formatVnd(row.grandTotal)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewInvoice(row)}
                        className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Xem HĐ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportSingleCsv(row)}
                        className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        title="Tải file Excel/CSV chi tiết cho Kế toán"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintSingleInvoice(row)}
                        className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Xuất HĐ</span>
                      </button>
                    </div>
                  </div>
                </div>

                {row.relatedBatches.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-slate-500 font-semibold mr-1">Phân bổ đợt khám:</span>
                    {row.relatedBatches.map((batch) => (
                      <span
                        key={batch.id}
                        className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-medium"
                      >
                        {batch.batchName} ({batch.totalEmployees} NV • {formatVnd(row.unitPrice * batch.totalEmployees)})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MODAL XEM TRƯỚC HÓA ĐƠN CHI TIẾT CHO KẾ TOÁN */}
      {previewInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border-2 border-indigo-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-indigo-50/70 shrink-0">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-600 text-white px-2.5 py-0.5 rounded-full">
                  Chứng Từ Kế Toán #{previewInvoice.invoiceCode}
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  Hóa Đơn Chi Phí Khám Doanh Nghiệp
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ngày lập: {formatDateVi(previewInvoice.issueDate)} • Gói #{previewInvoice.booking.bookingCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Bên cung cấp</div>
                  <div className="font-bold text-slate-900">Hệ Thống Y Tế Smart OPD</div>
                  <div className="text-slate-600">MST: 0318889990</div>
                  <div className="text-slate-600">{previewInvoice.booking.facilityName}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Đơn vị mua hàng</div>
                  <div className="font-bold text-slate-900">{billingName}</div>
                  <div className="text-slate-600">MST: <strong className="font-mono">{billingTaxCode}</strong></div>
                  <div className="text-slate-600">Email HĐĐT: {billingEmail}</div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-indigo-50 text-indigo-900 text-[11px] font-bold">
                    <tr>
                      <th className="p-2.5">Nội dung dịch vụ / Đợt khám</th>
                      <th className="p-2.5 text-right">SL</th>
                      <th className="p-2.5 text-right">Đơn giá</th>
                      <th className="p-2.5 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewInvoice.relatedBatches.length > 0 ? (
                      <>
                        {previewInvoice.relatedBatches.map((b) => (
                          <tr key={b.id}>
                            <td className="p-2.5">
                              <div className="font-bold text-slate-900">{previewInvoice.booking.packageName}</div>
                              <div className="text-[11px] text-slate-500">
                                {b.batchName} (#{b.batchCode}) • {formatDateVi(b.startDate)} → {formatDateVi(b.endDate)}
                              </div>
                            </td>
                            <td className="p-2.5 text-right font-semibold">{b.totalEmployees} NV</td>
                            <td className="p-2.5 text-right tabular-nums">{formatVnd(previewInvoice.unitPrice)}</td>
                            <td className="p-2.5 text-right font-bold tabular-nums">
                              {formatVnd(previewInvoice.unitPrice * b.totalEmployees)}
                            </td>
                          </tr>
                        ))}
                        {previewInvoice.quantity >
                          previewInvoice.relatedBatches.reduce((s, b) => s + b.totalEmployees, 0) && (
                          <tr>
                            <td className="p-2.5">
                              <div className="font-bold text-slate-900">{previewInvoice.booking.packageName}</div>
                              <div className="text-[11px] text-slate-500">Suất còn lại theo gói (chưa chia đợt)</div>
                            </td>
                            <td className="p-2.5 text-right font-semibold">
                              {previewInvoice.quantity -
                                previewInvoice.relatedBatches.reduce((s, b) => s + b.totalEmployees, 0)}{' '}
                              NV
                            </td>
                            <td className="p-2.5 text-right tabular-nums">{formatVnd(previewInvoice.unitPrice)}</td>
                            <td className="p-2.5 text-right font-bold tabular-nums">
                              {formatVnd(
                                previewInvoice.unitPrice *
                                  (previewInvoice.quantity -
                                    previewInvoice.relatedBatches.reduce((s, b) => s + b.totalEmployees, 0))
                              )}
                            </td>
                          </tr>
                        )}
                      </>
                    ) : (
                      <tr>
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{previewInvoice.booking.packageName}</div>
                          <div className="text-[11px] text-slate-500">Gói khám #{previewInvoice.booking.bookingCode}</div>
                        </td>
                        <td className="p-2.5 text-right font-semibold">{previewInvoice.quantity} NV</td>
                        <td className="p-2.5 text-right tabular-nums">{formatVnd(previewInvoice.unitPrice)}</td>
                        <td className="p-2.5 text-right font-bold tabular-nums">
                          {formatVnd(previewInvoice.subtotal)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-3.5 space-y-1.5">
                <div className="flex justify-between text-slate-700">
                  <span>Cộng tiền dịch vụ:</span>
                  <strong className="tabular-nums">{formatVnd(previewInvoice.subtotal)}</strong>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>Thuế GTGT ({vatRate === 0 ? 'KCT / 0%' : `${vatRate}%`}):</span>
                  <strong className="tabular-nums">{formatVnd(previewInvoice.vatAmount)}</strong>
                </div>
                <div className="flex justify-between text-sm font-black text-indigo-900 pt-1.5 border-t border-indigo-200">
                  <span>Tổng cộng thanh toán:</span>
                  <span className="tabular-nums">{formatVnd(previewInvoice.grandTotal)}</span>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => handleExportSingleCsv(previewInvoice)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải Excel / CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintSingleInvoice(previewInvoice)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>In / Xuất PDF Hóa Đơn</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
