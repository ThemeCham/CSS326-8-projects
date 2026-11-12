// CONFIGURABLE HOUR DELAY OFFSET (Matches teacher.js & student.js workaround)
const HOUR_DELAY = 14;

let currentTeacherId = null;
let currentTeacherMonth = '2026-10';
let teacherSelectedCourse = '';
let teacherClasses = [];
let teacherSchedules = [];
let teacherTasks = [];

let currentStudentId = null;
let currentStudentMonth = '2026-10';
let studentSelectedCourse = '';
let studentEnrolled = [];
let studentTimetable = [];
let studentTasks = [];

// Helper functions applying the HOUR_DELAY offset
function addHourDelay(dateInput) {
  if (!dateInput) return '';
  const d = new Date(new Date(dateInput).getTime() + (HOUR_DELAY * 60 * 60 * 1000));
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 16);
}

function formatDateTimeDisplay(dateInput) {
  const val = addHourDelay(dateInput);
  return val ? val.replace('T', ' ') : 'N/A';
}

document.addEventListener('DOMContentLoaded', async () => {
  let user;
  try {
    const sessionResponse = await fetch('/auth/me');
    if (!sessionResponse.ok) throw new Error('Not authenticated');
    user = (await sessionResponse.json()).user;
  } catch (_err) {
    localStorage.removeItem('currentUser');
    window.location.href = '/index.html';
    return;
  }
  if (user.role !== 'admin') {
    window.location.href = '/index.html';
    return;
  }
  localStorage.setItem('currentUser', JSON.stringify(user));

  document.getElementById('user-display-name').textContent = `Admin: ${user.name}`;

  const searchInput = document.getElementById('admin-search-query');
  if (searchInput) {
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        executeAdminSearch();
      }
    });
  }

  loadWeeklySchedule();
});

function getCourseColorNum(courseCode, courseList) {
  if (!courseCode) return 1;
  const idx = courseList.findIndex(c => (c.course_code || c.code) === courseCode);
  return idx >= 0 ? (idx % 10) + 1 : 1;
}

function getTaskTypeColorClass(type) {
  if (!type) return 'type-assignment';
  const t = String(type).toLowerCase().trim();
  if (t.includes('exam')) return 'type-exam';
  if (t.includes('quiz')) return 'type-quiz';
  if (t.includes('present')) return 'type-presentation';
  if (t.includes('project') || t.includes('lab')) return 'type-project';
  return 'type-assignment';
}

function closeAllModals() {
  document.querySelectorAll('.modal-overlay').forEach(modal => {
    modal.classList.add('hidden');
  });
}

function showView(viewId) {
  closeAllModals();
  document.getElementById('admin-main-view').classList.add('hidden');
  document.getElementById('admin-instructor-view').classList.add('hidden');
  document.getElementById('admin-student-view').classList.add('hidden');

  document.getElementById(viewId).classList.remove('hidden');
}

function showMainDashboard() {
  showView('admin-main-view');
  loadWeeklySchedule();
}

async function loadWeeklySchedule() {
  try {
    const res = await fetch('/admin/weekly-schedule');
    const data = await res.json();

    const container = document.getElementById('admin-weekly-schedule');
    container.innerHTML = '';

    const schedules = data.schedules || [];
    const daysOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const fullDayNames = {
      Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday',
      Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday'
    };

    daysOrder.forEach(day => {
      const dayClasses = schedules.filter(s => s.day_of_week === day);
      if (dayClasses.length === 0) return;

      const daySec = document.createElement('div');
      daySec.className = 'day-section';

      const dayTitle = document.createElement('div');
      dayTitle.className = 'day-title';
      dayTitle.textContent = fullDayNames[day] || day;
      daySec.appendChild(dayTitle);

      const grid = document.createElement('div');
      grid.className = 'day-class-grid';

      dayClasses.forEach(c => {
        const card = document.createElement('div');
        card.className = 'class-card';
        card.onclick = () => openClassDetailModal(c.class_id);

        card.innerHTML = `
          <div class="class-card-header">
            <span>${c.course_code} (Sec ${c.section})</span>
          </div>
          <div style="font-size: 0.85rem; font-weight: 600; margin-bottom: 0.3rem;">${c.course_name}</div>
          <div class="class-card-time">Time: ${c.start_time.substring(0,5)} - ${c.end_time.substring(0,5)}</div>
          <div class="class-card-room">Room: ${c.room || 'N/A'}</div>
          <div>
            ${c.teacher_id ? `
              <span class="instructor-link" onclick="event.stopPropagation(); openInstructorView(${c.teacher_id})">
                Instructor: ${c.teacher_name}
              </span>
            ` : '<span class="sub-text">No Instructor Assigned</span>'}
          </div>
        `;
        grid.appendChild(card);
      });

      daySec.appendChild(grid);
      container.appendChild(daySec);
    });
  } catch (err) {
    console.error('Failed to load weekly schedule:', err);
  }
}

