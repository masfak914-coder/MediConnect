import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  addCalendarDays,
  getServiceBookingCalendarAnchorDate,
  getServiceBookingDateRange,
  isPreviousServiceBookingWeekAvailable,
  isServiceBookingDateAllowed,
} from '@/data/serviceBookingSchedule';
import { Colors, Radius, Spacing } from '@/constants/theme';
import type { ServiceBookingSettings } from '@/types/models';

type Props = {
  settings: ServiceBookingSettings | null | undefined;
  selectedDate?: string;
  disabled?: boolean;
  onSelectDate: (date: string) => void;
};

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function monthLabel(date: string) {
  return new Date(`${monthStart(date)}T12:00:00Z`).toLocaleDateString('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function weekStart(date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return addCalendarDays(date, -((weekday + 6) % 7));
}

function monthDayCount(date: string) {
  const [year, month] = date.slice(0, 7).split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function nextMonth(date: string, offset: number) {
  const [year, month] = date.slice(0, 7).split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

export function ServiceBookingCalendar({ settings, selectedDate, disabled, onSelectDate }: Props) {
  const [mode, setMode] = useState<'week' | 'month'>('month');
  const [monthOverride, setMonthOverride] = useState<string | undefined>(undefined);
  const [weekOverride, setWeekOverride] = useState<string | undefined>(undefined);

  if (!settings) {
    return (
      <View style={styles.unavailable}>
        <Text style={styles.unavailableText}>Calendar unavailable until booking settings load.</Text>
      </View>
    );
  }

  const range = getServiceBookingDateRange(settings);
  const anchorDate = getServiceBookingCalendarAnchorDate(selectedDate, range.startDate);
  const visibleMonth = monthOverride ?? monthStart(anchorDate);
  const visibleWeek = weekOverride ?? weekStart(anchorDate);

  const choose = (date: string) => {
    if (!disabled && isServiceBookingDateAllowed(date, settings)) {
      onSelectDate(date);
      setMonthOverride(monthStart(date));
      setWeekOverride(weekStart(date));
    }
  };
  const previousWeekAvailable = isPreviousServiceBookingWeekAvailable(visibleWeek, range.startDate);
  const nextWeekAvailable = addCalendarDays(visibleWeek, 7) <= range.endDate;
  const previousMonthAvailable = visibleMonth.slice(0, 7) > range.startDate.slice(0, 7);
  const nextMonthAvailable = visibleMonth.slice(0, 7) < range.endDate.slice(0, 7);
  const monthDayCountValue = monthDayCount(visibleMonth);
  const [year, month] = visibleMonth.slice(0, 7).split('-').map(Number);
  const firstDayOffset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const monthDates = [
    ...Array.from({ length: firstDayOffset }, () => null),
    ...Array.from({ length: monthDayCountValue }, (_, index) =>
      `${year}-${String(month).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`),
  ];
  while (monthDates.length % 7) monthDates.push(null);

  return (
    <View style={styles.calendar}>
      <View style={styles.modeRow}>
        {(['week', 'month'] as const).map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === value }}
            onPress={() => setMode(value)}
            style={[styles.modeButton, mode === value ? styles.modeSelected : undefined]}
          >
            <Text style={[styles.modeText, mode === value ? styles.selectedText : undefined]}>
              {value === 'week' ? 'Week' : 'Month'}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.monthHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'week' ? 'Previous week' : 'Previous month'}
          accessibilityState={{ disabled: mode === 'week' ? !previousWeekAvailable : !previousMonthAvailable }}
          disabled={disabled || (mode === 'week' ? !previousWeekAvailable : !previousMonthAvailable)}
          onPress={() => mode === 'week'
            ? setWeekOverride((date) => addCalendarDays(date ?? weekStart(anchorDate), -7))
            : setMonthOverride((date) => nextMonth(date ?? monthStart(anchorDate), -1))}
          style={styles.arrowButton}
        >
          <Text style={styles.arrow}>‹</Text>
        </Pressable>
        <Text style={styles.monthTitle}>
          {mode === 'week'
            ? `${new Date(`${visibleWeek}T12:00:00Z`).toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' })} – ${new Date(`${addCalendarDays(visibleWeek, 6)}T12:00:00Z`).toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`
            : monthLabel(visibleMonth)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'week' ? 'Next week' : 'Next month'}
          accessibilityState={{ disabled: mode === 'week' ? !nextWeekAvailable : !nextMonthAvailable }}
          disabled={disabled || (mode === 'week' ? !nextWeekAvailable : !nextMonthAvailable)}
          onPress={() => mode === 'week'
            ? setWeekOverride((date) => addCalendarDays(date ?? weekStart(anchorDate), 7))
            : setMonthOverride((date) => nextMonth(date ?? monthStart(anchorDate), 1))}
          style={styles.arrowButton}
        >
          <Text style={styles.arrow}>›</Text>
        </Pressable>
      </View>
      <View style={styles.grid}>
        {weekdays.map((day) => <Text key={day} style={styles.weekday}>{day}</Text>)}
        {(mode === 'week'
          ? Array.from({ length: 7 }, (_, index) => addCalendarDays(visibleWeek, index))
          : monthDates
        ).map((date, index) => date ? (
          <Pressable
            key={date}
            accessibilityRole="button"
            accessibilityLabel={new Date(`${date}T12:00:00Z`).toLocaleDateString('en', { dateStyle: 'full', timeZone: 'UTC' })}
            accessibilityState={{ selected: selectedDate === date, disabled: disabled || !isServiceBookingDateAllowed(date, settings) }}
            disabled={disabled || !isServiceBookingDateAllowed(date, settings)}
            onPress={() => choose(date)}
            style={[
              styles.day,
              selectedDate === date ? styles.daySelected : undefined,
              !isServiceBookingDateAllowed(date, settings) ? styles.dayDisabled : undefined,
            ]}
          >
            <Text style={[
              styles.dayNumber,
              selectedDate === date ? styles.selectedText : undefined,
              !isServiceBookingDateAllowed(date, settings) ? styles.disabledText : undefined,
            ]}>{Number(date.slice(-2))}</Text>
          </Pressable>
        ) : <View key={`empty-${index}`} style={styles.day} />)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  unavailable: { padding: Spacing.three, borderRadius: Radius.medium, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  unavailableText: { color: Colors.muted, fontSize: 14, lineHeight: 20 },
  calendar: { gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.medium, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  modeRow: { flexDirection: 'row', gap: Spacing.two },
  modeButton: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.small, borderWidth: 1, borderColor: Colors.border },
  modeSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  modeText: { color: Colors.navy, fontWeight: '700' },
  selectedText: { color: Colors.white },
  monthHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthTitle: { color: Colors.navy, fontSize: 16, fontWeight: '700' },
  arrowButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  arrow: { color: Colors.primary, fontSize: 28, lineHeight: 32 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.2857%', paddingVertical: 8, color: Colors.muted, textAlign: 'center', fontSize: 12, fontWeight: '700' },
  day: { width: '14.2857%', minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  daySelected: { backgroundColor: Colors.primary },
  dayDisabled: { opacity: 0.4 },
  dayNumber: { color: Colors.ink, fontSize: 14, fontWeight: '600' },
  disabledText: { color: Colors.muted },
});
