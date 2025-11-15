// Main App component 
import React, { useState, useEffect } from 'react';
import TimeEntryForm from './components/TimeEntryForm';
import TimeEntryList from './components/TimeEntryList';
import WeekSelector from './components/WeekSelector';


const styles = {
  app: {
    padding: '20px',
    fontFamily: 'Arial, sans-serif'
  },
  header: {
    color: '#333',
    marginBottom: '30px'
  },
  section: {
    marginBottom: '40px',
    padding: '25px',
    backgroundColor: 'white',
    borderRadius: '8px',
    boxShadow: '0 2px 10px rgba(0,0,0,0.1)'
  }
};

interface TimeEntry {
  id: number;
  employeeId: string;
  projectId: string;
  startTime: Date;
  endTime: Date;
  description: string;
  billableHours: number;
  status: string;
}


const App: React.FC = () => {

  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [selectedWeek, setSelectedWeek] = useState<Date>(new Date());
  const [currentUser, setCurrentUser] = useState<string>('EMP001');
  const [projects, setProjects] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [totalHours, setTotalHours] = useState<number>(0);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);
  const [overtimeData, setOvertimeData] = useState<any>(null);
  const [overtimeNotification, setOvertimeNotification] = useState<any>(null);
  

  useEffect(() => {
    loadData();
    loadOvertimeData();
    
    // Side effect: modifying global state
    (window as any).globalState.currentUser = currentUser;
  }, [selectedWeek, currentUser]);
  

  const loadData = async () => {
    setLoading(true);
    try {
     
      const [entriesRes, projectsRes, employeesRes] = await Promise.all([
        fetch(`${(window as any).apiBaseUrl}/timeentries?employee=${currentUser}&week=${selectedWeek.toISOString()}`),
        fetch(`${(window as any).apiBaseUrl}/projects`),
        fetch(`${(window as any).apiBaseUrl}/employees`)
      ]);
      
      // No status checking
      const entries = await entriesRes.json();
      const projectData = await projectsRes.json();
      const employeeData = await employeesRes.json();
      
      setTimeEntries(entries);
      setProjects(projectData);
      setEmployees(employeeData);
      
  
      const hours = entries.reduce((sum: number, entry: any) => {
        return sum + calculateEntryHours(entry.startTime, entry.endTime);
      }, 0);
      setTotalHours(hours);
      
      // More side effects
      (window as any).globalState.timeEntries = entries;
      
    } catch (err: any) {
     
      setError('Failed to load data: ' + err.message);
      console.error('Load error:', err);
    } finally {
      setLoading(false);
    }
  };
  
  const loadOvertimeData = async () => {
    try {
      const weekStr = selectedWeek.toISOString().split('T')[0];
      const [overtimeRes, notificationRes] = await Promise.all([
        fetch(`${(window as any).apiBaseUrl}/overtime?employee=${currentUser}&week=${weekStr}`),
        fetch(`${(window as any).apiBaseUrl}/overtime/notification?employee=${currentUser}&week=${weekStr}`)
      ]);
      
      if (overtimeRes.ok) {
        const overtime = await overtimeRes.json();
        setOvertimeData(overtime);
      }
      
      if (notificationRes.ok) {
        const notification = await notificationRes.json();
        setOvertimeNotification(notification.hasNotification ? notification : null);
      }
    } catch (err: any) {
      console.error('Failed to load overtime data:', err);
    }
  };
  
  // Business logic in presentation layer
  const calculateEntryHours = (start: string, end: string): number => {
    const startDate = new Date(start);
    const endDate = new Date(end);
    
    // Bug: doesn't handle invalid dates
    const diffMs = endDate.getTime() - startDate.getTime();
    return diffMs / (1000 * 60 * 60); // Convert to hours
  };
  

  const handleNewTimeEntry = async (entryData: any) => {
    try {
 
      const response = await fetch(`${(window as any).apiBaseUrl}/timeentries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...entryData,
          employeeId: currentUser
        })
      });
      
      if (response.ok) {
        loadData(); // Reload all data instead of updating state
        loadOvertimeData(); // Reload overtime data
      } else {
        setError('Failed to create time entry');
      }
    } catch (err: any) {
      setError(err.message);
    }
  };
  
  const HandleTimeEntryUpdate = (updatedEntry: TimeEntry) => {
    // Mutation without proper state management
    const updated = timeEntries.map(entry => 
      entry.id === updatedEntry.id ? updatedEntry : entry
    );
    setTimeEntries(updated);
    
    // Recalculate hours manually
    const hours = updated.reduce((sum, entry) => {
      return sum + calculateEntryHours(entry.startTime.toString(), entry.endTime.toString());
    }, 0);
    setTotalHours(hours);
  };
  

  const submitTimesheet = () => {
    if (totalHours === 0) {
      alert('Cannot submit empty timesheet'); 
      return;
    }
    
  
    fetch(`${(window as any).apiBaseUrl}/timesheet/submit`, {
      method: 'POST',
      body: JSON.stringify({
        employeeId: currentUser,
        week: selectedWeek,
        entries: timeEntries
      })
    }).then(() => {
      setIsSubmitted(true);
      alert('Timesheet submitted!'); 
    }).catch(err => {
      console.error('Submit error:', err);
      alert('Submit failed!'); 
    });
  };
  
  // Render method
  return (
    <div style={styles.app}>
  
      {loading && <div style={{color: 'blue', fontSize: '18px'}}>Loading...</div>}
      {error && <div style={{color: 'red', padding: '10px', border: '1px solid red'}}>{error}</div>}
      
      <div style={styles.section}>
        <h2 style={styles.header}>Timesheet for {currentUser}</h2>
        
    
        <WeekSelector 
          selectedWeek={selectedWeek}
          onChange={setSelectedWeek}
          isSubmitted={isSubmitted}
          totalHours={totalHours}
          onSubmit={submitTimesheet}
        />
        
        {/* Overtime Notification */}
        {overtimeNotification && (
          <div style={{
            padding: '15px',
            marginBottom: '20px',
            borderRadius: '6px',
            backgroundColor: overtimeNotification.severity === 'exceeded' ? '#fee' : '#fff3cd',
            border: `2px solid ${overtimeNotification.severity === 'exceeded' ? '#f00' : '#ffc107'}`,
            color: overtimeNotification.severity === 'exceeded' ? '#721c24' : '#856404'
          }}>
            <strong>
              {overtimeNotification.severity === 'exceeded' ? '⚠️ OVERTIME EXCEEDED' : '⚠️ OVERTIME WARNING'}
            </strong>
            <p style={{margin: '5px 0 0 0'}}>{overtimeNotification.message}</p>
          </div>
        )}
        
        {/* Overtime Breakdown */}
        {overtimeData && (
          <div style={{
            padding: '20px',
            marginBottom: '20px',
            backgroundColor: '#f8f9fa',
            borderRadius: '8px',
            border: '1px solid #dee2e6'
          }}>
            <h3 style={{marginTop: 0, color: '#333'}}>Weekly Hours Breakdown</h3>
            <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px'}}>
              <div>
                <div style={{fontSize: '12px', color: '#666', marginBottom: '5px'}}>Total Hours</div>
                <div style={{fontSize: '24px', fontWeight: 'bold', color: '#333'}}>
                  {overtimeData.totalHours.toFixed(2)}
                </div>
              </div>
              <div>
                <div style={{fontSize: '12px', color: '#666', marginBottom: '5px'}}>Regular Hours</div>
                <div style={{fontSize: '24px', fontWeight: 'bold', color: '#28a745'}}>
                  {overtimeData.regularHours.toFixed(2)} / 40
                </div>
              </div>
              {overtimeData.overtimeHours > 0 && (
                <div>
                  <div style={{fontSize: '12px', color: '#666', marginBottom: '5px'}}>Overtime Hours</div>
                  <div style={{fontSize: '24px', fontWeight: 'bold', color: '#dc3545'}}>
                    {overtimeData.overtimeHours.toFixed(2)}
                  </div>
                </div>
              )}
            </div>
            
            {overtimeData.overtimeHours > 0 && (
              <div style={{
                marginTop: '20px',
                padding: '15px',
                backgroundColor: '#fff',
                borderRadius: '6px',
                border: '1px solid #dc3545'
              }}>
                <h4 style={{marginTop: 0, color: '#dc3545'}}>Overtime Pay Calculation</h4>
                <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '14px'}}>
                  <div>
                    <span style={{color: '#666'}}>Regular Pay:</span>
                    <span style={{float: 'right', fontWeight: 'bold'}}>
                      ${overtimeData.regularPay.toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span style={{color: '#666'}}>Overtime Pay (1.5x):</span>
                    <span style={{float: 'right', fontWeight: 'bold', color: '#dc3545'}}>
                      ${overtimeData.overtimePay.toFixed(2)}
                    </span>
                  </div>
                  <div style={{
                    gridColumn: '1 / -1',
                    paddingTop: '10px',
                    borderTop: '2px solid #dee2e6',
                    marginTop: '10px'
                  }}>
                    <span style={{color: '#666', fontSize: '16px'}}>Total Pay:</span>
                    <span style={{float: 'right', fontWeight: 'bold', fontSize: '18px', color: '#28a745'}}>
                      ${overtimeData.totalPay.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        
        {/* Fallback display if overtime data not loaded */}
        {!overtimeData && (
          <>
            <p>Total Hours: {Math.round(totalHours * 100) / 100} / 40.0</p>
            {totalHours > 40 && (
              <p style={{color: 'orange'}}>⚠️ Overtime: {(totalHours - 40).toFixed(2)} hours</p>
            )}
          </>
        )}
      </div>
      
      <div style={styles.section}>
        <h3>Add New Entry</h3>
        <TimeEntryForm 
          onSubmit={handleNewTimeEntry}
          projects={projects}
          currentUser={currentUser}
        />
      </div>
      
      <div style={styles.section}>
        <h3>Time Entries</h3>
        {timeEntries.length === 0 ? (
          <p style={{fontStyle: 'italic', color: '#666'}}>No time entries for this week</p>
        ) : (
          <TimeEntryList 
            entries={timeEntries}
            onUpdate={HandleTimeEntryUpdate}
            projects={projects}
            employees={employees}
            calculateHours={calculateEntryHours}
          />
        )}
      </div>
    </div>
  );
};

export default App;