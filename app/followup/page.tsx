'use client';

import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  startTransition,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  HeartHandshake,
  Cake,
  CalendarDays,
  RefreshCw,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { surfaceEntranceVariants } from '@/lib/motion';
import {
  getFollowUpRadarDashboardAction,
  triggerRadarSyncAction,
  RadarMetrics,
  RadarFilterType,
  FollowUpMemberQueueItem,
  MandatedOutcome,
} from '../actions/followup';
import {
  getBirthdayDashboardAction,
  BirthdayCelebrantItem,
} from '../actions/birthdays';
import FollowUpHeader from '../components/followup/FollowUpHeader';
import EscalationBanner from '../components/followup/EscalationBanner';
import RadarOverview from '../components/followup/RadarOverview';
import MemberFollowUpCard from '../components/followup/MemberFollowUpCard';
import BirthdayCalendar from '../components/birthdays/BirthdayCalendar';
import BirthdayTable from '../components/birthdays/BirthdayTable';
import Toast from '../components/Toast';

const emptySubscribe = () => () => {};

type ActiveTab = 'outreach' | 'birthdays';
type CongregationFilterType = 'ALL' | 'YOUTH' | 'ADULT' | 'WORKERS';

const CONGREGATION_FILTERS: { id: CongregationFilterType; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'YOUTH', label: 'Youth' },
  { id: 'ADULT', label: 'Adult' },
  { id: 'WORKERS', label: 'Workers' },
];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getLagosTodayFallback() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return {
    year: Number(map.year) || new Date().getFullYear(),
    month: Number(map.month) || new Date().getMonth() + 1,
    day: Number(map.day) || new Date().getDate(),
  };
}

function matchesCongregationFilter(
  item: { fellowship: string; isWorker: boolean },
  filter: CongregationFilterType
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'WORKERS') return item.isWorker;
  if (filter === 'ADULT') return item.fellowship === 'MENS' || item.fellowship === 'WOMENS';
  return item.fellowship === filter;
}

