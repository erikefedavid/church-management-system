'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import Image from 'next/image';
import {
  Shield,
  Search,
  CheckCircle2,
  Clock,
  ClipboardList,
  UserPlus,
  Smartphone,
  X,
  Download,
  Users,
  Edit3,
  Sparkles,
  PhoneOff,
  History,
  Calendar,
  ChevronDown,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  usherGetServicesAction,
  usherGetRosterAction,
  usherCheckInAction,
  usherUpdatePhoneAction,
  usherGetTodayAttendanceAction,
  usherRegisterPersonAction,
  usherGetAttendanceHistoryAction,
  usherGetTodayServicesSummaryAction,
  TodayServiceReportItem,
  UsherRosterFilter,
} from '../actions/usher';
import { Fellowship, PersonCategory, PersonStatus } from '@prisma/client';
import Toast from '../components/Toast';
import CustomDropdown from '../components/CustomDropdown';
import AmbientBackground from '../components/AmbientBackground';
import { formatTimeRange12 } from '@/lib/service-resolver';
import { exportFullCongregationWorkbook, exportSingleProgramExcel } from '@/lib/export-excel';

interface RosterMember {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  phoneLast4: string;
  category: PersonCategory;
  subCategory: string | null;
  fellowship: Fellowship;
  isWorker: boolean;
  isPicz: boolean;
  status: PersonStatus;
  isCheckedIn: boolean;
  checkInTime: string | null;
  checkInMethod: string | null;
}

type ExportCohortKey = 'GENERAL' | 'YOUTH' | 'MENS' | 'WOMENS' | 'WORKERS';

function deduplicateAttendanceRecords(records: any[]): any[] {
  const seen = new Set<string>();
  const unique: any[] = [];
  for (const r of records || []) {
    const p = r.person || r;
    const pid = r.personId || p?.id || r.id;
    if (pid && !seen.has(pid)) {
      seen.add(pid);
      unique.push(r);
    }
  }
  return unique;
}

