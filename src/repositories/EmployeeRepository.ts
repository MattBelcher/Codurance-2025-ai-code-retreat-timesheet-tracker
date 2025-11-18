import { Employee } from '../models/Employee';
import { DatabaseError, NotFoundError } from '../errors/AppError';

/**
 * Repository for employee data access
 */
export class EmployeeRepository {
  constructor(private db: any) {
    if (!db) {
      throw new DatabaseError('Database connection is required');
    }
  }

  /**
   * Find employee by ID
   */
  async findById(id: string): Promise<Employee | null> {
    try {
      const query = 'SELECT * FROM employees WHERE id = ?';
      const row = await this.db.get(query, [id]);

      if (!row) {
        return null;
      }

      return new Employee(row);
    } catch (error: any) {
      throw new DatabaseError(`Failed to fetch employee: ${error.message}`, error);
    }
  }

  /**
   * Find all active employees
   */
  async findActive(): Promise<Employee[]> {
    try {
      const query = 'SELECT * FROM employees WHERE is_active = 1 ORDER BY last_name, first_name';
      const rows = await this.db.all(query);

      return rows.map((row: any) => new Employee(row));
    } catch (error: any) {
      throw new DatabaseError(`Failed to fetch employees: ${error.message}`, error);
    }
  }

  /**
   * Find employee or throw if not found
   */
  async findByIdOrFail(id: string): Promise<Employee> {
    const employee = await this.findById(id);
    if (!employee) {
      throw new NotFoundError('Employee');
    }
    return employee;
  }
}

