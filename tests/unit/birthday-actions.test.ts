import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockPrisma } from '../helpers/prisma-mock';

vi.mock('@/lib/prisma', () => ({
  prisma: mockPrisma,
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

import {
  getBirthdayDashboardAction,
  triggerBirthdayCronAction,
  dispatchManualBirthdayAlertAction,
} from '@/app/actions/birthdays';

describe('Birthday Server Actions (app/actions/birthdays.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. getBirthdayDashboardAction', () => {
    it('returns structured metrics and celebrants across all 12 months', async () => {
      mockPrisma.church.findFirst.mockResolvedValue({ id: 'church-1', name: 'RCCG Test Zone' });
      mockPrisma.person.findMany.mockResolvedValue([
        {
          id: 'p-1',
          firstName: 'Bukola',
          lastName: 'Saraki',
          phone: '08023456789',
          phoneLast4: '6789',
          category: 'YOUTH',
          subCategory: 'MEDIA_UNIT',
          fellowship: 'YOUTH',
          isWorker: true,
          isPicz: false,
          birthDay: 14,
          birthMonth: 11,
          dateOfBirth: null,
          birthdayLogs: [],
        },
      ]);

      const result = await getBirthdayDashboardAction();

      expect(result.success).toBe(true);
      expect(result.metrics).toBeDefined();
      expect(result.celebrants.length).toBe(1);
      expect(result.celebrants[0]?.fullName).toBe('Bukola Saraki');
      expect(result.celebrants[0]?.fellowship).toBe('YOUTH');
      expect(result.celebrants[0]?.isWorker).toBe(true);
      expect(result.celebrants[0]?.birthMonth).toBe(11);
      expect(result.celebrants[0]?.birthDay).toBe(14);
      expect(result.celebrants[0]?.deterministicGreeting).toBeDefined();
      expect(result.celebrants[0]?.waMeGreetingUrl).toContain('wa.me');
    });

    it('filters celebrants by search query', async () => {
      mockPrisma.church.findFirst.mockResolvedValue({ id: 'church-1', name: 'RCCG Test Zone' });
      mockPrisma.person.findMany.mockResolvedValue([
        {
          id: 'p-1',
          firstName: 'Bukola',
          lastName: 'Saraki',
          phone: '08023456789',
          phoneLast4: '6789',
          category: 'YOUTH',
          subCategory: 'MEDIA_UNIT',
          photoUrl: null,
          birthDay: 14,
          birthMonth: 11,
          dateOfBirth: null,
          birthdayLogs: [],
        },
        {
          id: 'p-2',
          firstName: 'Emeka',
          lastName: 'Okonkwo',
          phone: '08099998888',
          phoneLast4: '8888',
          category: 'YOUTH',
          subCategory: 'CHOIR',
          photoUrl: null,
          birthDay: 18,
          birthMonth: 11,
          dateOfBirth: null,
          birthdayLogs: [],
        },
      ]);
      mockPrisma.birthdayReminderLog.findMany.mockResolvedValue([]);
      mockPrisma.birthdayReminderLog.count.mockResolvedValue(0);

      const result = await getBirthdayDashboardAction({ searchQuery: 'Okonkwo' });

      expect(result.success).toBe(true);
      expect(result.celebrants.length).toBe(1);
      expect(result.celebrants[0]?.fullName).toBe('Emeka Okonkwo');
    });
  });

  describe('2. triggerBirthdayCronAction', () => {
    it('manually executes birthday pipeline and revalidates paths', async () => {
      mockPrisma.church.findFirst.mockResolvedValue({ id: 'church-1', name: 'RCCG Test Zone' });
      mockPrisma.person.findMany.mockResolvedValue([]);

      const result = await triggerBirthdayCronAction();

      expect(result.success).toBe(true);
      expect(result.message).toContain('Birthday pipeline executed');
    });
  });

  describe('3. dispatchManualBirthdayAlertAction', () => {
    it('dispatches manual DAY_OF_CELEBRATION log and upserts BirthdayReminderLog', async () => {
      mockPrisma.person.findUnique.mockResolvedValue({
        id: 'p-1',
        firstName: 'Daniel',
        lastName: 'Ajayi',
        phone: '08012345678',
        subCategory: 'USHERING',
        birthMonth: 8,
        birthDay: 22,
      });
      mockPrisma.birthdayReminderLog.upsert.mockResolvedValue({ id: 'log-upserted' });

      const res = await dispatchManualBirthdayAlertAction({
        personId: 'p-1',
        type: 'DAY_OF_CELEBRATION',
      });

      expect(res.success).toBe(true);
      expect(mockPrisma.birthdayReminderLog.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            personId_year_type: expect.objectContaining({
              personId: 'p-1',
              type: 'DAY_OF_CELEBRATION',
            }),
          }),
        })
      );
    });

    it('dispatches manual direct member DM and generates waMe link', async () => {
      mockPrisma.person.findUnique.mockResolvedValue({
        id: 'p-1',
        firstName: 'Daniel',
        lastName: 'Ajayi',
        phone: '08012345678',
        subCategory: 'USHERING',
        birthMonth: 8,
        birthDay: 22,
        photoUrl: null,
      });
      mockPrisma.church.findFirst.mockResolvedValue({ name: 'RCCG Test' });
      mockPrisma.birthdayReminderLog.upsert.mockResolvedValue({ id: 'log-upserted' });

      const res = await dispatchManualBirthdayAlertAction({
        personId: 'p-1',
        type: 'DIRECT_MEMBER_DM',
      });

      expect(res.success).toBe(true);
      expect(res.waMeUrl).toBeDefined();
    });
  });
});
