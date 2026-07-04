import type { Employee, Attendance, AdvancePayment, SalaryReport } from '@/types';
import { formatDate, formatCurrency, formatMonthYear } from '@/lib/utils';

async function getXLSX() {
  return await import('xlsx-js-style');
}

async function downloadWorkbook(wb: any, filename: string) {
  const XLSX = await getXLSX();
  XLSX.writeFile(wb, filename);
}

function applyStylesAndHeader(ws: any, XLSX: any, factoryName: string, title: string, cols: number) {
  // Add Factory Name at the top
  XLSX.utils.sheet_add_aoa(ws, [[`${factoryName} - ${title}`]], { origin: 'A1' });
  
  // Style the main title
  if (ws['A1']) {
    ws['A1'].s = {
      font: { bold: true, sz: 14, color: { rgb: "4F46E5" } },
    };
  }

  // Merge title cells
  if (!ws['!merges']) ws['!merges'] = [];
  ws['!merges'].push({ s: { r: 0, c: 0 }, e: { r: 0, c: cols - 1 } });

  // Style all data rows (starting at Row 3, index 2) with borders and alignment
  if (ws['!ref']) {
    const range = XLSX.utils.decode_range(ws['!ref'] as string);
    for (let R = 2; R <= range.e.r; ++R) {
      for (let C = range.s.c; C <= range.e.c; ++C) {
        const address = XLSX.utils.encode_cell({ r: R, c: C });
        if (!ws[address]) continue;
        
        ws[address].s = ws[address].s || {};
        
        // Add borders to every cell
        ws[address].s.border = {
          top: { style: "thin", color: { auto: 1 } },
          bottom: { style: "thin", color: { auto: 1 } },
          left: { style: "thin", color: { auto: 1 } },
          right: { style: "thin", color: { auto: 1 } }
        };
        
        // Center align all details and enable text wrapping for narrow columns
        ws[address].s.alignment = { horizontal: "center", vertical: "center", wrapText: true };
        
        // Special styling for the header row
        if (R === 2) {
          ws[address].s.fill = { fgColor: { rgb: "FFFF00" } }; // Yellow background
          ws[address].s.font = { bold: true };
        }
      }
    }
  }

  // Set Page Setup to fit all columns on one page in landscape with narrow margins
  ws['!margins'] = { left: 0.2, right: 0.2, top: 0.3, bottom: 0.3, header: 0.1, footer: 0.1 };
  ws['!pageSetup'] = { 
    orientation: 'landscape', 
    paperSize: 9, // 9 = A4 paper
    fitToWidth: 1, 
    fitToHeight: 999 
  };
  ws['!fitToPage'] = true;
}

// ── Employee List Export ──────────────────────────────────────
export async function exportEmployeesToExcel(factoryName: string, employees: Employee[]) {
  const XLSX = await getXLSX();
  const data = employees.map((e, idx) => ({
    '#': idx + 1,
    'Employee Code': e.employee_code,
    'Full Name': e.full_name,
    'Mobile': e.mobile_number || '',
    'Address': e.address || '',
    'Joining Date': e.joining_date ? formatDate(e.joining_date) : '',
    'Rate / Attendance (₹)': e.rate_per_attendance,
    'Status': e.status,
  }));

  const ws = XLSX.utils.json_to_sheet(data, { 
    header: ['#', 'Employee Code', 'Full Name', 'Mobile', 'Address', 'Joining Date', 'Rate / Attendance (₹)', 'Status'],
    origin: 'A3' 
  } as any);
  ws['!cols'] = [
    { wch: 4 }, { wch: 14 }, { wch: 25 }, { wch: 14 },
    { wch: 30 }, { wch: 14 }, { wch: 20 }, { wch: 10 },
  ];
  
  applyStylesAndHeader(ws, XLSX, factoryName, 'Employee List', 8);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Employees');
  downloadWorkbook(wb, 'employees.xlsx');
}

// ── Attendance Report Export ──────────────────────────────────
export async function exportAttendanceToExcel(
  factoryName: string,
  records: (Attendance & { employee: Employee; marked_by?: { name: string; role: string } | null })[],
  label = 'Attendance Report'
) {
  const XLSX = await getXLSX();
  const data = records.map((a, idx) => ({
    '#': idx + 1,
    'Employee Code': a.employee?.employee_code || '',
    'Employee Name': a.employee?.full_name || '',
    'Date': formatDate(a.attendance_date),
    'Attendance Count': a.attendance_count,
    'Marked By': a.marked_by?.name || 'System',
    'Notes': a.notes || '',
  }));

  const ws = XLSX.utils.json_to_sheet(data, { 
    header: ['#', 'Employee Code', 'Employee Name', 'Date', 'Attendance Count', 'Marked By', 'Notes'],
    origin: 'A3' 
  } as any);
  ws['!cols'] = [{ wch: 4 }, { wch: 14 }, { wch: 25 }, { wch: 14 }, { wch: 18 }, { wch: 20 }, { wch: 30 }];
  
  applyStylesAndHeader(ws, XLSX, factoryName, label, 7);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
  downloadWorkbook(wb, `${label.replace(/ /g, '_')}.xlsx`);
}

