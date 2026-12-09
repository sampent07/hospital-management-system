import type { CompanyMemberItem } from '../types/api';
import { vi } from '../i18n/vi';

export interface CompanyEmployeeCsvPreviewRow {
  rowNumber: number;
  fullName: string;
  phoneNumber: string;
  employeeCode: string;
  patientId: string | null;
  error: string | null;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += character;
    }
  }

  cells.push(cell.trim());
  return cells;
}

function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('vi-VN');
}

export function previewCompanyEmployeeCsv(
  csvText: string,
  approvedMembers: CompanyMemberItem[],
  alreadyAssignedPatientIds: ReadonlySet<string>,
): { rows: CompanyEmployeeCsvPreviewRow[]; error: string | null } {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) {
    return { rows: [], error: vi.companyCsvNeedRows };
  }

  const headers = splitCsvLine(lines[0]).map((header) => header.toLowerCase());
  const requiredHeaders = ['full_name', 'phone_number', 'employee_code'];
  const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
  if (missingHeaders.length > 0) {
    return {
      rows: [],
      error: vi.companyCsvMissingHeaders(missingHeaders.join(', ')),
    };
  }

  const indexes = {
    fullName: headers.indexOf('full_name'),
    phoneNumber: headers.indexOf('phone_number'),
    employeeCode: headers.indexOf('employee_code'),
  };
  const seenCodes = new Set<string>();
  const eligibleByCode = new Map<string, CompanyMemberItem[]>();
  for (const member of approvedMembers) {
    if (member.creator_type !== 'PATIENT') continue;
    const code = member.employee_code?.trim().toLocaleLowerCase('en-US');
    if (!code) continue;
    const matches = eligibleByCode.get(code) ?? [];
    matches.push(member);
    eligibleByCode.set(code, matches);
  }

  const rows = lines.slice(1).map((line, index): CompanyEmployeeCsvPreviewRow => {
    const cells = splitCsvLine(line);
    const fullName = cells[indexes.fullName] ?? '';
    const phoneNumber = cells[indexes.phoneNumber] ?? '';
    const employeeCode = cells[indexes.employeeCode] ?? '';
    const normalizedCode = employeeCode.trim().toLocaleLowerCase('en-US');
    const matches = eligibleByCode.get(normalizedCode) ?? [];
    let error: string | null = null;
    let patientId: string | null = null;

    if (!fullName.trim() || !phoneNumber.trim() || !normalizedCode) {
      error = vi.companyCsvMissingFields;
    } else if (seenCodes.has(normalizedCode)) {
      error = vi.companyCsvDuplicate;
    } else if (matches.length === 0) {
      error = vi.companyCsvNotFound;
    } else if (matches.length > 1) {
      error = vi.companyCsvAmbiguous;
    } else {
      const member = matches[0];
      const csvPhone = phoneNumber.replace(/\D/g, '');
      const memberPhone = member.phone_number.replace(/\D/g, '');
      if (normalizeName(fullName) !== normalizeName(member.full_name) || csvPhone !== memberPhone) {
        error = vi.companyCsvMismatch;
      } else if (alreadyAssignedPatientIds.has(member.patient_id)) {
        error = vi.companyCsvAlreadyAssigned;
      } else {
        patientId = member.patient_id;
      }
    }

    if (normalizedCode) seenCodes.add(normalizedCode);
    return { rowNumber: index + 2, fullName, phoneNumber, employeeCode, patientId, error };
  });

  return { rows, error: null };
}
