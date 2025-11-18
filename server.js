// Timesheet server
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;

// middleware setup
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let db;


function initializeDatabase() {
  db = new sqlite3.Database('./timesheet.db', (err) => {
    if (err) {
      console.error('Database error:', err);
      process.exit(1); // Poor error handling
    }
    console.log('Connected to SQLite database');
    createTables();
  });
}


function createTables() {
  const createSQL = `
    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT UNIQUE,
      department TEXT,
      role TEXT,
      hourly_rate REAL DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      manager_id TEXT,
      start_date TEXT,
      vacation_days INTEGER DEFAULT 0,
      sick_days INTEGER DEFAULT 0
    );
    
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      client TEXT,
      budget REAL DEFAULT 0,
      start_date TEXT,
      end_date TEXT,
      status TEXT DEFAULT 'active',
      total_hours REAL DEFAULT 0
    );
    
    CREATE TABLE IF NOT EXISTS time_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      description TEXT,
      billable_hours REAL DEFAULT 0,
      status TEXT DEFAULT 'draft',
      created_at TEXT NOT NULL,
      last_modified TEXT NOT NULL,
      FOREIGN KEY (employee_id) REFERENCES employees (id),
      FOREIGN KEY (project_id) REFERENCES projects (id)
    );
    
    CREATE TABLE IF NOT EXISTS overtime_summary (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id TEXT NOT NULL,
      week_start TEXT NOT NULL,
      week_end TEXT NOT NULL,
      total_hours REAL DEFAULT 0,
      regular_hours REAL DEFAULT 0,
      overtime_hours REAL DEFAULT 0,
      hourly_rate REAL DEFAULT 0,
      overtime_rate REAL DEFAULT 0,
      regular_pay REAL DEFAULT 0,
      overtime_pay REAL DEFAULT 0,
      total_pay REAL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(employee_id, week_start),
      FOREIGN KEY (employee_id) REFERENCES employees (id)
    );
  `;
  
  db.exec(createSQL, (err) => {
    if (err) {
      console.error('Error creating tables:', err);
    } else {
      seedData(); // Side effect in table creation
    }
  });
}

// Hardcoded test data mixed with schema
function seedData() {
  const employees = [
    ['EMP001', 'John', 'Doe', 'john.doe@company.com', 'Engineering', 'Senior Developer', 75.0, 1, 'EMP002', '2020-01-15', 15, 2],
    ['EMP002', 'Jane', 'Smith', 'jane.smith@company.com', 'Engineering', 'Engineering Manager', 95.0, 1, null, '2018-03-01', 20, 1]
  ];
  
  const projects = [
    ['PROJ001', 'Website Redesign', 'Acme Corp', 50000.0, '2024-01-01', '2024-06-30', 'active', 0],
    ['PROJ002', 'Mobile App Development', 'Beta Industries', 75000.0, '2024-02-01', '2024-08-31', 'active', 0]
  ];
  
  // No transaction handling
  employees.forEach(emp => {
    const query = `INSERT OR IGNORE INTO employees 
      (id, first_name, last_name, email, department, role, hourly_rate, is_active, manager_id, start_date, vacation_days, sick_days)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    
    db.run(query, emp, (err) => {
      if (err) console.error('Employee insert error:', err);
    });
  });
  
  projects.forEach(proj => {
    const query = `INSERT OR IGNORE INTO projects 
      (id, name, client, budget, start_date, end_date, status, total_hours)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
    
    db.run(query, proj, (err) => {
      if (err) console.error('Project insert error:', err);
    });
  });
}



