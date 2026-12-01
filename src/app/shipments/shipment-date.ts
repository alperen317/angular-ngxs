import { formatDate } from '@angular/common';
import { Injectable, Pipe, type PipeTransform } from '@angular/core';
import {
  DateAdapter,
  MAT_DATE_FORMATS,
  MAT_DATE_LOCALE,
  MAT_NATIVE_DATE_FORMATS,
  NativeDateAdapter,
} from '@angular/material/core';

const localTimeZone = '+0300';
const calendarDayFormat = {};

export function readIsoDay(value: string | null): string | undefined {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const day = new Date(`${value}T00:00:00Z`);
    if (Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value) {
      return value;
    }
  }
  return undefined;
}

function calendarDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function calendarDateFromIsoDay(value: string | undefined): Date | null {
  return value ? calendarDate(value) : null;
}

export function isoDayFromCalendarDate(value: Date | null): string | undefined {
  if (!value || !Number.isFinite(value.getTime())) {
    return undefined;
  }
  const year = String(value.getFullYear()).padStart(4, '0');
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function displayIsoDay(value: string): string {
  return value.split('-').reverse().join('.');
}

export function deliveryLocalMinute(value: string): string {
  return formatDate(value, "yyyy-MM-dd'T'HH:mm", 'en-US', localTimeZone);
}

@Pipe({ name: 'shipmentDateTime' })
export class ShipmentDateTimePipe implements PipeTransform {
  transform(value: string): string {
    return formatDate(value, 'dd.MM.yyyy, HH:mm', 'en-US', localTimeZone);
  }
}

@Injectable()
class ShipmentCalendarAdapter extends NativeDateAdapter {
  override parse(value: unknown): Date | null {
    if (typeof value !== 'string') {
      return super.parse(value);
    }
    const text = value.trim();
    if (!text) {
      return null;
    }
    const dotted = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
    const iso = readIsoDay(dotted ? `${dotted[3]}-${dotted[2]}-${dotted[1]}` : text);
    return iso ? calendarDate(iso) : this.invalid();
  }

  override format(value: Date, displayFormat: object): string {
    if (displayFormat === calendarDayFormat) {
      const day = isoDayFromCalendarDate(value);
      if (!day) {
        throw new Error('Cannot format an invalid calendar date.');
      }
      return displayIsoDay(day);
    }
    return super.format(value, displayFormat);
  }
}

export const shipmentCalendarProviders = [
  { provide: DateAdapter, useClass: ShipmentCalendarAdapter },
  { provide: MAT_DATE_LOCALE, useValue: 'en-GB' },
  {
    provide: MAT_DATE_FORMATS,
    useValue: {
      ...MAT_NATIVE_DATE_FORMATS,
      display: { ...MAT_NATIVE_DATE_FORMATS.display, dateInput: calendarDayFormat },
    },
  },
];
