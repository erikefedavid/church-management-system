'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Users,
  UserPlus,
  Sparkles,
  Smartphone,
  RefreshCw,
  Download,
  Phone,
  MessageCircle,
  Clock,
  Lock,
  Calendar,
  TrendingUp,
  FileSpreadsheet,
  ChevronDown,
  HeartHandshake,
  Cake,
  Upload,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Settings,
  UserCheck,
  X,
} from 'lucide-react';
import {
  getAdminScorecardAction,
  getChurchLocationAction,
  updateChurchLocationAction,
  AdminScorecardResponse,
  AdminTimeRange,
  AdminFellowshipFilter,
} from '../actions/admin';
import { loginAction, checkSessionAction } from '../actions/auth';
import Toast from '../components/Toast';
import CustomDropdown from '../components/CustomDropdown';
import ManageServicesModal from '../components/ManageServicesModal';
import ImportMembersModal from '../components/ImportMembersModal';
import AmbientBackground from '../components/AmbientBackground';
import { formatTimeRange12 } from '@/lib/service-resolver';
import { exportFullCongregationWorkbook } from '@/lib/export-excel';

export default function AdminScorecardDashboard() {
  const [authChecking, setAuthChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AdminScorecardResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Timeframe & Congregation filter state
  const [timeRange, setTimeRange] = useState<AdminTimeRange>('TODAY');
  const [fellowshipFilter, setFellowshipFilter] = useState<AdminFellowshipFilter>('ALL');

  // Simple Security PIN Gate for Leadership
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  // Navbar settings dropdown
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);

  // Active view tab
  const [activeTab, setActiveTab] = useState<
    'SERVICES' | 'FIRST_TIMERS' | 'ROLL_CALL' | 'FOLLOW_UP' | 'BIRTHDAYS' | 'TREND'
  >('SERVICES');

  // Export Modal state
  const [showExportModal, setShowExportModal] = useState(false);
  const [selectedExportService, setSelectedExportService] = useState<{ records: any[]; label: string; dateISO?: string } | null>(null);

  // Specific date query state (e.g. YYYY-MM-DD)
  const [selectedDate, setSelectedDate] = useState('');

  // Roll call expansion state per service card
  const [expandedServiceId, setExpandedServiceId] = useState<string | null>(null);

  // Manage Services Modal state
  const [showServicesModal, setShowServicesModal] = useState(false);

  // Import Members Modal state
  const [showImportModal, setShowImportModal] = useState(false);

  // Sanctuary GPS Calibration Modal state
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [locLat, setLocLat] = useState('');
  const [locLng, setLocLng] = useState('');
  const [locRadius, setLocRadius] = useState('150');
  const [locSaving, setLocSaving] = useState(false);
  const [locDetecting, setLocDetecting] = useState(false);
  const [locStatusMsg, setLocStatusMsg] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  async function openLocationModal() {
    setLocStatusMsg(null);
    setShowLocationModal(true);
    const res = await getChurchLocationAction();
    if (res.success && res.latitude !== undefined && res.longitude !== undefined) {
      setLocLat(String(res.latitude));
      setLocLng(String(res.longitude));
      setLocRadius(String(res.geofenceRadius ?? 150));
    }
  }

  function handleDetectCurrentGps() {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      const msg = 'Geolocation is not available on this device.';
      setLocStatusMsg({ type: 'error', text: msg });
      setToast({ type: 'error', message: msg });
      return;
    }

    setLocDetecting(true);
    setLocStatusMsg(null);
    let settled = false;

    const onSuccess = (pos: GeolocationPosition) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(hardTimer);
      const acc = Math.round(pos.coords.accuracy);
      setLocLat(pos.coords.latitude.toFixed(6));
      setLocLng(pos.coords.longitude.toFixed(6));
      setLocDetecting(false);
      if (acc > 100) {
        const msg = `Low GPS accuracy (±${acc}m — likely cell tower/Wi-Fi). Other phones may show outside sanctuary. Stand near a window or paste Google Maps coordinates for best accuracy.`;
        setLocStatusMsg({ type: 'error', text: msg });
        setToast({ type: 'error', message: msg });
      } else {
        const msg = `Detected sharp GPS (±${acc}m accuracy). Click Save Location to apply.`;
        setLocStatusMsg({ type: 'info', text: msg });
        setToast({ type: 'info', message: msg });
      }
    };

    const onFail = (msg: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(hardTimer);
      setLocDetecting(false);
      setLocStatusMsg({ type: 'error', text: msg });
      setToast({ type: 'error', message: msg });
    };

    const hardTimer = window.setTimeout(() => {
      onFail('Location request timed out. Enable Location in your browser/device or paste coordinates from Google Maps.');
    }, 12500);

    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          onFail('Location permission was denied. Allow location access in your browser settings and try again.');
          return;
        }
        if (err.code === err.TIMEOUT) {
          navigator.geolocation.getCurrentPosition(
            onSuccess,
            (fallbackErr) => {
              if (fallbackErr.code === fallbackErr.PERMISSION_DENIED) {
                onFail('Location permission was denied. Allow location access in your browser settings.');
              } else {
                onFail('Could not read GPS/network location. Enable Location or paste Google Maps coordinates.');
              }
            },
            { enableHighAccuracy: false, timeout: 5000, maximumAge: 30000 }
          );
          return;
        }
        onFail('Could not read GPS. Check browser/device location permission.');
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 15000 }
    );
  }

  async function handleSaveChurchLocation(e: React.FormEvent) {
    e.preventDefault();
    const lat = parseFloat(locLat);
    const lng = parseFloat(locLng);
    const rad = parseInt(locRadius, 10) || 150;
    setLocSaving(true);
    const res = await updateChurchLocationAction({ latitude: lat, longitude: lng, geofenceRadius: rad });
    setLocSaving(false);
    if (res.success) {
      setShowLocationModal(false);
      setToast({
        type: 'success',
        title: 'Sanctuary GPS Updated',
        message: `Geofence set to (${lat.toFixed(5)}, ${lng.toFixed(5)}) with ${rad}m radius.`,
      });
    } else {
      setToast({ type: 'error', message: res.error || 'Failed to update location.' });
    }
  }

  function resolveFellowship(person: any): 'YOUTH' | 'MENS' | 'WOMENS' {
    if (person?.fellowship === 'MENS' || person?.fellowship === 'WOMENS' || person?.fellowship === 'YOUTH') {
      return person.fellowship;
    }
    if (person?.category === 'ADULT' || person?.subCategory === 'ADULT' || person?.subCategory === 'ADULT_WORKER') {
      return 'MENS';
    }
    return 'YOUTH';
  }

  function resolveIsWorker(person: any): boolean {
    return Boolean(
      person?.isWorker ||
        person?.category === 'WORKER' ||
        person?.subCategory === 'WORKER' ||
        person?.subCategory === 'YOUTH_WORKER' ||
        person?.subCategory === 'ADULT_WORKER'
    );
  }

  function matchesFellowshipFilter(
    item: { fellowship?: string; isWorker?: boolean; category?: string; subCategory?: string } | null | undefined,
    filter: AdminFellowshipFilter
  ): boolean {
    if (filter === 'ALL') return true;
    if (!item) return false;
    if (filter === 'WORKERS') return resolveIsWorker(item);
    return resolveFellowship(item) === filter;
  }

  // Helper to format full-congregation category display
  function getCategoryDisplay(person: any) {
    if (person?.status === 'FIRST_TIMER') return 'First-Timer';
    const fel = resolveFellowship(person);
    if (fel === 'MENS') return "Men's Fellowship";
    if (fel === 'WOMENS') return "Women's Fellowship";
    return 'Youth';
  }

  function renderPersonBadges(person: { fellowship?: string; isWorker?: boolean; isPicz?: boolean } | null | undefined) {
    if (!person) return null;
    const fel = resolveFellowship(person);
    const isWrk = resolveIsWorker(person);
    const isPicz = Boolean(person.isPicz);

    const felLabel = fel === 'MENS' ? 'Men' : fel === 'WOMENS' ? 'Women' : 'Youth';
    const felCls =
      fel === 'MENS'
        ? 'bg-sky-50 text-sky-700 border-sky-200'
        : fel === 'WOMENS'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : 'bg-amber-50 text-amber-800 border-amber-200';

    return (
      <>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${felCls}`}>
          {felLabel}
        </span>
        {isWrk && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-indigo-50 text-indigo-700 border-indigo-200">
            Worker
          </span>
        )}
        {isPicz && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
            PICZ
          </span>
        )}
      </>
    );
  }

  // Toast Notification state
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
    title?: string;
  } | null>(null);

  const loadScorecard = useCallback(
    async (
      range: AdminTimeRange = timeRange,
      dateStr: string = selectedDate,
      options?: { silent?: boolean }
    ) => {
      const isSilent = options?.silent ?? false;
      if (!isSilent) {
        setRefreshing(true);
      }
      try {
        if (typeof getAdminScorecardAction !== 'function') {
          throw new Error('Admin scorecard action is unavailable.');
        }
        const res = await getAdminScorecardAction(range, dateStr || undefined);
        if (res?.success) {
          setData(res);
        } else if (!isSilent) {
          setToast({
            type: 'error',
            title: 'Error Loading Data',
            message: res?.error || 'Failed to load attendance metrics.',
          });
        }
      } catch (err) {
        if (!isSilent) {
          setToast({
            type: 'error',
            title: 'Error Loading Data',
            message: err instanceof Error ? err.message : 'Failed to load attendance metrics.',
          });
        }
      } finally {
        setLoading(false);
        if (!isSilent) {
          setRefreshing(false);
        }
      }
    },
    [timeRange, selectedDate]
  );

  const loadScorecardRef = useRef(loadScorecard);
  useEffect(() => {
    loadScorecardRef.current = loadScorecard;
  }, [loadScorecard]);

  useEffect(() => {
    let active = true;
    checkSessionAction()
      .then((sessionRes) => {
        if (!active) return;
        if (sessionRes?.role === 'ADMIN') {
          setIsAuthenticated(true);
          setAuthChecking(false);
          void loadScorecardRef.current('TODAY', '');
          return;
        }
        if (typeof window !== 'undefined' && sessionStorage.getItem('rccg_admin_auth') === 'true') {
          setIsAuthenticated(true);
          setAuthChecking(false);
          void loadScorecardRef.current('TODAY', '');
          return;
        }
        setLoading(false);
        setAuthChecking(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Close navbar settings menu on outside click
  useEffect(() => {
    if (!showSettingsMenu) return;
    function handleOutsideClick(e: MouseEvent) {
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(e.target as Node)) {
        setShowSettingsMenu(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showSettingsMenu]);

  // Automatic background refresh every 30 seconds for real-time live attendance sync
  useEffect(() => {
    if (!isAuthenticated) return;
    const interval = setInterval(() => {
      void loadScorecard(timeRange, selectedDate, { silent: true });
    }, 30000);
    return () => clearInterval(interval);
  }, [isAuthenticated, timeRange, selectedDate, loadScorecard]);

  const handleServicesSuccessToast = useCallback((msg: string) => {
    setToast({ type: 'success', title: 'Schedule Updated', message: msg });
  }, []);

  const handleServicesErrorToast = useCallback((msg: string) => {
    setToast({ type: 'error', title: 'Update Error', message: msg });
  }, []);

  const handleServicesUpdated = useCallback(() => {
    void loadScorecard(timeRange, selectedDate);
  }, [loadScorecard, timeRange, selectedDate]);

  const handleImportSuccessToast = useCallback((msg: string) => {
    setToast({ type: 'success', title: 'Members Imported', message: msg });
  }, []);

  const handleImportErrorToast = useCallback((msg: string) => {
    setToast({ type: 'error', title: 'Import Error', message: msg });
  }, []);

  const handleImported = useCallback(() => {
    void loadScorecard(timeRange, selectedDate);
  }, [loadScorecard, timeRange, selectedDate]);

  function handleTimeRangeChange(newRange: AdminTimeRange) {
    setTimeRange(newRange);
    setSelectedDate('');
    loadScorecard(newRange, '');
  }

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanPin = pinInput.trim();
    const res = await loginAction({ role: 'ADMIN', password: cleanPin });
    if (res.success) {
      setIsAuthenticated(true);
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('rccg_admin_auth', 'true');
      }
      setPinError(false);
      loadScorecard('TODAY');
    } else {
      setPinError(true);
    }
  }

  const timeRangeOptions = [
    { value: 'TODAY', label: 'Today (Live)' },
    { value: '1_MONTH', label: 'Past 1 Month (30 Days)' },
    { value: '3_MONTHS', label: 'Past 3 Months (Quarter)' },
    { value: '6_MONTHS', label: 'Past 6 Months' },
    { value: '1_YEAR', label: 'Past 1 Year (Annual)' },
  ];

  type AdminExportCategory = 'GENERAL' | 'YOUTH' | 'ADULT' | 'WORKERS';

  function deduplicateAttendanceRecords(records: any[]) {
    const seen = new Set<string>();
    const unique: any[] = [];
    for (const r of records) {
      const p = r.person || r;
      const key =
        r.personId ||
        p?.id ||
        `${(p?.firstName || '').trim().toLowerCase()}_${(p?.lastName || '').trim().toLowerCase()}_${(p?.phone || '').trim()}`;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push(r);
    }
    return unique;
  }

  function handleAdminAttendanceDownload(category: AdminExportCategory, label: string) {
    const sourceRecords = selectedExportService ? selectedExportService.records : (data?.recentAttendanceRecords || []);
    const uniqueRecords = deduplicateAttendanceRecords(sourceRecords);

    const filtered = uniqueRecords.filter((r) => {
      const p = r.person || r;
      if (category === 'GENERAL') return true;
      if (category === 'YOUTH') return resolveFellowship(p) === 'YOUTH';
      if (category === 'ADULT') {
        const fel = resolveFellowship(p);
        return fel === 'MENS' || fel === 'WOMENS';
      }
      if (category === 'WORKERS') return resolveIsWorker(p);
      return true;
    });

    if (filtered.length === 0) {
      setToast({
        type: 'error',
        title: 'Export Error',
        message: `No ${label} attendance records found for this timeframe.`,
      });
      return;
    }

    const formatWatTime = (dateInput: any) => {
      try {
        return new Date(dateInput || Date.now()).toLocaleTimeString('en-US', {
          timeZone: 'Africa/Lagos',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
      } catch {
        return 'N/A';
      }
    };

    const timeframeLabel = selectedExportService
      ? selectedExportService.label
      : (data?.timeRangeLabel || data?.activeDateFormatted || 'Attendance');

    const headers = ['S/N', 'Full Name', 'Phone', 'Fellowship', 'Role', 'Status', 'Service', 'Time Arrived (WAT)', 'Check-In Method'];
    const rows = filtered.map((r, idx) => {
      const p = r.person || r;
      const fullName = `${p?.firstName || ''} ${p?.lastName || ''}`.trim();
      const fel = resolveFellowship(p);
      const fellowshipLabel = fel === 'MENS' ? "Men's Fellowship" : fel === 'WOMENS' ? "Women's Fellowship" : 'Youth';
      const isWrk = resolveIsWorker(p);
      const isPicz = Boolean(p?.isPicz);
      const roleLabel = isWrk && isPicz ? 'Church Worker (PICZ)' : isWrk ? 'Church Worker' : isPicz ? 'PICZ' : 'Member';
      const statusLabel = p?.status === 'FIRST_TIMER' ? 'First-Timer' : 'Member';
      const serviceName = r.serviceSchedule?.name || timeframeLabel;
      const timeArrived = formatWatTime(r.createdAt || r.date);
      const methodLabel = r.method === 'QR_SELF' ? 'Self QR' : 'Usher Marked';
      return [idx + 1, fullName, p?.phone || '', fellowshipLabel, roleLabel, statusLabel, serviceName, timeArrived, methodLabel];
    });

    const csvContent =
      '\uFEFF' +
      [
        headers.map((h) => `"${h}"`).join(','),
        ...rows.map((row) =>
          row
            .map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`)
            .join(',')
        ),
      ].join('\r\n');

    const fileDate = selectedExportService?.dateISO || data?.activeDateISO || new Date().toISOString().slice(0, 10);
    const cleanLabel = timeframeLabel.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
    const catSlug = category === 'GENERAL' ? 'General_Congregation' : category === 'ADULT' ? 'Adult' : category === 'YOUTH' ? 'Youth' : 'Workers';
    const filename = `RCCG_${cleanLabel}_${catSlug}_${fileDate}.csv`;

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

    setToast({
      type: 'success',
      title: 'Export Complete',
      message: `Downloaded ${filtered.length} duplicate-free ${label} records.`,
    });
    setShowExportModal(false);
    setSelectedExportService(null);
  }

  // 0. Session Check Gate: Prevent PIN prompt flash before session resolves
  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 relative overflow-hidden">
        <AmbientBackground />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium text-slate-500">Loading Admin Scorecard...</p>
        </div>
      </div>
    );
  }

  // 1. PIN Gate: Prompt for Leadership Access PIN
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 relative overflow-hidden">
        <AmbientBackground />

        <div className="relative z-10 bg-white/95 backdrop-blur-md border border-slate-200/80 rounded-3xl p-8 max-w-sm w-full shadow-xl space-y-6 text-center">
          <div className="relative w-16 h-16 mx-auto">
            <Image src="/rccg-logo.png" alt="RCCG" fill className="object-contain" priority />
          </div>

          <div className="space-y-1">
            <h1 className="text-lg font-bold text-slate-900">Admin</h1>
            <p className="text-xs text-slate-500 font-medium">Enter your 4-digit Admin PIN</p>
          </div>

          <form onSubmit={handlePinSubmit} className="space-y-4">
            <div>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                autoFocus
                placeholder="• • • •"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError(false);
                }}
                className="w-full h-14 text-center text-3xl font-extrabold tracking-[0.5em] bg-slate-50 border-2 border-slate-200 focus:border-blue-600 focus:bg-white rounded-2xl focus:outline-none transition-all placeholder:text-slate-300"
              />
              {pinError && (
                <p className="text-xs text-rose-600 font-semibold mt-2">
                  Incorrect PIN. Try 1234 or 7777 for leadership access.
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2 active:scale-[0.97]"
            >
              <Lock className="w-4 h-4" />
              <span>Unlock Scorecard</span>
            </button>
          </form>

          <Link
            href="/"
            className="text-xs text-slate-500 hover:text-blue-600 transition-colors inline-flex items-center justify-center min-h-[44px] px-3 cursor-pointer font-medium"
          >
            ← Return to Member Door Screen
          </Link>
        </div>
      </div>
    );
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

      {/* Admin Attendance Download Modal (Duplicate-Free) */}
      {showExportModal && (() => {
        const sourceRecords = selectedExportService ? selectedExportService.records : (data?.recentAttendanceRecords || []);
        const uniqueRecords = deduplicateAttendanceRecords(sourceRecords);
        const generalCount = uniqueRecords.length;
        const youthCount = uniqueRecords.filter((r) => resolveFellowship(r.person || r) === 'YOUTH').length;
        const adultCount = uniqueRecords.filter((r) => {
          const fel = resolveFellowship(r.person || r);
          return fel === 'MENS' || fel === 'WOMENS';
        }).length;
        const workersCount = uniqueRecords.filter((r) => resolveIsWorker(r.person || r)).length;
        const exportScopeLabel = selectedExportService
          ? selectedExportService.label
          : (data?.timeRangeLabel || data?.activeDateFormatted || 'Attendance');

        const downloadOptions = [
          {
            category: 'GENERAL' as AdminExportCategory,
            title: 'General Congregation',
            desc: 'All unique attendees (Youth, Adult & Workers)',
            count: generalCount,
            icon: <Users className="w-5 h-5 text-blue-600" />,
            badgeCls: 'bg-blue-50 text-blue-700 border-blue-200',
          },
          {
            category: 'YOUTH' as AdminExportCategory,
            title: 'Youth',
            desc: 'Youth Fellowship attendees only',
            count: youthCount,
            icon: <Sparkles className="w-5 h-5 text-amber-600" />,
            badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
          },
          {
            category: 'ADULT' as AdminExportCategory,
            title: 'Adult',
            desc: "Men's & Women's Fellowships combined",
            count: adultCount,
            icon: <UserCheck className="w-5 h-5 text-sky-600" />,
            badgeCls: 'bg-sky-50 text-sky-700 border-sky-200',
          },
          {
            category: 'WORKERS' as AdminExportCategory,
            title: 'Workers',
            desc: 'Church Workers & department ministers',
            count: workersCount,
            icon: <CheckCircle2 className="w-5 h-5 text-indigo-600" />,
            badgeCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
          },
        ];

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
            <div className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900">Download Attendance</h3>
                    <p className="text-xs text-slate-500 font-medium truncate">
                      {exportScopeLabel} &bull; {generalCount} unique attendees
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportModal(false);
                    setSelectedExportService(null);
                  }}
                  className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors flex items-center justify-center cursor-pointer active:scale-[0.97]"
                  aria-label="Close download modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                {!selectedExportService && (
                  <button
                    type="button"
                    onClick={() => {
                      const programsMap = new Map<string, { id: string; name: string; startTime?: string; endTime?: string; records: any[] }>();
                      for (const svc of data?.servicesBreakdown || []) {
                        programsMap.set(svc.id, {
                          id: svc.id,
                          name: svc.name,
                          startTime: svc.startTime,
                          endTime: svc.endTime,
                          records: svc.records || [],
                        });
                      }
                      for (const r of data?.recentAttendanceRecords || []) {
                        const sid = r.serviceScheduleId || r.serviceSchedule?.id || 'other';
                        const sname = r.serviceSchedule?.name || 'Church Service';
                        if (!programsMap.has(sid)) {
                          programsMap.set(sid, { id: sid, name: sname, records: [] });
                        }
                        programsMap.get(sid)!.records.push(r);
                      }
                      const res = exportFullCongregationWorkbook({
                        programs: Array.from(programsMap.values()),
                        allRecords: data?.recentAttendanceRecords || [],
                        label: `${exportScopeLabel}_Full_Congregation`,
                      });
                      if (res.success) {
                        setShowExportModal(false);
                        setToast({
                          type: 'success',
                          title: 'Full Congregation Excel Downloaded',
                          message: `Exported ${res.count} records across all programs with exact WAT arrival times.`,
                        });
                      } else {
                        setToast({
                          type: 'error',
                          title: 'No Records',
                          message: res.error || 'No attendance records found to export.',
                        });
                      }
                    }}
                    className="w-full min-h-[56px] flex items-center justify-between p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 hover:border-emerald-400 hover:bg-emerald-50 transition-all text-left group cursor-pointer active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 rounded-xl bg-white text-emerald-700 shrink-0">
                        <FileSpreadsheet className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-emerald-950">
                          Full Congregation Excel (.xlsx)
                        </div>
                        <div className="text-[11px] text-emerald-800 font-medium truncate">
                          Multi-sheet workbook across all programs today &amp; exact WAT times
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full border bg-white text-emerald-800 border-emerald-200">
                        {(data?.recentAttendanceRecords || []).length}
                      </span>
                      <Download className="w-4 h-4 text-emerald-700" />
                    </div>
                  </button>
                )}

                {downloadOptions.map((opt) => (
                  <button
                    key={opt.category}
                    type="button"
                    onClick={() => handleAdminAttendanceDownload(opt.category, opt.title)}
                    className="w-full min-h-[56px] flex items-center justify-between p-3.5 rounded-2xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 transition-all text-left group cursor-pointer active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 rounded-xl bg-slate-50 group-hover:bg-white transition-colors shrink-0">
                        {opt.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                          {opt.title}
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium truncate">{opt.desc}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${opt.badgeCls}`}>
                        {opt.count}
                      </span>
                      <Download className="w-4 h-4 text-slate-400 group-hover:text-blue-600 transition-colors" />
                    </div>
                  </button>
                ))}
              </div>

              <p className="text-[11px] text-slate-400 text-center pt-1 border-t border-slate-100">
                Duplicate-free Excel CSV export (UTF-8).
              </p>
            </div>
          </div>
        );
      })()}

      {/* Manage Service Times Modal */}
      <ManageServicesModal
        isOpen={showServicesModal}
        onClose={() => setShowServicesModal(false)}
        onSuccessToast={handleServicesSuccessToast}
        onErrorToast={handleServicesErrorToast}
        onServicesUpdated={handleServicesUpdated}
      />

      {/* Import Members (Excel / Word) Modal */}
      <ImportMembersModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccessToast={handleImportSuccessToast}
        onErrorToast={handleImportErrorToast}
        onImported={handleImported}
      />

      {/* Sanctuary GPS Calibration Modal */}
      {showLocationModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveChurchLocation}
            className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">Sanctuary GPS Location</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowLocationModal(false)}
                className="w-11 h-11 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer active:scale-[0.97]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Stand inside the church sanctuary on your phone and tap <strong>Use My Current GPS</strong>, or paste your Google Maps coordinates.
            </p>

            <button
              type="button"
              onClick={handleDetectCurrentGps}
              disabled={locDetecting}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold transition-colors cursor-pointer active:scale-[0.97]"
            >
              {locDetecting ? 'Reading GPS...' : 'Use My Current GPS Location'}
            </button>

            {locStatusMsg && (
              <p
                className={`text-xs font-medium rounded-xl px-3 py-2 border ${
                  locStatusMsg.type === 'error'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : 'bg-blue-50 text-blue-800 border-blue-200'
                }`}
              >
                {locStatusMsg.text}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Latitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={locLat}
                  onChange={(e) => setLocLat(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Longitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={locLng}
                  onChange={(e) => setLocLng(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Geofence Radius (meters)
              </label>
              <input
                type="number"
                min={50}
                max={2000}
                required
                value={locRadius}
                onChange={(e) => setLocRadius(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowLocationModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer active:scale-[0.97]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={locSaving}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer active:scale-[0.97]"
              >
                {locSaving ? 'Saving...' : 'Save Location'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Top Header */}
      <header className="border-b border-slate-200/80 bg-white/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-9 h-9 sm:w-10 sm:h-10 shrink-0">
              <Image src="/rccg-logo.png" alt="RCCG" fill className="object-contain" priority />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                RCCG Jesus Covenant Zone
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 font-medium flex items-center gap-1.5 truncate">
                <Calendar className="w-3 h-3 text-blue-600 shrink-0" />
                <span className="truncate">{data?.todayDateString || 'Admin Attendance Scorecard'}</span>
              </p>
            </div>
          </div>

          {/* Crisp Grouped Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97]"
              title="Import members from Excel (.xlsx, .csv) or Word (.docx)"
            >
              <Upload className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="hidden sm:inline">Import</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedExportService(null);
                setShowExportModal(true);
              }}
              className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97]"
              title="Download duplicate-free attendance sheet"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span className="hidden xs:inline sm:inline">Download</span>
            </button>

            {/* Settings Dropdown (Service Times & Sanctuary GPS) */}
            <div className="relative" ref={settingsMenuRef}>
              <button
                type="button"
                onClick={() => setShowSettingsMenu((prev) => !prev)}
                className={`min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-xl border text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97] ${
                  showSettingsMenu
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
                aria-expanded={showSettingsMenu}
                aria-label="Church settings"
                title="Service Times & Sanctuary GPS"
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">Settings</span>
              </button>

              {showSettingsMenu && (
                <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5 z-40 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsMenu(false);
                      setShowServicesModal(true);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-50 text-left text-xs font-bold text-slate-700 flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <div className="text-slate-900">Service Times</div>
                      <div className="text-[11px] font-medium text-slate-500">Edit start &amp; end hours</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsMenu(false);
                      void openLocationModal();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-50 text-left text-xs font-bold text-slate-700 flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="text-slate-900">Sanctuary GPS</div>
                      <div className="text-[11px] font-medium text-slate-500">Calibrate geofence</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void loadScorecard(timeRange, selectedDate)}
              disabled={refreshing}
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 transition-colors flex items-center justify-center cursor-pointer active:scale-[0.97]"
              aria-label="Refresh scorecard"
              title="Refresh attendance data"
            >
              <RefreshCw className={`w-4 h-4 shrink-0 ${refreshing ? 'animate-spin text-blue-600' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5 relative z-10">
        {loading ? (
          <div className="text-center py-24 space-y-3">
            <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-slate-500 text-sm font-medium">Computing attendance scorecard...</p>
          </div>
        ) : (
          <>
            {/* Scope & Timeframe Filter Bar */}
            <div className="relative z-30 bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-2xl p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-slate-500 shrink-0">Scope:</span>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 truncate">
                  {data?.timeRangeLabel || 'Today'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:flex items-center gap-2">
                <div className="relative z-40 w-full sm:w-52">
                  <CustomDropdown
                    value={timeRange}
                    onChange={(val) => handleTimeRangeChange(val as AdminTimeRange)}
                    options={timeRangeOptions}
                    leadingIcon={<Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                    buttonClassName="min-h-[44px]"
                  />
                </div>

                <div className="w-full sm:w-auto min-h-[44px] flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedDate(val);
                      if (val) {
                        setTimeRange('CUSTOM_DATE');
                        void loadScorecard('CUSTOM_DATE', val);
                      }
                    }}
                    className="min-w-0 flex-1 w-full sm:w-auto text-xs text-slate-800 bg-transparent focus:outline-none cursor-pointer"
                    title="Filter by specific date"
                  />
                  {selectedDate && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate('');
                        setTimeRange('TODAY');
                        void loadScorecard('TODAY', '');
                      }}
                      className="text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer p-1 shrink-0"
                      title="Clear date filter"
                      aria-label="Clear date filter"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Live Service or Next Upcoming Service Banner */}
            {data?.isLiveNow && data?.activeService ? (
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-3.5 flex items-center gap-3 text-xs">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <div>
                  <span className="font-bold text-emerald-950 block">
                    Live Service: {data.activeService.name} ({formatTimeRange12(data.activeService.startTime, data.activeService.endTime)})
                  </span>
                  <span className="text-[11px] text-emerald-800">
                    {data.sundayLabel ? `${data.sundayLabel} · ` : ''}Attendance check-ins are streaming live.
                  </span>
                </div>
              </div>
            ) : data?.nextUpcomingService ? (
              <div className="bg-blue-50/90 border border-blue-200 rounded-2xl p-3.5 flex items-center gap-3 text-xs">
                <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                <div>
                  <span className="font-bold text-slate-900 block">
                    Next Upcoming Service: {data.nextUpcomingService.name} ({data.nextUpcomingService.formattedSchedule})
                  </span>
                  {data.sundayLabel && (
                    <span className="text-[11px] font-medium text-blue-800">
                      {data.sundayLabel}
                    </span>
                  )}
                </div>
              </div>
            ) : null}

            {/* Full-Congregation Executive Metric Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Metric 1: Total Present */}
              <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-3xl p-4 shadow-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Total Present
                  </span>
                  <div className="w-7 h-7 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                  {data?.totalUniqueAttendees || 0}
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  Full Congregation ({data?.categoryBreakdown?.totalWorkers ?? 0} Workers)
                </p>
              </div>

              {/* Metric 2: Fellowships */}
              <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-3xl p-4 shadow-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Fellowships
                  </span>
                  <div className="w-7 h-7 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                </div>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-lg sm:text-xl font-extrabold text-amber-600">
                    {data?.categoryBreakdown?.youthFellowshipCount ?? 0}Y
                  </span>
                  <span className="text-slate-300">/</span>
                  <span className="text-lg sm:text-xl font-extrabold text-sky-600">
                    {data?.categoryBreakdown?.mensFellowshipCount ?? 0}M
                  </span>
                  <span className="text-slate-300">/</span>
                  <span className="text-lg sm:text-xl font-extrabold text-rose-600">
                    {data?.categoryBreakdown?.womensFellowshipCount ?? 0}W
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  Youth &bull; Men &bull; Women
                  {(data?.categoryBreakdown?.piczCount ?? 0) > 0
                    ? ` · ${data?.categoryBreakdown?.piczCount} PICZ`
                    : ''}
                </p>
              </div>

              {/* Metric 3: First-Timers */}
              <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-3xl p-4 shadow-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 uppercase tracking-wider">
                    First-Timers
                  </span>
                  <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-emerald-600">
                  {data?.categoryBreakdown?.totalFirstTimers ?? data?.totalFirstTimers ?? 0}
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  {(data?.followUpSummary?.uncontactedFirstTimersCount ?? 0) > 0
                    ? `${data?.followUpSummary?.uncontactedFirstTimersCount} awaiting follow-up`
                    : 'New souls registered'}
                </p>
              </div>

              {/* Metric 4: Self Check-In Rate */}
              <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-3xl p-4 shadow-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Self Check-In
                  </span>
                  <div className="w-7 h-7 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-indigo-600">
                  {data?.selfScanPercentage ?? 0}%
                </div>
                <p className="text-xs text-slate-500 font-medium">QR self-scan share</p>
              </div>
            </div>

            {/* Congregation Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500 mr-1">Filter:</span>
              {(
                [
                  { id: 'ALL', label: 'All', count: data?.totalUniqueAttendees ?? 0 },
                  { id: 'YOUTH', label: 'Youth', count: data?.categoryBreakdown?.youthFellowshipCount ?? 0 },
                  { id: 'MENS', label: 'Men', count: data?.categoryBreakdown?.mensFellowshipCount ?? 0 },
                  { id: 'WOMENS', label: 'Women', count: data?.categoryBreakdown?.womensFellowshipCount ?? 0 },
                  { id: 'WORKERS', label: 'Workers', count: data?.categoryBreakdown?.totalWorkers ?? 0 },
                ] as const
              ).map((pill) => {
                const active = fellowshipFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setFellowshipFilter(pill.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer active:scale-[0.97] flex items-center gap-1.5 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-extrabold ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Navigation Tabs */}
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap rounded-2xl bg-slate-100 p-1.5 border border-slate-200 gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('SERVICES')}
                className={`min-h-[44px] sm:flex-1 py-2 px-3 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center active:scale-[0.97] ${
                  activeTab === 'SERVICES'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Services
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('FIRST_TIMERS')}
                className={`min-h-[44px] sm:flex-1 py-2 px-3 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center active:scale-[0.97] ${
                  activeTab === 'FIRST_TIMERS'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                First-Timers ({data?.totalFirstTimers || 0})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ROLL_CALL')}
                className={`min-h-[44px] sm:flex-1 py-2 px-3 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center active:scale-[0.97] ${
                  activeTab === 'ROLL_CALL'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Roll Call ({data?.recentAttendanceRecords?.length || 0})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('FOLLOW_UP')}
                className={`min-h-[44px] sm:flex-1 py-2 px-3 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-[0.97] ${
                  activeTab === 'FOLLOW_UP'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
                <span>Follow-Up ({data?.followUpSummary?.recentResults?.length || 0})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('BIRTHDAYS')}
                className={`min-h-[44px] sm:flex-1 py-2 px-3 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-[0.97] ${
                  activeTab === 'BIRTHDAYS'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Cake className="w-3.5 h-3.5 shrink-0" />
                <span>Birthdays ({data?.upcomingBirthdays?.next7DaysCount || 0})</span>
              </button>
              {data?.trendHistory && data.trendHistory.length > 1 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('TREND')}
                  className={`min-h-[44px] sm:flex-1 py-2 px-3 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center active:scale-[0.97] ${
                    activeTab === 'TREND'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Trend ({data.trendHistory.length})
                </button>
              )}
            </div>

            {/* TAB 1: SERVICE BREAKDOWN & 1-CLICK EXPORTS */}
            {activeTab === 'SERVICES' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-blue-600" />
                    <span>Service Breakdown &amp; Class Splits</span>
                  </h2>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Showing {data?.servicesBreakdown?.length || 0} services
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data?.servicesBreakdown?.map((svc) => {
                    const isExpanded = expandedServiceId === svc.id;
                    const hasRecords = svc.totalPresent > 0;
                    const isSundaySchool = svc.hasSubClasses || svc.name.toLowerCase().includes('sunday school');

                    return (
                      <div
                        key={svc.id}
                        className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-3xl p-5 shadow-xs space-y-3.5 transition-all"
                      >
                        {/* Service Card Header */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-base font-bold text-slate-900">{svc.name}</h3>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                  svc.status === 'LIVE'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : svc.status === 'CONCLUDED'
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                              >
                                {svc.status === 'LIVE'
                                  ? '● Live Now'
                                  : svc.status === 'CONCLUDED'
                                  ? '✓ Completed'
                                  : '⏳ Upcoming'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 font-mono font-medium">
                              {formatTimeRange12(svc.startTime, svc.endTime)}
                            </p>
                          </div>

                          <div className="text-right">
                            <div className="text-2xl font-extrabold text-blue-600 leading-tight">
                              {svc.totalPresent}
                            </div>
                            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                              Present
                            </p>
                          </div>
                        </div>

                        {/* Youth & First-Timer Split Pills */}
                        {hasRecords ? (
                          <div className="flex flex-wrap gap-1.5 text-[11px] pt-1 border-t border-slate-100">
                            <span className="bg-purple-50 text-purple-800 border border-purple-200 px-2.5 py-1 rounded-xl font-bold">
                              Youth Members: {Math.max(0, svc.totalPresent - (svc.firstTimersCount ?? 0))}
                            </span>

                            {(svc.firstTimersCount ?? 0) > 0 && (
                              <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-xl font-bold flex items-center gap-1">
                                <Sparkles className="w-3 h-3" />
                                <span>1st Timers: {svc.firstTimersCount}</span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-400 italic pt-1 border-t border-slate-100">
                            No attendance recorded yet for this session.
                          </p>
                        )}

                        {/* Action Buttons: 1-Click Excel Download & Roll Call Expansion */}
                        {hasRecords && (
                          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => {
                                const dateTag = data?.activeDateFormatted || data?.timeRangeLabel || 'Service';
                                setSelectedExportService({
                                  records: svc.records,
                                  label: `${svc.name} (${dateTag})`,
                                  dateISO: data?.activeDateISO,
                                });
                                setShowExportModal(true);
                              }}
                              className="min-h-[44px] px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97]"
                              title={`Download ${svc.name} attendance`}
                            >
                              <Download className="w-3.5 h-3.5 shrink-0" />
                              <span>Download Sheet</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setExpandedServiceId(isExpanded ? null : svc.id)}
                              className="min-h-[44px] px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl border border-slate-200 transition-colors flex items-center justify-center gap-1 cursor-pointer active:scale-[0.97]"
                            >
                              <span>{isExpanded ? 'Hide Roll' : 'View Roll Call'}</span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                              />
                            </button>
                          </div>
                        )}

                        {/* Roll Call Accordion */}
                        {isExpanded && hasRecords && (
                          <div className="pt-2 border-t border-slate-100 space-y-2 max-h-60 overflow-y-auto">
                            <div className="text-xs font-bold text-slate-600 px-1">
                              Attendees for {svc.name} ({svc.records.length})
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
                                  className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <span className="font-bold text-slate-900 block truncate">
                                      {r.person?.firstName} {r.person?.lastName}
                                    </span>
                                    <span className="text-[11px] text-slate-500 font-mono">
                                      Arrived: <strong className="text-slate-800">{timeFormatted}</strong> &bull;{' '}
                                      {getCategoryDisplay(r.person)}
                                    </span>
                                  </div>

                                  <span
                                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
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
                </div>
              </div>
            )}

            {/* TAB 2: FIRST-TIMERS ACTION CENTER */}
            {activeTab === 'FIRST_TIMERS' && (() => {
              const filteredFirstTimers = (data?.firstTimersList || []).filter((ft) =>
                matchesFellowshipFilter(ft, fellowshipFilter)
              );

              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">
                      First-Timers Captured ({filteredFirstTimers.length})
                    </h2>
                    <span className="text-xs text-slate-500 font-medium">1-Tap Admin Outreach</span>
                  </div>

                  {filteredFirstTimers.length === 0 ? (
                    <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-3xl p-10 text-center space-y-2">
                      <UserPlus className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-sm font-semibold text-slate-800">
                        No first-timers recorded for this filter.
                      </p>
                      <p className="text-xs text-slate-500">
                        When new visitors register at the door, they will automatically appear here.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredFirstTimers.map((ft) => {
                        const cleanPhone = ft.phone.replace(/\D/g, '');
                        const intlPhone = cleanPhone.startsWith('0') ? `234${cleanPhone.slice(1)}` : cleanPhone;
                        const welcomeMsg = encodeURIComponent(
                          `Good day ${ft.firstName}! We were blessed to have you worship with us at RCCG Jesus Covenant Zone. We pray God's grace abounds in your life!`
                        );

                        return (
                          <div
                            key={ft.id}
                            className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-base font-bold text-slate-900">
                                  {ft.firstName} {ft.lastName}
                                </h3>
                                <span className="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full font-bold">
                                  First-Timer
                                </span>
                                {renderPersonBadges(ft)}
                              </div>
                              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                                Phone: <strong className="text-slate-800">{ft.phone}</strong> &bull; Recorded on{' '}
                                <span className="text-blue-700 font-semibold">{ft.timeString}</span> during{' '}
                                <span className="text-slate-700">{ft.serviceName}</span>
                              </p>
                            </div>

                            {/* Quick 1-Tap Admin Action Buttons */}
                            <div className="flex items-center gap-2 shrink-0">
                              <a
                                href={`https://wa.me/${intlPhone}?text=${welcomeMsg}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[44px] flex-1 sm:flex-initial text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97]"
                              >
                                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>WhatsApp</span>
                              </a>

                              <a
                                href={`tel:${ft.phone}`}
                                className="min-h-[44px] flex-1 sm:flex-initial text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3.5 py-2 rounded-xl border border-slate-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97]"
                              >
                                <Phone className="w-3.5 h-3.5 shrink-0" />
                                <span>Call</span>
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* TAB 3: LIVE ATTENDANCE ROLL */}
            {activeTab === 'ROLL_CALL' && (() => {
              const filteredRecords = (data?.recentAttendanceRecords || []).filter((r: any) =>
                matchesFellowshipFilter(r.person, fellowshipFilter)
              );

              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-slate-900">
                      Attendance Log ({filteredRecords.length} Records)
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedExportService(null);
                        setShowExportModal(true);
                      }}
                      className="min-h-[44px] px-3 text-xs text-blue-600 hover:bg-blue-50 rounded-xl font-bold cursor-pointer flex items-center gap-1.5 active:scale-[0.97]"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Download Excel</span>
                    </button>
                  </div>

                  {filteredRecords.length === 0 ? (
                    <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-3xl p-10 text-center">
                      <p className="text-sm font-semibold text-slate-700">No records found for this filter &amp; timeframe.</p>
                    </div>
                  ) : (
                    <>
                      {/* Mobile Cards (< sm) */}
                      <div className="block sm:hidden space-y-2.5">
                        {filteredRecords.map((r: any) => (
                          <div
                            key={r.id}
                            className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-sm font-bold text-slate-900 min-w-0 truncate">
                                {r.person?.firstName} {r.person?.lastName}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                                  r.method === 'QR_SELF'
                                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                                }`}
                              >
                                {r.method === 'QR_SELF' ? 'Self Scan' : 'Usher Marked'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-semibold text-blue-700">
                                {r.serviceSchedule?.name} {r.subClass && `(${r.subClass})`}
                              </span>
                              {renderPersonBadges(r.person)}
                            </div>
                            <p className="text-xs text-slate-500 font-mono">
                              {new Date(r.createdAt).toLocaleDateString([], {
                                month: 'short',
                                day: 'numeric',
                              })}{' '}
                              {new Date(r.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>
                        ))}
                      </div>

                      {/* Desktop Table (sm+) */}
                      <div className="hidden sm:block bg-white/95 backdrop-blur-md border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
                        <div className="overflow-x-auto max-h-96">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50/90 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-bold sticky top-0">
                              <tr>
                                <th className="p-3.5">Member Name</th>
                                <th className="p-3.5">Fellowship &amp; Roles</th>
                                <th className="p-3.5">Service</th>
                                <th className="p-3.5">Method</th>
                                <th className="p-3.5">Date / Time</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {filteredRecords.map((r: any) => (
                                <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                                  <td className="p-3.5 font-bold text-slate-900">
                                    {r.person?.firstName} {r.person?.lastName}
                                  </td>
                                  <td className="p-3.5">
                                    <div className="flex flex-wrap items-center gap-1">
                                      {renderPersonBadges(r.person)}
                                      {r.person?.status === 'FIRST_TIMER' && (
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
                                          First-Timer
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="p-3.5 font-semibold text-blue-700">
                                    {r.serviceSchedule?.name} {r.subClass && `(${r.subClass})`}
                                  </td>
                                  <td className="p-3.5">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        r.method === 'QR_SELF'
                                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                          : 'bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {r.method === 'QR_SELF' ? 'Self Scan' : 'Usher Marked'}
                                    </span>
                                  </td>
                                  <td className="p-3.5 text-slate-500 font-mono">
                                    {new Date(r.createdAt).toLocaleDateString([], {
                                      month: 'short',
                                      day: 'numeric',
                                    })}{' '}
                                    {new Date(r.createdAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {/* TAB 4: FOLLOW-UP & FIRST-TIMER OUTREACH */}
            {activeTab === 'FOLLOW_UP' && (() => {
              const filteredResults = (data?.followUpSummary?.recentResults || []).filter((r) =>
                matchesFellowshipFilter(r, fellowshipFilter)
              );
              const filteredTasks = (data?.followUpSummary?.activeTasks || []).filter((t) =>
                matchesFellowshipFilter(t, fellowshipFilter)
              );
              const uncontactedFirstTimerTasks = filteredTasks.filter(
                (t) => t.reason === 'FIRST_TIMER' || t.personStatus === 'FIRST_TIMER'
              );
              const otherActiveTasks = filteredTasks.filter(
                (t) => t.reason !== 'FIRST_TIMER' && t.personStatus !== 'FIRST_TIMER'
              );

              return (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                    <div className="bg-white/95 border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs">
                      <p className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">Pending</p>
                      <p className="text-2xl font-extrabold text-amber-600 mt-1">
                        {data?.followUpSummary?.pendingCount ?? 0}
                      </p>
                    </div>
                    <div className="bg-white/95 border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs">
                      <p className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">Contacted</p>
                      <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                        {data?.followUpSummary?.contactedCount ?? 0}
                      </p>
                    </div>
                    <div className="bg-white/95 border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs">
                      <p className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">Escalated</p>
                      <p className="text-2xl font-extrabold text-rose-600 mt-1">
                        {data?.followUpSummary?.escalatedCount ?? 0}
                      </p>
                    </div>
                    <div className="bg-white/95 border border-emerald-200 rounded-2xl p-3 sm:p-4 shadow-xs">
                      <p className="text-[11px] sm:text-xs font-bold text-emerald-700 uppercase tracking-wider">Uncontacted 1st-Timers</p>
                      <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                        {data?.followUpSummary?.uncontactedFirstTimersCount ?? uncontactedFirstTimerTasks.length}
                      </p>
                    </div>
                  </div>

                  {/* Uncontacted First-Timers Queue */}
                  {uncontactedFirstTimerTasks.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          <UserPlus className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Uncontacted First-Timers ({uncontactedFirstTimerTasks.length})</span>
                        </h2>
                        <span className="text-xs font-medium text-emerald-700">Awaiting initial call / welcome</span>
                      </div>
                      <div className="space-y-2.5">
                        {uncontactedFirstTimerTasks.map((task) => {
                          const cleanPhone = (task.phone || '').replace(/\D/g, '');
                          const intlPhone = cleanPhone.startsWith('0') ? `234${cleanPhone.slice(1)}` : cleanPhone;
                          const welcomeMsg = encodeURIComponent(
                            task.aiDraftNote ||
                              `Good day ${task.personName.split(' ')[0]}! We were blessed to have you worship with us at RCCG Jesus Covenant Zone.`
                          );

                          return (
                            <div
                              key={task.id}
                              className="bg-emerald-50/40 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                            >
                              <div className="space-y-1.5 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-bold text-slate-900">{task.personName}</span>
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
                                    First-Timer
                                  </span>
                                  {renderPersonBadges(task)}
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      task.status === 'ESCALATED'
                                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                                        : 'bg-amber-50 text-amber-700 border-amber-200'
                                    }`}
                                  >
                                    {task.status}
                                  </span>
                                  {task.isOverdue && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                      Overdue
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-600 font-mono">
                                  {task.phone} &bull; Due: {task.dueDateFormatted}
                                  {task.assignedTo ? ` • Assigned: ${task.assignedTo}` : ''}
                                </p>
                              </div>

                              {cleanPhone.length >= 7 && (
                                <div className="flex items-center gap-2 shrink-0">
                                  <a
                                    href={`https://wa.me/${intlPhone}?text=${welcomeMsg}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="min-h-[44px] flex-1 sm:flex-initial text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 active:scale-[0.97]"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>WhatsApp</span>
                                  </a>
                                  <a
                                    href={`tel:${task.phone}`}
                                    className="min-h-[44px] flex-1 sm:flex-initial text-xs bg-white hover:bg-slate-100 text-slate-700 font-bold px-3.5 py-2 rounded-xl border border-slate-200 transition-colors flex items-center justify-center gap-1.5 active:scale-[0.97]"
                                  >
                                    <Phone className="w-3.5 h-3.5 shrink-0" />
                                    <span>Call</span>
                                  </a>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Recent Follow-Up & First-Timer Outreach Logs */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Follow-Up &amp; First-Timer Outreach Feed ({filteredResults.length})</span>
                      </h2>
                    </div>

                    {!filteredResults.length ? (
                      <div className="bg-white/90 border border-slate-200 rounded-3xl p-8 text-center space-y-1">
                        <HeartHandshake className="w-8 h-8 text-slate-300 mx-auto" />
                        <p className="text-sm font-semibold text-slate-700">No follow-up outcomes logged for this filter.</p>
                        <p className="text-xs text-slate-500">
                          Outcomes and call notes logged by the Follow-Up team will appear here automatically.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredResults.map((res) => {
                          const cleanPhone = (res.phone || '').replace(/\D/g, '');
                          const intlPhone = cleanPhone.startsWith('0') ? `234${cleanPhone.slice(1)}` : cleanPhone;
                          const isAttention =
                            res.outcome.toLowerCase().includes('prayer') ||
                            res.outcome.toLowerCase().includes('visit') ||
                            res.outcome.toLowerCase().includes('attention');

                          return (
                            <div
                              key={res.id}
                              className="bg-white/95 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                            >
                              <div className="space-y-1.5 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-bold text-slate-900">{res.personName}</span>
                                  {res.personStatus === 'FIRST_TIMER' && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
                                      First-Timer
                                    </span>
                                  )}
                                  {renderPersonBadges(res)}
                                  <span
                                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                                      isAttention
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    }`}
                                  >
                                    {res.outcome}
                                  </span>
                                  <span className="text-xs text-slate-500 font-medium">
                                    Week {res.weekNumber} &bull; Caller: <strong className="text-slate-700">{res.callerName}</strong>
                                  </span>
                                </div>
                                {res.note && (
                                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 leading-relaxed">
                                    &ldquo;{res.note}&rdquo;
                                  </p>
                                )}
                                <p className="text-xs text-slate-400 font-mono">{res.createdAtFormatted}</p>
                              </div>

                              {cleanPhone.length >= 7 && (
                                <div className="flex items-center gap-2 shrink-0">
                                  <a
                                    href={`https://wa.me/${intlPhone}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="min-h-[44px] flex-1 sm:flex-initial text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 active:scale-[0.97]"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>WhatsApp</span>
                                  </a>
                                  <a
                                    href={`tel:${res.phone}`}
                                    className="min-h-[44px] flex-1 sm:flex-initial text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3.5 py-2 rounded-xl border border-slate-200 transition-colors flex items-center justify-center gap-1.5 active:scale-[0.97]"
                                  >
                                    <Phone className="w-3.5 h-3.5 shrink-0" />
                                    <span>Call</span>
                                  </a>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Other Open & Escalated Tasks */}
                  <div className="space-y-3">
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Other Open &amp; Escalated Tasks ({otherActiveTasks.length})</span>
                    </h2>

                    {!otherActiveTasks.length ? (
                      <div className="bg-white/90 border border-slate-200 rounded-3xl p-6 text-center text-xs text-slate-500">
                        No other open or escalated follow-up tasks for this filter.
                      </div>
                    ) : (
                      <>
                        {/* Mobile Cards (< sm) */}
                        <div className="block sm:hidden space-y-2.5">
                          {otherActiveTasks.map((task) => (
                            <div
                              key={task.id}
                              className="bg-white/95 border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 truncate">{task.personName}</p>
                                  <div className="flex flex-wrap items-center gap-1 mt-1">
                                    {renderPersonBadges(task)}
                                  </div>
                                  <p className="text-xs text-slate-500 font-mono mt-1">{task.phone}</p>
                                </div>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${
                                    task.status === 'ESCALATED'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-amber-50 text-amber-700 border-amber-200'
                                  }`}
                                >
                                  {task.status}
                                </span>
                              </div>
                              <p className="text-xs text-slate-700 font-medium">{task.reason.replace(/_/g, ' ')}</p>
                              <p className="text-xs font-mono text-slate-600">
                                Due: {task.dueDateFormatted}
                                {task.isOverdue && (
                                  <span className="ml-2 text-xs font-bold text-rose-600">Overdue</span>
                                )}
                              </p>
                            </div>
                          ))}
                        </div>

                        {/* Desktop Table (sm+) */}
                        <div className="hidden sm:block bg-white/95 border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
                          <div className="overflow-x-auto max-h-80">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-bold">
                                <tr>
                                  <th className="p-3">Member</th>
                                  <th className="p-3">Fellowship &amp; Roles</th>
                                  <th className="p-3">Reason</th>
                                  <th className="p-3">Status</th>
                                  <th className="p-3">Due</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {otherActiveTasks.map((task) => (
                                  <tr key={task.id} className="hover:bg-slate-50/80">
                                    <td className="p-3 font-bold text-slate-900">
                                      {task.personName}
                                      <span className="block text-[11px] font-normal text-slate-500">{task.phone}</span>
                                    </td>
                                    <td className="p-3">
                                      <div className="flex flex-wrap items-center gap-1">
                                        {renderPersonBadges(task)}
                                      </div>
                                    </td>
                                    <td className="p-3 text-slate-700 font-medium">{task.reason.replace(/_/g, ' ')}</td>
                                    <td className="p-3">
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                          task.status === 'ESCALATED'
                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                            : 'bg-amber-50 text-amber-700 border-amber-200'
                                        }`}
                                      >
                                        {task.status}
                                      </span>
                                    </td>
                                    <td className="p-3 font-mono text-slate-600">
                                      {task.dueDateFormatted}
                                      {task.isOverdue && (
                                        <span className="ml-1.5 text-[10px] font-bold text-rose-600">Overdue</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* TAB 5: UPCOMING BIRTHDAYS */}
            {activeTab === 'BIRTHDAYS' && (() => {
              const filteredCelebrants = (data?.upcomingBirthdays?.celebrants || []).filter((c) =>
                matchesFellowshipFilter(c, fellowshipFilter)
              );

              return (
                <div className="space-y-5">
                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    <div className="bg-white/95 border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs">
                      <p className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">Today</p>
                      <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                        {data?.upcomingBirthdays?.todayCount ?? 0}
                      </p>
                    </div>
                    <div className="bg-white/95 border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs">
                      <p className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">Tomorrow</p>
                      <p className="text-2xl font-extrabold text-amber-600 mt-1">
                        {data?.upcomingBirthdays?.tomorrowCount ?? 0}
                      </p>
                    </div>
                    <div className="bg-white/95 border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs">
                      <p className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">Next 7 Days</p>
                      <p className="text-2xl font-extrabold text-blue-600 mt-1">
                        {data?.upcomingBirthdays?.next7DaysCount ?? 0}
                      </p>
                    </div>
                  </div>

                  {!filteredCelebrants.length ? (
                    <div className="bg-white/90 border border-slate-200 rounded-3xl p-8 text-center space-y-1">
                      <Cake className="w-8 h-8 text-slate-300 mx-auto" />
                      <p className="text-sm font-semibold text-slate-700">No upcoming birthdays found for this filter.</p>
                      <p className="text-xs text-slate-500">
                        Import members with birth dates via Excel/Word to populate the birthday calendar.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Mobile Cards (< sm) */}
                      <div className="block sm:hidden space-y-2.5">
                        {filteredCelebrants.map((c) => {
                          const cleanPhone = (c.phone || '').replace(/\D/g, '');
                          const intlPhone = cleanPhone.startsWith('0') ? `234${cleanPhone.slice(1)}` : cleanPhone;
                          const msg = encodeURIComponent(
                            `Happy Birthday ${c.fullName}! Wishing you God's abundant grace and joy from RCCG Jesus Covenant Zone!`
                          );

                          return (
                            <div
                              key={c.personId}
                              className="bg-white/95 border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 truncate">{c.fullName}</p>
                                  <div className="flex flex-wrap items-center gap-1 mt-1">
                                    {renderPersonBadges(c)}
                                  </div>
                                  <p className="text-xs font-semibold text-slate-700 mt-1">
                                    {c.birthDateFormatted}
                                    {c.phone && (
                                      <span className="font-mono text-slate-500 font-normal"> &bull; {c.phone}</span>
                                    )}
                                  </p>
                                </div>
                                {c.isToday ? (
                                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                                    Today
                                  </span>
                                ) : c.isTomorrow ? (
                                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                                    Tomorrow
                                  </span>
                                ) : (
                                  <span className="text-xs text-slate-500 font-medium shrink-0">In {c.daysUntil} days</span>
                                )}
                              </div>

                              {cleanPhone.length >= 7 && (
                                <div className="flex items-center gap-2">
                                  <a
                                    href={`https://wa.me/${intlPhone}?text=${msg}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="min-h-[44px] flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.97]"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>WhatsApp</span>
                                  </a>
                                  <a
                                    href={`tel:${c.phone}`}
                                    className="min-h-[44px] flex-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.97]"
                                  >
                                    <Phone className="w-3.5 h-3.5 shrink-0" />
                                    <span>Call</span>
                                  </a>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Table (sm+) */}
                      <div className="hidden sm:block bg-white/95 border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
                        <div className="overflow-x-auto max-h-[28rem]">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-bold sticky top-0">
                              <tr>
                                <th className="p-3.5">Name</th>
                                <th className="p-3.5">Fellowship &amp; Roles</th>
                                <th className="p-3.5">Birthday</th>
                                <th className="p-3.5">When</th>
                                <th className="p-3.5">Phone</th>
                                <th className="p-3.5 text-right">Reach Out</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {filteredCelebrants.map((c) => {
                                const cleanPhone = (c.phone || '').replace(/\D/g, '');
                                const intlPhone = cleanPhone.startsWith('0') ? `234${cleanPhone.slice(1)}` : cleanPhone;
                                const msg = encodeURIComponent(
                                  `Happy Birthday ${c.fullName}! Wishing you God's abundant grace and joy from RCCG Jesus Covenant Zone!`
                                );

                                return (
                                  <tr key={c.personId} className="hover:bg-slate-50/80 transition-colors">
                                    <td className="p-3.5 font-bold text-slate-900">{c.fullName}</td>
                                    <td className="p-3.5">
                                      <div className="flex flex-wrap items-center gap-1">
                                        {renderPersonBadges(c)}
                                      </div>
                                    </td>
                                    <td className="p-3.5 font-semibold text-slate-700">{c.birthDateFormatted}</td>
                                    <td className="p-3.5">
                                      {c.isToday ? (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                          Today
                                        </span>
                                      ) : c.isTomorrow ? (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                          Tomorrow
                                        </span>
                                      ) : (
                                        <span className="text-slate-500 font-medium">In {c.daysUntil} days</span>
                                      )}
                                    </td>
                                    <td className="p-3.5 font-mono text-slate-600">{c.phone}</td>
                                    <td className="p-3.5 text-right">
                                      {cleanPhone.length >= 7 ? (
                                        <div className="inline-flex items-center gap-1.5">
                                          <a
                                            href={`https://wa.me/${intlPhone}?text=${msg}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 active:scale-[0.97]"
                                          >
                                            <MessageCircle className="w-3 h-3" />
                                            <span>WhatsApp</span>
                                          </a>
                                          <a
                                            href={`tel:${c.phone}`}
                                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-[11px] inline-flex items-center gap-1 active:scale-[0.97]"
                                          >
                                            <Phone className="w-3 h-3" />
                                            <span>Call</span>
                                          </a>
                                        </div>
                                      ) : (
                                        <span className="text-slate-400">—</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {/* TAB 6: HISTORICAL ATTENDANCE TREND */}
            {activeTab === 'TREND' && data?.trendHistory && (
              <div className="space-y-3">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-blue-600" />
                  <span>Sunday-by-Sunday Attendance Trend</span>
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {data.trendHistory.map((item) => (
                    <div
                      key={item.dateKey}
                      className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-4 shadow-xs text-center space-y-1"
                    >
                      <p className="text-xs text-slate-500 font-semibold">{item.formattedDate}</p>
                      <div className="text-2xl font-extrabold text-blue-600">{item.count}</div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Attendees</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