async function openClassDetailModal(classId) {
  try {
    const res = await fetch(`/admin/class/${classId}`);
    const data = await res.json();
    const { details, roster } = data;

    document.getElementById('cd-title').textContent = `${details.course_code} Section ${details.section}`;
    
    const instructorHTML = details.teacher_id 
      ? `<strong class="instructor-link" style="cursor:pointer;" onclick="openInstructorView(${details.teacher_id})">${details.teacher_name}</strong>`
      : '<strong>N/A</strong>';

    document.getElementById('cd-info-top').innerHTML = `
      <div><span class="box-label">COURSE NAME</span><strong>${details.course_name}</strong></div>
      <div><span class="box-label">INSTRUCTOR</span>${instructorHTML}</div>
      <div><span class="box-label">SCHEDULE</span><strong>${details.schedule_info || 'N/A'}</strong></div>
    `;

    const rosterGrid = document.getElementById('cd-student-grid');
    rosterGrid.innerHTML = '';

    if (!roster || roster.length === 0) {
      rosterGrid.innerHTML = '<p class="sub-text">No students currently enrolled in this class.</p>';
    } else {
      roster.forEach(stu => {
        const card = document.createElement('div');
        card.className = 'student-card';
        card.onclick = () => openAdminStudentView(stu.user_id);
        card.innerHTML = `
          <div class="student-card-name">${stu.student_name || stu.name}</div>
          <div class="student-card-email">${stu.student_email || stu.email}</div>
        `;
        rosterGrid.appendChild(card);
      });
    }

    document.getElementById('modal-class-detail').classList.remove('hidden');
  } catch (err) {
    console.error('Error opening class details:', err);
  }
}

async function openInstructorView(instructorId) {
  currentTeacherId = instructorId;
  currentTeacherMonth = '2026-10';
  teacherSelectedCourse = '';
  await loadTeacherDashboardData();
  showView('admin-instructor-view');
  switchTeacherTab('calendar');
}

async function loadTeacherDashboardData() {
  try {
    const res = await fetch(`/admin/instructor/${currentTeacherId}?month=${currentTeacherMonth}`);
    const data = await res.json();

    document.getElementById('inst-view-name').textContent = `Instructor: ${data.instructor.name}`;
    document.getElementById('inst-view-email').textContent = `Email: ${data.instructor.email}`;

    teacherClasses = data.classes || [];
    teacherSchedules = data.schedules || [];
    teacherTasks = data.tasks || [];

    updateTeacherMonthDisplay();
    renderTeacherSidebarCourses();
    renderTeacherDashboardView();
  } catch (err) {
    console.error('Error loading teacher dashboard view:', err);
  }
}

function renderTeacherSidebarCourses() {
  const container = document.getElementById('inst-sidebar-courses');
  container.innerHTML = '';

  teacherClasses.forEach((cls) => {
    const colorNum = getCourseColorNum(cls.course_code, teacherClasses);
    const isSelected = teacherSelectedCourse === cls.course_code;

    const div = document.createElement('div');
    div.className = `sidebar-course-item ${isSelected ? 'active-course' : ''}`;
    div.onclick = () => filterTeacherCourse(isSelected ? '' : cls.course_code);

    div.innerHTML = `
      <span class="course-dot course-color-${colorNum}-dot"></span>
      <div class="course-meta">
        <strong>${cls.course_code}</strong>
        <div class="course-sub">${cls.course_name}</div>
        <div class="course-sec">Section ${cls.section} · ${cls.student_count || 0} enrolled</div>
      </div>
    `;
    container.appendChild(div);
  });
}

