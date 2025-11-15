// Server entry point 
import express from 'express';
import path from 'path';
import { Database } from './database/Database';
import { ServiceContainer } from './container/ServiceContainer';
import { errorHandler, asyncHandler } from './errors/errorHandler';
import { ValidationError, NotFoundError } from './errors/AppError';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

let serviceContainer: ServiceContainer;

async function initializeApp() {
  try {
    const database = new Database();
    await database.initialize();
    serviceContainer = new ServiceContainer(database);
    
    console.log('Application initialized successfully');
  } catch (error: any) {
    console.error('Failed to initialize application:', error);
    process.exit(1);
  }
}

// API Routes - Using asyncHandler for consistent error handling

// Get time entries
app.get('/api/timeentries', asyncHandler(async (req, res) => {
  const { employee, week } = req.query;
  
  if (!employee) {
    throw new ValidationError('Employee parameter is required');
  }
  
  const weekDate = week ? new Date(week as string) : new Date();
  const timesheetService = serviceContainer.getTimesheetService();
  const entries = await timesheetService.getTimeEntriesForEmployee(employee as string, weekDate);
  
  res.json(entries);
}));

// Create time entry 
app.post('/api/timeentries', asyncHandler(async (req, res) => {
  const entryData = req.body;
  const timesheetService = serviceContainer.getTimesheetService();
  
  const entry = await timesheetService.createTimeEntry(
    entryData.employeeId,
    entryData.projectId,
    entryData.startTime,
    entryData.endTime,
    entryData.description,
    entryData.billableHours > 0
  );
  
  res.json({ success: true, id: entry.id });
}));

// Delete time entry
app.delete('/api/timeentries/:id', asyncHandler(async (req, res) => {
  const entryId = parseInt(req.params.id);
  
  if (isNaN(entryId)) {
    throw new ValidationError('Invalid entry ID');
  }
  
  const timesheetService = serviceContainer.getTimesheetService();
  await timesheetService.deleteTimeEntry(entryId);
  
  res.json({ success: true });
}));

// Submit timesheet
app.post('/api/timesheet/submit', asyncHandler(async (req, res) => {
  const { employeeId, week } = req.body;
  
  if (!employeeId || !week) {
    throw new ValidationError('Employee ID and week are required');
  }
  
  const weekDate = new Date(week);
  if (isNaN(weekDate.getTime())) {
    throw new ValidationError('Invalid date format');
  }

  const timesheetService = serviceContainer.getTimesheetService();
  const success = await timesheetService.submitTimesheet(employeeId, weekDate);
  
  if (success) {
    res.json({ success: true, message: 'Timesheet submitted successfully' });
  } else {
    throw new Error('Failed to submit timesheet');
  }
}));

// Get projects
app.get('/api/projects', asyncHandler(async (req, res) => {
  const projectRepository = serviceContainer.getProjectRepository();
  const projects = await projectRepository.findActive();
  
  res.json(projects);
}));

// Get employees
app.get('/api/employees', asyncHandler(async (req, res) => {
  const employeeRepository = serviceContainer.getEmployeeRepository();
  const employees = await employeeRepository.findActive();
  
  res.json(employees);
}));

// Serve React app for all non-API routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Error handling middleware (must be last)
app.use(errorHandler);

// Start server 
initializeApp().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Frontend: http://localhost:${PORT}`);
    console.log(`API: http://localhost:${PORT}/api`);
  });
}).catch(error => {
  console.error('Failed to start server:', error);
  process.exit(1);
});