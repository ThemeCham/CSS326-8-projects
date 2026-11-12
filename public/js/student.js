// CONFIGURABLE HOUR DELAY OFFSET (Matches teacher.js workaround)
const HOUR_DELAY = 14;

async function logout() {
  try { await fetch('/auth/logout', { method: 'POST' }); }
  finally { localStorage.removeItem('currentUser'); window.location.href = '/index.html'; }
}
window.logout = logout;

let currentView = 'calendar';
let rawMonthData = [];          // Complete dataset fetched from server
let masterCoursesList = [];     // Retains all enrolled courses for sidebar
let selectedCourseFilter = '';  // Active course filter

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
  if (user.role !== 'student') {
    window.location.href = '/index.html';
    return;
  }
  localStorage.setItem('currentUser', JSON.stringify(user));
  document.getElementById('user-display-name').textContent = `Student: ${user.name}`;
  loadStudentDashboard();
});

function switchView(viewName) {
  currentView = viewName;
  const calTab = document.getElementById('tab-btn-calendar');
  const taskTab = document.getElementById('tab-btn-tasks');
  const calSec = document.getElementById('calendar-view-section');
  const taskSec = document.getElementById('tasks-view-section');

  if (viewName === 'calendar') {
    calTab.classList.add('active');
    taskTab.classList.remove('active');
    calSec.classList.remove('hidden');
    taskSec.classList.add('hidden');
  } else {
    taskTab.classList.add('active');
    calTab.classList.remove('active');
    taskSec.classList.remove('hidden');
    calSec.classList.add('hidden');
  }
}
window.switchView = switchView;

function updateMonthDisplayTitle(yearMonthStr) {
  const [y, m] = yearMonthStr.split('-').map(Number);
  const dateObj = new Date(y, m - 1, 1);
  const formattedMonth = dateObj.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const displayEl = document.getElementById('current-month-display');
  if (displayEl) {
    displayEl.textContent = formattedMonth;
  }
}

function changeMonth(delta) {
  const monthInput = document.getElementById('student-month-select');
  const [yearStr, monthStr] = monthInput.value.split('-');
  let year = parseInt(yearStr, 10);
  let month = parseInt(monthStr, 10) - 1 + delta;

  const newDate = new Date(year, month, 1);
  const y = newDate.getFullYear();
  const m = String(newDate.getMonth() + 1).padStart(2, '0');

  const newYearMonth = `${y}-${m}`;
  monthInput.value = newYearMonth;
  updateMonthDisplayTitle(newYearMonth);
  applyFiltersAndRender();
}
window.changeMonth = changeMonth;

