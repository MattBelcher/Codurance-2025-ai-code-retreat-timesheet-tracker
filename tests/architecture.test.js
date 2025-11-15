// Tests for refactored architecture

const { TimeEntryRepository } = require('../src/repositories/TimeEntryRepository');
const { EmployeeRepository } = require('../src/repositories/EmployeeRepository');
const { ProjectRepository } = require('../src/repositories/ProjectRepository');
const { TimesheetService } = require('../src/services/TimesheetService');
const { OvertimeService } = require('../src/services/OvertimeService');
const { ValidationError, NotFoundError, DatabaseError } = require('../src/errors/AppError');

// Mock database
class MockDatabase {
  constructor() {
    this.data = {
      employees: [
        { id: 'EMP001', first_name: 'John', last_name: 'Doe', hourly_rate: 75.0, is_active: 1 }
      ],
      projects: [
        { id: 'PROJ001', name: 'Test Project', status: 'active' }
      ],
      timeEntries: []
    };
  }

  async get(query, params) {
    if (query.includes('employees')) {
      return this.data.employees.find(e => e.id === params[0]) || null;
    }
    if (query.includes('projects')) {
      return this.data.projects.find(p => p.id === params[0]) || null;
    }
    return null;
  }

  async all(query, params) {
    if (query.includes('employees') && query.includes('is_active')) {
      return this.data.employees.filter(e => e.is_active === 1);
    }
    if (query.includes('projects') && query.includes('status')) {
      return this.data.projects.filter(p => p.status === 'active');
    }
    if (query.includes('time_entries')) {
      return this.data.timeEntries.filter(e => {
        if (params && params[0] && e.employee_id !== params[0]) return false;
        return true;
      });
    }
    return [];
  }

  async run(query, params) {
    if (query.includes('INSERT')) {
      const id = this.data.timeEntries.length + 1;
      this.data.timeEntries.push({ id, ...params });
      return { lastID: id, changes: 1 };
    }
    if (query.includes('DELETE')) {
      const index = this.data.timeEntries.findIndex(e => e.id === params[0]);
      if (index >= 0) {
        this.data.timeEntries.splice(index, 1);
        return { changes: 1 };
      }
      return { changes: 0 };
    }
    return { lastID: 0, changes: 0 };
  }
}

describe('Architecture Refactoring Tests', () => {
  let mockDb;
  let timeEntryRepo;
  let employeeRepo;
  let projectRepo;
  let timesheetService;

  beforeEach(() => {
    mockDb = new MockDatabase();
    timeEntryRepo = new TimeEntryRepository(mockDb);
    employeeRepo = new EmployeeRepository(mockDb);
    projectRepo = new ProjectRepository(mockDb);
    timesheetService = new TimesheetService(
      timeEntryRepo,
      employeeRepo,
      projectRepo
    );
  });

  describe('Repository Pattern', () => {
    test('EmployeeRepository should find employee by ID', async () => {
      const employee = await employeeRepo.findById('EMP001');
      expect(employee).not.toBeNull();
      expect(employee.id).toBe('EMP001');
    });

    test('EmployeeRepository should return null for non-existent employee', async () => {
      const employee = await employeeRepo.findById('INVALID');
      expect(employee).toBeNull();
    });

    test('EmployeeRepository should throw NotFoundError when using findByIdOrFail', async () => {
      await expect(employeeRepo.findByIdOrFail('INVALID')).rejects.toThrow(NotFoundError);
    });

    test('ProjectRepository should find active projects', async () => {
      const projects = await projectRepo.findActive();
      expect(projects.length).toBeGreaterThan(0);
    });
  });

  describe('Service Layer with Dependency Injection', () => {
    test('TimesheetService should use injected repositories', async () => {
      const employees = await timesheetService.getEmployee('EMP001');
      expect(employees).not.toBeNull();
    });

    test('TimesheetService should validate input when creating time entry', async () => {
      await expect(
        timesheetService.createTimeEntry('', 'PROJ001', '2024-01-01T09:00:00Z', '2024-01-01T17:00:00Z', 'Test')
      ).rejects.toThrow(ValidationError);
    });

    test('TimesheetService should throw NotFoundError for invalid employee', async () => {
      await expect(
        timesheetService.createTimeEntry('INVALID', 'PROJ001', '2024-01-01T09:00:00Z', '2024-01-01T17:00:00Z', 'Test')
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('Error Handling', () => {
    test('ValidationError should have correct status code', () => {
      const error = new ValidationError('Test error');
      expect(error.statusCode).toBe(400);
      expect(error.isOperational).toBe(true);
    });

    test('NotFoundError should have correct status code', () => {
      const error = new NotFoundError('Resource');
      expect(error.statusCode).toBe(404);
    });

    test('DatabaseError should wrap original error', () => {
      const originalError = new Error('Original error');
      const dbError = new DatabaseError('Database failed', originalError);
      expect(dbError.message).toContain('Database error');
      expect(dbError.statusCode).toBe(500);
    });
  });
});