function filterTeacherCourse(code) {
  teacherSelectedCourse = code;
  renderTeacherSidebarCourses();
  renderTeacherDashboardView();
}

function renderTeacherDashboardView() {
  const showMorning = document.getElementById('inst-filter-morning').checked;
  const showAfternoon = document.getElementById('inst-filter-afternoon').checked;
  const tasksOnly = document.getElementById('inst-filter-tasks-only').checked;
  const typeFilter = document.getElementById('inst-task-type-filter').value;

  const filteredSchedules = teacherSchedules.filter(s => {
    if (teacherSelectedCourse && s.course_code !== teacherSelectedCourse) return false;
    if (tasksOnly) return false;
    const hour = parseInt(s.start_time ? s.start_time.split(':')[0] : '0', 10);
    if (!showMorning && hour < 12) return false;
    if (!showAfternoon && hour >= 12) return false;
    return true;
  });

  const filteredTasks = teacherTasks.filter(t => {
    if (teacherSelectedCourse && t.course_code !== teacherSelectedCourse) return false;
    if (typeFilter && t.task_type !== typeFilter) return false;
    const dueHour = t.due_date ? new Date(new Date(t.due_date).getTime() + (HOUR_DELAY * 3600 * 1000)).getUTCHours() : 12;
    if (!showMorning && dueHour < 12) return false;
    if (!showAfternoon && dueHour >= 12) return false;
    return true;
  });

  renderTeacherCalendarGrid(filteredSchedules, filteredTasks);
  renderTeacherTaskList(filteredTasks);
}

function renderTeacherCalendarGrid(schedules, tasks) {
  const grid = document.getElementById('inst-calendar-grid');
  grid.innerHTML = '';

  const [year, month] = currentTeacherMonth.split('-').map(Number);
  const totalDays = new Date(year, month, 0).getDate();
  const firstDayIndex = new Date(year, month - 1, 1).getDay();

  for (let i = 0; i < firstDayIndex; i++) {
    const empty = document.createElement('div');
    empty.className = 'calendar-day empty-day';
    grid.appendChild(empty);
  }

  for (let day = 1; day <= totalDays; day++) {
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const cell = document.createElement('div');
    cell.className = 'calendar-day';

    const dayNum = document.createElement('span');
    dayNum.className = 'day-number';
    dayNum.textContent = day;
    cell.appendChild(dayNum);

    const dateObj = new Date(year, month - 1, day);
    const dayLong = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
    const dayShort = dateObj.toLocaleDateString('en-US', { weekday: 'short' });

    schedules.filter(s => {
      const dbDay = (s.day_of_week || '').trim();
      return dbDay === dayShort || dbDay === dayLong || dayLong.startsWith(dbDay);
    }).forEach(s => {
      const colorNum = getCourseColorNum(s.course_code, teacherClasses);
      const startTime = s.start_time ? s.start_time.substring(0, 5) : '09:00';
      const endTime = s.end_time ? s.end_time.substring(0, 5) : '12:00';

      const badge = document.createElement('div');
      badge.className = `event-badge class-event course-color-${colorNum}`;
      badge.innerHTML = `<strong>${s.course_code}</strong><br><small>${startTime} - ${endTime} (${s.room || 'N/A'})</small>`;
      badge.onclick = (e) => { e.stopPropagation(); openClassDetailModal(s.class_id); };
      cell.appendChild(badge);
    });

    tasks.filter(t => t.due_date && addHourDelay(t.due_date).startsWith(dateStr)).forEach(t => {
      const colorNum = getCourseColorNum(t.course_code, teacherClasses);
      const badge = document.createElement('div');
      badge.className = `event-badge task-badge course-color-${colorNum}`;
      badge.innerHTML = `<strong>[Task] ${t.course_code}</strong>: ${t.title || t.task_title}`;
      badge.onclick = (e) => { e.stopPropagation(); openAdminTaskDetailModal(t); };
      cell.appendChild(badge);
    });

    grid.appendChild(cell);
  }
}

