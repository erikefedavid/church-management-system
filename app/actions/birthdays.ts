'use server';

import { revalidatePath } from 'next/cache';
import { Fellowship } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getNigerianTimeInfo } from '@/lib/service-resolver';
import { renderTemplate, formatBirthdayDate, generateTailoredBirthdayGreeting } from '@/lib/template-engine';
import { dispatchDirectMessage, generateWaMeLink, normalizePhoneNumber } from '@/lib/direct-dispatch';
import { runBirthdayPipeline, calculateDaysUntilBirthday } from '@/lib/birthday-engine';
import { requireStaffSession } from './auth';

export type BirthdayTimeframeFilter =
  | 'ALL'
  | 'TODAY'
  | 'TOMORROW'
  | 'NEXT_7_DAYS'
  | 'THIS_MONTH';

export interface BirthdayMetrics {
  todayCount: number;
  tomorrowCount: number;
  next7DaysCount: number;
  monthCount: number;
  totalCelebrantsThisYear: number;
  lastUpdatedWat: string;
  currentYear?: number;
  currentMonth?: number;
  currentDay?: number;
  isLast7DaysOfMonth?: boolean;
}

export interface BirthdayCelebrantItem {
  personId: string;
  title?: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  formattedPhone: string;
  phoneLast4: string;
  category: string;
  subCategory: string | null;
  fellowship: Fellowship;
  isWorker: boolean;
  isPicz: boolean;
  department: string;
  birthDay: number;
  birthMonth: number;
  birthDateFormatted: string;
  daysUntil: number;
  isToday: boolean;
  isTomorrow: boolean;
  dayOfLog?: {
    id: string;
    status: string;
    sentAt: string;
  } | null;
  deterministicGreeting: string;
  waMeGreetingUrl: string;
}

export interface BirthdayDashboardResponse {
  success: boolean;
  metrics: BirthdayMetrics;
  celebrants: BirthdayCelebrantItem[];
  error?: string;
}

/**
 * 1. Fetch Birthday Dashboard Metrics, Celebrant Queue & Recent Logs
 */
