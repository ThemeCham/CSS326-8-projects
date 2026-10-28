let currentMonth = '2026-10';
let selectedCourseFilter = '';
let cachedClasses = [];
let cachedSchedules = [];
let cachedTasks = [];
let courseColorMap = {};
let activeTaskForModal = null;
let activeClassForModal = null;

document.addEventListener('DOMContentLoaded', () => {
  const user = JSON.parse(localStorage.getItem('currentUser'));

  if (!user || user.role !== 'teacher') {
    window.location.href = '/index.html';
    return;
  }

  document.getElementById('user-display-name').textContent = `Instructor: ${user.name}`;
  updateMonthDisplay();
  loadTeacherDashboard();

  document.getElementById('create-task-form').addEventListener('submit', handleCreateTask);
  document.getElementById('edit-task-form').addEventListener('submit', handleUpdateTask);
});

async function loadTeacherDashboard() {
  const user = JSON.parse(localStorage.getItem('currentUser'));

  try {
    const res = await fetch(`/teachers/${user.id}/dashboard?month=${currentMonth}`);
    const data = await res.json();

    if (res.ok) {
      cachedClasses = data.classes || [];
      cachedSchedules = data.schedules || [];
      cachedTasks = data.tasks || [];

      // Map 10-color palette
      courseColorMap = {};
      cachedClasses.forEach((c, idx) => {
        courseColorMap[c.course_code] = (idx % 10) + 1;
      });

      renderSidebarCourses();
      populateTaskClassSelect();
      applyFiltersAndRender();
    } else {
      alert(data.error || 'Failed to load dashboard data.');
    }
  } catch (err) {
    console.error('Teacher dashboard error:', err);
  }
}

function renderSidebarCourses() {
  const container = document.getElementById('teacher-courses-list');
  container.innerHTML = '';

  if (cachedClasses.length === 0) {
    container.innerHTML = '<p class="sub-text">No assigned classes.</p>';
    return;
  }

  cachedClasses.forEach((cls) => {
    const colorNum = courseColorMap[cls.course_code] || 1;
    const isSelected = selectedCourseFilter === cls.course_code;
    const courseTitle = cls.course_name || cls.course_title || 'Course';

    const div = document.createElement('div');
    div.className = `sidebar-course-item ${isSelected ? 'active-course' : ''}`;
    div.onclick = () => filterByCourse(isSelected ? '' : cls.course_code);

    div.innerHTML = `
      <span class="course-dot course-color-${colorNum}-dot"></span>
      <div class="course-meta">
        <strong>${cls.course_code}</strong>
        <div class="course-sub">${courseTitle}</div>
        <div class="course-sec">Section ${cls.section} · ${cls.student_count || 0} enrolled</div>
      </div>
    `;

    container.appendChild(div);
  });
}

function filterByCourse(courseCode) {
  selectedCourseFilter = courseCode;
  renderSidebarCourses();
  applyFiltersAndRender();
}

function applyFiltersAndRender() {
  const showMorning = document.getElementById('filter-morning').checked;
  const showAfternoon = document.getElementById('filter-afternoon').checked;
  const tasksOnly = document.getElementById('filter-tasks-only').checked;
  const typeFilter = document.getElementById('task-type-filter').value;

  // Filter Schedules
  let filteredSchedules = cachedSchedules.filter(s => {
    if (selectedCourseFilter && s.course_code !== selectedCourseFilter) return false;
    if (tasksOnly) return false;

    const startHour = parseInt(s.start_time ? s.start_time.split(':')[0] : '0');
    if (!showMorning && startHour < 12) return false;
    if (!showAfternoon && startHour >= 12) return false;

    return true;
  });

  // Filter Tasks
  let filteredTasks = cachedTasks.filter(t => {
    if (selectedCourseFilter && t.course_code !== selectedCourseFilter) return false;
    if (typeFilter && t.task_type !== typeFilter) return false;

    const dueHour = parseInt(t.due_date ? t.due_date.split('T')[1]?.split(':')[0] || '12' : '12');
    if (!showMorning && dueHour < 12) return false;
    if (!showAfternoon && dueHour >= 12) return false;

    return true;
  });

  renderCalendarGrid(filteredSchedules, filteredTasks);
  renderTaskList(filteredTasks);
}

