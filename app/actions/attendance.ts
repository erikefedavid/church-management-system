'use server';

import { cookies, headers } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { isWithinChurchGeofence } from '@/lib/geo';
import { sanitizeText } from '@/lib/utils';
import {
  getActiveChurchService,
  getNigerianDateMidnight,
  getNigerianDateString,
  getNigerianTimeInfo,
  isFirstSundayOfMonth,
} from '@/lib/service-resolver';
import { CheckInMethod, Fellowship, PersonCategory, PersonStatus, ServiceSchedule, DayOfWeek } from '@prisma/client';
import { NextUpcomingService } from '@/lib/service-resolver';
import { renderTemplate } from '@/lib/template-engine';

const publicRateLimitMap = new Map<string, { count: number; resetAt: number }>();

async function checkPublicRateLimit(bucket: string, maxRequests: number, windowMs = 60_000): Promise<boolean> {
  try {
    const h = await headers();
    const ip =
      h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      h.get('x-real-ip')?.trim() ||
      'unknown';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const entry = publicRateLimitMap.get(key);
    if (!entry || now > entry.resetAt) {
      publicRateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (entry.count >= maxRequests) {
      return false;
    }
    entry.count += 1;
    return true;
  } catch {
    return true;
  }
}

export interface CheckedInPassInfo {
  personId: string;
  personName: string;
  serviceId: string;
  serviceName: string;
  time: string;
}

export type ActiveServiceResponse =
  | {
      success: true;
      church: {
        id: string;
        name: string;
        latitude: number;
        longitude: number;
        geofenceRadius: number;
      };
      activeService: ServiceSchedule | null;
      todayServices: ServiceSchedule[];
      concurrentServices?: ServiceSchedule[];
      currentDay: DayOfWeek;
      currentTimeString: string;
      portalSubtitle?: string;
      isLiveNow?: boolean;
      isOvertime?: boolean;
      nigerianTimeFormatted?: string;
      nextUpcomingService?: NextUpcomingService | null;
      isFirstSunday?: boolean;
      isThirdSaturday?: boolean;
      sundayLabel?: string | null;
      checkedInPass?: CheckedInPassInfo | null;
      error?: undefined;
    }
  | {
      success: false;
      error: string;
      church?: undefined;
      activeService?: undefined;
      todayServices?: undefined;
      currentDay?: undefined;
      currentTimeString?: undefined;
    };

/**
 * 1. Resolves the active service for today and current time.
 */
export async function getActiveServiceAction(overrideTime?: string): Promise<ActiveServiceResponse> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const church = await prisma.church.findFirst();
      if (!church) {
        return { success: false, error: 'No church found. Please seed the database.' };
      }

      const serviceResult = await getActiveChurchService(church.id, new Date(), overrideTime);

      // Check if this device already checked in today via HTTP-only rccg_device_pass cookie
      let checkedInPass: CheckedInPassInfo | null = null;
      try {
        const cookieStore = await cookies();
        const rawDeviceCookie = cookieStore.get('rccg_device_pass')?.value;
        if (rawDeviceCookie) {
          const parsedCookie = JSON.parse(rawDeviceCookie) as {
            personId?: string;
            serviceId?: string;
            date?: string;
          };
          const todayWATString = getNigerianDateString();
          if (
            parsedCookie.date === todayWATString &&
            parsedCookie.personId &&
            parsedCookie.serviceId
          ) {
            const todayWAT = getNigerianDateMidnight();
            const existingRecord = await prisma.attendanceRecord.findFirst({
              where: {
                personId: parsedCookie.personId,
                serviceScheduleId: parsedCookie.serviceId,
                date: todayWAT,
              },
              include: {
                person: { select: { id: true, title: true, firstName: true, lastName: true } },
                serviceSchedule: { select: { id: true, name: true } },
              },
            });

            if (existingRecord) {
              const nameParts = [
                existingRecord.person.title,
                existingRecord.person.firstName,
                existingRecord.person.lastName,
              ].filter(Boolean);
              const exactTime = new Date(existingRecord.createdAt).toLocaleTimeString('en-US', {
                timeZone: 'Africa/Lagos',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
              });
              checkedInPass = {
                personId: existingRecord.person.id,
                personName: nameParts.join(' '),
                serviceId: existingRecord.serviceSchedule.id,
                serviceName: existingRecord.serviceSchedule.name,
                time: exactTime,
              };
            }
          }
        }
      } catch {
        // Ignore outside request scope or malformed cookie
      }

      return {
        success: true,
        church: {
          id: church.id,
          name: church.name,
          latitude: church.latitude,
          longitude: church.longitude,
          geofenceRadius: church.geofenceRadius,
        },
        ...serviceResult,
        checkedInPass,
      };
    } catch (error) {
      console.warn(`Attempt ${attempt} to resolve active church service encountered:`, error);
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
  }

  // Resilient fallback so church attendance portal remains operational
  try {
    const fallbackChurch = await prisma.church.findFirst();
    if (fallbackChurch) {
      const fallbackSchedule = await prisma.serviceSchedule.findFirst({
        where: { churchId: fallbackChurch.id },
      });
      return {
        success: true,
        church: {
          id: fallbackChurch.id,
          name: fallbackChurch.name,
          latitude: fallbackChurch.latitude,
          longitude: fallbackChurch.longitude,
          geofenceRadius: fallbackChurch.geofenceRadius,
        },
        activeService: null,
        todayServices: fallbackSchedule ? [fallbackSchedule] : [],
        currentDay: 'SUNDAY',
        currentTimeString: '09:00',
        portalSubtitle: 'Attendance Portal (Off-Hours)',
        isLiveNow: false,
      };
    }
  } catch (fallbackError) {
    console.error('Critical fallback error in getActiveServiceAction:', fallbackError);
  }

  return { success: false, error: 'Unable to connect to church portal.' };
}