function renderTeacherTaskList(tasks) {
  const container = document.getElementById('inst-task-list');
  container.innerHTML = '';

  if (tasks.length === 0) {
    container.innerHTML = '<div class="empty-dotted-box">No assignments found for this selection.</div>';
    return;
  }

  const sortedTasks = [...tasks].sort((a, b) => new Date(a.due_date) - new Date(b.due_date));

  sortedTasks.forEach(t => {
    const dueObj = new Date(new Date(t.due_date).getTime() + (HOUR_DELAY * 3600 * 1000));
    const mName = dueObj.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase();
    const dNum = dueObj.getUTCDate();
    const typeClass = getTaskTypeColorClass(t.task_type);

    const row = document.createElement('div');
    row.className = 'task-row-card';
    row.innerHTML = `
      <div class="date-badge-box">
        <span class="badge-month">${mName}</span>
        <span class="badge-day">${dNum}</span>
      </div>
      <div class="task-row-main">
        <div class="task-row-tags">
          <span class="badge-pill ${typeClass}">${t.task_type || 'assignment'}</span>
          <strong>${t.course_code}</strong>
        </div>
        <div class="task-row-title">${t.title || t.task_title}</div>
        <div class="task-row-meta">Due: ${formatDateTimeDisplay(t.due_date)}</div>
      </div>
      <button class="btn btn-outline-sm" onclick="openAdminTaskDetailModalDirect(${t.task_id}, 'teacher')">View Details</button>
    `;
    container.appendChild(row);
  });
}

function switchTeacherTab(tab) {
  document.getElementById('inst-tab-cal').classList.toggle('active', tab === 'calendar');
  document.getElementById('inst-tab-tasks').classList.toggle('active', tab === 'tasks');
  document.getElementById('inst-sec-calendar').classList.toggle('hidden', tab !== 'calendar');
  document.getElementById('inst-sec-tasks').classList.toggle('hidden', tab !== 'tasks');
}

function changeTeacherMonth(delta) {
  let [y, m] = currentTeacherMonth.split('-').map(Number);
  m += delta;
  if (m > 12) { m = 1; y++; }
  if (m < 1) { m = 12; y--; }
  currentTeacherMonth = `${y}-${String(m).padStart(2, '0')}`;
  loadTeacherDashboardData();
}

function updateTeacherMonthDisplay() {
  const [y, m] = currentTeacherMonth.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  document.getElementById('inst-month-display').textContent = date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

async function openAdminStudentView(studentId) {
  currentStudentId = studentId;
  currentStudentMonth = '2026-10';
  studentSelectedCourse = '';
  await loadStudentDashboardData();
  showView('admin-student-view');
  switchStudentTab('calendar');
}

async function loadStudentDashboardData() {
  try {
    const res = await fetch(`/admin/student/${currentStudentId}?month=${currentStudentMonth}`);
    const data = await res.json();

    document.getElementById('stu-view-name').textContent = `Student: ${data.student.name}`;
    document.getElementById('stu-view-email').textContent = `Email: ${data.student.email} | Student ID: ${data.student.user_id}`;

    studentEnrolled = data.enrolledClasses || [];
    studentTimetable = data.timetable || [];
    studentTasks = data.tasks || [];

    const select = document.getElementById('assign-class-select');
    select.innerHTML = '<option value="">-- Select Available Conflict-Free Class --</option>';
    (data.availableClasses || []).forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.class_id;
      opt.textContent = `${c.course_code} (Sec ${c.section}) - ${c.course_name} (${c.teacher_name || 'No Instructor'})`;
      select.appendChild(opt);
    });

    const enrolledList = document.getElementById('stu-enrolled-list');
    enrolledList.innerHTML = '';
    if (studentEnrolled.length === 0) {
      enrolledList.innerHTML = '<p class="sub-text">Student is not currently enrolled in any classes.</p>';
    } else {
      studentEnrolled.forEach(c => {
        const item = document.createElement('div');
        item.className = 'card-item';
        item.style.display = 'flex';
        item.style.justifyContent = 'space-between';
        item.style.alignItems = 'center';
        item.innerHTML = `
          <div>
            <strong>${c.course_code} (Sec ${c.section})</strong>: ${c.course_name}
            <br><small class="sub-text">Instructor: ${c.teacher_name || 'N/A'}</small>
          </div>
          <button onclick="dropStudentClass(${c.class_id})" class="btn btn-outline-sm" style="color: #ef4444; border-color: #fca5a5;">Drop Class</button>
        `;
        enrolledList.appendChild(item);
      });
    }

    updateStudentMonthDisplay();
    renderStudentSidebarCourses();
    renderStudentDashboardView();
  } catch (err) {
    console.error('Error loading student admin data:', err);
  }
}

