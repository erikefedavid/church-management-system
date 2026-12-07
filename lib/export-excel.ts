import * as XLSX from 'xlsx';

/**
 * Helper to export Youth attendance records to Excel-friendly CSV and
 * Full-Congregation multi-sheet Excel (.xlsx) workbooks.
 * Includes UTF-8 BOM (\uFEFF) for CSV and exact Africa/Lagos (WAT) arrival timestamps.
 */

export type ExportCategory = 'ALL_YOUTH' | 'YOUTH_MEMBERS' | 'FIRST_TIMERS';

export function getPersonDisplayCategory(person: any): string {
  if (!person) return 'Youth Member';
  if (person.status === 'FIRST_TIMER') return 'First-Timer';
  return 'Youth Member';
}

export function formatCheckInMethod(method?: string | null): string {
  if (method === 'QR_SELF') return 'Self QR';
  if (method === 'USHER_MANUAL') return 'Usher Marked';
  return method || 'Usher Marked';
}

export function filterAndExportAttendanceCSV({
  records,
  category = 'ALL_YOUTH',
  timeframeLabel = 'Today',
  dateISO,
}: {
  records: any[];
  category?: ExportCategory;
  timeframeLabel?: string;
  churchName?: string;
  dateISO?: string;
}): { success: boolean; count: number; filename?: string; error?: string } {
  if (!records || records.length === 0) {
    return { success: false, count: 0, error: 'No attendance records available to export for this service.' };
  }

  let filtered = records;
  let categoryLabel = 'Youth_Attendance';

  if (category === 'YOUTH_MEMBERS') {
    filtered = records.filter((r) => {
      const p = r.person || r;
      return p.status !== 'FIRST_TIMER';
    });
    categoryLabel = 'Youth_Members';
  } else if (category === 'FIRST_TIMERS') {
    filtered = records.filter((r) => {
      const p = r.person || r;
      return p.status === 'FIRST_TIMER';
    });
    categoryLabel = 'First_Timers';
  } else {
    filtered = records;
    categoryLabel = 'Youth_Attendance';
  }

  if (filtered.length === 0) {
    const readable = categoryLabel.replace(/_/g, ' ');
    return {
      success: false,
      count: 0,
      error: `No records found for "${readable}" in this service.`,
    };
  }

  // Helper to format Nigerian West Africa Time (WAT)
  const formatWatTime = (dateInput: any) => {
    try {
      const d = new Date(dateInput || Date.now());
      return d.toLocaleTimeString('en-US', {
        timeZone: 'Africa/Lagos',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      });
    } catch {
      return 'N/A';
    }
  };

  // Formatted columns: S/N, Full Name, Status, Service, Time Arrived (WAT), Check-In Method
  const headers = ['S/N', 'Full Name', 'Status', 'Service', 'Time Arrived (WAT)', 'Check-In Method'];

  const rows = filtered.map((r, index) => {
    const person = r.person || r;
    const fullName = `${person.firstName || ''} ${person.lastName || ''}`.trim();
    const statusLabel = getPersonDisplayCategory(person);
    const serviceName = r.serviceSchedule?.name || timeframeLabel || 'Youth Service';
    const timeArrived = formatWatTime(r.createdAt || r.date);
    const methodLabel = formatCheckInMethod(r.method);

    return [index + 1, fullName, statusLabel, serviceName, timeArrived, methodLabel];
  });

  // Build CSV with Excel UTF-8 BOM
  const csvContent =
    '\uFEFF' +
    [
      headers.map((h) => `"${h}"`).join(','),
      ...rows.map((row) =>
        row
          .map((val) => {
            const str = String(val ?? '').replace(/"/g, '""');
            return `"${str}"`;
          })
          .join(',')
      ),
    ].join('\r\n');

  const fileDate = dateISO || new Date().toISOString().slice(0, 10);
  const cleanLabel = timeframeLabel.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  const filename = `RCCG_Youth_${cleanLabel}_${categoryLabel}_${fileDate}.csv`;

  // Download file in browser
  if (typeof document !== 'undefined') {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return { success: true, count: filtered.length, filename };
}

export interface ProgramExportBundle {
  id?: string;
  name: string;
  startTime?: string;
  endTime?: string;
  records: any[];
}

function formatExactWatArrivalTime(dateInput: any): string {
  try {
    const d = new Date(dateInput || Date.now());
    return d.toLocaleTimeString('en-US', {
      timeZone: 'Africa/Lagos',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return 'N/A';
  }
}

function formatCongregationWorkbookRow(r: any, index: number, fallbackProgram?: string) {
  const person = r.person || r;
  const fullName = [person.title, person.firstName, person.lastName].filter(Boolean).join(' ').trim();
  const rawFel = person.fellowship || (person.category === 'ADULT' ? 'MENS' : 'YOUTH');
  const fellowshipLabel =
    rawFel === 'YOUTH' ? 'Youth' : rawFel === 'MENS' ? 'Men' : rawFel === 'WOMENS' ? 'Women' : 'Youth';
  const isWorker = Boolean(
    person.isWorker || person.category === 'WORKER' || person.subCategory?.includes('WORKER')
  );
  const statusLabel = person.status === 'FIRST_TIMER' ? 'First-Timer' : 'Member';
  const serviceName = r.serviceSchedule?.name || fallbackProgram || 'Church Service';

  return {
    'S/N': index + 1,
    'Full Name': fullName || 'Member',
    Fellowship: fellowshipLabel,
    Worker: isWorker ? 'Yes' : 'No',
    Status: statusLabel,
    'Program / Service': serviceName,
    'Exact Time Arrived (WAT)': formatExactWatArrivalTime(r.createdAt || r.date),
    'Check-In Method': formatCheckInMethod(r.method),
  };
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  const base = name.replace(/[\\/*?:[\]]/g, '').trim().slice(0, 31) || 'Program';
  if (!usedNames.has(base)) {
    usedNames.add(base);
    return base;
  }
  let idx = 2;
  while (usedNames.has(`${base.slice(0, 28)} ${idx}`)) {
    idx += 1;
  }
  const unique = `${base.slice(0, 28)} ${idx}`;
  usedNames.add(unique);
  return unique;
}

export function exportSingleProgramExcel({
  programName,
  records,
  dateISO,
}: {
  programName: string;
  records: any[];
  dateISO?: string;
}): { success: boolean; count: number; filename?: string; error?: string } {
  if (!records || records.length === 0) {
    return {
      success: false,
      count: 0,
      error: `No attendance records found for ${programName}.`,
    };
  }

  const sorted = [...records].sort(
    (a, b) => new Date(a.createdAt || a.date || 0).getTime() - new Date(b.createdAt || b.date || 0).getTime()
  );
  const rows = sorted.map((r, idx) => formatCongregationWorkbookRow(r, idx, programName));

  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, sanitizeSheetName(programName, new Set()));

  const fileDate = dateISO || new Date().toISOString().slice(0, 10);
  const cleanName = programName.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  const filename = `RCCG_${cleanName}_${fileDate}.xlsx`;
  XLSX.writeFile(workbook, filename);

  return { success: true, count: rows.length, filename };
}

export function exportFullCongregationWorkbook({
  programs,
  allRecords,
  dateISO,
  label = 'Full_Congregation',
}: {
  programs: ProgramExportBundle[];
  allRecords?: any[];
  dateISO?: string;
  label?: string;
}): { success: boolean; count: number; filename?: string; error?: string } {
  const combined =
    allRecords && allRecords.length > 0
      ? allRecords
      : programs.flatMap((p) => p.records || []);

  if (combined.length === 0) {
    return {
      success: false,
      count: 0,
      error: 'No attendance records found across today’s programs yet.',
    };
  }

  const sortedAll = [...combined].sort(
    (a, b) => new Date(a.createdAt || a.date || 0).getTime() - new Date(b.createdAt || b.date || 0).getTime()
  );

  const workbook = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();

  // Sheet 1: Full Congregation (All Programs Today, chronological by arrival time)
  const fullRows = sortedAll.map((r, idx) => formatCongregationWorkbookRow(r, idx));
  const fullSheet = XLSX.utils.json_to_sheet(fullRows);
  XLSX.utils.book_append_sheet(workbook, fullSheet, sanitizeSheetName('Full Congregation', usedSheetNames));

  // Sheet 2: Program Summary Breakdown
  const summaryRows = programs.map((prog) => {
    const recs = prog.records || [];
    const firstTimers = recs.filter((r) => (r.person || r)?.status === 'FIRST_TIMER').length;
    const workers = recs.filter((r) => {
      const p = r.person || r;
      return Boolean(p?.isWorker || p?.category === 'WORKER' || p?.subCategory?.includes('WORKER'));
    }).length;
    return {
      Program: prog.name,
      Schedule: prog.startTime && prog.endTime ? `${prog.startTime} - ${prog.endTime}` : 'Scheduled',
      'Total Present': recs.length,
      Members: recs.length - firstTimers,
      'First-Timers': firstTimers,
      Workers: workers,
    };
  });
  if (summaryRows.length > 0) {
    const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(workbook, summarySheet, sanitizeSheetName('Program Summary', usedSheetNames));
  }

  // Sheet 3+: One Sheet per Today's Program (Workers' Meeting, First Service, Sunday School, Second Service, etc.)
  for (const prog of programs) {
    const progRecords = [...(prog.records || [])].sort(
      (a, b) => new Date(a.createdAt || a.date || 0).getTime() - new Date(b.createdAt || b.date || 0).getTime()
    );
    const progRows =
      progRecords.length > 0
        ? progRecords.map((r, idx) => formatCongregationWorkbookRow(r, idx, prog.name))
        : [
            {
              'S/N': '-',
              'Full Name': 'No attendance recorded for this program yet',
              Fellowship: '-',
              Worker: '-',
              Status: '-',
              'Program / Service': prog.name,
              'Exact Time Arrived (WAT)': '-',
              'Check-In Method': '-',
            },
          ];
    const progSheet = XLSX.utils.json_to_sheet(progRows);
    XLSX.utils.book_append_sheet(workbook, progSheet, sanitizeSheetName(prog.name, usedSheetNames));
  }

  const fileDate = dateISO || new Date().toISOString().slice(0, 10);
  const cleanLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  const filename = `RCCG_${cleanLabel}_${fileDate}.xlsx`;
  XLSX.writeFile(workbook, filename);

  return { success: true, count: fullRows.length, filename };
}