function renderCalendarGrid(schedules, tasks) {
  const grid = document.getElementById('teacher-calendar-grid');
  grid.innerHTML = '';

  const [year, month] = currentMonth.split('-').map(Number);
  const totalDays = new Date(year, month - 1, 0).getDate();
  const firstDayIndex = new Date(year, month - 1, 1).getDay();

  // Get current system date string (YYYY-MM-DD)
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // Empty leading days
  for (let i = 0; i < firstDayIndex; i++) {
    const empty = document.createElement('div');
    empty.className = 'calendar-day empty-day';
    grid.appendChild(empty);
  }

  // Active days in month
  for (let day = 1; day <= totalDays; day++) {
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const cell = document.createElement('div');
    
    // Highlight current date cell matching student portal styling
    cell.className = `calendar-day ${dateStr === todayStr ? 'today-cell' : ''}`;

    const dayNum = document.createElement('span');
    dayNum.className = 'day-number';
    dayNum.textContent = day;
    cell.appendChild(dayNum);

    const dateObj = new Date(year, month - 1, day);
    const dayLong = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
    const dayShort = dateObj.toLocaleDateString('en-US', { weekday: 'short' });

    // Match class schedule by short ('Mon') or long ('Monday') day name
    schedules.filter(s => {
      if (!s.day_of_week) return false;
      const dbDay = s.day_of_week.trim();
      return dbDay === dayShort || dbDay === dayLong || dayLong.startsWith(dbDay);
    }).forEach(s => {
      const colorNum = courseColorMap[s.course_code] || 1;
      const badge = document.createElement('div');
      badge.className = `event-badge course-color-${colorNum}`;
      badge.innerHTML = `<strong>${s.course_code}</strong> ${s.start_time?.substring(0,5)} (${s.room || 'N/A'})`;
      
      const parentClass = cachedClasses.find(c => c.class_id === s.class_id) || s;
      badge.onclick = (e) => { e.stopPropagation(); openClassDetailModal(parentClass, s); };
      cell.appendChild(badge);
    });

    // Render assignments matching due date
    tasks.filter(t => t.due_date && t.due_date.startsWith(dateStr)).forEach(t => {
      const colorNum = courseColorMap[t.course_code] || 3;
      const taskTitle = t.task_title || t.title || 'Task';
      const badge = document.createElement('div');
      badge.className = `event-badge task-badge course-color-${colorNum}`;
      badge.innerHTML = `<strong>[Task] ${t.course_code || ''}</strong>: ${taskTitle}`;
      badge.onclick = (e) => { e.stopPropagation(); openTaskDetailModal(t); };
      cell.appendChild(badge);
    });

    grid.appendChild(cell);
  }
}

function renderTaskList(tasks) {
  const container = document.getElementById('teacher-task-list');
  container.innerHTML = '';

  if (tasks.length === 0) {
    container.innerHTML = '<div class="empty-dotted-box">No active assignments for this selection.</div>';
    return;
  }

  tasks.forEach(t => {
    const dueObj = new Date(t.due_date);
    const mName = dueObj.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
    const dNum = dueObj.getDate();
    const taskTitle = t.task_title || t.title || 'Task';

    const row = document.createElement('div');
    row.className = 'task-row-card';

    row.innerHTML = `
      <div class="date-badge-box">
        <span class="badge-month">${mName}</span>
        <span class="badge-day">${dNum}</span>
      </div>
      <div class="task-row-main">
        <div class="task-row-tags">
          <span class="badge-pill type-${t.task_type || 'assignment'}">${t.task_type || 'assignment'}</span>
          <strong>${t.course_code || ''}</strong>
        </div>
        <div class="task-row-title">${taskTitle}</div>
        <div class="task-row-meta">Due: ${t.due_date ? t.due_date.replace('T', ' ').substring(0, 16) : 'N/A'}</div>
      </div>
      <button class="btn btn-outline-sm">Details</button>
    `;

    // Attach click handler to the Details button specifically
    const detailsBtn = row.querySelector('button');
    detailsBtn.onclick = (e) => {
      e.stopPropagation();
      openTaskDetailModal(t);
    };

    container.appendChild(row);
  });
}

function populateTaskClassSelect() {
  const select = document.getElementById('task-class-select');
  select.innerHTML = '';
  cachedClasses.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.class_id;
    const courseTitle = c.course_name || c.course_title || '';
    opt.textContent = `${c.course_code} - ${courseTitle} (Sec ${c.section})`;
    select.appendChild(opt);
  });
}