// ── Advance Report Export ─────────────────────────────────────
export async function exportAdvancesToExcel(
  factoryName: string,
  advances: (AdvancePayment & { employee: Employee })[],
  label = 'Advance Report'
) {
  const XLSX = await getXLSX();
  const data = advances.map((a, idx) => ({
    '#': idx + 1,
    'Employee Code': a.employee?.employee_code || '',
    'Employee Name': a.employee?.full_name || '',
    'Cash (₹)': (!a.payment_mode || a.payment_mode === 'CASH') ? a.amount : 0,
    'RTGS (₹)': a.payment_mode === 'RTGS' ? a.amount : 0,
    'Date': formatDate(a.payment_date),
    'Reason': a.reason || '',
  }));

  const ws = XLSX.utils.json_to_sheet(data, { 
    header: ['#', 'Employee Code', 'Employee Name', 'Cash (₹)', 'RTGS (₹)', 'Date', 'Reason'],
    origin: 'A3' 
  } as any);
  ws['!cols'] = [{ wch: 4 }, { wch: 14 }, { wch: 25 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 35 }];
  
  applyStylesAndHeader(ws, XLSX, factoryName, label, 7);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Advances');
  downloadWorkbook(wb, `${label.replace(/ /g, '_')}.xlsx`);
}

// ── Salary Report Export ──────────────────────────────────────
export async function exportSalaryToExcel(
  factoryName: string,
  reports: (SalaryReport & { employee: Employee })[],
  month: number,
  year: number
) {
  const XLSX = await getXLSX();
  const label = formatMonthYear(month, year);

  const data = reports.map((r, idx) => ({
    '#': idx + 1,
    'Employee Code': r.employee?.employee_code || '',
    'Employee Name': r.employee?.full_name || '',
    'Attendance': r.total_attendance,
    'Rate (₹)': r.rate,
    'Gross Salary (₹)': r.gross_salary,
    'Cash Advance (₹)': r.advance_cash || 0,
    'RTGS Advance (₹)': r.advance_rtgs || 0,
    'Final Salary (₹)': r.final_salary,
    'Date': '',
    'Signature': '',
  }));

  // Add totals row
  const totalGross = reports.reduce((s, r) => s + r.gross_salary, 0);
  const totalCashAdv = reports.reduce((s, r) => s + (r.advance_cash || 0), 0);
  const totalRtgsAdv = reports.reduce((s, r) => s + (r.advance_rtgs || 0), 0);
  const totalFinal = reports.reduce((s, r) => s + r.final_salary, 0);

  data.push({
    '#': '' as unknown as number,
    'Employee Code': '',
    'Employee Name': 'TOTAL',
    'Attendance': '' as unknown as number,
    'Rate (₹)': '' as unknown as number,
    'Gross Salary (₹)': totalGross,
    'Cash Advance (₹)': totalCashAdv,
    'RTGS Advance (₹)': totalRtgsAdv,
    'Final Salary (₹)': totalFinal,
    'Date': '',
    'Signature': '',
  });

  const ws = XLSX.utils.json_to_sheet(data, { 
    header: ['#', 'Employee Code', 'Employee Name', 'Attendance', 'Rate (₹)', 'Gross Salary (₹)', 'Cash Advance (₹)', 'RTGS Advance (₹)', 'Final Salary (₹)', 'Date', 'Signature'],
    origin: 'A3' 
  } as any);
  ws['!cols'] = [
    { wch: 4 },  // #
    { wch: 15 }, // Code
    { wch: 25 }, // Name
    { wch: 10 }, // Attendance
    { wch: 10 }, // Rate
    { wch: 14 }, // Gross
    { wch: 14 }, // Cash Adv
    { wch: 14 }, // RTGS Adv
    { wch: 14 }, // Final
    { wch: 14 }, // Date
    { wch: 18 }, // Signature
  ];
  
  applyStylesAndHeader(ws, XLSX, factoryName, `Salary Report - ${label}`, 11);

  // Style the total row (last row)
  if (ws['!ref']) {
    const range = XLSX.utils.decode_range(ws['!ref'] as string);
    const lastRow = range.e.r;
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const address = XLSX.utils.encode_cell({ r: lastRow, c: C });
      if (!ws[address]) continue;
      ws[address].s = ws[address].s || {};
      ws[address].s.font = { bold: true };
      ws[address].s.fill = { fgColor: { rgb: "F3F4F6" } }; // Light gray for total
    }
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, label);
  downloadWorkbook(wb, `Salary_${label.replace(/ /g, '_')}.xlsx`);
}
