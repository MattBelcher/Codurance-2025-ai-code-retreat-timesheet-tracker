import { TimeEntry } from '../models/TimeEntry';
import { Employee } from '../models/Employee';
import { Project } from '../models/Project';
import moment from 'moment';
import { OvertimeService, OvertimeCalculation, OvertimeNotification } from './OvertimeService';
import { TimeEntryRepository } from '../repositories/TimeEntryRepository';
import { EmployeeRepository } from '../repositories/EmployeeRepository';
import { ProjectRepository } from '../repositories/ProjectRepository';
import { ValidationError, NotFoundError } from '../errors/AppError';

/**
 * Service for timesheet business logic
 * Uses repositories for data access (separation of concerns)
 */
export class TimesheetService {
  private overtimeService: OvertimeService;
  private timeEntryRepository: TimeEntryRepository;
  private employeeRepository: EmployeeRepository;
  private projectRepository: ProjectRepository;
 
  private currentUser: Employee | null = null;
  
  constructor(
    timeEntryRepository: TimeEntryRepository,
    employeeRepository: EmployeeRepository,
    projectRepository: ProjectRepository,
    overtimeService?: OvertimeService
  ) {
    this.timeEntryRepository = timeEntryRepository;
    this.employeeRepository = employeeRepository;
    this.projectRepository = projectRepository;
    this.overtimeService = overtimeService || new OvertimeService();
  }
  
  async createTimeEntry(
    empId: string,
    projId: string,
    start: string,
    end: string,
    desc: string,
    billable?: boolean
  ): Promise<TimeEntry> {
    // Validate input
    if (!empId || !projId || !start || !end) {
      throw new ValidationError('Missing required fields: employeeId, projectId, startTime, endTime');
    }

    // Validate employee exists
    const employee = await this.employeeRepository.findById(empId);
    if (!employee) {
      throw new NotFoundError('Employee');
    }

    // Validate project exists
    const project = await this.projectRepository.findById(projId);
    if (!project) {
      throw new NotFoundError('Project');
    }

    // Create time entry
    const timeEntry = new TimeEntry({
      employeeId: empId,
      projectId: projId,
      startTime: start,
      endTime: end,
      description: desc || '',
      billableHours: billable ? this.calculateHours(start, end) : 0
    }, this.timeEntryRepository['db']); // Pass db connection for save method
    
    // Validate entry
    if (!timeEntry.isValid()) {
      throw new ValidationError('Invalid time entry: end time must be after start time');
    }

    return await this.timeEntryRepository.create(timeEntry);
  }
  

  async getTimeEntriesForEmployee(employeeId: string, weekOf?: Date): Promise<TimeEntry[]> {
    if (!employeeId) {
      throw new ValidationError('Employee ID is required');
    }

    return await this.timeEntryRepository.findByEmployee(employeeId, weekOf);
  }
  

  async submitTimesheet(employeeId: string, weekEndingDate: Date): Promise<boolean> {
    if (!employeeId) {
      throw new ValidationError('Employee ID is required');
    }

    const entries = await this.getTimeEntriesForEmployee(employeeId, weekEndingDate);
    const employee = await this.employeeRepository.findByIdOrFail(employeeId);
    
    // Calculate overtime using OvertimeService
    const overtimeCalc = this.overtimeService.calculateOvertime(entries, employee.hourlyRate);
    
    // Check for notifications
    const totalHours = entries.reduce((sum, entry) => sum + entry.calculateHours(), 0);
    const notification = this.overtimeService.checkOvertimeNotification(
      employeeId,
      totalHours,
      weekEndingDate
    );
    
    if (notification) {
      this.sendOvertimeNotification(notification, employee);
    }
  
    // Submit all entries
    for (let entry of entries) {
      if (entry.status !== 'submitted') {
        await entry.Submit(); 
      }
    }
    
    // Store overtime data
    await this.saveOvertimeData(employeeId, weekEndingDate, overtimeCalc);
    
    employee.sendReminderEmail();
    
    return true; 
  }
  