function openCreateTaskModal() {
  document.getElementById('create-task-modal').classList.remove('hidden');
}

async function handleCreateTask(e) {
  e.preventDefault();
  const user = JSON.parse(localStorage.getItem('currentUser'));

  const payload = {
    class_id: document.getElementById('task-class-select').value,
    title: document.getElementById('task-title').value,
    description: document.getElementById('task-desc').value,
    task_type: document.getElementById('task-type').value,
    start_date: document.getElementById('task-start-date').value || null,
    due_date: document.getElementById('task-due-date').value
  };

  try {
    const res = await fetch(`/teachers/${user.id}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (res.ok) {
      closeModal('create-task-modal');
      loadTeacherDashboard();
    } else {
      alert(data.error || 'Failed to create task.');
    }
  } catch (err) {
    console.error('Create task error:', err);
  }
}

/* ==========================================================================
   TASK DETAIL & EDITING (Step 1: Read-Only View, Step 2: Edit Mode)
   ========================================================================== */

function openTaskDetailModal(task) {
  activeTaskForModal = task;
  const taskTitle = task.task_title || task.title || 'Task';

  // Populate Step 1: Read-Only Fields
  document.getElementById('task-view-course-code').textContent = task.course_code || 'COURSE';
  document.getElementById('task-view-title').textContent = taskTitle;
  document.getElementById('task-view-type-badge').textContent = task.task_type || 'assignment';
  document.getElementById('task-view-type-badge').className = `badge-pill type-${task.task_type || 'assignment'}`;
  document.getElementById('task-view-start-date').textContent = task.assigned_at ? task.assigned_at.replace('T', ' ').substring(0, 16) : 'NOW';
  document.getElementById('task-view-due-date').textContent = task.due_date ? task.due_date.replace('T', ' ').substring(0, 16) : 'N/A';
  document.getElementById('task-view-instructions').textContent = task.description || 'No detailed instructions provided.';

  // Reset to View Mode
  document.getElementById('task-view-container').classList.remove('hidden');
  document.getElementById('task-edit-container').classList.add('hidden');

  document.getElementById('task-detail-modal').classList.remove('hidden');
}

function enableTaskEditMode() {
  if (!activeTaskForModal) return;
  const task = activeTaskForModal;
  const taskTitle = task.task_title || task.title || '';

  // Populate Step 2: Editable Form Fields
  document.getElementById('edit-task-id').value = task.task_id;
  document.getElementById('edit-task-course-code').textContent = task.course_code || 'COURSE';
  document.getElementById('edit-task-title').value = taskTitle;
  document.getElementById('edit-task-desc').value = task.description || '';
  document.getElementById('edit-task-type').value = task.task_type || 'assignment';
  document.getElementById('edit-task-start-date').value = task.assigned_at ? task.assigned_at.substring(0, 16) : '';
  document.getElementById('edit-task-due-date').value = task.due_date ? task.due_date.substring(0, 16) : '';

  // Switch view containers
  document.getElementById('task-view-container').classList.add('hidden');
  document.getElementById('task-edit-container').classList.remove('hidden');
}

function cancelTaskEdit() {
  document.getElementById('task-edit-container').classList.add('hidden');
  document.getElementById('task-view-container').classList.remove('hidden');
}

async function handleUpdateTask(e) {
  e.preventDefault();
  const user = JSON.parse(localStorage.getItem('currentUser'));
  const taskId = document.getElementById('edit-task-id').value;

  const payload = {
    title: document.getElementById('edit-task-title').value,
    description: document.getElementById('edit-task-desc').value,
    task_type: document.getElementById('edit-task-type').value,
    start_date: document.getElementById('edit-task-start-date').value || null,
    due_date: document.getElementById('edit-task-due-date').value
  };

  try {
    const res = await fetch(`/teachers/${user.id}/tasks/${taskId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (res.ok) {
      closeModal('task-detail-modal');
      loadTeacherDashboard();
    } else {
      alert(data.error || 'Failed to update task.');
    }
  } catch (err) {
    console.error('Update task error:', err);
  }
}

async function deleteCurrentTask() {
  const user = JSON.parse(localStorage.getItem('currentUser'));
  const taskId = document.getElementById('edit-task-id').value;

  if (!confirm('Are you sure you want to delete this task?')) return;

  try {
    const res = await fetch(`/teachers/${user.id}/tasks/${taskId}`, { method: 'DELETE' });
    const data = await res.json();

    if (res.ok) {
      closeModal('task-detail-modal');
      loadTeacherDashboard();
    } else {
      alert(data.error || 'Failed to delete task.');
    }
  } catch (err) {
    console.error('Delete task error:', err);
  }
}

/* ==========================================================================
   CLASS DETAIL & ROSTER INSPECTION (Two-Step Inspection)
   ========================================================================== */

function openClassDetailModal(cls, scheduleObj = null) {
  activeClassForModal = cls;
  const courseTitle = cls.course_name || cls.course_title || 'Course';

  document.getElementById('class-modal-code').textContent = cls.course_code;
  document.getElementById('class-modal-title').textContent = `${cls.course_code} (Section ${cls.section})`;
  document.getElementById('class-info-name').textContent = courseTitle;

  const dayTime = scheduleObj 
    ? `${scheduleObj.day_of_week} ${scheduleObj.start_time?.substring(0,5)} - ${scheduleObj.end_time?.substring(0,5)}`
    : (cls.meetings || 'Scheduled Lecture');

  document.getElementById('class-info-schedule').textContent = dayTime;
  document.getElementById('class-info-room').textContent = (scheduleObj?.room || cls.room) || 'N/A';

  // Hide Roster Section initially
  document.getElementById('class-roster-section').classList.add('hidden');
  document.getElementById('btn-toggle-roster').textContent = 'View Enrolled Students';

  document.getElementById('class-detail-modal').classList.remove('hidden');
}

async function toggleStudentRoster() {
  const rosterSection = document.getElementById('class-roster-section');
  const toggleBtn = document.getElementById('btn-toggle-roster');

  if (!rosterSection.classList.contains('hidden')) {
    rosterSection.classList.add('hidden');
    toggleBtn.textContent = 'View Enrolled Students';
    return;
  }

  if (!activeClassForModal) return;

  const cls = activeClassForModal;
  const user = JSON.parse(localStorage.getItem('currentUser'));
  const rosterBox = document.getElementById('class-roster-list');

  rosterBox.innerHTML = '<p class="sub-text">Loading student roster...</p>';
  rosterSection.classList.remove('hidden');
  toggleBtn.textContent = 'Hide Enrolled Students';

  try {
    const res = await fetch(`/teachers/${user.id}/classes/${cls.class_id}/roster`);
    const data = await res.json();

    if (res.ok && data.roster && data.roster.length > 0) {
      rosterBox.innerHTML = data.roster.map(s => `
        <div class="modal-task-item">
          <span><strong>${s.student_name}</strong> (${s.student_email || 'Student'})</span>
          <span class="badge">Enrolled</span>
        </div>
      `).join('');
    } else {
      rosterBox.innerHTML = '<p class="sub-text">No students enrolled in this section.</p>';
    }
  } catch (err) {
    rosterBox.innerHTML = '<p class="sub-text">Failed to retrieve roster.</p>';
  }
}

/* ==========================================================================
   UTILITY NAVIGATION FUNCTIONS
   ========================================================================== */

function switchView(viewName) {
  document.getElementById('tab-btn-calendar').classList.toggle('active', viewName === 'calendar');
  document.getElementById('tab-btn-tasks').classList.toggle('active', viewName === 'tasks');

  document.getElementById('calendar-view-section').classList.toggle('hidden', viewName !== 'calendar');
  document.getElementById('tasks-view-section').classList.toggle('hidden', viewName !== 'tasks');
}

function changeMonth(delta) {
  let [y, m] = currentMonth.split('-').map(Number);
  m += delta;
  if (m > 12) { m = 1; y++; }
  if (m < 1) { m = 12; y--; }
  currentMonth = `${y}-${String(m).padStart(2, '0')}`;
  updateMonthDisplay();
  loadTeacherDashboard();
}

function updateMonthDisplay() {
  const [y, m] = currentMonth.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  document.getElementById('current-month-display').textContent = date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.add('hidden');
}

function logout() {
  localStorage.removeItem('currentUser');
  window.location.href = '/index.html';
}