function renderStudentSidebarCourses() {
  const container = document.getElementById('stu-sidebar-courses');
  container.innerHTML = '';

  studentEnrolled.forEach((cls) => {
    const colorNum = getCourseColorNum(cls.course_code, studentEnrolled);
    const isSelected = studentSelectedCourse === cls.course_code;

    const div = document.createElement('div');
    div.className = `sidebar-course-item ${isSelected ? 'active-course' : ''}`;
    div.onclick = () => filterStudentCourse(isSelected ? '' : cls.course_code);

    div.innerHTML = `
      <span class="course-dot course-color-${colorNum}-dot"></span>
      <div class="course-meta">
        <strong>${cls.course_code}</strong>
        <div class="course-sub">${cls.course_name}</div>
        <div class="course-sec">Section ${cls.section} · ${cls.teacher_name || 'Instructor'}</div>
      </div>
    `;
    container.appendChild(div);
  });
}

function filterStudentCourse(code) {
  studentSelectedCourse = code;
  renderStudentSidebarCourses();
  renderStudentDashboardView();
}

function renderStudentDashboardView() {
  const showMorning = document.getElementById('stu-filter-morning').checked;
  const showAfternoon = document.getElementById('stu-filter-afternoon').checked;
  const tasksOnly = document.getElementById('stu-filter-tasks-only').checked;
  const typeFilter = document.getElementById('stu-task-type-filter').value;

  const filteredTimetable = studentTimetable.filter(t => {
    if (studentSelectedCourse && t.course_code !== studentSelectedCourse) return false;
    if (tasksOnly) return false;
    const hour = parseInt(t.start_time ? t.start_time.split(':')[0] : '0', 10);
    if (!showMorning && hour < 12) return false;
    if (!showAfternoon && hour >= 12) return false;
    return true;
  });

  const filteredTasks = studentTasks.filter(t => {
    if (studentSelectedCourse && t.course_code !== studentSelectedCourse) return false;
    if (typeFilter && t.task_type !== typeFilter) return false;
    const dueHour = t.due_date ? new Date(new Date(t.due_date).getTime() + (HOUR_DELAY * 3600 * 1000)).getUTCHours() : 12;
    if (!showMorning && dueHour < 12) return false;
    if (!showAfternoon && dueHour >= 12) return false;
    return true;
  });

  renderStudentCalendarGrid(filteredTimetable, filteredTasks);
  renderStudentTaskList(filteredTasks);
}

