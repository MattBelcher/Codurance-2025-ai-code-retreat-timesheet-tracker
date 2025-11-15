// Tests for Overtime Tracking Feature

const { OvertimeService } = require('../src/services/OvertimeService');
const { TimeEntry } = require('../src/models/TimeEntry');

describe('Overtime Tracking Feature', () => {
  let overtimeService;
  
  beforeEach(() => {
    overtimeService = new OvertimeService();
  });
  
  describe('Overtime Calculation', () => {
    test('should calculate no overtime for 40 hours or less', () => {
      const entries = createTimeEntries(40); // 40 hours total
      const hourlyRate = 75.0;
      
      const result = overtimeService.calculateOvertime(entries, hourlyRate);
      
      expect(result.regularHours).toBe(40);
      expect(result.overtimeHours).toBe(0);
      expect(result.regularPay).toBe(3000); // 40 * 75
      expect(result.overtimePay).toBe(0);
      expect(result.totalPay).toBe(3000);
    });
    
    test('should calculate overtime for hours over 40', () => {
      const entries = createTimeEntries(45); // 45 hours total
      const hourlyRate = 75.0;
      
      const result = overtimeService.calculateOvertime(entries, hourlyRate);
      
      expect(result.regularHours).toBe(40);
      expect(result.overtimeHours).toBe(5);
      expect(result.regularPay).toBe(3000); // 40 * 75
      expect(result.overtimePay).toBe(562.5); // 5 * 75 * 1.5
      expect(result.totalPay).toBe(3562.5);
      expect(result.overtimeRate).toBe(112.5); // 75 * 1.5
    });
    
    test('should handle exactly 40 hours', () => {
      const entries = createTimeEntries(40);
      const hourlyRate = 100.0;
      
      const result = overtimeService.calculateOvertime(entries, hourlyRate);
      
      expect(result.regularHours).toBe(40);
      expect(result.overtimeHours).toBe(0);
      expect(result.totalPay).toBe(4000);
    });
    
    test('should calculate overtime correctly for 50 hours', () => {
      const entries = createTimeEntries(50);
      const hourlyRate = 50.0;
      
      const result = overtimeService.calculateOvertime(entries, hourlyRate);
      
      expect(result.regularHours).toBe(40);
      expect(result.overtimeHours).toBe(10);
      expect(result.regularPay).toBe(2000); // 40 * 50
      expect(result.overtimePay).toBe(750); // 10 * 50 * 1.5
      expect(result.totalPay).toBe(2750);
    });
  });
  
  describe('Overtime Notifications', () => {
    test('should return null when hours are below warning threshold', () => {
      const notification = overtimeService.checkOvertimeNotification('EMP001', 30, new Date('2024-01-01'));
      
      expect(notification).toBeNull();
    });
    
    test('should return warning notification at 35 hours', () => {
      const notification = overtimeService.checkOvertimeNotification('EMP001', 35, new Date('2024-01-01'));
      
      expect(notification).not.toBeNull();
      expect(notification.severity).toBe('warning');
      expect(notification.currentHours).toBe(35);
      expect(notification.overtimeHours).toBe(0);
      expect(notification.message).toContain('approaching');
    });
    
    test('should return exceeded notification at 40 hours', () => {
      const notification = overtimeService.checkOvertimeNotification('EMP001', 40, new Date('2024-01-01'));
      
      expect(notification).not.toBeNull();
      expect(notification.severity).toBe('exceeded');
      expect(notification.currentHours).toBe(40);
      expect(notification.overtimeHours).toBe(0);
    });
    
    test('should return exceeded notification with overtime hours', () => {
      const notification = overtimeService.checkOvertimeNotification('EMP001', 45, new Date('2024-01-01'));
      
      expect(notification).not.toBeNull();
      expect(notification.severity).toBe('exceeded');
      expect(notification.currentHours).toBe(45);
      expect(notification.overtimeHours).toBe(5);
      expect(notification.message).toContain('exceeded');
    });
  });
  
  describe('Overtime Reports', () => {
    test('should generate report with no overtime', () => {
      const entries = createTimeEntries(35);
      const hourlyRate = 75.0;
      const week = new Date('2024-01-01');
      
      const report = overtimeService.generateOvertimeReport(
        'EMP001',
        'John Doe',
        entries,
        hourlyRate,
        week
      );
      
      expect(report.employeeId).toBe('EMP001');
      expect(report.employeeName).toBe('John Doe');
      expect(report.totalHours).toBe(35);
      expect(report.regularHours).toBe(35);
      expect(report.overtimeHours).toBe(0);
      expect(report.hasOvertime).toBe(false);
      expect(report.entriesCount).toBe(entries.length);
    });
    
    test('should generate report with overtime', () => {
      const entries = createTimeEntries(45);
      const hourlyRate = 100.0;
      const week = new Date('2024-01-01');
      
      const report = overtimeService.generateOvertimeReport(
        'EMP002',
        'Jane Smith',
        entries,
        hourlyRate,
        week
      );
      
      expect(report.employeeId).toBe('EMP002');
      expect(report.employeeName).toBe('Jane Smith');
      expect(report.totalHours).toBe(45);
      expect(report.regularHours).toBe(40);
      expect(report.overtimeHours).toBe(5);
      expect(report.hasOvertime).toBe(true);
      expect(report.hourlyRate).toBe(100);
      expect(report.overtimeRate).toBe(150); // 100 * 1.5
      expect(report.regularPay).toBe(4000);
      expect(report.overtimePay).toBe(750); // 5 * 150
      expect(report.totalPay).toBe(4750);
    });
  });
  
  describe('Weekly Hours Calculation', () => {
    test('should calculate weekly hours correctly', () => {
      const weekStart = new Date('2024-01-01');
      const entries = createTimeEntries(40);
      
      const hours = overtimeService.calculateWeeklyHours(entries, weekStart);
      
      expect(hours).toBe(40);
    });
  });
});

// Helper function to create time entries
function createTimeEntries(totalHours) {
  const entries = [];
  const hoursPerEntry = 8; // 8 hours per entry
  const numEntries = Math.ceil(totalHours / hoursPerEntry);
  
  for (let i = 0; i < numEntries; i++) {
    const startDate = new Date(`2024-01-0${i + 1}T09:00:00Z`);
    const hoursForThisEntry = Math.min(hoursPerEntry, totalHours - (i * hoursPerEntry));
    const endDate = new Date(startDate.getTime() + (hoursForThisEntry * 60 * 60 * 1000));
    
    entries.push(new TimeEntry({
      id: i + 1,
      employeeId: 'EMP001',
      projectId: 'PROJ001',
      startTime: startDate,
      endTime: endDate,
      description: `Test entry ${i + 1}`,
      billableHours: hoursForThisEntry,
      status: 'draft'
    }));
  }
  
  return entries;
}