/**
 * 2. Look up members by the last 4 digits of their phone with collision support.
 */
export async function lookupByPhoneSuffix(phoneSuffix: string) {
  try {
    const allowed = await checkPublicRateLimit('lookup', 30, 60_000);
    if (!allowed) {
      return { success: false, error: 'Too many lookup requests. Please wait a minute.', count: 0, members: [] };
    }

    const cleanDigits = (phoneSuffix || '').replace(/\D/g, '');
    if (cleanDigits.length !== 4) {
      return { success: false, error: 'Please enter exactly 4 digits.', count: 0, members: [] };
    }

    const church = await prisma.church.findFirst();
    if (!church) {
      return { success: false, error: 'Church not found.', count: 0, members: [] };
    }

    const members = await prisma.person.findMany({
      where: {
        churchId: church.id,
        isActive: true,
        OR: [
          { phoneLast4: cleanDigits },
          { phone: { endsWith: cleanDigits } },
        ],
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phoneLast4: true,
        category: true,
        subCategory: true,
        status: true,
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 25,
    });

    return {
      success: true,
      count: members.length,
      members,
    };
  } catch (error) {
    console.error('Error looking up member by phone suffix:', error);
    return { success: false, error: 'Failed to lookup member.', count: 0, members: [] };
  }
}

// Backward-compatible alias
export const lookupMemberByLast4Action = lookupByPhoneSuffix;

/**
 * 3. Look up a single member by their unique Person ID (used by QR scanner).
 */
export async function lookupMemberByIdAction(personId: string) {
  try {
    const cleanId = sanitizeText(personId, 64);
    if (!cleanId) {
      return { success: false, error: 'Invalid member ID.' };
    }

    const member = await prisma.person.findUnique({
      where: { id: cleanId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phoneLast4: true,
        category: true,
        subCategory: true,
        status: true,
      },
    });

    if (!member) {
      return { success: false, error: 'Member not found.' };
    }

    return {
      success: true,
      member,
    };
  } catch (error) {
    console.error('Error looking up member by ID:', error);
    return { success: false, error: 'Failed to find member.' };
  }
}

/**
 * 4. Register Attendance with Geofencing, Duplicate Prevention, and Workers' Routing.
 */
export type RegisterAttendanceResult =
  | {
      success: true;
      alreadyCheckedIn: false;
      isEarlyBird: boolean;
      serviceId: string;
      serviceName: string;
      personId: string;
      personName: string;
      message: string;
      error?: undefined;
      distanceMeters?: number;
    }
  | {
      success: false;
      alreadyCheckedIn?: boolean;
      error: string;
      distanceMeters?: number;
      serviceId?: string;
      serviceName?: string;
      personId?: undefined;
      personName?: undefined;
      isEarlyBird?: undefined;
      message?: undefined;
    };

export interface RegisterAttendanceParams {
  personId: string;
  latitude?: number;
  longitude?: number;
  method: 'QR' | 'LOOKUP_4DIGIT' | 'ONE_TAP';
  serviceScheduleId?: string;
  subClass?: string;
}

export async function registerAttendance({
  personId,
  latitude,
  longitude,
  method = 'LOOKUP_4DIGIT',
  serviceScheduleId,
  subClass,
}: RegisterAttendanceParams): Promise<RegisterAttendanceResult> {
  try {
    const church = await prisma.church.findFirst();
    if (!church) {
      return { success: false, error: 'Church configuration not found.' };
    }

    // 1. Server-Side Geofence Enforcement
    if (latitude === undefined || longitude === undefined) {
      return {
        success: false,
        error: 'Location permission is required to confirm you are on church premises.',
      };
    }

    const geoCheck = isWithinChurchGeofence(
      { latitude, longitude },
      { latitude: church.latitude, longitude: church.longitude },
      church.geofenceRadius || 150
    );

    if (!geoCheck.isAllowed) {
      return {
        success: false,
        error: `Check-in rejected: You are ${geoCheck.distanceMeters}m away from church premises. Must be within ${church.geofenceRadius || 150}m.`,
        distanceMeters: geoCheck.distanceMeters,
      };
    }

    // 2. Resolve & Enforce Live Target Service (15-min closing window & auto-switch)
    let targetScheduleId = serviceScheduleId;

    if (!targetScheduleId) {
      const activeResult = await getActiveChurchService(church.id, new Date());
      if (activeResult.activeService) {
        targetScheduleId = activeResult.activeService.id;
      } else {
        return {
          success: false,
          error: 'No church service is currently in session. Please check in during service hours.',
        };
      }
    } else {
      const activeResult = await getActiveChurchService(church.id, new Date());
      const allowedIds = new Set<string>([
        ...(activeResult.activeService ? [activeResult.activeService.id] : []),
        ...(activeResult.concurrentServices?.map((s) => s.id) ?? []),
      ]);
      if (!allowedIds.has(targetScheduleId)) {
        return {
          success: false,
          error: activeResult.activeService
            ? `Check-in has switched to ${activeResult.activeService.name}. Please refresh and try again.`
            : 'Attendance portal is closed (check-in closes 15 minutes after service ends).',
        };
      }
    }

    const [person, targetSchedule] = await Promise.all([
      prisma.person.findUnique({ where: { id: personId } }),
      prisma.serviceSchedule.findUnique({ where: { id: targetScheduleId } }),
    ]);

    if (!person || !targetSchedule) {
      return { success: false, error: 'Member or Service Schedule not found.' };
    }

    // 3. Workers' Meeting Integrity Routing
    let actualScheduleId = targetSchedule.id;
    let actualSchedule = targetSchedule;
    let isEarlyBird = false;

    if (targetSchedule.name.toLowerCase().includes('workers')) {
      const isWorker =
        person.category === 'WORKER' ||
        person.subCategory === 'WORKER' ||
        person.subCategory === 'YOUTH_WORKER' ||
        person.subCategory === 'ADULT_WORKER';

      if (!isWorker) {
        const ngTime = getNigerianTimeInfo();
        const isFirstSunday = isFirstSundayOfMonth(ngTime.dayOfMonth, targetSchedule.dayOfWeek);
        const nextService = await prisma.serviceSchedule.findFirst({
          where: {
            churchId: church.id,
            dayOfWeek: targetSchedule.dayOfWeek,
            startTime: { gt: targetSchedule.startTime },
            ...(isFirstSunday
              ? {
                  name: { contains: 'Thanksgiving', mode: 'insensitive' },
                }
              : {
                  NOT: { name: { contains: 'Thanksgiving', mode: 'insensitive' } },
                }),
          },
          orderBy: { startTime: 'asc' },
        });

        if (nextService) {
          actualScheduleId = nextService.id;
          actualSchedule = nextService;
          isEarlyBird = true;
        }
      }
    }

    // 4. WAT Africa/Lagos Duplicate & Single-Device Cookie Prevention
    const todayWAT = getNigerianDateMidnight();
    const todayWATString = getNigerianDateString();

    try {
      const cookieStore = await cookies();
      const rawDeviceCookie = cookieStore.get('rccg_device_pass')?.value;
      if (rawDeviceCookie) {
        const parsedCookie = JSON.parse(rawDeviceCookie) as {
          personId?: string;
          serviceId?: string;
          date?: string;
        };
        if (
          parsedCookie.date === todayWATString &&
          parsedCookie.serviceId === actualScheduleId &&
          parsedCookie.personId &&
          parsedCookie.personId !== personId
        ) {
          return {
            success: false,
            alreadyCheckedIn: true,
            error: 'This device has already marked attendance for this service today.',
            serviceId: actualSchedule.id,
            serviceName: actualSchedule.name,
          };
        }
      }
    } catch {
      // Ignore outside Next.js request context (e.g. unit tests)
    }

    const existing = await prisma.attendanceRecord.findFirst({
      where: {
        personId,
        serviceScheduleId: actualScheduleId,
        date: todayWAT,
      },
    });

    if (existing) {
      return {
        success: false,
        alreadyCheckedIn: true,
        error: isEarlyBird
          ? `Early arrival already recorded! You are already checked in for ${actualSchedule.name} today.`
          : `Attendance already recorded! You have already marked your attendance for ${actualSchedule.name} today.`,
        serviceId: actualSchedule.id,
        serviceName: actualSchedule.name,
      };
    }

    // Map method parameter to database CheckInMethod enum
    const dbMethod =
      method === 'QR' || method === 'LOOKUP_4DIGIT' || method === 'ONE_TAP'
        ? CheckInMethod.QR_SELF
        : CheckInMethod.QR_SELF;

    // 5. Database Record Creation with Concurrency Handling
    const record = await prisma.attendanceRecord.create({
      data: {
        churchId: church.id,
        personId,
        serviceScheduleId: actualScheduleId,
        date: todayWAT,
        subClass: subClass || null,
        method: dbMethod,
      },
      include: {
        person: true,
        serviceSchedule: true,
      },
    });

    try {
      const cookieStore = await cookies();
      cookieStore.set(
        'rccg_device_pass',
        JSON.stringify({
          personId: record.person.id,
          serviceId: actualSchedule.id,
          date: todayWATString,
        }),
        {
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
          path: '/',
          maxAge: 60 * 60 * 12,
        }
      );
    } catch {
      // Ignore outside Next.js request context (e.g. unit tests)
    }

    return {
      success: true,
      alreadyCheckedIn: false,
      isEarlyBird,
      serviceId: actualSchedule.id,
      serviceName: actualSchedule.name,
      personId: record.person.id,
      personName: `${record.person.firstName} ${record.person.lastName || ''}`.trim(),
      message: isEarlyBird
        ? `Early arrival confirmed! Welcome, ${record.person.firstName}. Your attendance has been logged for ${actualSchedule.name}.`
        : `Welcome, ${record.person.firstName}! You have been checked in for ${record.serviceSchedule.name}.`,
    };
  } catch (error: unknown) {
    const errObj = error as { code?: string };
    if (errObj?.code === 'P2002') {
      return {
        success: false,
        alreadyCheckedIn: true,
        error: 'Attendance already recorded for this service today.',
      };
    }
    console.error('Error during registerAttendance:', error);
    return { success: false, error: 'Failed to record attendance.' };
  }
}

// Backward-compatible alias
export async function selfCheckInAction(params: {
  personId: string;
  serviceScheduleId: string;
  subClass?: string;
  userLatitude?: number;
  userLongitude?: number;
}) {
  return registerAttendance({
    personId: params.personId,
    serviceScheduleId: params.serviceScheduleId,
    subClass: params.subClass,
    latitude: params.userLatitude,
    longitude: params.userLongitude,
    method: 'LOOKUP_4DIGIT',
  });
}

export type RegisterFirstTimerResult =
  | {
      success: true;
      alreadyCheckedIn: false;
      isEarlyBird: boolean;
      serviceId: string;
      serviceName: string;
      personId: string;
      personName: string;
      message: string;
      error?: undefined;
    }
  | {
      success: false;
      alreadyCheckedIn?: boolean;
      error: string;
      personId?: string;
      distanceMeters?: number;
      serviceId?: string;
      serviceName?: string;
      personName?: undefined;
      isEarlyBird?: undefined;
      message?: undefined;
    };

/**
 * 5. Register a First-Timer on the spot and mark attendance.
 */
export async function registerFirstTimerAction({
  firstName,
  lastName,
  phone,
  expectedLast4,
  category = PersonCategory.YOUTH,
  fellowship,
  serviceScheduleId,
  subClass,
  userLatitude,
  userLongitude,
}: {
  firstName: string;
  lastName: string;
  phone: string;
  expectedLast4?: string;
  category?: PersonCategory;
  fellowship?: Fellowship;
  serviceScheduleId?: string;
  subClass?: string;
  userLatitude?: number;
  userLongitude?: number;
}): Promise<RegisterFirstTimerResult> {
  try {
    const allowed = await checkPublicRateLimit('first_timer', 10, 60_000);
    if (!allowed) {
      return { success: false, error: 'Too many requests. Please wait a minute before trying again.' };
    }

    const church = await prisma.church.findFirst();
    if (!church) {
      return { success: false, error: 'Church not found.' };
    }

    const cleanFirstName = sanitizeText(firstName, 60);
    const cleanLastName = sanitizeText(lastName, 60);
    if (!cleanFirstName) {
      return { success: false, error: 'Please enter your first name.' };
    }

    // Clean phone number: extract numeric digits only (strictly 11 digits)
    const cleanPhone = (phone || '').trim().replace(/\D/g, '');
    if (cleanPhone.length !== 11) {
      return { success: false, error: 'Please enter a valid 11-digit Nigerian phone number.' };
    }
    const phoneLast4 = cleanPhone.slice(-4);
    const cleanExpectedLast4 = (expectedLast4 || '').replace(/\D/g, '');
    if (cleanExpectedLast4.length === 4 && phoneLast4 !== cleanExpectedLast4) {
      return {
        success: false,
        error: `Phone number must end with ${cleanExpectedLast4} (the 4 digits you entered).`,
      };
    }

    // Enforce sanctuary geofence BEFORE creating any DB record (prevents remote bot DB flooding)
    if (userLatitude === undefined || userLongitude === undefined) {
      return {
        success: false,
        error: 'Location permission is required to confirm you are on church premises.',
      };
    }

    const geoCheck = isWithinChurchGeofence(
      { latitude: userLatitude, longitude: userLongitude },
      { latitude: church.latitude, longitude: church.longitude },
      church.geofenceRadius || 150
    );

    if (!geoCheck.isAllowed) {
      return {
        success: false,
        error: `Check-in rejected: You are ${geoCheck.distanceMeters}m away from church premises. Must be within ${church.geofenceRadius || 150}m.`,
        distanceMeters: geoCheck.distanceMeters,
      };
    }

    const resolvedFellowship: Fellowship = fellowship ?? Fellowship.YOUTH;
    const resolvedCategory: PersonCategory = fellowship
      ? fellowship === Fellowship.YOUTH
        ? PersonCategory.YOUTH
        : PersonCategory.ADULT
      : category;
    const resolvedSubCategory = resolvedCategory === PersonCategory.YOUTH ? 'YOUTH' : 'ADULT';

    // Check if this phone already exists
    let person = await prisma.person.findFirst({
      where: {
        churchId: church.id,
        phone: cleanPhone,
      },
    });

    if (!person) {
      // Create new First-Timer record
      person = await prisma.person.create({
        data: {
          churchId: church.id,
          firstName: cleanFirstName,
          lastName: cleanLastName || '(First-Timer)',
          phone: cleanPhone,
          phoneLast4: phoneLast4,
          category: resolvedCategory,
          subCategory: resolvedSubCategory,
          fellowship: resolvedFellowship,
          status: PersonStatus.FIRST_TIMER,
        },
      });
    }

    // Now mark their attendance using our registerAttendance
    const checkInResult = await registerAttendance({
      personId: person.id,
      serviceScheduleId,
      subClass,
      latitude: userLatitude,
      longitude: userLongitude,
      method: 'LOOKUP_4DIGIT',
    });

    if (!checkInResult.success) {
      return {
        success: false,
        alreadyCheckedIn: checkInResult.alreadyCheckedIn,
        error: checkInResult.error || 'Failed to record attendance.',
        personId: person.id,
        distanceMeters: checkInResult.distanceMeters,
      };
    }

    // Immediately ensure an open FollowUpTask exists so /followup and /admin see new First-Timers right away
    const existingOpenTask = await prisma.followUpTask.findFirst({
      where: {
        personId: person.id,
        status: { in: ['PENDING', 'ESCALATED'] },
      },
      select: { id: true },
    });

    if (!existingOpenTask) {
      const dueDate = new Date(Date.now() + 72 * 60 * 60 * 1000);
      const rendered = renderTemplate('FIRST_TIMER_72H', {
        firstName: person.firstName,
        lastName: person.lastName,
        fullName: `${person.firstName} ${person.lastName}`.trim(),
        phone: person.phone,
        department: person.subCategory || resolvedCategory,
        category: resolvedCategory,
        churchName: church.name || 'RCCG Jesus Covenant Zone',
      });

      await prisma.followUpTask.create({
        data: {
          personId: person.id,
          reason: 'FIRST_TIMER',
          status: 'PENDING',
          dueDate,
          aiDraftNote: rendered.text,
        },
      });
    }

    return {
      success: true,
      alreadyCheckedIn: false,
      isEarlyBird: checkInResult.isEarlyBird,
      serviceId: checkInResult.serviceId,
      serviceName: checkInResult.serviceName,
      personId: person.id,
      personName: checkInResult.personName,
      message: checkInResult.message,
    };
  } catch (error) {
    console.error('Error registering first timer:', error);
    return { success: false, error: 'Failed to register first timer.' };
  }
}

/**
 * 6. Quick dev helper to verify recorded attendance in DB
 */
export async function getRecentAttendanceStatsAction() {
  try {
    const today = getNigerianDateMidnight();

    const count = await prisma.attendanceRecord.count({
      where: { date: today },
    });

    const recent = await prisma.attendanceRecord.findMany({
      where: { date: today },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: {
        person: {
          select: { firstName: true, lastName: true, phoneLast4: true, category: true },
        },
        serviceSchedule: {
          select: { name: true },
        },
      },
    });

    return {
      success: true,
      count,
      recent: recent.map((r) => ({
        id: r.id,
        name: `${r.person.firstName} ${r.person.lastName || ''}`.trim(),
        phoneLast4: r.person.phoneLast4,
        service: r.serviceSchedule.name,
        time: new Date(r.createdAt).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      })),
    };
  } catch (error) {
    console.error('Error fetching recent attendance stats:', error);
    return { success: false, count: 0, recent: [] };
  }
}