// Get time entries - Fixed SQL injection and improved date handling
app.get('/api/timeentries', (req, res) => {
  const { employee, week } = req.query;
  
  if (!employee) {
    return res.status(400).json({ error: 'Employee parameter is required' });
  }
  
  let query = 'SELECT * FROM time_entries WHERE employee_id = ?';
  const params = [employee];
  
  if (week) {
    try {
      const weekDate = new Date(week);
      if (isNaN(weekDate.getTime())) {
        return res.status(400).json({ error: 'Invalid week date format' });
      }
      
      // Calculate week boundaries (Sunday to Saturday)
      const startOfWeek = new Date(weekDate);
      startOfWeek.setDate(weekDate.getDate() - weekDate.getDay()); // Go back to Sunday
      startOfWeek.setUTCHours(0, 0, 0, 0);
      
      const endOfWeek = new Date(startOfWeek);
      endOfWeek.setDate(startOfWeek.getDate() + 6); // Add 6 days to get Saturday
      endOfWeek.setUTCHours(23, 59, 59, 999); // Include entire end day
      
      // Use string comparison for date portion - SQLite stores ISO strings
      // Extract date part using substr for reliable comparison
      const startDateStr = startOfWeek.toISOString().split('T')[0];
      const endDateStr = endOfWeek.toISOString().split('T')[0];
      
      query += ' AND substr(start_time, 1, 10) >= ? AND substr(start_time, 1, 10) <= ?';
      params.push(startDateStr, endDateStr);
    } catch (error) {
      return res.status(400).json({ error: 'Invalid week date' });
    }
  }
  
  query += ' ORDER BY start_time DESC';
  
  db.all(query, params, (err, rows) => {
    if (err) {
      console.error('Query error:', err);
      res.status(500).json({ error: 'Database error' });
    } else {
      // Log for debugging
      console.log(`Returning ${rows ? rows.length : 0} entries for employee ${employee}${week ? ` for week ${week}` : ''}`);
      res.json(rows || []);
    }
  });
});

// Create time entry with validation
app.post('/api/timeentries', (req, res) => {
  const { employeeId, projectId, startTime, endTime, description, billableHours } = req.body;
  
  // Validate required fields
  if (!employeeId || !projectId || !startTime || !endTime) {
    return res.status(400).json({ error: 'Missing required fields: employeeId, projectId, startTime, endTime' });
  }
  
  // Validate dates
  const startDate = new Date(startTime);
  const endDate = new Date(endTime);
  
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    return res.status(400).json({ error: 'Invalid date format' });
  }
  
  // Validate end time is after start time
  if (endDate <= startDate) {
    return res.status(400).json({ error: 'End time must be after start time' });
  }
  
  const calculatedHours = (endDate - startDate) / (1000 * 60 * 60);
  
  const query = `
    INSERT INTO time_entries 
    (employee_id, project_id, start_time, end_time, description, billable_hours, created_at, last_modified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;
  
  const now = new Date().toISOString();
  
  db.run(query, [employeeId, projectId, startTime, endTime, description || '', billableHours || 0, now, now], function(err) {
    if (err) {
      console.error('Insert error:', err);
      res.status(400).json({ error: `Failed to create time entry: ${err.message}` });
    } else {
      res.json({ success: true, id: this.lastID });
    }
  });
});

// Delete without authorization
app.delete('/api/timeentries/:id', (req, res) => {
  const entryId = req.params.id;
  
  // No authorization check
  const query = `DELETE FROM time_entries WHERE id = ?`;
  
  db.run(query, [entryId], function(err) {
    if (err) {
      console.error('Delete error:', err);
      res.status(500).json({ error: 'Delete failed' });
    } else {
      res.json({ success: true, changes: this.changes });
    }
  });
});

// Submit timesheet with overtime tracking
app.post('/api/timesheet/submit', (req, res) => {
  const { employeeId, week } = req.body;
  
  const weekDate = new Date(week);
  const startOfWeek = new Date(weekDate.getFullYear(), weekDate.getMonth(), weekDate.getDate() - weekDate.getDay());
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(endOfWeek.getDate() + 6);
  
  // Get employee hourly rate
  db.get('SELECT hourly_rate FROM employees WHERE id = ?', [employeeId], (err, empRow) => {
    if (err || !empRow) {
      return res.status(404).json({ error: 'Employee not found' });
    }
    
    // Get time entries for the week
    const entriesQuery = `SELECT * FROM time_entries 
      WHERE employee_id = ? 
      AND start_time >= ? 
      AND start_time <= ?`;
    
    db.all(entriesQuery, [employeeId, startOfWeek.toISOString(), endOfWeek.toISOString()], (err, entries) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      
      // Calculate total hours and overtime
      let totalHours = 0;
      entries.forEach(entry => {
        const start = new Date(entry.start_time);
        const end = new Date(entry.end_time);
        const hours = (end - start) / (1000 * 60 * 60);
        totalHours += hours;
      });
      
      const regularHours = Math.min(totalHours, 40);
      const overtimeHours = Math.max(0, totalHours - 40);
      const overtimeRate = empRow.hourly_rate * 1.5;
      const regularPay = regularHours * empRow.hourly_rate;
      const overtimePay = overtimeHours * overtimeRate;
      const totalPay = regularPay + overtimePay;
      
      // Update time entries status
      const updateQuery = `UPDATE time_entries SET status = 'submitted' WHERE employee_id = ? AND start_time >= ? AND start_time <= ?`;
      
      db.run(updateQuery, [employeeId, startOfWeek.toISOString(), endOfWeek.toISOString()], function(err) {
        if (err) {
          console.error('Submit error:', err);
          return res.status(500).json({ error: 'Submit failed' });
        }
        
        // Save overtime summary
        const now = new Date().toISOString();
        const overtimeQuery = `INSERT OR REPLACE INTO overtime_summary 
          (employee_id, week_start, week_end, total_hours, regular_hours, overtime_hours, 
           hourly_rate, overtime_rate, regular_pay, overtime_pay, total_pay, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        
        db.run(overtimeQuery, [
          employeeId,
          startOfWeek.toISOString().split('T')[0],
          endOfWeek.toISOString().split('T')[0],
          Math.round(totalHours * 100) / 100,
          Math.round(regularHours * 100) / 100,
          Math.round(overtimeHours * 100) / 100,
          empRow.hourly_rate,
          Math.round(overtimeRate * 100) / 100,
          Math.round(regularPay * 100) / 100,
          Math.round(overtimePay * 100) / 100,
          Math.round(totalPay * 100) / 100,
          now
        ], (err) => {
          if (err) {
            console.error('Overtime summary save error:', err);
          }
          
          res.json({ 
            success: true, 
            message: 'Timesheet submitted',
            overtime: {
              totalHours: Math.round(totalHours * 100) / 100,
              overtimeHours: Math.round(overtimeHours * 100) / 100,
              totalPay: Math.round(totalPay * 100) / 100
            }
          });
        });
      });
    });
  });
});