export async function getBirthdayDashboardAction(filters: {
  timeframe?: BirthdayTimeframeFilter;
  searchQuery?: string;
} = {}): Promise<BirthdayDashboardResponse> {
  try {
    const auth = await requireStaffSession(['FOLLOWUP', 'MEDIA', 'ADMIN']);
    if (!auth.authorized) {
      return {
        success: false,
        metrics: {
          todayCount: 0,
          tomorrowCount: 0,
          next7DaysCount: 0,
          monthCount: 0,
          totalCelebrantsThisYear: 0,
          lastUpdatedWat: '',
        },
        celebrants: [],
        error: auth.error || 'Unauthorized staff access.',
      };
    }

    const ngTime = getNigerianTimeInfo();
    const currentYear = ngTime.year;
    const currentMonth = ngTime.month;
    const currentDay = ngTime.dayOfMonth;

    // Fetch active church
    const church = await prisma.church.findFirst();

    // Query active members with birthday info
    const people = await prisma.person.findMany({
      where: {
        isActive: true,
        ...(church ? { churchId: church.id } : {}),
        OR: [
          { AND: [{ birthDay: { not: null } }, { birthMonth: { not: null } }] },
          { dateOfBirth: { not: null } },
        ],
      },
      include: {
        birthdayLogs: {
          where: { year: currentYear },
        },
      },
      orderBy: [{ birthMonth: 'asc' }, { birthDay: 'asc' }],
    });

    let todayCount = 0;
    let tomorrowCount = 0;
    let next7DaysCount = 0;
    let monthCount = 0;

    const formattedCelebrants: BirthdayCelebrantItem[] = [];

    for (const p of people) {
      let bMonth = p.birthMonth;
      let bDay = p.birthDay;

      if ((!bMonth || !bDay) && p.dateOfBirth) {
        const dob = new Date(p.dateOfBirth);
        bMonth = dob.getUTCMonth() + 1;
        bDay = dob.getUTCDate();
      }

      if (!bMonth || !bDay) continue;

      const daysUntil = calculateDaysUntilBirthday(bMonth, bDay, currentMonth, currentDay, currentYear);
      const isToday = daysUntil === 0;
      const isTomorrow = daysUntil === 1;
      const isNext7Days = daysUntil >= 0 && daysUntil <= 7;
      const isThisMonth = bMonth === currentMonth;

      if (isToday) todayCount++;
      if (isTomorrow) tomorrowCount++;
      if (isNext7Days) next7DaysCount++;
      if (isThisMonth) monthCount++;

      const dayOfLog = p.birthdayLogs.find((l) => l.type === 'DAY_OF_CELEBRATION') || null;

      const normPhone = normalizePhoneNumber(p.phone);
      const dept = p.status === 'FIRST_TIMER' ? 'First-Timer' : 'Youth Member';
      const birthDateFormatted = formatBirthdayDate(bMonth, bDay);

      // Pre-render 0-token role- & title-tailored celebratory message
      const greetingText = generateTailoredBirthdayGreeting({
        title: p.title,
        firstName: p.firstName,
        lastName: p.lastName,
        fullName: `${p.firstName} ${p.lastName}`,
        phone: p.phone,
        department: dept,
        subCategory: p.subCategory,
        category: p.category,
        fellowship: p.fellowship ?? 'YOUTH',
        isWorker: Boolean(p.isWorker),
        isPicz: Boolean(p.isPicz),
        birthDateFormatted,
        churchName: church?.name || 'RCCG Jesus Covenant Zone',
      });

      const waMeUrl = generateWaMeLink(normPhone.digitsOnly, greetingText);
      const displayFullName = [p.title, p.firstName, p.lastName].filter(Boolean).join(' ').trim();

      formattedCelebrants.push({
        personId: p.id,
        title: p.title ?? null,
        firstName: p.firstName,
        lastName: p.lastName,
        fullName: displayFullName,
        phone: p.phone,
        formattedPhone: normPhone.formattedNational || p.phone,
        phoneLast4: p.phoneLast4,
        category: p.category,
        subCategory: p.subCategory,
        fellowship: p.fellowship ?? 'YOUTH',
        isWorker: Boolean(p.isWorker),
        isPicz: Boolean(p.isPicz),
        department: dept,
        birthDay: bDay,
        birthMonth: bMonth,
        birthDateFormatted,
        daysUntil,
        isToday,
        isTomorrow,
        dayOfLog: dayOfLog
          ? {
              id: dayOfLog.id,
              status: dayOfLog.status,
              sentAt: dayOfLog.sentAt.toISOString(),
            }
          : null,
        deterministicGreeting: greetingText,
        waMeGreetingUrl: waMeUrl,
      });
    }

    // Filter celebrants by timeframe
    const activeTimeframe = filters.timeframe || 'ALL';
    let filtered = formattedCelebrants;

    switch (activeTimeframe) {
      case 'TODAY':
        filtered = formattedCelebrants.filter((c) => c.isToday);
        break;
      case 'TOMORROW':
        filtered = formattedCelebrants.filter((c) => c.isTomorrow);
        break;
      case 'NEXT_7_DAYS':
        filtered = formattedCelebrants.filter((c) => c.daysUntil >= 0 && c.daysUntil <= 7);
        break;
      case 'THIS_MONTH':
        filtered = formattedCelebrants.filter((c) => c.birthMonth === currentMonth && c.daysUntil <= 31);
        break;
      case 'ALL':
      default:
        break;
    }

    // Apply search query filter
    const query = (filters.searchQuery || '').trim().toLowerCase();
    if (query) {
      filtered = filtered.filter(
        (c) =>
          c.fullName.toLowerCase().includes(query) ||
          c.phone.includes(query) ||
          c.phoneLast4.includes(query) ||
          c.department.toLowerCase().includes(query)
      );
    }

    // Sort by daysUntil asc
    filtered.sort((a, b) => a.daysUntil - b.daysUntil);

    const daysInCurrentMonth = new Date(Date.UTC(currentYear, currentMonth, 0)).getUTCDate();
    const isLast7DaysOfMonth = daysInCurrentMonth - currentDay < 7;

    return {
      success: true,
      metrics: {
        todayCount,
        tomorrowCount,
        next7DaysCount,
        monthCount,
        totalCelebrantsThisYear: formattedCelebrants.length,
        lastUpdatedWat: `${ngTime.formatted12Hour} WAT`,
        currentYear,
        currentMonth,
        currentDay,
        isLast7DaysOfMonth,
      },
      celebrants: filtered,
    };
  } catch (error) {
    console.error('Error in getBirthdayDashboardAction:', error);
    return {
      success: false,
      metrics: {
        todayCount: 0,
        tomorrowCount: 0,
        next7DaysCount: 0,
        monthCount: 0,
        totalCelebrantsThisYear: 0,
        lastUpdatedWat: '',
      },
      celebrants: [],
      error: error instanceof Error ? error.message : 'Failed to retrieve birthday dashboard',
    };
  }
}

/**
 * 2. Manual Trigger for Birthday Daily Pipeline (T-1 Media + Day-Of DMs)
 */
