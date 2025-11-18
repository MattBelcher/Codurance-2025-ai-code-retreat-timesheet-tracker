import moment from 'moment';
import { TimeEntry } from '../models/TimeEntry';

export interface OvertimeCalculation {
  regularHours: number;
  overtimeHours: number;
  regularPay: number;
  overtimePay: number;
  totalPay: number;
  overtimeRate: number;
}

export interface OvertimeNotification {
  employeeId: string;
  week: string;
  currentHours: number;
  overtimeHours: number;
  threshold: number;
  message: string;
  severity: 'warning' | 'exceeded';
}

export class OvertimeService {
  private readonly STANDARD_WEEKLY_HOURS = 40;
  private readonly OVERTIME_RATE_MULTIPLIER = 1.5;
  private readonly OVERTIME_WARNING_THRESHOLD = 35; // Warn at 35 hours

  /**
   * Calculate overtime for a given week's time entries
   */
  calculateOvertime(
    entries: TimeEntry[],
    hourlyRate: number
  ): OvertimeCalculation {
    const totalHours = entries.reduce((sum, entry) => {
      return sum + entry.calculateHours();
    }, 0);

    const regularHours = Math.min(totalHours, this.STANDARD_WEEKLY_HOURS);
    const overtimeHours = Math.max(0, totalHours - this.STANDARD_WEEKLY_HOURS);
    const overtimeRate = hourlyRate * this.OVERTIME_RATE_MULTIPLIER;

    const regularPay = regularHours * hourlyRate;
    const overtimePay = overtimeHours * overtimeRate;
    const totalPay = regularPay + overtimePay;

    return {
      regularHours: Math.round(regularHours * 100) / 100,
      overtimeHours: Math.round(overtimeHours * 100) / 100,
      regularPay: Math.round(regularPay * 100) / 100,
      overtimePay: Math.round(overtimePay * 100) / 100,
      totalPay: Math.round(totalPay * 100) / 100,
      overtimeRate: Math.round(overtimeRate * 100) / 100
    };
  }

  /**
   * Calculate weekly hours for a specific week
   */
  calculateWeeklyHours(entries: TimeEntry[], weekStart: Date): number {
    const weekEnd = moment(weekStart).endOf('week').toDate();
    
    const weekEntries = entries.filter(entry => {
      const entryDate = moment(entry.startTime);
      return entryDate.isSameOrAfter(moment(weekStart), 'day') &&
             entryDate.isSameOrBefore(moment(weekEnd), 'day');
    });

    return weekEntries.reduce((sum, entry) => {
      return sum + entry.calculateHours();
    }, 0);
  }

  /**
   * Check if employee should receive overtime notification
   */
  checkOvertimeNotification(
    employeeId: string,
    currentHours: number,
    week: Date
  ): OvertimeNotification | null {
    if (currentHours >= this.STANDARD_WEEKLY_HOURS) {
      const overtimeHours = currentHours - this.STANDARD_WEEKLY_HOURS;
      return {
        employeeId,
        week: moment(week).format('YYYY-MM-DD'),
        currentHours: Math.round(currentHours * 100) / 100,
        overtimeHours: Math.round(overtimeHours * 100) / 100,
        threshold: this.STANDARD_WEEKLY_HOURS,
        message: `You have exceeded the standard 40-hour work week. Overtime hours: ${overtimeHours.toFixed(2)}`,
        severity: 'exceeded'
      };
    } else if (currentHours >= this.OVERTIME_WARNING_THRESHOLD) {
      const hoursRemaining = this.STANDARD_WEEKLY_HOURS - currentHours;
      return {
        employeeId,
        week: moment(week).format('YYYY-MM-DD'),
        currentHours: Math.round(currentHours * 100) / 100,
        overtimeHours: 0,
        threshold: this.STANDARD_WEEKLY_HOURS,
        message: `You are approaching the 40-hour limit. ${hoursRemaining.toFixed(2)} hours remaining before overtime.`,
        severity: 'warning'
      };
    }

    return null;
  }

  /**
   * Generate overtime report for managers
   */
  generateOvertimeReport(
    employeeId: string,
    employeeName: string,
    entries: TimeEntry[],
    hourlyRate: number,
    week: Date
  ): any {
    const calculation = this.calculateOvertime(entries, hourlyRate);
    const weekStart = moment(week).startOf('week').toDate();
    const weekEnd = moment(week).endOf('week').toDate();

    return {
      employeeId,
      employeeName,
      week: moment(week).format('YYYY-MM-DD'),
      weekStart: moment(weekStart).format('YYYY-MM-DD'),
      weekEnd: moment(weekEnd).format('YYYY-MM-DD'),
      totalHours: calculation.regularHours + calculation.overtimeHours,
      regularHours: calculation.regularHours,
      overtimeHours: calculation.overtimeHours,
      hourlyRate,
      overtimeRate: calculation.overtimeRate,
      regularPay: calculation.regularPay,
      overtimePay: calculation.overtimePay,
      totalPay: calculation.totalPay,
      hasOvertime: calculation.overtimeHours > 0,
      entriesCount: entries.length
    };
  }
}

