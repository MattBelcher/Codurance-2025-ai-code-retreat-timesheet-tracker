import { Project } from '../models/Project';
import { DatabaseError } from '../errors/AppError';

/**
 * Repository for project data access
 */
export class ProjectRepository {
  constructor(private db: any) {
    if (!db) {
      throw new DatabaseError('Database connection is required');
    }
  }

  /**
   * Find all active projects
   */
  async findActive(): Promise<Project[]> {
    try {
      const query = 'SELECT * FROM projects WHERE status = ? ORDER BY name';
      const rows = await this.db.all(query, ['active']);

      return rows.map((row: any) => new Project(row));
    } catch (error: any) {
      throw new DatabaseError(`Failed to fetch projects: ${error.message}`, error);
    }
  }

  /**
   * Find project by ID
   */
  async findById(id: string): Promise<Project | null> {
    try {
      const query = 'SELECT * FROM projects WHERE id = ?';
      const row = await this.db.get(query, [id]);

      if (!row) {
        return null;
      }

      return new Project(row);
    } catch (error: any) {
      throw new DatabaseError(`Failed to fetch project: ${error.message}`, error);
    }
  }
}