function renderStudentCalendarGrid(timetable, tasks) {
  const grid = document.getElementById('stu-calendar-grid');
  grid.innerHTML = '';

  const [year, month] = currentStudentMonth.split('-').map(Number);
  const totalDays = new Date(year, month, 0).getDate();
  const firstDayIndex = new Date(year, month - 1, 1).getDay();

  for (let i = 0; i < firstDayIndex; i++) {
    const empty = document.createElement('div');
    empty.className = 'calendar-day empty-day';
    grid.appendChild(empty);
  }

  for (let day = 1; day <= totalDays; day++) {
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const cell = document.createElement('div');
    cell.className = 'calendar-day';

    const dayNum = document.createElement('span');
    dayNum.className = 'day-number';
    dayNum.textContent = day;
    cell.appendChild(dayNum);

    const dateObj = new Date(year, month - 1, day);
    const dayLong = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
    const dayShort = dateObj.toLocaleDateString('en-US', { weekday: 'short' });

    timetable.filter(s => {
      const dbDay = (s.day_of_week || '').trim();
      return dbDay === dayShort || dbDay === dayLong || dayLong.startsWith(dbDay);
    }).forEach(s => {
      const colorNum = getCourseColorNum(s.course_code, studentEnrolled);
      const startTime = s.start_time ? s.start_time.substring(0, 5) : '09:00';
      const endTime = s.end_time ? s.end_time.substring(0, 5) : '12:00';

      const badge = document.createElement('div');
      badge.className = `event-badge class-event course-color-${colorNum}`;
      badge.innerHTML = `<strong>${s.course_code}</strong><br><small>${startTime} - ${endTime}</small>`;
      badge.onclick = (e) => { e.stopPropagation(); openClassDetailModal(s.class_id); };
      cell.appendChild(badge);
    });

    tasks.filter(t => t.due_date && addHourDelay(t.due_date).startsWith(dateStr)).forEach(t => {
      const colorNum = getCourseColorNum(t.course_code, studentEnrolled);
      const badge = document.createElement('div');
      badge.className = `event-badge task-badge course-color-${colorNum}`;
      badge.innerHTML = `<strong>${t.course_code}</strong>: ${t.task_title || t.title}`;
      badge.onclick = (e) => { e.stopPropagation(); openAdminTaskDetailModal(t); };
      cell.appendChild(badge);
    });

    grid.appendChild(cell);
  }
}

function renderStudentTaskList(tasks) {
  const container = document.getElementById('stu-task-list');
  container.innerHTML = '';

  if (tasks.length === 0) {
    container.innerHTML = '<div class="empty-dotted-box">No assigned tasks found for this selection.</div>';
    return;
  }

  const sortedTasks = [...tasks].sort((a, b) => new Date(a.due_date) - new Date(b.due_date));

  sortedTasks.forEach(t => {
    const dueObj = new Date(new Date(t.due_date).getTime() + (HOUR_DELAY * 3600 * 1000));
    const mName = dueObj.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase();
    const dNum = dueObj.getUTCDate();
    const typeClass = getTaskTypeColorClass(t.task_type);

    const row = document.createElement('div');
    row.className = 'task-row-card';
    row.innerHTML = `
      <div class="date-badge-box">
        <span class="badge-month">${mName}</span>
        <span class="badge-day">${dNum}</span>
      </div>
      <div class="task-row-main">
        <div class="task-row-tags">
          <span class="badge-pill ${typeClass}">${t.task_type || 'assignment'}</span>
          <strong>${t.course_code}</strong>
        </div>
        <div class="task-row-title">${t.task_title || t.title}</div>
        <div class="task-row-meta">Due: ${formatDateTimeDisplay(t.due_date)} · Instructor: ${t.teacher_name || 'N/A'}</div>
      </div>
      <button class="btn btn-outline-sm" onclick="openAdminTaskDetailModalDirect(${t.task_id}, 'student')">View Details</button>
    `;
    container.appendChild(row);
  });
}

function switchStudentTab(tab) {
  document.getElementById('stu-tab-cal').classList.toggle('active', tab === 'calendar');
  document.getElementById('stu-tab-tasks').classList.toggle('active', tab === 'tasks');
  document.getElementById('stu-sec-calendar').classList.toggle('hidden', tab !== 'calendar');
  document.getElementById('stu-sec-tasks').classList.toggle('hidden', tab !== 'tasks');
}

function changeStudentMonth(delta) {
  let [y, m] = currentStudentMonth.split('-').map(Number);
  m += delta;
  if (m > 12) { m = 1; y++; }
  if (m < 1) { m = 12; y--; }
  currentStudentMonth = `${y}-${String(m).padStart(2, '0')}`;
  loadStudentDashboardData();
}