// Get projects without pagination
app.get('/api/projects', (req, res) => {
  const query = 'SELECT * FROM projects WHERE status = "active"';
  
  db.all(query, (err, rows) => {
    if (err) {
      console.error('Projects query error:', err);
      res.status(500).json({ error: 'Failed to fetch projects' });
    } else {
      res.json(rows);
    }
  });
});

// Get employees without filtering
app.get('/api/employees', (req, res) => {
  const query = 'SELECT * FROM employees WHERE is_active = 1';
  
  db.all(query, (err, rows) => {
    if (err) {
      console.error('Employees query error:', err);
      res.status(500).json({ error: 'Failed to fetch employees' });
    } else {
      res.json(rows);
    }
  });
});

// Get overtime calculation for employee and week
app.get('/api/overtime', (req, res) => {
  const { employee, week } = req.query;
  
  if (!employee || !week) {
    return res.status(400).json({ error: 'Employee and week parameters required' });
  }
  
  // Get employee hourly rate
  db.get('SELECT hourly_rate FROM employees WHERE id = ?', [employee], (err, empRow) => {
    if (err || !empRow) {
      return res.status(404).json({ error: 'Employee not found' });
    }
    
    const weekDate = new Date(week);
    const startOfWeek = new Date(weekDate.getFullYear(), weekDate.getMonth(), weekDate.getDate() - weekDate.getDay());
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(endOfWeek.getDate() + 6);
    
    // Get time entries for the week
    const query = `SELECT * FROM time_entries 
      WHERE employee_id = ? 
      AND start_time >= ? 
      AND start_time <= ?`;
    
    db.all(query, [employee, startOfWeek.toISOString(), endOfWeek.toISOString()], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      
      // Calculate total hours
      let totalHours = 0;
      rows.forEach(row => {
        const start = new Date(row.start_time);
        const end = new Date(row.end_time);
        const hours = (end - start) / (1000 * 60 * 60);
        totalHours += hours;
      });
      
      const regularHours = Math.min(totalHours, 40);
      const overtimeHours = Math.max(0, totalHours - 40);
      const overtimeRate = empRow.hourly_rate * 1.5;
      
      res.json({
        employeeId: employee,
        week: week,
        totalHours: Math.round(totalHours * 100) / 100,
        regularHours: Math.round(regularHours * 100) / 100,
        overtimeHours: Math.round(overtimeHours * 100) / 100,
        hourlyRate: empRow.hourly_rate,
        overtimeRate: Math.round(overtimeRate * 100) / 100,
        regularPay: Math.round(regularHours * empRow.hourly_rate * 100) / 100,
        overtimePay: Math.round(overtimeHours * overtimeRate * 100) / 100,
        totalPay: Math.round((regularHours * empRow.hourly_rate + overtimeHours * overtimeRate) * 100) / 100
      });
    });
  });
});