function getFellowshipBadge(fellowship?: Fellowship | string | null) {
  if (fellowship === 'MENS') {
    return { label: 'Men', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
  }
  if (fellowship === 'WOMENS') {
    return { label: 'Women', color: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  return { label: 'Youth', color: 'bg-blue-50 text-blue-700 border-blue-200' };
}

function getFellowshipFullLabel(fellowship?: Fellowship | string | null) {
  if (fellowship === 'MENS') return "Men's Fellowship";
  if (fellowship === 'WOMENS') return "Women's Fellowship";
  return 'Youth';
}

export default function UsherHelpDesk() {
  const [loading, setLoading] = useState(true);
  const [church, setChurch] = useState<any>(null);
  const [services, setServices] = useState<any[]>([]);
  const [todayServices, setTodayServices] = useState<any[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [activeService, setActiveService] = useState<any>(null);
  const [justFinishedService, setJustFinishedService] = useState<any>(null);
  const [isLiveNow, setIsLiveNow] = useState<boolean>(false);
  const [nigerianTimeFormatted, setNigerianTimeFormatted] = useState<string>('');
  const [nextUpcomingService, setNextUpcomingService] = useState<any>(null);
  const [currentDay, setCurrentDay] = useState<string>('');

  // Active Tab for Today: ROSTER | TODAY_LIST
  const [activeTab, setActiveTab] = useState<'ROSTER' | 'TODAY_LIST'>('ROSTER');

  // Roster state (A-Z)
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [cohortFilter, setCohortFilter] = useState<UsherRosterFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [checkingInId, setCheckingInId] = useState<string | null>(null);

  // Today's roll call state
  const [todayRecords, setTodayRecords] = useState<any[]>([]);

  // History Modal state (Triggered from Navbar)
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [historyDate, setHistoryDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [historyServiceId, setHistoryServiceId] = useState<string>('');
  const [historyRecords, setHistoryRecords] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [hasSearchedHistory, setHasSearchedHistory] = useState<boolean>(false);

  // Phone edit state
  const [editingPerson, setEditingPerson] = useState<any>(null);
  const [newPhoneNumber, setNewPhoneNumber] = useState('');
  const [submittingPhone, setSubmittingPhone] = useState(false);

  // Add New Person modal state (Full Congregation)
  const [showAddPersonModal, setShowAddPersonModal] = useState(false);
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newFellowship, setNewFellowship] = useState<Fellowship>(Fellowship.YOUTH);
  const [newIsWorker, setNewIsWorker] = useState<boolean>(false);
  const [newStatus, setNewStatus] = useState<PersonStatus>(PersonStatus.MEMBER);
  const [markAttendanceImmediately, setMarkAttendanceImmediately] = useState(true);
  const [submittingNewPerson, setSubmittingNewPerson] = useState(false);

  // Export Modal state (SINGLE DOWNLOAD MODAL)
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSelectServiceModal, setShowSelectServiceModal] = useState(false);
  const [exportSource, setExportSource] = useState<'CURRENT' | 'HISTORY' | 'SERVICE'>('CURRENT');
  const [selectedExportService, setSelectedExportService] = useState<{ records: any[]; label: string } | null>(null);

  // Today's completed services & roll call report state
  const [todayServicesSummary, setTodayServicesSummary] = useState<TodayServiceReportItem[]>([]);
  const [allTodayRecords, setAllTodayRecords] = useState<any[]>([]);
  const [expandedServiceId, setExpandedServiceId] = useState<string | null>(null);

  // Toast notification state
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
    title?: string;
  } | null>(null);

  const lastActiveServiceIdRef = useRef<string | null>(null);

  // Initialize Usher Desk & Services with 5s live auto-sync
  useEffect(() => {
    initUsherDesk();
  }, []);

  useEffect(() => {
    if (!selectedServiceId) return;

    const syncLiveUsherDesk = async () => {
      const serviceRes = await usherGetServicesAction();
      let effectiveServiceId = selectedServiceId;

      if (serviceRes.success) {
        const nextActiveId = serviceRes.activeService?.id || null;
        setActiveService(serviceRes.activeService || null);
        setJustFinishedService(serviceRes.justFinishedService || null);
        setIsLiveNow(!!serviceRes.isLiveNow);
        setNigerianTimeFormatted(serviceRes.nigerianTimeFormatted || '');
        setNextUpcomingService(serviceRes.nextUpcomingService || null);
        if (serviceRes.todayServices) {
          setTodayServices(serviceRes.todayServices);
        }

        // Auto-switch selectedServiceId if the active service rolled over (e.g. Workers' Meeting -> First Service -> Sunday School)
        // and the usher was tracking the previous active service
        if (
          nextActiveId &&
          nextActiveId !== lastActiveServiceIdRef.current &&
          (!lastActiveServiceIdRef.current || selectedServiceId === lastActiveServiceIdRef.current)
        ) {
          effectiveServiceId = nextActiveId;
          setSelectedServiceId(nextActiveId);
        }
        lastActiveServiceIdRef.current = nextActiveId;
      }

      loadRoster(effectiveServiceId);
      loadTodayAttendance(effectiveServiceId);
      loadTodayServicesSummary();
    };

    const interval = setInterval(() => {
      void syncLiveUsherDesk();
    }, 5000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncLiveUsherDesk();
      }
    };
    window.addEventListener('focus', syncLiveUsherDesk);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', syncLiveUsherDesk);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [selectedServiceId]);

  async function initUsherDesk() {
    setLoading(true);
    const serviceRes = await usherGetServicesAction();
    if (serviceRes.success && serviceRes.church) {
      setChurch(serviceRes.church);
      setServices(serviceRes.services || []);
      setTodayServices(serviceRes.todayServices || []);
      setActiveService(serviceRes.activeService || null);
      setJustFinishedService(serviceRes.justFinishedService || null);
      setIsLiveNow(!!serviceRes.isLiveNow);
      setNigerianTimeFormatted(serviceRes.nigerianTimeFormatted || '');
      setNextUpcomingService(serviceRes.nextUpcomingService || null);
      setCurrentDay(serviceRes.currentDay || '');

      const activeId =
        (serviceRes.isLiveNow && serviceRes.activeService?.id) ||
        serviceRes.activeServiceId ||
        (serviceRes.todayServices?.[0]?.id ?? serviceRes.services?.[0]?.id ?? '');
      lastActiveServiceIdRef.current = serviceRes.activeService?.id || null;
      setSelectedServiceId(activeId);

      // Load roster, attendance for live service, and today's completed services summary
      await Promise.all([
        loadRoster(activeId),
        loadTodayAttendance(activeId),
        loadTodayServicesSummary(),
      ]);
    }
    setLoading(false);
  }

  // Load Today's Completed Services Breakdown
  async function loadTodayServicesSummary() {
    const res = await usherGetTodayServicesSummaryAction();
    if (res.success && res.services) {
      setTodayServicesSummary(res.services);
      if (res.allTodayRecords) {
        setAllTodayRecords(res.allTodayRecords);
      }
    }
  }

  // Load A-Z Member Roster (Independent per service)
  async function loadRoster(serviceId?: string) {
    const res = await usherGetRosterAction(serviceId);
    if (res.success && res.roster) {
      setRoster(res.roster);
    }
  }

  // Load Today's Attendance List (Independent per service)
  async function loadTodayAttendance(serviceId?: string) {
    const res = await usherGetTodayAttendanceAction(serviceId);
    if (res.success) {
      setTodayRecords(res.records || []);
    }
  }

  // Load Past Attendance History
  async function handleSearchHistory(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setLoadingHistory(true);
    const res = await usherGetAttendanceHistoryAction({
      targetDate: historyDate,
      serviceScheduleId: historyServiceId || undefined,
    });
    if (res.success) {
      setHistoryRecords(res.records || []);
      setHasSearchedHistory(true);
    } else {
      setToast({
        type: 'error',
        title: 'History Query Failed',
        message: res.error || 'Could not fetch past records.',
      });
    }
    setLoadingHistory(false);
  }

  // When service dropdown changes, reload roster and attendance specifically for that service
  function handleServiceChange(newServiceId: string) {
    setSelectedServiceId(newServiceId);
    loadRoster(newServiceId);
    loadTodayAttendance(newServiceId);
  }

  // Congregation counts for filter pills
  const rosterCounts = useMemo(() => {
    let youth = 0;
    let men = 0;
    let women = 0;
    let workers = 0;
    for (const p of roster) {
      const f = p.fellowship || 'YOUTH';
      if (f === 'YOUTH') youth++;
      else if (f === 'MENS') men++;
      else if (f === 'WOMENS') women++;
      if (p.isWorker) workers++;
    }
    return {
      ALL: roster.length,
      YOUTH: youth,
      MENS: men,
      WOMENS: women,
      WORKERS: workers,
    };
  }, [roster]);

  // Instant client-side search + cohort filter across full A-Z congregation roster
  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return roster.filter((person) => {
      const f = person.fellowship || 'YOUTH';
      if (cohortFilter === 'YOUTH' && f !== 'YOUTH') return false;
      if (cohortFilter === 'MENS' && f !== 'MENS') return false;
      if (cohortFilter === 'WOMENS' && f !== 'WOMENS') return false;
      if (cohortFilter === 'WORKERS' && !person.isWorker) return false;

      if (!q) return true;
      const fullName = `${person.firstName} ${person.lastName}`.toLowerCase();
      const phone = (person.phone || '').toLowerCase();
      const last4 = (person.phoneLast4 || '').toLowerCase();
      return fullName.includes(q) || phone.includes(q) || last4.includes(q);
    });
  }, [roster, cohortFilter, searchQuery]);

  // Handle Usher 1-Tap Check-In with live arrival timestamp (Strictly scoped to live activeService)
  async function handleUsherCheckIn(person: RosterMember) {
    if (!isLiveNow || !activeService) {
      setToast({
        type: 'error',
        title: 'Attendance Closed',
        message: 'No church service is currently live. Attendance marking only opens during official service hours.',
      });
      return;
    }

    setCheckingInId(person.id);

    const fallbackTime = new Date().toLocaleTimeString('en-US', {
      timeZone: 'Africa/Lagos',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const res = await usherCheckInAction({
      personId: person.id,
      serviceScheduleId: activeService.id,
    });

    setCheckingInId(null);

    if (res.success) {
      const recordedTime = res.checkInTime || fallbackTime;

      // Update person row in local roster immediately
      setRoster((prev) =>
        prev.map((m) =>
          m.id === person.id
            ? {
                ...m,
                isCheckedIn: true,
                checkInTime: recordedTime,
                checkInMethod: 'USHER_MANUAL',
              }
            : m
        )
      );

      setToast({
        type: 'success',
        title: 'Attendance Marked',
        message: `${person.firstName} marked present at ${recordedTime}`,
      });

      // Refresh today's records list and summary in background
      loadTodayAttendance(activeService.id);
      loadTodayServicesSummary();
    } else {
      setToast({
        type: 'error',
        title: 'Check-In Notice',
        message: res.error || 'Failed to check in.',
      });
    }
  }

  // Handle Phone Update
  async function handleSavePhone(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPerson || !newPhoneNumber.trim()) return;

    setSubmittingPhone(true);
    const res = await usherUpdatePhoneAction({
      personId: editingPerson.id,
      newPhone: newPhoneNumber,
    });
    setSubmittingPhone(false);

    if (res.success) {
      setToast({
        type: 'success',
        title: 'Phone Number Updated',
        message: res.message || 'Phone updated successfully!',
      });
      setEditingPerson(null);
      setNewPhoneNumber('');
      loadRoster(selectedServiceId);
    } else {
      setToast({
        type: 'error',
        title: 'Update Failed',
        message: res.error || 'Failed to update phone number.',
      });
    }
  }

  // Handle Adding Person (Can be existing member or first-timer)
  async function handleAddNewPerson(e: React.FormEvent) {
    e.preventDefault();
    if (!newFirstName.trim()) {
      setToast({
        type: 'error',
        title: 'Missing First Name',
        message: 'Please provide at least a First Name.',
      });
      return;
    }

    const cleanDigits = newPhone.trim().replace(/\D/g, '');
    if (cleanDigits.length > 0 && cleanDigits.length !== 11) {
      setToast({
        type: 'error',
        title: 'Invalid Phone Number',
        message: 'Phone number must be exactly 11 digits (or leave it blank).',
      });
      return;
    }

    const shouldCheckIn = markAttendanceImmediately && isLiveNow && activeService;

    setSubmittingNewPerson(true);
    const res = await usherRegisterPersonAction({
      firstName: newFirstName,
      lastName: newLastName,
      phone: cleanDigits,
      fellowship: newFellowship,
      isWorker: newStatus === PersonStatus.FIRST_TIMER ? false : newIsWorker,
      status: newStatus,
      serviceScheduleId: shouldCheckIn ? activeService.id : undefined,
    });
    setSubmittingNewPerson(false);

    if (res.success) {
      setToast({
        type: 'success',
        title: 'Person Added',
        message: res.message || 'Saved to church database!',
      });
      setShowAddPersonModal(false);
      setNewFirstName('');
      setNewLastName('');
      setNewPhone('');
      setNewFellowship(Fellowship.YOUTH);
      setNewIsWorker(false);
      setNewStatus(PersonStatus.MEMBER);

      // Refresh roster, roll call, and summary
      await Promise.all([
        loadRoster(activeService?.id),
        activeService?.id ? loadTodayAttendance(activeService.id) : Promise.resolve(),
        loadTodayServicesSummary(),
      ]);
    } else {
      setToast({
        type: 'error',
        title: 'Registration Error',
        message: res.error || 'Could not register person.',
      });
    }
  }

  // Helper to format attendee status in roll call views
  function getCategoryDisplay(person: any) {
    const parts = [getFellowshipFullLabel(person?.fellowship)];
    if (person?.isWorker) parts.push('Worker');
    if (person?.isPicz) parts.push('PICZ');
    if (person?.status === 'FIRST_TIMER') parts.push('First-Timer');
    return parts.join(' • ');
  }

  const historyServiceOptions = useMemo(() => {
    return [
      { value: '', label: 'All Services on this Date' },
      ...services.map((svc) => ({
        value: svc.id,
        label: svc.name,
        sublabel: `${svc.dayOfWeek} • ${formatTimeRange12(svc.startTime, svc.endTime)}`,
      })),
    ];
  }, [services]);

  const statusOptions = [
    { value: 'MEMBER', label: 'Member (Existing)' },
    { value: 'FIRST_TIMER', label: 'First-Timer (Visitor)' },
  ];

  const currentHistoryServiceObj = services.find((s) => s.id === historyServiceId);

  // Records to export depending on trigger (Current Live Service, History, or Specific Today's Service)
  const recordsToExport =
    exportSource === 'HISTORY'
      ? historyRecords
      : exportSource === 'SERVICE' && selectedExportService
      ? selectedExportService.records
      : isLiveNow && activeService
      ? todayRecords
      : allTodayRecords;

  const exportLabel =
    exportSource === 'HISTORY'
      ? `${currentHistoryServiceObj ? currentHistoryServiceObj.name : 'All_Services'}_${historyDate}`
      : exportSource === 'SERVICE' && selectedExportService
      ? `${selectedExportService.label}_${new Date().toISOString().slice(0, 10)}`
      : activeService
      ? `${activeService.name}_${new Date().toISOString().slice(0, 10)}`
      : `Today_Attendance_${new Date().toISOString().slice(0, 10)}`;

  // 5 duplicate-free export cohorts
  const exportCohorts = useMemo(() => {
    const deduped = deduplicateAttendanceRecords(recordsToExport);
    const byCohort = (key: ExportCohortKey) =>
      deduped.filter((r) => {
        const p = r.person || r;
        const f = p?.fellowship || 'YOUTH';
        if (key === 'GENERAL') return true;
        if (key === 'YOUTH') return f === 'YOUTH';
        if (key === 'MENS') return f === 'MENS';
        if (key === 'WOMENS') return f === 'WOMENS';
        if (key === 'WORKERS') return Boolean(p?.isWorker);
        return true;
      });

    return [
      {
        key: 'GENERAL' as ExportCohortKey,
        title: 'General Congregation',
        desc: 'All unique attendees across Youth, Men & Women',
        records: byCohort('GENERAL'),
        badgeColor: 'bg-slate-100 text-slate-800 border-slate-200',
      },
      {
        key: 'YOUTH' as ExportCohortKey,
        title: 'Youth',
        desc: 'Youth Fellowship attendees present',
        records: byCohort('YOUTH'),
        badgeColor: 'bg-blue-50 text-blue-700 border-blue-200',
      },
      {
        key: 'MENS' as ExportCohortKey,
        title: "Men's Fellowship",
        desc: "Men's Fellowship attendees present",
        records: byCohort('MENS'),
        badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      },
      {
        key: 'WOMENS' as ExportCohortKey,
        title: "Women's Fellowship",
        desc: "Women's Fellowship attendees present",
        records: byCohort('WOMENS'),
        badgeColor: 'bg-rose-50 text-rose-700 border-rose-200',
      },
      {
        key: 'WORKERS' as ExportCohortKey,
        title: 'Workers',
        desc: 'Church Workers present',
        records: byCohort('WORKERS'),
        badgeColor: 'bg-amber-50 text-amber-700 border-amber-200',
      },
    ];
  }, [recordsToExport]);

  function formatAttendanceExportRow(r: any, idx: number) {
    const p = r.person || r;
    const fullName = `${p?.firstName || ''} ${p?.lastName || ''}`.trim();
    const fellowshipLabel = getFellowshipFullLabel(p?.fellowship);
    const roleParts: string[] = [];
    if (p?.isWorker) roleParts.push('Worker');
    if (p?.isPicz) roleParts.push('PICZ');
    const roleLabel = roleParts.length > 0 ? roleParts.join(', ') : 'Member';
    const statusLabel = p?.status === 'FIRST_TIMER' ? 'First-Timer' : 'Member';
    const serviceName = r.serviceSchedule?.name || exportLabel;
    const timeArrived = new Date(r.createdAt || r.date || Date.now()).toLocaleTimeString('en-US', {
      timeZone: 'Africa/Lagos',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const methodLabel = r.method === 'QR_SELF' ? 'Self QR' : 'Usher Marked';

    return {
      'S/N': idx + 1,
      'Full Name': fullName,
      Fellowship: fellowshipLabel,
      Role: roleLabel,
      Status: statusLabel,
      Service: serviceName,
      'Time Arrived (WAT)': timeArrived,
      'Check-In Method': methodLabel,
    };
  }

  function handleDownloadExcel(cohortTitle: string, cohortRecords: any[]) {
    if (!cohortRecords || cohortRecords.length === 0) {
      setToast({
        type: 'error',
        title: 'No Records',
        message: `No attendees found for ${cohortTitle}.`,
      });
      return;
    }

    const rows = cohortRecords.map((r, idx) => formatAttendanceExportRow(r, idx));
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, cohortTitle.slice(0, 31));

    const cleanLabel = exportLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanCohort = cohortTitle.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `RCCG_${cleanLabel}_${cleanCohort}.xlsx`;
    XLSX.writeFile(workbook, filename);

    setToast({
      type: 'success',
      title: 'Excel Downloaded',
      message: `Exported ${rows.length} unique ${cohortTitle} records to Excel.`,
    });
  }

  function handleDownloadWord(cohortTitle: string, cohortRecords: any[]) {
    if (!cohortRecords || cohortRecords.length === 0) {
      setToast({
        type: 'error',
        title: 'No Records',
        message: `No attendees found for ${cohortTitle}.`,
      });
      return;
    }

    const rows = cohortRecords.map((r, idx) => formatAttendanceExportRow(r, idx));
    const esc = (s: any) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const tableRowsHtml = rows
      .map(
        (row) => `
        <tr>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center;">${row['S/N']}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;font-weight:bold;">${esc(row['Full Name'])}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;">${esc(row['Fellowship'])}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;">${esc(row['Role'])}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;">${esc(row['Status'])}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;">${esc(row['Time Arrived (WAT)'])}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;">${esc(row['Check-In Method'])}</td>
        </tr>`
      )
      .join('');

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8"><title>${esc(cohortTitle)} Attendance</title></head>
      <body style="font-family:Calibri,Arial,sans-serif;color:#0f172a;">
        <h2 style="margin-bottom:4px;">RCCG Jesus Covenant Zone — ${esc(cohortTitle)}</h2>
        <p style="margin-top:0;color:#475569;font-size:12px;">Report: ${esc(exportLabel.replace(/_/g, ' '))} &bull; Total Present: <strong>${rows.length}</strong></p>
        <table style="border-collapse:collapse;width:100%;font-size:12px;">
          <thead>
            <tr style="background-color:#f1f5f9;">
              <th style="border:1px solid #cbd5e1;padding:6px 8px;">S/N</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left;">Full Name</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left;">Fellowship</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left;">Role</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left;">Status</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left;">Time Arrived (WAT)</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left;">Method</th>
            </tr>
          </thead>
          <tbody>${tableRowsHtml}</tbody>
        </table>
      </body>
      </html>
    `;

    const cleanLabel = exportLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanCohort = cohortTitle.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `RCCG_${cleanLabel}_${cleanCohort}.doc`;

    const blob = new Blob(['\uFEFF', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setToast({
      type: 'success',
      title: 'Word Document Downloaded',
      message: `Exported ${rows.length} unique ${cohortTitle} records to Word.`,
    });
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col relative overflow-hidden">
      <AmbientBackground />

      {/* Floating Toast Notification */}
      {toast && (
        <Toast
          type={toast.type}
          title={toast.title}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* 5 Duplicate-Free Attendance Downloads Modal (Excel & Word) */}
      {showExportModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900">Download Attendance Reports</h3>
                  <p className="text-xs text-slate-500 font-medium truncate">
                    {exportLabel.replace(/_/g, ' ')} &bull; Duplicate-free Excel &amp; Word
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                aria-label="Close export modal"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {exportCohorts.map((cohort) => (
                <div
                  key={cohort.key}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{cohort.title}</span>
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${cohort.badgeColor}`}>
                        {cohort.records.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{cohort.desc}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownloadExcel(cohort.title, cohort.records)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all duration-100 active:scale-[0.97] flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                      <span>Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadWord(cohort.title, cohort.records)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all duration-100 active:scale-[0.97] flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span>Word</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Top Header - DOOR & NAVBAR COUNT REMOVED, HISTORY ICON ADDED */}
      <header className="border-b border-slate-200/80 bg-white/95 backdrop-blur-md sticky top-0 z-40 px-4 py-3 shadow-xs">
        <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-9 h-9 shrink-0">
              <Image src="/rccg-logo.png" alt="RCCG Logo" fill className="object-contain" priority />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5 leading-tight">
                <Shield className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate">RCCG Usher Desk</span>
              </h1>
              <p className="text-xs text-slate-500 font-medium mt-0.5 truncate">
                Congregation Check-In &amp; Attendance Roster
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* PAST RECORDS HISTORY BUTTON ON NAVBAR */}
            <button
              type="button"
              onClick={() => {
                setShowHistoryModal(true);
                if (!hasSearchedHistory) {
                  handleSearchHistory();
                }
              }}
              className="min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold px-3 py-2 rounded-xl shadow-xs transition-all duration-100 active:scale-[0.97] flex items-center gap-1.5 cursor-pointer"
              title="View & Download Past Attendance History"
            >
              <History className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Past Records</span>
            </button>

            {/* ADD PERSON BUTTON */}
            <button
              type="button"
              onClick={() => setShowAddPersonModal(true)}
              className="min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-2 rounded-xl shadow-xs transition-all duration-100 active:scale-[0.97] flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Add Person</span>
            </button>

            {/* DOWNLOAD ATTENDANCE BUTTON */}
            <button
              type="button"
              onClick={() => {
                // If multiple services are scheduled/held today (e.g. Sunday has Workers, 1st Service, Sunday School, 2nd Service)
                if (todayServicesSummary.length > 1) {
                  setShowSelectServiceModal(true);
                } else if (todayServicesSummary.length === 1) {
                  const svc = todayServicesSummary[0];
                  setSelectedExportService({
                    records: svc.records,
                    label: svc.name.replace(/\s+/g, '_'),
                  });
                  setExportSource('SERVICE');
                  setShowExportModal(true);
                } else {
                  setExportSource('CURRENT');
                  setShowExportModal(true);
                }
              }}
              className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-2 rounded-xl shadow-xs transition-all duration-100 active:scale-[0.97] flex items-center gap-1.5 cursor-pointer"
              title="Download Attendance of today's services"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Download Attendance</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 max-w-2xl w-full mx-auto p-4 space-y-4">
        {/* Service in Session / Just Finished Alert Banner */}
        {isLiveNow && activeService && (
          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-3.5 flex items-start sm:items-center gap-2.5 text-xs">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0 mt-1 sm:mt-0" />
            <div className="min-w-0">
              <span className="font-bold text-emerald-950 block">
                {activeService.name} is Currently Active ({formatTimeRange12(activeService.startTime, activeService.endTime)})
              </span>
              <span className="text-xs text-emerald-800 block mt-0.5">
                Check-ins are streaming live ({nigerianTimeFormatted}).
              </span>
            </div>
          </div>
        )}

        {!isLiveNow && justFinishedService && (
          <div className="bg-blue-500/10 border border-blue-500/20 rounded-2xl p-3.5 flex items-start sm:items-center gap-2.5 text-xs">
            <Clock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5 sm:mt-0" />
            <div className="min-w-0">
              <span className="font-bold text-blue-950 block">
                {justFinishedService.name} Concluded ({formatTimeRange12(justFinishedService.startTime, justFinishedService.endTime)})
              </span>
              <span className="text-xs text-blue-800 block mt-0.5">
                Click &ldquo;Download Attendance&rdquo; to export the finalized report for this service.
              </span>
            </div>
          </div>
        )}

        {!isLiveNow && !justFinishedService && (
          <div className="bg-slate-100/90 border border-slate-200 rounded-2xl p-3.5 flex items-start sm:items-center gap-2.5 text-xs">
            <Clock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
            <div className="min-w-0">
              <span className="font-bold text-slate-800 block">
                Off-Hours &bull; No Church Service Currently in Session
              </span>
              <span className="text-xs text-slate-500 block mt-0.5">
                {nextUpcomingService
                  ? `Next Scheduled Service: ${nextUpcomingService.name}`
                  : 'Roster and records are available for administrative review.'}
              </span>
            </div>
          </div>
        )}

        {/* Service Status & Tabs: ZERO DROPDOWN, COMPLETELY AUTOMATIC */}
        <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-xs space-y-3 relative z-30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            {isLiveNow && activeService ? (
              <div className="flex items-center flex-wrap gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wide">Recording Service:</span>
                <span className="text-sm font-extrabold text-slate-900">{activeService.name}</span>
                <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg">
                  {formatTimeRange12(activeService.startTime, activeService.endTime)}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="text-xs font-bold text-slate-700">Off-Hours &bull; Attendance Marking Locked</span>
              </div>
            )}

            <div className="sm:text-right shrink-0">
              <span className="text-xs text-slate-500 font-medium">
                {currentDay || 'Live Schedule'}
              </span>
            </div>
          </div>

          {/* Toggle between Live Roll Call (A-Z) & Attendance for Today */}
          <div className="flex rounded-2xl bg-slate-100 p-1 border border-slate-200 text-xs gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('ROSTER')}
              className={`flex-1 min-h-[44px] px-2.5 py-2 font-bold rounded-xl transition-all duration-100 active:scale-[0.97] flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'ROSTER'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span className="truncate">Live Roster</span>
              {isLiveNow && (
                <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('TODAY_LIST');
                loadTodayServicesSummary();
              }}
              className={`flex-1 min-h-[44px] px-2.5 py-2 font-bold rounded-xl transition-all duration-100 active:scale-[0.97] flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'TODAY_LIST'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span className="truncate">Today&apos;s Attendance</span>
              {todayServicesSummary.length > 0 && (
                <span className="bg-blue-100 text-blue-800 text-xs px-1.5 py-0.5 rounded-full font-bold shrink-0">
                  {todayServicesSummary.filter((s) => s.totalCount > 0).length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* TAB 1: ALPHABETICAL DIRECTORY (A-Z) WITH LIVE SEARCH */}
        {activeTab === 'ROSTER' && (
          <div className="space-y-3 relative z-10">
            {!isLiveNow ? (
              <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-3xl p-6 sm:p-8 text-center space-y-3 shadow-xs">
                <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto border border-amber-200">
                  <Clock className="w-7 h-7" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="text-base font-bold text-slate-900">Attendance Marking is Locked</h3>
                  <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                    No church service is currently live. Ushers can only record attendance when a church service is in session.
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Tap <strong className="text-blue-700">Today&apos;s Attendance</strong> above to review today&apos;s completed roll calls, or tap <strong className="text-slate-700">Past Records</strong> in the top bar to inspect previous dates.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* Live Search Filter Bar */}
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Search by name or phone/PIN..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full min-h-[44px] bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl pl-11 pr-12 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 shadow-xs"
                  />
                  <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Congregation Filter Pills: All | Youth | Men | Women | Workers */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {(
                    [
                      { key: 'ALL', label: 'All', count: rosterCounts.ALL },
                      { key: 'YOUTH', label: 'Youth', count: rosterCounts.YOUTH },
                      { key: 'MENS', label: 'Men', count: rosterCounts.MENS },
                      { key: 'WOMENS', label: 'Women', count: rosterCounts.WOMENS },
                      { key: 'WORKERS', label: 'Workers', count: rosterCounts.WORKERS },
                    ] as const
                  ).map((pill) => {
                    const active = cohortFilter === pill.key;
                    return (
                      <button
                        key={pill.key}
                        type="button"
                        onClick={() => setCohortFilter(pill.key)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-bold border transition-all duration-100 active:scale-[0.97] flex items-center gap-1.5 shrink-0 cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                        }`}
                      >
                        <span>{pill.label}</span>
                        <span
                          className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                            active ? 'bg-blue-500 text-white' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {pill.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Sub-header counter */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs px-1 text-slate-500">
                  <span>
                    Showing <strong className="text-slate-800">{filteredRoster.length}</strong> members (Alphabetical)
                  </span>
                  <span>
                    Marked in {activeService?.name || 'Service'}: <strong className="text-emerald-700">{todayRecords.length}</strong>
                  </span>
                </div>

                {/* Empty Search State */}
                {filteredRoster.length === 0 && (
                  <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-3xl p-8 text-center space-y-3">
                    <Users className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-xs sm:text-sm text-slate-600">
                      No member found{searchQuery ? ` matching "${searchQuery}"` : ' in this group'}.
                    </p>
                  </div>
                )}

                {/* Roster Cards List */}
                <div className="space-y-2.5">
                  {filteredRoster.map((person) => {
                    const isCheckingIn = checkingInId === person.id;
                    const isCheckedIn = person.isCheckedIn;
                    const fellowshipBadge = getFellowshipBadge(person.fellowship);

                    return (
                      <div
                        key={person.id}
                        className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs hover:border-slate-300 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className="text-sm font-bold text-slate-900 truncate max-w-full mr-0.5">
                              {person.firstName} {person.lastName}
                            </span>

                            {/* Fellowship Badge */}
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-full font-bold border shrink-0 ${fellowshipBadge.color}`}
                            >
                              {fellowshipBadge.label}
                            </span>

                            {/* Worker Badge */}
                            {person.isWorker && (
                              <span className="text-[11px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-bold shrink-0">
                                Worker
                              </span>
                            )}

                            {/* PICZ Badge */}
                            {person.isPicz && (
                              <span className="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-bold shrink-0">
                                PICZ
                              </span>
                            )}

                            {/* First-Timer Indicator */}
                            {person.status === 'FIRST_TIMER' && (
                              <span className="text-[11px] bg-teal-50 text-teal-700 border border-teal-200 px-2 py-0.5 rounded-full font-bold flex items-center gap-1 shrink-0">
                                <Sparkles className="w-3 h-3" />
                                <span>1st Timer</span>
                              </span>
                            )}
                          </div>

                          {/* Phone or No-Phone indicator */}
                          <div className="text-xs text-slate-500 flex items-center flex-wrap gap-x-2 gap-y-1">
                            {person.phone && person.phone !== 'NO-PHONE' ? (
                              <>
                                <span className="truncate">{person.phone}</span>
                                <span>&bull;</span>
                                <span className="font-mono text-blue-700 font-semibold">
                                  PIN: {person.phoneLast4}
                                </span>
                              </>
                            ) : (
                              <span className="text-slate-400 italic flex items-center gap-1">
                                <PhoneOff className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                                <span>No phone registered</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Actions: Edit Phone & Check-In */}
                        <div className="flex items-center justify-between sm:justify-end gap-2 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPerson(person);
                              setNewPhoneNumber(person.phone === 'NO-PHONE' ? '' : person.phone);
                            }}
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all duration-100 active:scale-[0.97] cursor-pointer"
                            title="Update Phone Number"
                            aria-label="Update Phone Number"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          {isCheckedIn ? (
                            <div className="min-h-[44px] px-3.5 py-2 text-xs font-bold rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center gap-1.5 shadow-2xs flex-1 sm:flex-initial">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>Present ({person.checkInTime || 'Checked In'})</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isCheckingIn || !isLiveNow || !activeService}
                              onClick={() => handleUsherCheckIn(person)}
                              title={!isLiveNow || !activeService ? 'Attendance marking is locked during off-hours' : 'Mark Present'}
                              className="min-h-[44px] px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-all duration-100 active:scale-[0.97] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex-1 sm:flex-initial"
                            >
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>
                                {!isLiveNow || !activeService
                                  ? 'Locked (Off-Hours)'
                                  : isCheckingIn
                                  ? 'Marking...'
                                  : 'Mark Present'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: ATTENDANCE FOR TODAY (COMPLETED & ACTIVE SERVICES FOR THE DAY) */}
        {activeTab === 'TODAY_LIST' && (
          <div className="space-y-4 relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <span className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <ClipboardList className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Attendance Records for Today ({currentDay || 'Today'})</span>
              </span>
              <span className="text-xs text-slate-500 font-medium">
                Resets at midnight &bull; Auto-saved to History
              </span>
            </div>

            {todayServicesSummary.length === 0 ? (
              <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-3xl p-8 text-center space-y-2">
                <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs sm:text-sm font-semibold text-slate-700">
                  No attendance recorded for today yet.
                </p>
                <p className="text-xs text-slate-500">
                  As each service begins and concludes, its attendance records and class breakdowns will display here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {todayServicesSummary.map((svc) => {
                  const isExpanded = expandedServiceId === svc.id;
                  const hasRecords = svc.totalCount > 0;

                  return (
                    <div
                      key={svc.id}
                      className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-xs space-y-3 transition-all"
                    >
                      {/* Top Header of Service Card */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-900 truncate">{svc.name}</span>
                            <span
                              className={`text-xs font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                                svc.status === 'LIVE'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 animate-pulse'
                                  : svc.status === 'CONCLUDED'
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : 'bg-slate-50 text-slate-600 border-slate-200'
                              }`}
                            >
                              {svc.status === 'LIVE'
                                ? 'Live Service'
                                : svc.status === 'CONCLUDED'
                                ? 'Concluded'
                                : 'Upcoming'}
                            </span>
                          </div>
                          <span className="text-xs font-mono text-slate-500 block">
                            {formatTimeRange12(svc.startTime, svc.endTime)}
                          </span>
                        </div>

                        {/* Attendance Count & Action Buttons */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <div className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-slate-800 flex items-center">
                            <span className="text-blue-700 font-extrabold text-sm mr-1">{svc.totalCount}</span>
                            <span>{svc.totalCount === 1 ? 'attendee' : 'attendees'}</span>
                          </div>

                          {/* Download Excel Sheet for this specific service */}
                          {hasRecords && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedExportService({
                                  records: svc.records,
                                  label: svc.name.replace(/\s+/g, '_'),
                                });
                                setExportSource('SERVICE');
                                setShowExportModal(true);
                              }}
                              className="min-h-[44px] px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all duration-100 active:scale-[0.97] flex items-center gap-1.5 cursor-pointer"
                              title={`Download ${svc.name} attendance`}
                            >
                              <Download className="w-4 h-4 shrink-0" />
                              <span>Download Sheet</span>
                            </button>
                          )}

                          {/* Toggle Roll Call Expansion */}
                          {hasRecords && (
                            <button
                              type="button"
                              onClick={() => setExpandedServiceId(isExpanded ? null : svc.id)}
                              className="min-h-[44px] px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl border border-slate-200 transition-all duration-100 active:scale-[0.97] flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>{isExpanded ? 'Hide Roll Call' : 'View Roll Call'}</span>
                              <ChevronDown
                                className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                              />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Congregation Breakdown Pills */}
                      {hasRecords ? (
                        <div className="flex flex-wrap gap-2 text-xs">
                          {svc.youthCount > 0 && (
                            <span className="bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-lg font-medium">
                              Youth: <strong>{svc.youthCount}</strong>
                            </span>
                          )}
                          {svc.mensCount > 0 && (
                            <span className="bg-indigo-50 text-indigo-800 border border-indigo-200 px-2.5 py-1 rounded-lg font-medium">
                              Men: <strong>{svc.mensCount}</strong>
                            </span>
                          )}
                          {svc.womensCount > 0 && (
                            <span className="bg-rose-50 text-rose-800 border border-rose-200 px-2.5 py-1 rounded-lg font-medium">
                              Women: <strong>{svc.womensCount}</strong>
                            </span>
                          )}
                          {svc.workersCount > 0 && (
                            <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-lg font-medium">
                              Workers: <strong>{svc.workersCount}</strong>
                            </span>
                          )}
                          {svc.firstTimersCount > 0 && (
                            <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg font-medium flex items-center gap-1">
                              <Sparkles className="w-3 h-3" />
                              <span>1st Timers: <strong>{svc.firstTimersCount}</strong></span>
                            </span>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 italic">
                          No attendance marked yet for this program.
                        </p>
                      )}

                      {/* Expanded Roll Call List */}
                      {isExpanded && hasRecords && (
                        <div className="pt-2 border-t border-slate-100 space-y-2 max-h-72 overflow-y-auto">
                          <div className="text-xs font-bold text-slate-600 px-1">
                            Roll Call for {svc.name} ({svc.records.length} attendees)
                          </div>
                          {svc.records.map((r: any) => {
                            const timeFormatted = new Date(r.createdAt).toLocaleTimeString('en-US', {
                              timeZone: 'Africa/Lagos',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: true,
                            });

                            return (
                              <div
                                key={r.id}
                                className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shadow-2xs"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <span className="font-bold text-slate-900 block truncate">
                                    {r.person?.firstName} {r.person?.lastName}
                                  </span>
                                  <span className="text-xs text-slate-500 font-mono block break-words">
                                    {svc.name} &bull; Arrived: <strong className="text-slate-800">{timeFormatted} WAT</strong> &bull;{' '}
                                    {getCategoryDisplay(r.person)}
                                  </span>
                                </div>

                                <span
                                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full border self-start sm:self-center shrink-0 ${
                                    r.method === 'QR_SELF'
                                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  }`}
                                >
                                  {r.method === 'QR_SELF' ? 'Self Check-In' : 'Usher Marked'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Helpful Note at Bottom of Today's Attendance */}
                <div className="bg-slate-100/70 border border-slate-200/80 rounded-2xl p-3.5 text-center">
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Today&apos;s attendance clears at midnight and is preserved in{' '}
                    <strong className="text-slate-700">Past Records History</strong>. Tap{' '}
                    <strong className="text-blue-700">Past Records</strong> in the top bar anytime to query past dates.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MODAL: SELECT TODAY'S SERVICE TO DOWNLOAD */}
        {showSelectServiceModal && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[100] flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 max-w-lg w-full space-y-4 shadow-2xl animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                    <Download className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">Download Attendance for Today</h3>
                    <p className="text-xs text-slate-500 truncate">
                      {currentDay || 'Today'} &bull; Choose a service report
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSelectServiceModal(false)}
                  aria-label="Close modal"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Service options list */}
              <div className="space-y-2.5">
                {todayServicesSummary.map((svc) => {
                  return (
                    <div
                      key={svc.id}
                      className="p-3.5 bg-slate-50 hover:bg-emerald-50/40 border border-slate-200 hover:border-emerald-300 rounded-2xl transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-slate-900 truncate">{svc.name}</h4>
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                              svc.status === 'LIVE'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : svc.status === 'CONCLUDED'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {svc.status === 'LIVE'
                              ? 'Live'
                              : svc.status === 'CONCLUDED'
                              ? 'Concluded'
                              : 'Upcoming'}
                          </span>
                        </div>
                        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500 font-mono">
                          <span>{formatTimeRange12(svc.startTime, svc.endTime)}</span>
                          <span>&bull;</span>
                          <span className="font-bold text-slate-700 font-sans">
                            {svc.totalCount} {svc.totalCount === 1 ? 'attendee' : 'attendees'}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const res = exportSingleProgramExcel({
                            programName: svc.name,
                            records: svc.records,
                          });
                          if (res.success) {
                            setShowSelectServiceModal(false);
                            setToast({
                              type: 'success',
                              title: 'Excel Downloaded',
                              message: `Exported ${res.count} ${svc.name} records with exact arrival times.`,
                            });
                          } else {
                            setToast({
                              type: 'error',
                              title: 'No Records',
                              message: res.error || `No attendees recorded for ${svc.name} yet.`,
                            });
                          }
                        }}
                        className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all duration-100 active:scale-[0.97] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download .xlsx</span>
                      </button>
                    </div>
                  );
                })}

                {/* Option for Full Day Combined Congregation Excel Workbook */}
                <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-1">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <h4 className="text-sm font-bold text-blue-950">Full Congregation Excel (All Today&apos;s Programs)</h4>
                    <p className="text-xs text-blue-700">
                      Multi-sheet .xlsx with Summary + every program today ({allTodayRecords.length} total check-ins, exact WAT time)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const res = exportFullCongregationWorkbook({
                        programs: todayServicesSummary,
                        allRecords: allTodayRecords,
                        label: `${currentDay || 'Today'}_Full_Congregation`,
                      });
                      if (res.success) {
                        setShowSelectServiceModal(false);
                        setToast({
                          type: 'success',
                          title: 'Full Congregation Excel Downloaded',
                          message: `Exported ${res.count} records across ${todayServicesSummary.length} program(s) to ${res.filename}.`,
                        });
                      } else {
                        setToast({
                          type: 'error',
                          title: 'No Records',
                          message: res.error || 'No attendance records found today yet.',
                        });
                      }
                    }}
                    className="min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all duration-100 active:scale-[0.97] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Download Full Excel</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MODAL: PAST ATTENDANCE HISTORY (TRIGGERED FROM NAVBAR ICON) */}
        {showHistoryModal && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 max-w-xl w-full space-y-4 shadow-2xl animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="p-2 rounded-xl bg-blue-50 text-blue-600 shrink-0">
                    <History className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">Past Services Attendance History</h3>
                    <p className="text-xs text-slate-500 truncate">Query and download attendance for past dates</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHistoryModal(false)}
                  aria-label="Close modal"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Filter controls */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="text-slate-700 font-bold block mb-1">Service Date</label>
                    <input
                      type="date"
                      value={historyDate}
                      onChange={(e) => setHistoryDate(e.target.value)}
                      className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="relative z-50">
                    <CustomDropdown
                      label="Service Program"
                      value={historyServiceId}
                      onChange={(val) => setHistoryServiceId(val)}
                      options={historyServiceOptions}
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button
                    type="button"
                    disabled={loadingHistory}
                    onClick={() => handleSearchHistory()}
                    className="flex-1 min-h-[44px] py-2.5 px-4 text-xs text-white bg-blue-600 hover:bg-blue-700 rounded-xl font-bold shadow-xs transition-all duration-100 active:scale-[0.97] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Search className="w-4 h-4" />
                    <span>{loadingHistory ? 'Searching...' : 'Search Past Records'}</span>
                  </button>

                  {historyRecords.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setExportSource('HISTORY');
                        setShowExportModal(true);
                      }}
                      className="min-h-[44px] py-2.5 px-4 text-xs text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl font-bold shadow-xs transition-all duration-100 active:scale-[0.97] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Sheet</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Past Records Summary */}
              {historyRecords.length > 0 && (
                <div className="flex items-center justify-between text-xs px-1 text-slate-600 font-medium">
                  <span>
                    Found <strong className="text-blue-700">{historyRecords.length}</strong> attendees on{' '}
                    <strong className="text-slate-900">{historyDate}</strong>
                  </span>
                </div>
              )}

              {/* Empty History Results */}
              {hasSearchedHistory && historyRecords.length === 0 && !loadingHistory && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center space-y-2">
                  <Calendar className="w-7 h-7 text-slate-300 mx-auto" />
                  <p className="text-xs sm:text-sm font-semibold text-slate-700">
                    No attendance records found for {historyDate}.
                  </p>
                  <p className="text-xs text-slate-500">
                    Try choosing another date or selecting &ldquo;All Services on this Date&rdquo;.
                  </p>
                </div>
              )}

              {/* History Records List */}
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {historyRecords.map((r: any) => {
                  const timeFormatted = new Date(r.createdAt).toLocaleTimeString('en-US', {
                    timeZone: 'Africa/Lagos',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  });

                  return (
                    <div
                      key={r.id}
                      className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shadow-2xs"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <span className="font-bold text-slate-900 block truncate">
                          {r.person?.firstName} {r.person?.lastName}
                        </span>
                        <span className="text-xs text-slate-500 font-mono block break-words">
                          {r.serviceSchedule?.name} &bull; Arrived: <strong className="text-slate-800">{timeFormatted} WAT</strong> &bull;{' '}
                          {getCategoryDisplay(r.person)}
                        </span>
                      </div>

                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full border self-start sm:self-center shrink-0 ${
                          r.method === 'QR_SELF'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {r.method === 'QR_SELF' ? 'Self QR' : 'Usher Marked'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* MODAL 1: EDIT PHONE NUMBER */}
        {editingPerson && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-xl animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-blue-600" />
                  <span>Update Phone Number</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingPerson(null)}
                  aria-label="Close modal"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-slate-500">
                Updating phone for <strong className="text-slate-900">{editingPerson.firstName} {editingPerson.lastName}</strong>.
              </p>

              <form onSubmit={handleSavePhone} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    New Phone Number
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    required
                    value={newPhoneNumber}
                    onChange={(e) => setNewPhoneNumber(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    placeholder="e.g. 08023456789"
                    className="w-full min-h-[44px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                  <p className="text-xs text-slate-500 mt-1.5">
                    Their new check-in last 4 digits will become:{' '}
                    <strong className="text-blue-600">
                      {newPhoneNumber.trim().length >= 4 ? newPhoneNumber.trim().slice(-4) : '••••'}
                    </strong>
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPerson(null)}
                    className="flex-1 min-h-[44px] py-2 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold transition-all duration-100 active:scale-[0.97] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingPhone}
                    className="flex-1 min-h-[44px] py-2 text-xs text-white bg-blue-600 hover:bg-blue-700 rounded-xl font-bold shadow-xs transition-all duration-100 active:scale-[0.97] cursor-pointer"
                  >
                    {submittingPhone ? 'Saving...' : 'Save & Update'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 2: ADD NEW PERSON (MEMBER OR FIRST-TIMER) */}
        {showAddPersonModal && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[100] flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-xl animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-blue-600" />
                  <span>Add Person to Roster</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddPersonModal(false)}
                  aria-label="Close modal"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAddNewPerson} className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-700 font-bold block mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    value={newFirstName}
                    onChange={(e) => setNewFirstName(e.target.value)}
                    placeholder="e.g. Oluwaseun"
                    className="w-full min-h-[44px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="text-slate-700 font-bold block mb-1">Last Name</label>
                  <input
                    type="text"
                    value={newLastName}
                    onChange={(e) => setNewLastName(e.target.value)}
                    placeholder="e.g. Adeleke"
                    className="w-full min-h-[44px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-700 font-bold">Phone Number</label>
                    <span className="text-xs text-slate-400 font-normal">Optional (11 digits if entered)</span>
                  </div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    placeholder="e.g. 08023456789 (or leave blank)"
                    className="w-full min-h-[44px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                </div>

                {/* Fellowship Selector */}
                <div>
                  <label className="text-slate-700 font-bold block mb-1.5">Fellowship</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { value: Fellowship.YOUTH, label: 'Youth' },
                        { value: Fellowship.MENS, label: "Men's Fellowship" },
                        { value: Fellowship.WOMENS, label: "Women's Fellowship" },
                      ] as const
                    ).map((opt) => {
                      const active = newFellowship === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setNewFellowship(opt.value)}
                          className={`min-h-[44px] px-2 py-1.5 rounded-xl text-[11px] font-bold border transition-all duration-100 active:scale-[0.97] cursor-pointer text-center leading-tight ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Worker Toggle (Members only - First-Timers cannot be Church Workers) */}
                {newStatus !== PersonStatus.FIRST_TIMER && (
                  <div className="flex items-center gap-2 min-h-[44px] pt-0.5">
                    <input
                      type="checkbox"
                      id="isWorkerToggle"
                      checked={newIsWorker}
                      onChange={(e) => setNewIsWorker(e.target.checked)}
                      className="w-5 h-5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer shrink-0"
                    />
                    <label htmlFor="isWorkerToggle" className="text-slate-700 font-semibold cursor-pointer">
                      Church Worker
                    </label>
                  </div>
                )}

                {/* Member vs First-Timer */}
                <div>
                  <CustomDropdown
                    label="Status"
                    value={newStatus}
                    onChange={(val) => {
                      const nextStatus = val as PersonStatus;
                      setNewStatus(nextStatus);
                      if (nextStatus === PersonStatus.FIRST_TIMER) {
                        setNewIsWorker(false);
                      }
                    }}
                    options={statusOptions}
                  />
                </div>

                {isLiveNow && activeService ? (
                  <div className="pt-1 flex items-center gap-2 min-h-[44px]">
                    <input
                      type="checkbox"
                      id="markNow"
                      checked={markAttendanceImmediately}
                      onChange={(e) => setMarkAttendanceImmediately(e.target.checked)}
                      className="w-5 h-5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer shrink-0"
                    />
                    <label htmlFor="markNow" className="text-slate-700 font-semibold cursor-pointer">
                      Mark present for {activeService.name} now
                    </label>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic pt-1">
                    Off-hours: Member will be added to database (attendance marking is locked until service is live).
                  </p>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddPersonModal(false)}
                    className="flex-1 min-h-[44px] py-2 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold transition-all duration-100 active:scale-[0.97] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingNewPerson}
                    className="flex-1 min-h-[44px] py-2 text-xs text-white bg-blue-600 hover:bg-blue-700 rounded-xl font-bold shadow-xs transition-all duration-100 active:scale-[0.97] cursor-pointer"
                  >
                    {submittingNewPerson ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Strategic Bible Verse Footer */}
        <footer className="pt-4 pb-6 text-center">
          <p className="text-xs text-slate-500 italic">
            &ldquo;I would rather be a doorkeeper in the house of my God...&rdquo; (Psalm 84:10)
          </p>
        </footer>
      </main>
    </div>
  );
}