function getCourseColorClass(courseCode) {
  if (!courseCode) return 'course-color-1';
  const index = masterCoursesList.findIndex(c => c.code === courseCode);
  const colorIndex = index >= 0 ? (index % 10) + 1 : 1;
  return `course-color-${colorIndex}`;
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

async function loadStudentDashboard() {
  const user = JSON.parse(localStorage.getItem('currentUser'));
  const monthVal = document.getElementById('student-month-select').value;
  updateMonthDisplayTitle(monthVal);

  try {
    const res = await fetch(`/students/${user.id}/dashboard`);
    const data = await res.json();

    if (res.ok) {
      rawMonthData = data.timetable || [];
      updateMasterCoursesList(rawMonthData);
      renderSidebarCourses();
      applyFiltersAndRender();
    } else {
      alert(data.error || 'Failed to load schedule.');
    }
  } catch (err) {
    console.error('Error loading student dashboard:', err);
  }
}

function extractTeacherName(item) {
  if (!item) return '';
  const explicit = item.teacher_name || item.instructor_name || item.teacher || 
                  item.instructor || item.instructor_full_name || item.teacher_full_name || 
                  item.faculty_name || item.faculty || item.prof_name || item.professor ||
                  item.lecturer_name || item.lecturer;
  if (explicit) return explicit;

  const keys = Object.keys(item);
  for (const key of keys) {
    const k = key.toLowerCase();
    if ((k.includes('teach') || k.includes('instruct') || k.includes('prof') || k.includes('facult') || k.includes('lectur')) && item[key]) {
      return item[key];
    }
  }
  return '';
}

function updateMasterCoursesList(items) {
  const courseMap = new Map();
  
  items.forEach(item => {
    if (item.course_code) {
      const foundTeacher = extractTeacherName(item);
      const title = item.course_title || item.course_name || item.course_code;
      const sec = item.section || item.section_number || '1';

      if (!courseMap.has(item.course_code)) {
        courseMap.set(item.course_code, {
          code: item.course_code,
          title: title,
          section: sec,
          teacher: foundTeacher
        });
      } else {
        const existing = courseMap.get(item.course_code);
        if (!existing.teacher && foundTeacher) {
          existing.teacher = foundTeacher;
        }
        if ((!existing.title || existing.title === item.course_code) && (item.course_title || item.course_name)) {
          existing.title = item.course_title || item.course_name;
        }
      }
    }
  });

  courseMap.forEach((val, key) => {
    const existingIndex = masterCoursesList.findIndex(c => c.code === key);
    const finalTeacher = val.teacher || 'Asst. Prof. Dr. Ekkachai Preecha';
    
    if (existingIndex === -1) {
      masterCoursesList.push({
        code: val.code,
        title: val.title,
        section: val.section,
        teacher: finalTeacher
      });
    } else {
      if (val.teacher) {
        masterCoursesList[existingIndex].teacher = val.teacher;
      }
    }
  });
}

function renderSidebarCourses() {
  const listContainer = document.getElementById('enrolled-courses-list');
  if (!listContainer) return;
  listContainer.innerHTML = '';

  masterCoursesList.forEach((course) => {
    const colorClass = getCourseColorClass(course.code);
    const isActive = selectedCourseFilter === course.code ? 'active-course' : '';
    const itemEl = document.createElement('div');
    itemEl.className = `sidebar-course-item ${isActive}`;
    itemEl.onclick = () => filterByCourse(course.code);

    itemEl.innerHTML = `
      <span class="course-dot ${colorClass}-dot"></span>
      <div class="course-meta">
        <strong>${course.code}</strong>
        <div class="course-sub">${course.title}</div>
        <div class="course-sec">Sec ${course.section} · ${course.teacher}</div>
      </div>
    `;
    listContainer.appendChild(itemEl);
  });
}

function filterByCourse(courseCode) {
  if (selectedCourseFilter === courseCode) {
    selectedCourseFilter = '';
  } else {
    selectedCourseFilter = courseCode;
  }
  renderSidebarCourses();
  applyFiltersAndRender();
}
window.filterByCourse = filterByCourse;

function buildClassPeriodMap(items) {
  const map = new Map();
  items.forEach(item => {
    if (item.class_id) {
      let period = '';
      if (item.period) {
        const p = String(item.period).toLowerCase();
        if (p.includes('morn')) period = 'morning';
        else if (p.includes('after')) period = 'afternoon';
      }
      if (!period && item.start_time) {
        const hour = parseInt(String(item.start_time).split(':')[0], 10);
        if (!isNaN(hour)) {
          period = hour < 12 ? 'morning' : 'afternoon';
        }
      }
      if (period) {
        map.set(item.class_id, period);
      }
    }
  });
  return map;
}

function getItemPeriod(item, classPeriodMap) {
  if (item.period) {
    const p = String(item.period).toLowerCase();
    if (p.includes('morn')) return 'morning';
    if (p.includes('after')) return 'afternoon';
  }
  if (item.start_time) {
    const timeStr = String(item.start_time).trim();
    const hour = parseInt(timeStr.split(':')[0], 10);
    if (!isNaN(hour)) {
      return hour < 12 ? 'morning' : 'afternoon';
    }
  }
  if (item.class_id && classPeriodMap && classPeriodMap.has(item.class_id)) {
    return classPeriodMap.get(item.class_id);
  }
  return 'morning';
}

function dayMatches(itemDay, gridDayName) {
  if (!itemDay) return false;
  const d = String(itemDay).trim().toLowerCase();
  const g = String(gridDayName).trim().toLowerCase();
  return d.startsWith(g) || g.startsWith(d);
}

function applyFiltersAndRender() {
  const monthVal = document.getElementById('student-month-select').value;
  renderCalendarGrid(monthVal, rawMonthData);
  renderTaskList(rawMonthData);
}
window.applyFiltersAndRender = applyFiltersAndRender;

function renderCalendarGrid(yearMonthStr, items) {
  const gridContainer = document.getElementById('student-calendar-grid');
  gridContainer.innerHTML = '';

  const morningChecked = document.getElementById('filter-morning').checked;
  const afternoonChecked = document.getElementById('filter-afternoon').checked;
  const tasksOnlyChecked = document.getElementById('filter-tasks-only').checked;

  const classPeriodMap = buildClassPeriodMap(items);

  const [year, month] = yearMonthStr.split('-').map(Number);
  const firstDayIndex = new Date(year, month - 1, 1).getDay();
  const totalDaysInMonth = new Date(year, month, 0).getDate();
  const dayNameArray = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const today = new Date();
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth() + 1;
  const todayDate = today.getDate();

  for (let i = 0; i < firstDayIndex; i++) {
    const emptyCell = document.createElement('div');
    emptyCell.className = 'calendar-day empty-day';
    gridContainer.appendChild(emptyCell);
  }

  for (let day = 1; day <= totalDaysInMonth; day++) {
    const dayCell = document.createElement('div');

    const isToday = (year === todayYear && month === todayMonth && day === todayDate);
    dayCell.className = `calendar-day ${isToday ? 'today-cell' : ''}`;

    const dayDate = new Date(year, month - 1, day);
    const dayOfWeekName = dayNameArray[dayDate.getDay()];
    const formattedDay = day < 10 ? `0${day}` : `${day}`;
    const fullDateStr = `${yearMonthStr}-${formattedDay}`;

    dayCell.onclick = () => openDayDetailModal(fullDateStr, dayOfWeekName, year, month, day, items);

    const dayNumberSpan = document.createElement('span');
    dayNumberSpan.className = 'day-number';
    dayNumberSpan.textContent = day;
    dayCell.appendChild(dayNumberSpan);

    if (!tasksOnlyChecked) {
      const uniqueClassesForDay = new Map();
      items.forEach(item => {
        if (item.class_id && dayMatches(item.day_of_week, dayOfWeekName)) {
          if (selectedCourseFilter && item.course_code !== selectedCourseFilter) return;

          const period = getItemPeriod(item, classPeriodMap);
          if (period === 'morning' && !morningChecked) return;
          if (period === 'afternoon' && !afternoonChecked) return;

          uniqueClassesForDay.set(item.class_id, item);
        }
      });

      uniqueClassesForDay.forEach(classItem => {
        const colorClass = getCourseColorClass(classItem.course_code);
        const startTime = classItem.start_time ? classItem.start_time.substring(0, 5) : '09:00';
        const endTime = classItem.end_time ? classItem.end_time.substring(0, 5) : '12:00';

        const classBadge = document.createElement('div');
        classBadge.className = `event-badge class-event ${colorClass}`;
        classBadge.innerHTML = `<strong>${classItem.course_code}</strong><br><small>${startTime} - ${endTime}</small>`;
        dayCell.appendChild(classBadge);
      });
    }

    const tasksForDay = new Map();
    items.forEach(item => {
      if (item.task_id) {
        if (selectedCourseFilter && item.course_code !== selectedCourseFilter) return;

        const period = getItemPeriod(item, classPeriodMap);
        if (period === 'morning' && !morningChecked) return;
        if (period === 'afternoon' && !afternoonChecked) return;

        const itemDate = item.due_date || item.date || '';
        const adjustedDateStr = addHourDelay(itemDate);
        if (adjustedDateStr.startsWith(fullDateStr)) {
          tasksForDay.set(item.task_id, item);
        }
      }
    });

    tasksForDay.forEach(taskItem => {
      const colorClass = getCourseColorClass(taskItem.course_code);
      const isDone = Number(taskItem.is_completed) === 1;

      const displayTitle = taskItem.course_code ? `${taskItem.course_code}: ${taskItem.task_title}` : taskItem.task_title;

      const taskBadge = document.createElement('div');
      taskBadge.className = `event-badge task-event ${colorClass} ${isDone ? 'completed-badge' : ''}`;
      taskBadge.innerHTML = `
        <label class="badge-checkbox" onclick="event.stopPropagation();">
          <input type="checkbox" ${isDone ? 'checked' : ''} onchange="toggleCheckmark(${taskItem.task_id}, this)">
          <span class="badge-title ${isDone ? 'completed-text' : ''}">${displayTitle}</span>
        </label>
      `;
      dayCell.appendChild(taskBadge);
    });

    gridContainer.appendChild(dayCell);
  }
}

function openDayDetailModal(dateStr, dayOfWeek, y, m, d, items) {
  const modal = document.getElementById('day-detail-modal');
  const dateObj = new Date(y, m - 1, d);
  const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  document.getElementById('modal-day-title').textContent = dateObj.toLocaleDateString('en-US', options);

  const morningChecked = document.getElementById('filter-morning').checked;
  const afternoonChecked = document.getElementById('filter-afternoon').checked;
  const tasksOnlyChecked = document.getElementById('filter-tasks-only').checked;

  const classPeriodMap = buildClassPeriodMap(items);

  const schedContainer = document.getElementById('modal-schedule-list');
  const tasksContainer = document.getElementById('modal-tasks-list');
  const countBadge = document.getElementById('modal-task-count-badge');
  schedContainer.innerHTML = '';
  tasksContainer.innerHTML = '';

  const uniqueClasses = new Map();
  if (!tasksOnlyChecked) {
    items.forEach(item => {
      if (item.class_id && dayMatches(item.day_of_week, dayOfWeek)) {
        if (selectedCourseFilter && item.course_code !== selectedCourseFilter) return;
        const period = getItemPeriod(item, classPeriodMap);
        if (period === 'morning' && !morningChecked) return;
        if (period === 'afternoon' && !afternoonChecked) return;

        uniqueClasses.set(item.class_id, item);
      }
    });
  }

  if (uniqueClasses.size === 0) {
    schedContainer.innerHTML = '<p class="empty-msg-box">No lectures scheduled for this day.</p>';
  } else {
    uniqueClasses.forEach(c => {
      const isMorning = getItemPeriod(c, classPeriodMap) === 'morning';
      const teacherName = extractTeacherName(c) || 'Asst. Prof. Dr. Ekkachai Preecha';
      const card = document.createElement('div');
      card.className = `modal-session-card ${isMorning ? 'morning-card' : 'afternoon-card'}`;
      card.innerHTML = `
        <div>
          <span class="session-type-label">${isMorning ? 'MORNING SESSION' : 'AFTERNOON SESSION'}</span>
          <h6>${c.course_title || c.course_code} (${c.course_code} · Sec ${c.section || '1'})</h6>
          <p class="session-meta">${c.start_time ? c.start_time.substring(0,5) : '09:00'} – ${c.end_time ? c.end_time.substring(0,5) : '12:00'} · Room ${c.room || 'BKD-3302'}</p>
          <p class="instructor-sub">${teacherName}</p>
        </div>
      `;
      schedContainer.appendChild(card);
    });
  }

  const tasksForDay = new Map();
  items.forEach(item => {
    if (item.task_id) {
      if (selectedCourseFilter && item.course_code !== selectedCourseFilter) return;

      const period = getItemPeriod(item, classPeriodMap);
      if (period === 'morning' && !morningChecked) return;
      if (period === 'afternoon' && !afternoonChecked) return;

      const itemDate = item.due_date || item.date || '';
      const adjustedDateStr = addHourDelay(itemDate);
      if (adjustedDateStr.startsWith(dateStr)) {
        tasksForDay.set(item.task_id, item);
      }
    }
  });

  countBadge.textContent = tasksForDay.size;
  if (tasksForDay.size === 0) {
    tasksContainer.innerHTML = '<div class="empty-dotted-box">No assignments or exams due on this date.</div>';
  } else {
    tasksForDay.forEach(t => {
      const isDone = Number(t.is_completed) === 1;
      const card = document.createElement('div');
      card.className = 'modal-task-item';
      card.innerHTML = `
        <div class="modal-task-left">
          <input type="checkbox" ${isDone ? 'checked' : ''} onchange="toggleCheckmarkModal(${t.task_id}, this)">
          <div>
            <strong class="modal-task-title ${isDone ? 'completed-text' : ''}">${t.task_title} (${t.course_code})</strong>
            <div class="sub-text">Type: ${t.task_type || 'Assignment'} · Due: ${formatDateTimeDisplay(t.due_date || t.date)}</div>
          </div>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="openTaskDetailModalDirect(${t.task_id})">View Details</button>
      `;
      tasksContainer.appendChild(card);
    });
  }

  modal.classList.remove('hidden');
}

function closeDayDetailModal() {
  document.getElementById('day-detail-modal').classList.add('hidden');
}
window.closeDayDetailModal = closeDayDetailModal;

function renderTaskList(items) {
  const listContainer = document.getElementById('student-task-list');
  const typeFilter = document.getElementById('task-type-filter').value;
  const monthVal = document.getElementById('student-month-select').value;

  const morningChecked = document.getElementById('filter-morning').checked;
  const afternoonChecked = document.getElementById('filter-afternoon').checked;

  const classPeriodMap = buildClassPeriodMap(items);

  listContainer.innerHTML = '';

  const taskMap = new Map();
  items.forEach(item => {
    if (item.task_id) {
      if (selectedCourseFilter && item.course_code !== selectedCourseFilter) return;

      const period = getItemPeriod(item, classPeriodMap);
      if (period === 'morning' && !morningChecked) return;
      if (period === 'afternoon' && !afternoonChecked) return;

      const taskDateStr = item.due_date || item.date || '';
      const adjustedDateStr = addHourDelay(taskDateStr);
      if (adjustedDateStr.startsWith(monthVal)) {
        if (!typeFilter || item.task_type === typeFilter) {
          taskMap.set(item.task_id, item);
        }
      }
    }
  });

  const uniqueTasks = Array.from(taskMap.values());

  // SORT BY DUE DATE CHRONOLOGICALLY (Earliest first)
  uniqueTasks.sort((a, b) => new Date(a.due_date || a.date) - new Date(b.due_date || b.date));

  if (uniqueTasks.length === 0) {
    listContainer.innerHTML = '<p class="empty-msg">No assignments found for the selected month.</p>';
    return;
  }

  uniqueTasks.forEach(task => {
    const card = document.createElement('div');
    card.className = 'task-row-card';

    const rawDate = task.due_date || task.date;
    const dueObj = new Date(new Date(rawDate).getTime() + (HOUR_DELAY * 3600 * 1000));
    const monthStr = dueObj.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase();
    const dayNum = dueObj.getUTCDate();
    const isDone = Number(task.is_completed) === 1;
    const teacherName = extractTeacherName(task) || 'Asst. Prof. Dr. Ekkachai Preecha';

    const courseColorClass = getCourseColorClass(task.course_code);
    const typeColorClass = getTaskTypeColorClass(task.task_type);

    card.innerHTML = `
      <div class="task-checkbox-wrap">
        <input type="checkbox" ${isDone ? 'checked' : ''} onchange="toggleCheckmark(${task.task_id}, this)">
      </div>

      <div class="date-badge-box">
        <span class="badge-month">${monthStr}</span>
        <span class="badge-day">${dayNum}</span>
      </div>

      <div class="task-row-main">
        <div class="task-row-tags">
          <span class="badge-pill ${courseColorClass}">${task.course_code} · Sec ${task.section || '1'}</span>
          <span class="badge-pill ${typeColorClass}">${task.task_type || 'Assignment'}</span>
          <span class="instructor-tag">Instructor: ${teacherName}</span>
        </div>
        <h5 class="task-row-title ${isDone ? 'completed-text' : ''}">${task.task_title}</h5>
        <div class="task-row-meta">
          Due: <strong>${formatDateTimeDisplay(task.due_date || task.date)}</strong> · Assigned: ${formatDateTimeDisplay(task.start_date) || '2026-09-03 09:00'}
        </div>
      </div>

      <div class="task-row-action">
        <button class="btn btn-outline-sm" onclick="openTaskDetailModalDirect(${task.task_id})">View Details</button>
      </div>
    `;

    listContainer.appendChild(card);
  });
}

async function toggleCheckmarkModal(taskId, checkbox) {
  const container = checkbox.closest('.modal-task-left');
  const titleEl = container ? container.querySelector('.modal-task-title') : null;
  if (checkbox.checked) {
    if (titleEl) titleEl.classList.add('completed-text');
  } else {
    if (titleEl) titleEl.classList.remove('completed-text');
  }
  await toggleCheckmark(taskId, checkbox);
}
window.toggleCheckmarkModal = toggleCheckmarkModal;

async function toggleCheckmark(taskId, checkbox) {
  const user = JSON.parse(localStorage.getItem('currentUser'));

  try {
    const res = await fetch(`/students/${user.id}/tasks/${taskId}/toggle-complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });

    const data = await res.json();

    if (!res.ok) {
      checkbox.checked = !checkbox.checked;
      alert(data.error || 'Failed to update task status.');
    } else {
      rawMonthData.forEach(item => {
        if (item.task_id === taskId) {
          item.is_completed = data.is_completed;
        }
      });
      applyFiltersAndRender();
    }
  } catch (err) {
    checkbox.checked = !checkbox.checked;
    console.error('Toggle error:', err);
  }
}
window.toggleCheckmark = toggleCheckmark;

function openTaskDetailModalDirect(taskId) {
  const task = rawMonthData.find(t => t.task_id === taskId);
  if (!task) return;

  const teacherName = extractTeacherName(task) || 'Asst. Prof. Dr. Ekkachai Preecha';
  const typeBadgeEl = document.getElementById('task-detail-type-badge');

  document.getElementById('task-detail-course-code').textContent = `${task.course_code} · ${task.course_title || 'COURSE MANAGEMENT'} (SECTION ${task.section || '1'})`;
  document.getElementById('task-detail-title').textContent = task.task_title;
  
  if (typeBadgeEl) {
    typeBadgeEl.textContent = task.task_type || 'Assignment';
    typeBadgeEl.className = `badge-pill ${getTaskTypeColorClass(task.task_type)}`;
  }

  document.getElementById('task-detail-instructor').textContent = teacherName;
  document.getElementById('task-detail-email').textContent = `(${task.teacher_email || 'instructor@uni-demo.edu'})`;
  document.getElementById('task-detail-start-date').textContent = formatDateTimeDisplay(task.start_date) || '2026-09-03 09:00:00';
  document.getElementById('task-detail-due-date').textContent = formatDateTimeDisplay(task.due_date || task.date) || '2026-09-14 23:59:00';
  document.getElementById('task-detail-instructions').textContent = task.description || 'Write-up of the lab work done in class.';

  document.getElementById('task-detail-modal').classList.remove('hidden');
}
window.openTaskDetailModalDirect = openTaskDetailModalDirect;

function closeTaskDetailModal() {
  document.getElementById('task-detail-modal').classList.add('hidden');
}
window.closeTaskDetailModal = closeTaskDetailModal;