// Get overtime notification
app.get('/api/overtime/notification', (req, res) => {
  const { employee, week } = req.query;
  
  if (!employee || !week) {
    return res.status(400).json({ error: 'Employee and week parameters required' });
  }
  
  const weekDate = new Date(week);
  const startOfWeek = new Date(weekDate.getFullYear(), weekDate.getMonth(), weekDate.getDate() - weekDate.getDay());
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(endOfWeek.getDate() + 6);
  
  const query = `SELECT * FROM time_entries 
    WHERE employee_id = ? 
    AND start_time >= ? 
    AND start_time <= ?`;
  
  db.all(query, [employee, startOfWeek.toISOString(), endOfWeek.toISOString()], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    
    let totalHours = 0;
    rows.forEach(row => {
      const start = new Date(row.start_time);
      const end = new Date(row.end_time);
      const hours = (end - start) / (1000 * 60 * 60);
      totalHours += hours;
    });
    
    if (totalHours >= 40) {
      const overtimeHours = totalHours - 40;
      return res.json({
        hasNotification: true,
        severity: 'exceeded',
        message: `You have exceeded the standard 40-hour work week. Overtime hours: ${overtimeHours.toFixed(2)}`,
        currentHours: Math.round(totalHours * 100) / 100,
        overtimeHours: Math.round(overtimeHours * 100) / 100
      });
    } else if (totalHours >= 35) {
      const hoursRemaining = 40 - totalHours;
      return res.json({
        hasNotification: true,
        severity: 'warning',
        message: `You are approaching the 40-hour limit. ${hoursRemaining.toFixed(2)} hours remaining before overtime.`,
        currentHours: Math.round(totalHours * 100) / 100,
        overtimeHours: 0
      });
    }
    
    res.json({ hasNotification: false });
  });
});

// Get overtime report for managers
app.get('/api/overtime/report', (req, res) => {
  const { employee, week } = req.query;
  
  if (!employee || !week) {
    return res.status(400).json({ error: 'Employee and week parameters required' });
  }
  
  // Get employee info
  db.get('SELECT * FROM employees WHERE id = ?', [employee], (err, empRow) => {
    if (err || !empRow) {
      return res.status(404).json({ error: 'Employee not found' });
    }
    
    const weekDate = new Date(week);
    const startOfWeek = new Date(weekDate.getFullYear(), weekDate.getMonth(), weekDate.getDate() - weekDate.getDay());
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(endOfWeek.getDate() + 6);
    
    const query = `SELECT * FROM time_entries 
      WHERE employee_id = ? 
      AND start_time >= ? 
      AND start_time <= ?`;
    
    db.all(query, [employee, startOfWeek.toISOString(), endOfWeek.toISOString()], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      
      let totalHours = 0;
      rows.forEach(row => {
        const start = new Date(row.start_time);
        const end = new Date(row.end_time);
        const hours = (end - start) / (1000 * 60 * 60);
        totalHours += hours;
      });
      
      const regularHours = Math.min(totalHours, 40);
      const overtimeHours = Math.max(0, totalHours - 40);
      const overtimeRate = empRow.hourly_rate * 1.5;
      
      res.json({
        employeeId: employee,
        employeeName: `${empRow.first_name} ${empRow.last_name}`,
        week: week,
        weekStart: startOfWeek.toISOString().split('T')[0],
        weekEnd: endOfWeek.toISOString().split('T')[0],
        totalHours: Math.round(totalHours * 100) / 100,
        regularHours: Math.round(regularHours * 100) / 100,
        overtimeHours: Math.round(overtimeHours * 100) / 100,
        hourlyRate: empRow.hourly_rate,
        overtimeRate: Math.round(overtimeRate * 100) / 100,
        regularPay: Math.round(regularHours * empRow.hourly_rate * 100) / 100,
        overtimePay: Math.round(overtimeHours * overtimeRate * 100) / 100,
        totalPay: Math.round((regularHours * empRow.hourly_rate + overtimeHours * overtimeRate) * 100) / 100,
        hasOvertime: overtimeHours > 0,
        entriesCount: rows.length
      });
    });
  });
});

// Serve static files for any non-API route
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});


app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Something went wrong' });
});

// Start server with initialization
initializeDatabase();

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log('API available at /api');
});

process.on('SIGINT', () => {
  console.log('Shutting down...');
  if (db) {
    db.close((err) => {
      if (err) console.error('Error closing database:', err);
    });
  }
  process.exit(0);
});