function updateStudentMonthDisplay() {
  const [y, m] = currentStudentMonth.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  document.getElementById('stu-month-display').textContent = date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

async function assignClassToStudent() {
  const classId = document.getElementById('assign-class-select').value;
  if (!classId) return alert('Please select an available class to assign.');

  try {
    const res = await fetch(`/admin/student/${currentStudentId}/enroll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ class_id: classId })
    });

    const data = await res.json();
    if (res.ok) {
      loadStudentDashboardData();
    } else {
      alert(data.error || 'Failed to assign class.');
    }
  } catch (err) {
    console.error('Error assigning class:', err);
  }
}

async function dropStudentClass(classId) {
  if (!confirm('Are you sure you want to drop this class for the student?')) return;

  try {
    const res = await fetch(`/admin/student/${currentStudentId}/enroll/${classId}`, {
      method: 'DELETE'
    });

    if (res.ok) {
      loadStudentDashboardData();
    } else {
      alert('Failed to drop class.');
    }
  } catch (err) {
    console.error('Error dropping class:', err);
  }
}

function openAdminTaskDetailModal(task) {
  document.getElementById('atd-course-code').textContent = task.course_code || 'COURSE';
  document.getElementById('atd-title').textContent = task.title || task.task_title || 'Task Detail';
  document.getElementById('atd-type-badge').textContent = task.task_type || 'assignment';
  document.getElementById('atd-type-badge').className = `badge-pill ${getTaskTypeColorClass(task.task_type)}`;
  document.getElementById('atd-start-date').textContent = formatDateTimeDisplay(task.start_date || task.assigned_at) || 'N/A';
  document.getElementById('atd-due-date').textContent = formatDateTimeDisplay(task.due_date) || 'N/A';
  document.getElementById('atd-instructions').textContent = task.description || 'No detailed instructions provided.';

  document.getElementById('admin-task-detail-modal').classList.remove('hidden');
}

function openAdminTaskDetailModalDirect(taskId, context) {
  let task = null;
  if (context === 'teacher') {
    task = teacherTasks.find(t => t.task_id === taskId);
  } else if (context === 'student') {
    task = studentTasks.find(t => t.task_id === taskId);
  }
  if (task) openAdminTaskDetailModal(task);
}

async function executeAdminSearch() {
  const query = document.getElementById('admin-search-query').value.trim();
  const type = document.getElementById('admin-search-type').value;
  const container = document.getElementById('admin-search-results');

  if (!query) {
    container.classList.add('hidden');
    return;
  }

  try {
    const res = await fetch(`/admin/search?type=${type}&q=${encodeURIComponent(query)}`);
    const data = await res.json();
    const results = data.results || data;

    container.innerHTML = '<h4>Search Results</h4>';
    container.classList.remove('hidden');

    let hasResults = false;

    if (results.students && results.students.length > 0) {
      hasResults = true;
      container.innerHTML += '<strong style="display:block; margin-top:0.5rem;">Students:</strong>';
      results.students.forEach(s => {
        const div = document.createElement('div');
        div.className = 'search-result-item';
        div.innerHTML = `Student: <strong>${s.name}</strong> (${s.email})`;
        div.onclick = () => openAdminStudentView(s.user_id);
        container.appendChild(div);
      });
    }

    if (results.instructors && results.instructors.length > 0) {
      hasResults = true;
      container.innerHTML += '<strong style="display:block; margin-top:0.5rem;">Teachers / Instructors:</strong>';
      results.instructors.forEach(i => {
        const div = document.createElement('div');
        div.className = 'search-result-item';
        div.innerHTML = `Instructor: <strong>${i.name}</strong> (${i.email})`;
        div.onclick = () => openInstructorView(i.user_id);
        container.appendChild(div);
      });
    }

    if (results.classes && results.classes.length > 0) {
      hasResults = true;
      container.innerHTML += '<strong style="display:block; margin-top:0.5rem;">Classes:</strong>';
      results.classes.forEach(c => {
        const div = document.createElement('div');
        div.className = 'search-result-item';
        div.innerHTML = `Class: <strong>${c.course_code} (Sec ${c.section})</strong> - ${c.course_name || c.course_title}`;
        div.onclick = () => openClassDetailModal(c.class_id);
        container.appendChild(div);
      });
    }

    if (!hasResults) {
      container.innerHTML += '<p class="sub-text">No matching records found.</p>';
    }
  } catch (err) {
    console.error('Search error:', err);
  }
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.add('hidden');
}