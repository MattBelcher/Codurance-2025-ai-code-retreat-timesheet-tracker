import { TimeEntry } from '../models/TimeEntry';
import { DatabaseError, NotFoundError, ValidationError } from '../errors/AppError';
import moment from 'moment';

/**
 * Repository for time entry data access
 * Separates data access logic from business logic
 */
export class TimeEntryRepository {
  constructor(private db: any) {
    if (!db) {
      throw new DatabaseError('Database connection is required');
    }
  }

  /**
   * Find time entries by employee and optional week
   */
  async findByEmployee(employeeId: string, weekOf?: Date): Promise<TimeEntry[]> {
    try {
      let query = 'SELECT * FROM time_entries WHERE employee_id = ?';
      const params: any[] = [employeeId];

      if (weekOf) {
        const startOfWeek = moment(weekOf).startOf('week').toDate();
        const endOfWeek = moment(weekOf).endOf('week').toDate();
        query += ' AND start_time >= ? AND start_time <= ?';
        params.push(startOfWeek.toISOString(), endOfWeek.toISOString());
      }

      query += ' ORDER BY start_time DESC';

      const rows = await this.db.all(query, params);
      return rows.map((row: any) => {
        const entry = new TimeEntry(row, this.db);
        return entry;
      });
    } catch (error: any) {
      throw new DatabaseError(`Failed to fetch time entries: ${error.message}`, error);
    }
  }

  /**
   * Find time entry by ID
   */
  async findById(id: number): Promise<TimeEntry | null> {
    try {
      const query = 'SELECT * FROM time_entries WHERE id = ?';
      const row = await this.db.get(query, [id]);

      if (!row) {
        return null;
      }

      return new TimeEntry(row, this.db);
    } catch (error: any) {
      throw new DatabaseError(`Failed to fetch time entry: ${error.message}`, error);
    }
  }

  /**
   * Create a new time entry
   */
  async create(entry: TimeEntry): Promise<TimeEntry> {
    try {
      // Set db connection if not already set
      if (!entry.dbConnection) {
        (entry as any).dbConnection = this.db;
      }
      await entry.save();
      return entry;
    } catch (error: any) {
      throw new DatabaseError(`Failed to create time entry: ${error.message}`, error);
    }
  }

  /**
   * Update an existing time entry
   */
  async update(entry: TimeEntry): Promise<TimeEntry> {
    try {
      if (!entry.id) {
        throw new ValidationError('Time entry ID is required for update');
      }

      await entry.save();
      return entry;
    } catch (error: any) {
      if (error instanceof ValidationError) {
        throw error;
      }
      throw new DatabaseError(`Failed to update time entry: ${error.message}`, error);
    }
  }

  /**
   * Delete a time entry
   */
  async delete(id: number): Promise<void> {
    try {
      const query = 'DELETE FROM time_entries WHERE id = ?';
      const result = await this.db.run(query, [id]);

      if (result.changes === 0) {
        throw new NotFoundError('Time entry');
      }
    } catch (error: any) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw new DatabaseError(`Failed to delete time entry: ${error.message}`, error);
    }
  }

  /**
   * Calculate total hours for employee in a week
   */
  async calculateWeeklyHours(employeeId: string, weekOf: Date): Promise<number> {
    try {
      const startOfWeek = moment(weekOf).startOf('week').toDate();
      const endOfWeek = moment(weekOf).endOf('week').toDate();

      const query = `
        SELECT SUM(
          (julianday(end_time) - julianday(start_time)) * 24
        ) as total_hours
        FROM time_entries
        WHERE employee_id = ?
        AND start_time >= ?
        AND start_time <= ?
      `;

      const result = await this.db.get(query, [
        employeeId,
        startOfWeek.toISOString(),
        endOfWeek.toISOString()
      ]);

      return result?.total_hours || 0;
    } catch (error: any) {
      throw new DatabaseError(`Failed to calculate weekly hours: ${error.message}`, error);
    }
  }
}