export async function triggerBirthdayCronAction(): Promise<{
  success: boolean;
  message: string;
  telemetry?: unknown;
  error?: string;
}> {
  try {
    const auth = await requireStaffSession(['FOLLOWUP', 'MEDIA', 'ADMIN']);
    if (!auth.authorized) {
      return { success: false, message: '', error: auth.error || 'Unauthorized staff access.' };
    }

    const pipelineResult = await runBirthdayPipeline();
    revalidatePath('/birthdays');
    revalidatePath('/followup');

    const t1Sent = pipelineResult.tMinus1.mediaAlertsSent;
    const dayOfDms = pipelineResult.dayOf.memberDmsSent;

    return {
      success: true,
      message: `Birthday pipeline executed: ${t1Sent} T-1 flyer alerts dispatched, ${dayOfDms} day-of greetings sent.`,
      telemetry: pipelineResult,
    };
  } catch (error) {
    console.error('Error triggering birthday cron action:', error);
    return {
      success: false,
      message: '',
      error: error instanceof Error ? error.message : 'Failed to trigger birthday pipeline',
    };
  }
}

/**
 * 3. Manual 1-Click Dispatch or Resend Alert
 */
export async function dispatchManualBirthdayAlertAction(params: {
  personId: string;
  type: 'DAY_OF_CELEBRATION' | 'DIRECT_MEMBER_DM';
}): Promise<{
  success: boolean;
  message: string;
  waMeUrl?: string;
  error?: string;
}> {
  try {
    const auth = await requireStaffSession(['FOLLOWUP', 'MEDIA', 'ADMIN']);
    if (!auth.authorized) {
      return { success: false, message: '', error: auth.error || 'Unauthorized staff access.' };
    }

    const ngTime = getNigerianTimeInfo();
    const person = await prisma.person.findUnique({
      where: { id: params.personId },
    });

    if (!person) {
      return { success: false, message: '', error: 'Member not found.' };
    }

    const dept = person.status === 'FIRST_TIMER' ? 'First-Timer' : 'Youth Member';
    const birthDateFormatted = formatBirthdayDate(person.birthMonth, person.birthDay);

    if (params.type === 'DIRECT_MEMBER_DM') {
      const church = await prisma.church.findFirst();
      const greeting = renderTemplate('BIRTHDAY_DAY_OF_DM', {
        firstName: person.firstName,
        lastName: person.lastName,
        fullName: `${person.firstName} ${person.lastName}`.trim(),
        department: dept,
        subCategory: person.subCategory,
        category: person.category,
        birthDateFormatted,
        churchName: church?.name || 'RCCG Jesus Covenant Zone',
      });

      const dispatchResult = await dispatchDirectMessage({
        to: person.phone,
        body: greeting.text,
        channel: 'AUTO',
        recipientName: `${person.firstName} ${person.lastName}`.trim(),
      });

      await prisma.birthdayReminderLog.upsert({
        where: {
          personId_year_type: {
            personId: person.id,
            year: ngTime.year,
            type: 'DAY_OF_CELEBRATION',
          },
        },
        create: {
          personId: person.id,
          year: ngTime.year,
          type: 'DAY_OF_CELEBRATION',
          status: dispatchResult.status === 'DELIVERED' ? 'SENT' : 'ACKNOWLEDGED',
        },
        update: {
          status: dispatchResult.status === 'DELIVERED' ? 'SENT' : 'ACKNOWLEDGED',
          sentAt: new Date(),
        },
      });

      revalidatePath('/birthdays');
    revalidatePath('/followup');
      return {
        success: dispatchResult.success,
        message: `Birthday greeting processed via ${dispatchResult.provider} (${dispatchResult.status}).`,
        waMeUrl: dispatchResult.waMeUrl,
      };
    }

    if (params.type === 'DAY_OF_CELEBRATION') {
      await prisma.birthdayReminderLog.upsert({
        where: {
          personId_year_type: {
            personId: person.id,
            year: ngTime.year,
            type: 'DAY_OF_CELEBRATION',
          },
        },
        create: {
          personId: person.id,
          year: ngTime.year,
          type: 'DAY_OF_CELEBRATION',
          status: 'SENT',
        },
        update: {
          status: 'SENT',
          sentAt: new Date(),
        },
      });

      revalidatePath('/birthdays');
    revalidatePath('/followup');
      return {
        success: true,
        message: `Day-of celebration logged for ${person.firstName}.`,
      };
    }

    return { success: false, message: '', error: 'Unsupported alert type.' };
  } catch (error) {
    console.error('Error dispatching manual birthday alert:', error);
    return {
      success: false,
      message: '',
      error: error instanceof Error ? error.message : 'Dispatch failed',
    };
  }
}
