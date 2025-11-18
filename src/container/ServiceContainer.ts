import { Database } from '../database/Database';
import { TimesheetService } from '../services/TimesheetService';
import { OvertimeService } from '../services/OvertimeService';
import { TimeEntryRepository } from '../repositories/TimeEntryRepository';
import { EmployeeRepository } from '../repositories/EmployeeRepository';
import { ProjectRepository } from '../repositories/ProjectRepository';

/**
 * Service container for dependency injection
 * Centralizes service creation and dependencies
 */
export class ServiceContainer {
  private database: Database;
  private timeEntryRepository: TimeEntryRepository;
  private employeeRepository: EmployeeRepository;
  private projectRepository: ProjectRepository;
  private overtimeService: OvertimeService;
  private timesheetService: TimesheetService;

  constructor(database: Database) {
    this.database = database;
    this.initializeRepositories();
    this.initializeServices();
  }

  private initializeRepositories(): void {
    const dbConnection = this.database.getConnection();
    this.timeEntryRepository = new TimeEntryRepository(dbConnection);
    this.employeeRepository = new EmployeeRepository(dbConnection);
    this.projectRepository = new ProjectRepository(dbConnection);
  }

  private initializeServices(): void {
    this.overtimeService = new OvertimeService();
    this.timesheetService = new TimesheetService(
      this.timeEntryRepository,
      this.employeeRepository,
      this.projectRepository,
      this.overtimeService
    );
  }

  getTimesheetService(): TimesheetService {
    return this.timesheetService;
  }

  getOvertimeService(): OvertimeService {
    return this.overtimeService;
  }

  getTimeEntryRepository(): TimeEntryRepository {
    return this.timeEntryRepository;
  }

  getEmployeeRepository(): EmployeeRepository {
    return this.employeeRepository;
  }

  getProjectRepository(): ProjectRepository {
    return this.projectRepository;
  }

  getDatabase(): Database {
    return this.database;
  }
}

