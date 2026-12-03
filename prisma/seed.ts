import { PrismaClient, DayOfWeek, PersonStatus, PersonCategory, Fellowship, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

async function connectWithRetry(retries = 5, delayMs = 3000) {
  for (let i = 1; i <= retries; i++) {
    try {
      console.log(`Connecting to database (attempt ${i}/${retries})...`);
      await prisma.$connect();
      console.log('✅ Connected to database successfully!');
      return;
    } catch (err: any) {
      console.warn(`Connection attempt ${i} failed: ${err.message}`);
      if (i === retries) throw err;
      console.log(`Waiting ${delayMs / 1000}s for Neon compute to resume...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

async function main() {
  console.log('🌱 Starting comprehensive church test database seed...');
  await connectWithRetry();

  // 1. Upsert Church Profile
  const churchCoords = {
    latitude: 6.5244,
    longitude: 3.3792,
    geofenceRadius: 150,
  };

  const existingChurch = await prisma.church.findFirst();
  const church = existingChurch
    ? await prisma.church.update({
        where: { id: existingChurch.id },
        data: {
          name: 'RCCG Jesus Covenant Zone',
          ...churchCoords,
        },
      })
    : await prisma.church.create({
        data: {
          name: 'RCCG Jesus Covenant Zone',
          ...churchCoords,
        },
      });

  console.log(`✅ Church: ${church.name} (${church.id}) at (${church.latitude}, ${church.longitude})`);

  // 2. Upsert Staff Accounts
  await prisma.user.upsert({
    where: { email: 'pastor@gracechurch.com' },
    update: { churchId: church.id },
    create: {
      churchId: church.id,
      name: 'Pastor Michael (Youth Pastor)',
      email: 'pastor@gracechurch.com',
      passwordHash: 'password123',
      role: UserRole.PASTOR,
    },
  });

  await prisma.user.upsert({
    where: { email: 'usher@gracechurch.com' },
    update: { churchId: church.id },
    create: {
      churchId: church.id,
      name: 'Brother David (Head Usher)',
      email: 'usher@gracechurch.com',
      passwordHash: 'password123',
      role: UserRole.USHER,
    },
  });

  // 3. Service Schedules
  const serviceConfigs = [
    { name: "Workers' Meeting", dayOfWeek: DayOfWeek.SUNDAY, startTime: '07:00', endTime: '08:00', hasSubClasses: false },
    { name: 'First Service', dayOfWeek: DayOfWeek.SUNDAY, startTime: '08:00', endTime: '09:15', hasSubClasses: false },
    { name: 'Sunday School', dayOfWeek: DayOfWeek.SUNDAY, startTime: '09:00', endTime: '09:50', hasSubClasses: true },
    { name: 'Second Service', dayOfWeek: DayOfWeek.SUNDAY, startTime: '10:00', endTime: '12:00', hasSubClasses: false },
    { name: 'Digging Deep', dayOfWeek: DayOfWeek.TUESDAY, startTime: '17:00', endTime: '18:30', hasSubClasses: false },
    { name: 'Faith Clinic', dayOfWeek: DayOfWeek.THURSDAY, startTime: '17:00', endTime: '18:30', hasSubClasses: false },
  ];

  const createdServices: Record<string, string> = {};
  for (const svc of serviceConfigs) {
    const existing = await prisma.serviceSchedule.findFirst({
      where: { churchId: church.id, name: svc.name, dayOfWeek: svc.dayOfWeek },
    });
    if (existing) {
      createdServices[svc.name] = existing.id;
    } else {
      const created = await prisma.serviceSchedule.create({
        data: { churchId: church.id, ...svc },
      });
      createdServices[svc.name] = created.id;
    }
  }

  // Determine current Nigerian calendar date for dynamic test birthdays
  const now = new Date();
  const todayDay = now.getDate();
  const todayMonth = now.getMonth() + 1; // 1-12

  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowDay = tomorrow.getDate();
  const tomorrowMonth = tomorrow.getMonth() + 1;

  const inFourDays = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);
  const inFourDaysDay = inFourDays.getDate();
  const inFourDaysMonth = inFourDays.getMonth() + 1;

  // 4. Full Congregation Sample Members (PICZ, Men, Women, Youth, Workers, First-Timers)
  const sampleMembers = [
    // PICZ & Wife
    {
      firstName: 'Pastor Sunday',
      lastName: 'Adeyemi',
      phone: '08030000001',
      phoneLast4: '0001',
      birthDay: 12,
      birthMonth: 5,
      category: PersonCategory.ADULT,
      fellowship: Fellowship.MENS,
      isWorker: true,
      isPicz: true,
      subCategory: 'ADULT_WORKER',
      status: PersonStatus.MEMBER,
    },
    {
      firstName: 'Pastor (Mrs) Grace',
      lastName: 'Adeyemi',
      phone: '08030000002',
      phoneLast4: '0002',
      birthDay: 24,
      birthMonth: 7,
      category: PersonCategory.ADULT,
      fellowship: Fellowship.WOMENS,
      isWorker: true,
      isPicz: true,
      subCategory: 'ADULT_WORKER',
      status: PersonStatus.MEMBER,
    },
    // Men's Fellowship
    {
      firstName: 'Elder Babatunde',
      lastName: 'Ojo',
      phone: '08031110011',
      phoneLast4: '0011',
      birthDay: 9,
      birthMonth: 3,
      category: PersonCategory.ADULT,
      fellowship: Fellowship.MENS,
      isWorker: true,
      isPicz: false,
      subCategory: 'ADULT_WORKER',
      status: PersonStatus.MEMBER,
    },
    {
      firstName: 'Kunle',
      lastName: 'Balogun',
      phone: '08051110022',
      phoneLast4: '0022',
      birthDay: 19,
      birthMonth: 10,
      category: PersonCategory.ADULT,
      fellowship: Fellowship.MENS,
      isWorker: false,
      isPicz: false,
      subCategory: 'ADULT',
      status: PersonStatus.MEMBER,
    },
    {
      firstName: 'Femi',
      lastName: 'Olatunji',
      phone: '08091110033',
      phoneLast4: '0033',
      birthDay: 3,
      birthMonth: 6,
      category: PersonCategory.ADULT,
      fellowship: Fellowship.MENS,
      isWorker: false,
      isPicz: false,
      subCategory: 'ADULT',
      status: PersonStatus.MEMBER,
    },
    // Women's Fellowship
    {
      firstName: 'Deaconess Folake',
      lastName: 'Ogunleye',
      phone: '08022220044',
      phoneLast4: '0044',
      birthDay: 14,
      birthMonth: 1,
      category: PersonCategory.ADULT,
      fellowship: Fellowship.WOMENS,
      isWorker: true,
      isPicz: false,
      subCategory: 'ADULT_WORKER',
      status: PersonStatus.MEMBER,
    },
    {
      firstName: 'Funmi',
      lastName: 'Adebayo',
      phone: '08142220055',
      phoneLast4: '0055',
      birthDay: tomorrowDay,
      birthMonth: tomorrowMonth,
      category: PersonCategory.ADULT,
      fellowship: Fellowship.WOMENS,
      isWorker: false,
      isPicz: false,
      subCategory: 'ADULT',
      status: PersonStatus.MEMBER,
    },
    {
      firstName: 'Bose',
      lastName: 'Martins',
      phone: '08162220066',
      phoneLast4: '0066',
      birthDay: 28,
      birthMonth: 8,
      category: PersonCategory.ADULT,
      fellowship: Fellowship.WOMENS,
      isWorker: false,
      isPicz: false,
      subCategory: 'FIRST_TIMER',
      status: PersonStatus.FIRST_TIMER,
    },
    // Youth (Birthday TODAY!)
    {
      firstName: 'Toluwanimi',
      lastName: 'Adegoke',
      phone: '08130001122',
      phoneLast4: '1122',
      birthDay: todayDay,
      birthMonth: todayMonth,
      category: PersonCategory.YOUTH,
      fellowship: Fellowship.YOUTH,
      isWorker: true,
      isPicz: false,
      subCategory: 'YOUTH_WORKER',
      photoUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400',
      status: PersonStatus.MEMBER,
    },
    // Youth (Birthday TOMORROW!)
    {
      firstName: 'Chukwuebuka',
      lastName: 'Nnamdi',
      phone: '08023334455',
      phoneLast4: '4455',
      birthDay: tomorrowDay,
      birthMonth: tomorrowMonth,
      category: PersonCategory.YOUTH,
      fellowship: Fellowship.YOUTH,
      isWorker: true,
      isPicz: false,
      subCategory: 'YOUTH_WORKER',
      photoUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400',
      status: PersonStatus.MEMBER,
    },
    // Youth (Birthday in 4 days)
    {
      firstName: 'Damilola',
      lastName: 'Ogunlesi',
      phone: '07038889900',
      phoneLast4: '9900',
      birthDay: inFourDaysDay,
      birthMonth: inFourDaysMonth,
      category: PersonCategory.YOUTH,
      fellowship: Fellowship.YOUTH,
      isWorker: true,
      isPicz: false,
      subCategory: 'YOUTH_WORKER',
      photoUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400',
      status: PersonStatus.MEMBER,
    },
    // Youth Collision Test 1 (Phone ends with 4567)
    {
      firstName: 'Emmanuel',
      lastName: 'Okonkwo',
      phone: '08031234567',
      phoneLast4: '4567',
      birthDay: 15,
      birthMonth: 8,
      category: PersonCategory.YOUTH,
      fellowship: Fellowship.YOUTH,
      isWorker: true,
      isPicz: false,
      subCategory: 'YOUTH_WORKER',
      photoUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400',
      status: PersonStatus.MEMBER,
    },
    // Youth Collision Test 2 (Same last 4 digits: 4567)
    {
      firstName: 'Samuel',
      lastName: 'Oladipo',
      phone: '08087774567',
      phoneLast4: '4567',
      birthDay: 22,
      birthMonth: 4,
      category: PersonCategory.YOUTH,
      fellowship: Fellowship.YOUTH,
      isWorker: false,
      isPicz: false,
      subCategory: 'YOUTH',
      photoUrl: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400',
      status: PersonStatus.MEMBER,
    },
    // Youth Missed 1 Sunday
    {
      firstName: 'Chidinma',
      lastName: 'Adeyemi',
      phone: '08129876543',
      phoneLast4: '6543',
      birthDay: 10,
      birthMonth: 11,
      category: PersonCategory.YOUTH,
      fellowship: Fellowship.YOUTH,
      isWorker: false,
      isPicz: false,
      subCategory: 'YOUTH',
      photoUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400',
      status: PersonStatus.MEMBER,
    },
    // Youth Worker Missed 2 Consecutive Sundays
    {
      firstName: 'Tunde',
      lastName: 'Bakare',
      phone: '09051112233',
      phoneLast4: '2233',
      birthDay: 5,
      birthMonth: 2,
      category: PersonCategory.WORKER,
      fellowship: Fellowship.YOUTH,
      isWorker: true,
      isPicz: false,
      subCategory: 'YOUTH_WORKER',
      photoUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=400',
      status: PersonStatus.MEMBER,
    },
    // Youth First Timer
    {
      firstName: 'Blessing',
      lastName: 'Eze',
      phone: '08065551212',
      phoneLast4: '1212',
      birthDay: 18,
      birthMonth: 9,
      category: PersonCategory.YOUTH,
      fellowship: Fellowship.YOUTH,
      isWorker: false,
      isPicz: false,
      subCategory: 'FIRST_TIMER',
      photoUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400',
      status: PersonStatus.FIRST_TIMER,
    },
  ];

  const createdPeople: Record<string, string> = {};

  for (const m of sampleMembers) {
    const existing = await prisma.person.findFirst({
      where: { churchId: church.id, phone: m.phone },
    });
    if (existing) {
      await prisma.person.update({
        where: { id: existing.id },
        data: {
          birthDay: m.birthDay,
          birthMonth: m.birthMonth,
          photoUrl: m.photoUrl,
          category: m.category,
          fellowship: m.fellowship,
          isWorker: m.isWorker,
          isPicz: m.isPicz,
          subCategory: m.subCategory,
          status: m.status,
        },
      });
      createdPeople[m.phoneLast4] = existing.id;
    } else {
      const created = await prisma.person.create({
        data: { churchId: church.id, ...m },
      });
      createdPeople[m.phoneLast4] = created.id;
    }
  }

  // 5. Seed Historical Attendance Records
  // Provide attendance records for past Sundays so the Absence Radar detects real patterns:
  const secondServiceId = createdServices['Second Service'] || Object.values(createdServices)[0];

  if (secondServiceId) {
    const twoSundaysAgo = new Date();
    twoSundaysAgo.setDate(twoSundaysAgo.getDate() - 14);
    twoSundaysAgo.setHours(10, 30, 0, 0);

    const oneSundayAgo = new Date();
    oneSundayAgo.setDate(oneSundayAgo.getDate() - 7);
    oneSundayAgo.setHours(10, 30, 0, 0);

    // Chidinma attended 2 weeks ago, missed last week -> Missed 1 week
    const chidinmaId = createdPeople['6543'];
    if (chidinmaId) {
      await prisma.attendanceRecord.upsert({
        where: {
          personId_serviceScheduleId_date: {
            personId: chidinmaId,
            serviceScheduleId: secondServiceId,
            date: twoSundaysAgo,
          },
        },
        update: {},
        create: {
          churchId: church.id,
          personId: chidinmaId,
          serviceScheduleId: secondServiceId,
          date: twoSundaysAgo,
        },
      });
    }

    // Emmanuel & Toluwanimi attended last Sunday -> Active
    const emmanuelId = createdPeople['4567'];
    if (emmanuelId) {
      await prisma.attendanceRecord.upsert({
        where: {
          personId_serviceScheduleId_date: {
            personId: emmanuelId,
            serviceScheduleId: secondServiceId,
            date: oneSundayAgo,
          },
        },
        update: {},
        create: {
          churchId: church.id,
          personId: emmanuelId,
          serviceScheduleId: secondServiceId,
          date: oneSundayAgo,
        },
      });
    }
  }

  // 6. Seed Pending First-Timer Follow-Up Tasks & Sample Outreach Feed Logs
  const firstTimerLast4s = ['1212', '0066'];
  for (const last4 of firstTimerLast4s) {
    const pId = createdPeople[last4];
    if (!pId) continue;
    const existingTask = await prisma.followUpTask.findFirst({
      where: { personId: pId, status: { in: ['PENDING', 'ESCALATED'] } },
    });
    if (!existingTask) {
      await prisma.followUpTask.create({
        data: {
          personId: pId,
          reason: 'FIRST_TIMER',
          status: 'PENDING',
          dueDate: new Date(Date.now() + 72 * 60 * 60 * 1000),
          aiDraftNote: 'Shalom! Thank you for worshipping with us at RCCG Jesus Covenant Zone. We loved having you!',
        },
      });
    }
  }

  const chidinmaIdForLog = createdPeople['6543'];
  if (chidinmaIdForLog) {
    const existingLog = await prisma.followUpResult.findFirst({ where: { personId: chidinmaIdForLog } });
    if (!existingLog) {
      await prisma.followUpResult.create({
        data: {
          personId: chidinmaIdForLog,
          callerName: 'Sister Funmi (Follow-Up Team)',
          weekNumber: 49,
          outcome: 'Prayed With',
          note: 'Spoke with Chidinma—she travelled to Ibadan for a family wedding and will be back this Sunday.',
        },
      });
    }
  }

  const femiIdForLog = createdPeople['0033'];
  if (femiIdForLog) {
    const existingLog = await prisma.followUpResult.findFirst({ where: { personId: femiIdForLog } });
    if (!existingLog) {
      await prisma.followUpResult.create({
        data: {
          personId: femiIdForLog,
          callerName: 'Brother Kunle (Follow-Up Team)',
          weekNumber: 49,
          outcome: 'Contacted (WhatsApp)',
          note: 'Sent a warm check-in message; he confirmed he was on shift duty and asked for prayer for work.',
        },
      });
    }
  }

  console.log('🎉 Full-congregation test database seed finished successfully!');
  console.log(`- PICZ & Wife: Pastor Sunday Adeyemi (0001), Pastor (Mrs) Grace Adeyemi (0002)`);
  console.log(`- Men's Fellowship: Elder Babatunde Ojo (0011, Worker), Kunle Balogun (0022), Femi Olatunji (0033)`);
  console.log(`- Women's Fellowship: Deaconess Folake Ogunleye (0044, Worker), Funmi Adebayo (0055), Bose Martins (0066, First-Timer)`);
  console.log(`- Youth: Toluwanimi (1122, Birthday Today), Chukwuebuka (4455), Emmanuel & Samuel (4567 Collision), Blessing (1212, First-Timer)`);
}

main()
  .catch((e) => {
    console.error('❌ Error during database seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