export default function FollowUpDashboardPage() {
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const fallbackToday = useMemo(() => getLagosTodayFallback(), []);

  // Top-level tab state (Outreach & First-Timers vs Birthdays)
  const [activeTab, setActiveTab] = useState<ActiveTab>('outreach');
  const [fellowshipFilter, setFellowshipFilter] = useState<CongregationFilterType>('ALL');

  // Volunteer Caller Identity
  const [callerName, setCallerName] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('rccg_caller_name') || '';
    }
    return '';
  });

  // Outreach Dashboard Data State
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [metrics, setMetrics] = useState<RadarMetrics>({
    missed1WeekCount: 0,
    missed2WeeksCount: 0,
    firstTimers72hCount: 0,
    escalatedCount: 0,
    totalActiveMembers: 0,
    lastUpdatedWat: 'WAT',
  });
  const [members, setMembers] = useState<FollowUpMemberQueueItem[]>([]);
  const [activeFilter, setActiveFilter] = useState<RadarFilterType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Birthdays Dashboard Data State
  const [birthdaysLoading, setBirthdaysLoading] = useState(false);
  const [birthdaysLoaded, setBirthdaysLoaded] = useState(false);
  const [allCelebrants, setAllCelebrants] = useState<BirthdayCelebrantItem[]>([]);
  const [todayDate, setTodayDate] = useState(fallbackToday);
  const [isLast7DaysOfMonth, setIsLast7DaysOfMonth] = useState(() => {
    const daysInMonth = new Date(Date.UTC(fallbackToday.year, fallbackToday.month, 0)).getUTCDate();
    return daysInMonth - fallbackToday.day < 7;
  });
  const [viewYear, setViewYear] = useState(fallbackToday.year);
  const [viewMonth, setViewMonth] = useState(fallbackToday.month);
  const [selectedDay, setSelectedDay] = useState<{ month: number; day: number } | null>(null);
  const [showAllMonths, setShowAllMonths] = useState(false);

  // Toast Feedback
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    title?: string;
    message: string;
  } | null>(null);

  // Read ?tab=birthdays on load
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'birthdays') {
      const timer = window.setTimeout(() => {
        setActiveTab('birthdays');
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, []);

  // Fetch Outreach Data
  const loadDashboardData = useCallback(
    async (filter: RadarFilterType, search?: string) => {
      setLoading(true);
      try {
        const res = await getFollowUpRadarDashboardAction({
          filter,
          searchQuery: search ?? searchQuery,
        });

        if (res.success) {
          setMetrics(res.metrics);
          setMembers(res.members);
        } else {
          setToast({
            type: 'error',
            message: res.error || 'Could not load the follow-up list.',
          });
        }
      } catch {
        setToast({
          type: 'error',
          message: 'Could not connect to database.',
        });
      } finally {
        setLoading(false);
      }
    },
    [searchQuery]
  );

  // Fetch Birthdays Data
  const loadBirthdays = useCallback(async () => {
    setBirthdaysLoading(true);
    try {
      const res = await getBirthdayDashboardAction({ timeframe: 'ALL' });
      if (res.success) {
        setAllCelebrants(res.celebrants);
        if (res.metrics.currentYear && res.metrics.currentMonth && res.metrics.currentDay) {
          setTodayDate({
            year: res.metrics.currentYear,
            month: res.metrics.currentMonth,
            day: res.metrics.currentDay,
          });
        }
        if (typeof res.metrics.isLast7DaysOfMonth === 'boolean') {
          setIsLast7DaysOfMonth(res.metrics.isLast7DaysOfMonth);
        }
        setBirthdaysLoaded(true);
      } else {
        setToast({
          type: 'error',
          message: res.error || 'Failed to load birthdays.',
        });
      }
    } catch {
      setToast({
        type: 'error',
        message: 'Could not connect to database.',
      });
    } finally {
      setBirthdaysLoading(false);
    }
  }, []);

  // Initial Outreach Fetch on Mount
  useEffect(() => {
    let ignore = false;

    Promise.resolve().then(() => {
      if (!ignore) setLoading(true);
    });

    getFollowUpRadarDashboardAction({ filter: 'ALL' })
      .then((res) => {
        if (!ignore) {
          if (res.success) {
            setMetrics(res.metrics);
            setMembers(res.members);
          }
          setLoading(false);
        }
      })
      .catch(() => {
        if (!ignore) {
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, []);

  // Lazy-load birthdays when Birthdays tab is active
  useEffect(() => {
    if (activeTab === 'birthdays' && !birthdaysLoaded && !birthdaysLoading) {
      const timer = window.setTimeout(() => {
        void loadBirthdays();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [activeTab, birthdaysLoaded, birthdaysLoading, loadBirthdays]);

  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (tab === 'birthdays') {
        url.searchParams.set('tab', 'birthdays');
      } else {
        url.searchParams.delete('tab');
      }
      window.history.replaceState({}, '', url.toString());
    }
  };

  // Update caller name in localStorage
  const handleCallerNameChange = (name: string) => {
    setCallerName(name);
    if (typeof window !== 'undefined') {
      localStorage.setItem('rccg_caller_name', name);
    }
  };

  // Handle Active Filter Change
  const handleFilterChange = (filter: RadarFilterType) => {
    setActiveFilter(filter);
    startTransition(() => {
      loadDashboardData(filter, searchQuery);
    });
  };

  // Handle Search Change
  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    if (activeTab === 'outreach') {
      startTransition(() => {
        loadDashboardData(activeFilter, query);
      });
    }
  };

  // Handle Refresh Trigger
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (activeTab === 'birthdays') {
        await loadBirthdays();
        setToast({
          type: 'success',
          title: 'Birthdays refreshed',
          message: 'Birthday schedule is up to date.',
        });
      } else {
        const res = await triggerRadarSyncAction();
        if (res.success) {
          setMetrics(res.metrics);
          const newCount = res.tasksCreated ?? 0;
          setToast({
            type: 'success',
            title: 'Follow-up list refreshed',
            message:
              newCount > 0
                ? `Found ${newCount} new ${newCount === 1 ? 'person' : 'people'} to follow up with.`
                : 'Everyone is up to date.',
          });
          await loadDashboardData(activeFilter, searchQuery);
        } else {
          setToast({
            type: 'error',
            message: res.error || 'Could not refresh the list.',
          });
        }
      }
    } catch {
      setToast({
        type: 'error',
        message: 'Could not refresh data.',
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  // Handle Member Outcome Logged
  const handleOutcomeLogged = (personId: string, outcome: MandatedOutcome) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.personId === personId
          ? {
              ...m,
              taskStatus: 'CONTACTED',
              isOverdue: false,
              recentNotes: [
                {
                  id: String(Date.now()),
                  callerName: callerName || 'Volunteer',
                  outcome,
                  note: null,
                  date: 'Just now',
                },
                ...m.recentNotes,
              ],
            }
          : m
      )
    );
  };

  // Outreach members filtered by Congregation/Worker pill
  const filteredOutreachMembers = useMemo(
    () => members.filter((m) => matchesCongregationFilter(m, fellowshipFilter)),
    [members, fellowshipFilter]
  );

  // Birthdays filtered by Congregation/Worker pill
  const congregationCelebrants = useMemo(
    () => allCelebrants.filter((c) => matchesCongregationFilter(c, fellowshipFilter)),
    [allCelebrants, fellowshipFilter]
  );

  // 7-Day Upcoming Birthdays (Today through next 7 days)
  const upcoming7DaysCelebrants = useMemo(
    () =>
      congregationCelebrants
        .filter((c) => c.daysUntil >= 0 && c.daysUntil <= 7)
        .sort((a, b) => a.daysUntil - b.daysUntil),
    [congregationCelebrants]
  );

  const nextMonthNumber = todayDate.month === 12 ? 1 : todayDate.month + 1;
  const nextMonthName = MONTH_NAMES[nextMonthNumber - 1];
  const nextMonthCelebrants = useMemo(
    () =>
      congregationCelebrants
        .filter((c) => c.birthMonth === nextMonthNumber)
        .sort((a, b) => a.birthDay - b.birthDay),
    [congregationCelebrants, nextMonthNumber]
  );

  const filteredTableCelebrants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = congregationCelebrants;

    if (q) {
      list = list.filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          c.formattedPhone.includes(q) ||
          c.phoneLast4.includes(q)
      );
      return [...list].sort((a, b) =>
        a.birthMonth !== b.birthMonth ? a.birthMonth - b.birthMonth : a.birthDay - b.birthDay
      );
    }

    if (selectedDay) {
      return list
        .filter((c) => c.birthMonth === selectedDay.month && c.birthDay === selectedDay.day)
        .sort((a, b) => a.fullName.localeCompare(b.fullName));
    }

    if (!showAllMonths) {
      return list
        .filter((c) => c.birthMonth === viewMonth)
        .sort((a, b) => a.birthDay - b.birthDay);
    }

    return [...list].sort((a, b) =>
      a.birthMonth !== b.birthMonth ? a.birthMonth - b.birthMonth : a.birthDay - b.birthDay
    );
  }, [congregationCelebrants, searchQuery, selectedDay, showAllMonths, viewMonth]);

  const birthdayTableTitle = useMemo(() => {
    if (searchQuery.trim()) {
      return `Search Results for "${searchQuery.trim()}"`;
    }
    if (selectedDay) {
      return `Birthdays on ${MONTH_NAMES[selectedDay.month - 1]} ${selectedDay.day}`;
    }
    if (!showAllMonths) {
      return `${MONTH_NAMES[viewMonth - 1]} Birthdays`;
    }
    return 'All Birthdays';
  }, [searchQuery, selectedDay, showAllMonths, viewMonth]);

  const handlePrevMonth = () => {
    setSelectedDay(null);
    setShowAllMonths(false);
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setSelectedDay(null);
    setShowAllMonths(false);
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectMonth = (month: number) => {
    setSelectedDay(null);
    setShowAllMonths(false);
    setViewMonth(month);
  };

  const handleSelectDay = (month: number, day: number) => {
    setShowAllMonths(false);
    if (selectedDay && selectedDay.month === month && selectedDay.day === day) {
      setSelectedDay(null);
    } else {
      setSelectedDay({ month, day });
    }
  };

  const handleResetToToday = () => {
    setViewYear(todayDate.year);
    setViewMonth(todayDate.month);
    setSelectedDay(null);
    setShowAllMonths(false);
  };

  if (!mounted) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-8 h-8 border-3 border-blue-900 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col selection:bg-blue-100 selection:text-blue-950">
      {/* Toast Feedback */}
      {toast && (
        <Toast
          type={toast.type}
          title={toast.title}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Main Header */}
      <FollowUpHeader
        callerName={callerName}
        onCallerNameChange={handleCallerNameChange}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing || (activeTab === 'birthdays' && birthdaysLoading)}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
      />

      {/* Top Navigation Tabs + Congregation Filter Pills */}
      <div className="w-full bg-white border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* 2 Clean Top Tabs */}
          <div
            role="tablist"
            aria-label="Follow-Up Workspace Sections"
            className="inline-flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200/80 self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'outreach'}
              onClick={() => handleTabChange('outreach')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                activeTab === 'outreach'
                  ? 'bg-blue-950 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
              }`}
            >
              <HeartHandshake className="w-4 h-4 shrink-0" />
              <span>Outreach &amp; First-Timers</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'birthdays'}
              onClick={() => handleTabChange('birthdays')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                activeTab === 'birthdays'
                  ? 'bg-blue-950 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
              }`}
            >
              <Cake className="w-4 h-4 shrink-0" />
              <span>Birthdays</span>
            </button>
          </div>

          {/* All | Youth | Adult | Workers Filter Pills */}
          <div
            role="group"
            aria-label="Filter by congregation group"
            className="flex items-center gap-1.5 flex-wrap"
          >
            {CONGREGATION_FILTERS.map((pill) => {
              const isSelected = fellowshipFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFellowshipFilter(pill.id)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:text-slate-950'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content Workspace */}
      {activeTab === 'outreach' ? (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
          {/* Youth President Escalation Alert Banner */}
          <EscalationBanner
            escalatedCount={metrics.escalatedCount}
            onViewEscalated={() => handleFilterChange('ESCALATED')}
          />

          {/* 3 Interactive Radar Metric Cards */}
          <RadarOverview
            metrics={metrics}
            activeFilter={activeFilter}
            onFilterChange={handleFilterChange}
          />

          {/* Active Filter Queue Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-extrabold text-slate-950">
                {activeFilter === 'ALL' && 'All Absent Members & First-Timers'}
                {activeFilter === 'MISSED_1_WEEK' && 'Missed 1 Sunday'}
                {activeFilter === 'MISSED_2_WEEKS' && 'Missed 2 Consecutive Sundays'}
                {activeFilter === 'FIRST_TIMER_72H' && 'First-Timers'}
                {activeFilter === 'ESCALATED' && 'Needs Attention'}
              </h2>
              <span className="text-xs font-bold text-slate-600 bg-slate-200/80 px-2 py-0.5 rounded-full">
                {filteredOutreachMembers.length}{' '}
                {filteredOutreachMembers.length === 1 ? 'member' : 'members'}
              </span>
            </div>

            <div className="text-xs text-slate-600">
              Send WhatsApp DM or Call Member, then record outcome for Youth President
            </div>
          </div>

          {/* Member Queue Cards */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <div className="w-8 h-8 border-3 border-blue-900 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs font-bold text-slate-700">
                Loading follow-up list...
              </span>
            </div>
          ) : filteredOutreachMembers.length === 0 ? (
            <motion.div
              {...surfaceEntranceVariants}
              className="w-full bg-white border border-slate-200/90 rounded-3xl p-12 text-center flex flex-col items-center justify-center gap-3 shadow-2xs"
            >
              <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-800">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-extrabold text-slate-950">
                All Clear for this Category!
              </h3>
              <p className="text-xs text-slate-600 max-w-md">
                {searchQuery
                  ? `No members found matching "${searchQuery}". Try clearing search.`
                  : 'No members currently pending follow-up in this segment. Glory to God!'}
              </p>
              {(searchQuery || fellowshipFilter !== 'ALL') && (
                <div className="flex items-center gap-3">
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => handleSearchChange('')}
                      className="mt-2 text-xs font-bold text-blue-900 hover:underline min-h-[44px] px-3 flex items-center cursor-pointer"
                    >
                      Clear Search Filter
                    </button>
                  )}
                  {fellowshipFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setFellowshipFilter('ALL')}
                      className="mt-2 text-xs font-bold text-blue-900 hover:underline min-h-[44px] px-3 flex items-center cursor-pointer"
                    >
                      Show All Groups
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          ) : (
            <div className="space-y-4">
              {filteredOutreachMembers.map((member) => (
                <MemberFollowUpCard
                  key={`${member.personId}-${member.taskId || 'new'}`}
                  member={member}
                  callerName={callerName}
                  onOutcomeLogged={handleOutcomeLogged}
                  onToast={setToast}
                />
              ))}
            </div>
          )}
        </main>
      ) : (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {/* Calendar + Single Monthly Birthday List (no repeated sections) */}
          {birthdaysLoading && allCelebrants.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2">
              <RefreshCw className="w-6 h-6 text-slate-600 animate-spin" />
              <p className="text-xs font-medium text-slate-700">Loading birthdays...</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4">
                <BirthdayCalendar
                  viewYear={viewYear}
                  viewMonth={viewMonth}
                  todayYear={todayDate.year}
                  todayMonth={todayDate.month}
                  todayDay={todayDate.day}
                  selectedDay={selectedDay}
                  celebrants={congregationCelebrants}
                  onPrevMonth={handlePrevMonth}
                  onNextMonth={handleNextMonth}
                  onSelectMonth={handleSelectMonth}
                  onSelectDay={handleSelectDay}
                  onResetToToday={handleResetToToday}
                />
              </div>

              <div className="lg:col-span-8">
                <BirthdayTable
                  title={birthdayTableTitle}
                  celebrants={filteredTableCelebrants}
                  emptyMessage={
                    searchQuery.trim()
                      ? `No birthday matches "${searchQuery.trim()}".`
                      : selectedDay
                        ? `No birthdays on ${MONTH_NAMES[selectedDay.month - 1]} ${selectedDay.day}.`
                        : `No birthdays in ${MONTH_NAMES[viewMonth - 1]}.`
                  }
                  headerAction={
                    <div className="flex items-center gap-2 flex-wrap">
                      {selectedDay && (
                        <button
                          type="button"
                          onClick={() => setSelectedDay(null)}
                          className="h-11 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                        >
                          Clear day
                        </button>
                      )}
                      {!searchQuery.trim() && !selectedDay && (
                        <button
                          type="button"
                          onClick={() => setShowAllMonths((v) => !v)}
                          className={`h-11 px-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                            showAllMonths
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {showAllMonths
                            ? `Show ${MONTH_NAMES[viewMonth - 1]} Only`
                            : 'View All Months'}
                        </button>
                      )}
                    </div>
                  }
                />
              </div>
            </div>
          )}
        </main>
      )}

      {/* Footer Nav */}
      <footer className="w-full border-t border-slate-200 bg-white py-4 mt-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col gap-2 text-xs text-slate-600">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap justify-center">
              <span className="font-bold text-slate-900">RCCG Jesus Covenant Zone</span>
              <span>•</span>
              <span>Zero-Forgotten-Member Follow-Up Engine</span>
            </div>
            <div className="flex items-center gap-4">
              <Link
                href="/"
                className="hover:text-slate-950 font-bold hover:underline min-h-[44px] inline-flex items-center px-2"
              >
                Back to Home
              </Link>
            </div>
          </div>
          <p className="text-xs italic text-slate-500 text-center">
            &ldquo;Be sure you know the condition of your flocks...&rdquo; (Proverbs 27:23)
          </p>
        </div>
      </footer>
    </div>
  );
}
