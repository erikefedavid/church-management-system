'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { UserPlus, ArrowLeft, Heart, ChevronDown } from 'lucide-react';
import { MOMENTUM_EASE, surfaceEntranceVariants, tactileTapProps } from '@/lib/motion';
import { PersonCategory, Fellowship } from '@prisma/client';

interface FirstTimerFormProps {
  initialPhoneDigits: string;
  isSubmitting: boolean;
  onSubmit: (formData: {
    firstName: string;
    lastName: string;
    phone: string;
    category: PersonCategory;
    fellowship: Fellowship;
  }) => void;
  onBack: () => void;
}

export default function FirstTimerForm({
  initialPhoneDigits,
  isSubmitting,
  onSubmit,
  onBack,
}: FirstTimerFormProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [ageGroup, setAgeGroup] = useState<'YOUTH' | 'ADULT'>('YOUTH');
  const [adultFellowship, setAdultFellowship] = useState<Fellowship>(Fellowship.MENS);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!firstName.trim()) {
      setError('Please enter your first name.');
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length !== 11) {
      setError('Please enter a valid 11-digit Nigerian phone number.');
      return;
    }

    const expectedLast4 = (initialPhoneDigits || '').replace(/\D/g, '');
    if (expectedLast4.length === 4 && cleanPhone.slice(-4) !== expectedLast4) {
      setError(`Your phone number must end with ${expectedLast4} (the 4 digits you entered).`);
      return;
    }

    const resolvedFellowship =
      ageGroup === 'YOUTH' ? Fellowship.YOUTH : adultFellowship;
    const resolvedCategory =
      ageGroup === 'YOUTH' ? PersonCategory.YOUTH : PersonCategory.ADULT;

    onSubmit({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: cleanPhone,
      category: resolvedCategory,
      fellowship: resolvedFellowship,
    });
  };

  return (
    <motion.div
      variants={surfaceEntranceVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="bg-white border border-slate-200/90 rounded-3xl p-5 shadow-sm space-y-4"
    >
      <div className="flex items-start gap-3 border-b border-slate-100 pb-3">
        <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
          <Heart className="w-5 h-5 text-amber-600" />
        </div>
        <div>
          <h2 className="text-base font-extrabold text-slate-950">
            Welcome to RCCG Jesus Covenant!
          </h2>
          <p className="text-xs text-slate-700 font-medium">
            We couldn&apos;t find an existing record. Please fill this quick form to register and mark your attendance.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-950">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-slate-900 mb-1">
              First Name *
            </label>
            <input
              type="text"
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="e.g. Samuel"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-950 text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-900 mb-1">
              Last Name
            </label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="e.g. Adeleke"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-950 text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-900 mb-1">
            Phone Number * (11 digits)
          </label>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={11}
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
            placeholder={`e.g. 0801234${initialPhoneDigits?.length === 4 ? initialPhoneDigits : '5678'}`}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-950 text-xs font-mono font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-600"
          />
          {initialPhoneDigits?.length === 4 && (
            <p className="text-[11px] text-slate-600 mt-1 font-medium">
              Must be 11 digits ending in <span className="font-mono font-bold text-slate-900">{initialPhoneDigits}</span>
            </p>
          )}
        </div>

        {/* 2-button Group Selector + Conditional Adult Fellowship Dropdown */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-900 mb-1.5">
              Group
            </label>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Group">
              {(
                [
                  { value: 'YOUTH', label: 'Youth' },
                  { value: 'ADULT', label: 'Adult' },
                ] as const
              ).map((option) => {
                const isSelected = ageGroup === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setAgeGroup(option.value)}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold transition-[background-color,border-color,color,transform] duration-100 active:scale-[0.97] cursor-pointer ${
                      isSelected
                        ? 'bg-blue-700 border-blue-700 text-white shadow-xs'
                        : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {ageGroup === 'ADULT' && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: MOMENTUM_EASE }}
              >
                <label
                  htmlFor="adult-fellowship-select"
                  className="block text-xs font-bold text-slate-900 mb-1"
                >
                  Adult Fellowship *
                </label>
                <div className="relative">
                  <select
                    id="adult-fellowship-select"
                    value={adultFellowship}
                    onChange={(e) => setAdultFellowship(e.target.value as Fellowship)}
                    className="w-full min-h-[44px] appearance-none px-3 pr-9 rounded-xl border border-slate-300 bg-slate-50 text-slate-950 text-xs font-semibold focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-600 cursor-pointer"
                  >
                    <option value={Fellowship.MENS}>Man</option>
                    <option value={Fellowship.WOMENS}>Woman</option>
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="w-4 h-4 text-slate-600 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Submit Button */}
        <motion.button
          type="submit"
          disabled={isSubmitting}
          className="w-full min-h-[50px] rounded-2xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm shadow-md shadow-blue-700/20 flex items-center justify-center gap-2 disabled:opacity-60 transition-[background-color,transform] cursor-pointer"
          {...tactileTapProps}
        >
          {isSubmitting ? (
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Registering & Marking Attendance...</span>
            </span>
          ) : (
            <>
              <UserPlus className="w-4 h-4 text-white" />
              <span>Register & Check-In</span>
            </>
          )}
        </motion.button>
      </form>

      <motion.button
        type="button"
        onClick={onBack}
        disabled={isSubmitting}
        className="w-full min-h-[44px] flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
        {...tactileTapProps}
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to 4-Digit Lookup</span>
      </motion.button>
    </motion.div>
  );
}