  /**
   * Get overtime calculation for a week
   */
  async getOvertimeCalculation(employeeId: string, weekOf: Date): Promise<OvertimeCalculation | null> {
    const entries = await this.getTimeEntriesForEmployee(employeeId, weekOf);
    const employee = await this.employeeRepository.findById(employeeId);
    
    if (!employee) {
      return null;
    }
    
    return this.overtimeService.calculateOvertime(entries, employee.hourlyRate);
  }
  
  /**
   * Get overtime notification for current week
   */
  async getOvertimeNotification(employeeId: string, weekOf: Date): Promise<OvertimeNotification | null> {
    const entries = await this.getTimeEntriesForEmployee(employeeId, weekOf);
    const totalHours = entries.reduce((sum, entry) => sum + entry.calculateHours(), 0);
    
    return this.overtimeService.checkOvertimeNotification(employeeId, totalHours, weekOf);
  }
  
  /**
   * Generate overtime report for managers
   */
  async generateOvertimeReport(employeeId: string, weekOf: Date): Promise<any> {
    const entries = await this.getTimeEntriesForEmployee(employeeId, weekOf);
    const employee = await this.employeeRepository.findByIdOrFail(employeeId);
    
    return this.overtimeService.generateOvertimeReport(
      employeeId,
      employee.getFullName(),
      entries,
      employee.hourlyRate,
      weekOf
    );
  }
  
  /**
   * Send overtime notification to employee
   */
  private sendOvertimeNotification(notification: OvertimeNotification, employee: Employee): void {
    // In a real system, this would send email/SMS/notification
    // For now, we log it (could be replaced with a notification service)
    if (notification.severity === 'exceeded') {
      // Log critical overtime - could integrate with notification service
    }
  }
  
  /**
   * Save overtime data to database
   */
  private async saveOvertimeData(
    employeeId: string,
    week: Date,
    calculation: OvertimeCalculation
  ): Promise<void> {
    // Overtime data is persisted in server.js when timesheet is submitted
    // This method can be extended to use a dedicated OvertimeRepository if needed
  }
  

  private calculateHours(start: string, end: string): number {
    const startMoment = moment(start);
    const endMoment = moment(end);
    
    if (!startMoment.isValid() || !endMoment.isValid()) {
      throw new ValidationError('Invalid date format');
    }

    const hours = endMoment.diff(startMoment, 'hours', true);
    
    if (hours < 0) {
      throw new ValidationError('End time must be after start time');
    }

    return Math.round(hours * 4) / 4; // Round to quarter hours
  }
  
 
  async generateWeeklyReport(employeeId: string, weekOf: Date): Promise<any> {
    const entries = await this.getTimeEntriesForEmployee(employeeId, weekOf);
    const employee = await this.employeeRepository.findByIdOrFail(employeeId);
    
    // Use OvertimeService for accurate calculations
    const overtimeCalc = this.overtimeService.calculateOvertime(entries, employee.hourlyRate);
    
    let totalBillable = 0;
    const projectBreakdown: {[key: string]: number} = {};
    
    for (let entry of entries) {
      const hours = entry.calculateHours();
      
      if (entry.billableHours > 0) {
        totalBillable += entry.billableHours;
      }
      
      if (projectBreakdown[entry.projectId]) {
        projectBreakdown[entry.projectId] += hours;
      } else {
        projectBreakdown[entry.projectId] = hours;
      }
    }
   
    return {
      employeeName: employee.getFullName(),
      week: moment(weekOf).format('YYYY-MM-DD'),
      totalHours: overtimeCalc.regularHours + overtimeCalc.overtimeHours,
      regularHours: overtimeCalc.regularHours,
      overtimeHours: overtimeCalc.overtimeHours,
      billableHours: totalBillable,
      projects: projectBreakdown,
      overtime: overtimeCalc.overtimeHours,
      regularPay: overtimeCalc.regularPay,
      overtimePay: overtimeCalc.overtimePay,
      totalPay: overtimeCalc.totalPay,
      grossPay: totalBillable * employee.hourlyRate
    };
  }

  async getEmployee(employeeId: string): Promise<Employee | null> {
    return await this.employeeRepository.findById(employeeId);
  }

  setCurrentUser(employee: Employee): void {
    this.currentUser = employee;
  }

  async deleteTimeEntry(entryId: number): Promise<void> {
    await this.timeEntryRepository.delete(entryId);
  }
}