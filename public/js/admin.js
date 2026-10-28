let currentSelectedStudentId = null;

document.addEventListener('DOMContentLoaded', () => {
  const user = JSON.parse(localStorage.getItem('currentUser'));
  if (!user || user.role !== 'admin') {
    window.location.href = '/index.html';
    return;
  }

  document.getElementById('user-display-name').textContent = `Admin: ${user.name}`;
  loadWeeklySchedule();
});

// View Navigation Manager
function showView(viewId) {
  document.getElementById('admin-main-view').classList.add('hidden');
  document.getElementById('admin-instructor-view').classList.add('hidden');
  document.getElementById('admin-student-view').classList.add('hidden');

  document.getElementById(viewId).classList.remove('hidden');
}

function showMainDashboard() {
  showView('admin-main-view');
  loadWeeklySchedule();
}

// Helper to render class grid into container
function renderClassGrid(scheduleData, targetContainerId, onClassClick) {
  const container = document.getElementById(targetContainerId);
  container.innerHTML = '';

  const daysOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const fullDayNames = {
    Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday',
    Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday'
  };

  daysOrder.forEach(day => {
    const dayClasses = scheduleData.filter(s => s.day_of_week === day);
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
      card.onclick = () => onClassClick(c.class_id);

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
}

// 1. Load Weekly Ongoing Classes
async function loadWeeklySchedule() {
  try {
    const res = await fetch('/admin/weekly-schedule');
    const scheduleData = await res.json();
    renderClassGrid(scheduleData, 'admin-weekly-schedule', openClassDetailModal);
  } catch (err) {
    console.error('Failed to load weekly schedule:', err);
  }
}

// 2. Open Class Details Modal with Student Roster Grid
async function openClassDetailModal(classId) {
  try {
    const res = await fetch(`/admin/class/${classId}`);
    const data = await res.json();

    const { details, roster } = data;

    document.getElementById('cd-title').textContent = `${details.course_code} - Section ${details.section}`;
    document.getElementById('cd-info-top').innerHTML = `
      <p><strong>Course Name:</strong> ${details.course_name}</p>
      <p><strong>Instructor:</strong> ${details.teacher_name || 'N/A'}</p>
      <p><strong>Schedule:</strong> ${details.schedule_info || 'N/A'}</p>
      <p style="font-size: 0.85rem; color: #64748b; margin-top: 0.4rem;">${details.course_description || ''}</p>
    `;

    const rosterGrid = document.getElementById('cd-student-grid');
    rosterGrid.innerHTML = '';

    if (roster.length === 0) {
      rosterGrid.innerHTML = '<p class="sub-text">No students currently enrolled in this class.</p>';
    } else {
      roster.forEach(stu => {
        const card = document.createElement('div');
        card.className = 'student-card';
        card.onclick = () => {
          closeModal('modal-class-detail');
          openAdminStudentView(stu.user_id);
        };
        card.innerHTML = `
          <div class="student-card-name">${stu.name}</div>
          <div class="student-card-email">${stu.email}</div>
        `;
        rosterGrid.appendChild(card);
      });
    }

    document.getElementById('modal-class-detail').classList.remove('hidden');
  } catch (err) {
    console.error('Error opening class details:', err);
  }
}

// 3. Read-Only Instructor View
async function openInstructorView(instructorId) {
  try {
    const res = await fetch(`/admin/instructor/${instructorId}`);
    const data = await res.json();

    document.getElementById('inst-view-name').textContent = `Instructor: ${data.instructor.name}`;
    document.getElementById('inst-view-email').textContent = `Email: ${data.instructor.email}`;

    // Render Weekly Teaching Schedule
    renderClassGrid(data.scheduleSlots, 'inst-weekly-schedule', openClassDetailModal);

    // Classes List
    const classesList = document.getElementById('inst-classes-list');
    classesList.innerHTML = '';
    data.classes.forEach(c => {
      const item = document.createElement('div');
      item.className = 'card-item';
      item.innerHTML = `
        <div>
          <strong>${c.course_code} (Sec ${c.section})</strong> - ${c.course_name}<br>
          <small class="sub-text">Enrolled Students: ${c.student_count} | Schedule: ${c.schedule || 'N/A'}</small>
        </div>
      `;
      classesList.appendChild(item);
    });

    // Tasks List
    const tasksList = document.getElementById('inst-tasks-list');
    tasksList.innerHTML = '';
    if (data.tasks.length === 0) {
      tasksList.innerHTML = '<p class="sub-text">No tasks created by this instructor.</p>';
    } else {
      data.tasks.forEach(t => {
        const item = document.createElement('div');
        item.className = 'card-item';
        item.innerHTML = `
          <div>
            <strong>[${t.task_type.toUpperCase()}] ${t.course_code}</strong>: ${t.title}<br>
            <small class="sub-text">Due: ${t.due_date ? new Date(t.due_date).toLocaleString() : 'N/A'}</small>
          </div>
        `;
        tasksList.appendChild(item);
      });
    }

    showView('admin-instructor-view');
  } catch (err) {
    console.error('Failed to open instructor view:', err);
  }
}

// 4. Admin Student View (Assign/Drop Class and Read-Only Tasks)
async function openAdminStudentView(studentId) {
  currentSelectedStudentId = studentId;
  try {
    const res = await fetch(`/admin/student/${studentId}`);
    const data = await res.json();

    document.getElementById('stu-view-name').textContent = `Student: ${data.student.name}`;
    document.getElementById('stu-view-email').textContent = `Email: ${data.student.email} | Student ID: ${data.student.user_id}`;

    // Available Conflict-Free Classes Dropdown
    const select = document.getElementById('assign-class-select');
    select.innerHTML = '<option value="">-- Select Available Conflict-Free Class --</option>';
    data.availableClasses.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.class_id;
      opt.textContent = `${c.course_code} (Sec ${c.section}) - ${c.course_name} (${c.teacher_name || 'No Instructor'})`;
      select.appendChild(opt);
    });

    // Enrolled Classes List with Drop Control
    const enrolledList = document.getElementById('stu-enrolled-list');
    enrolledList.innerHTML = '';
    if (data.enrolledClasses.length === 0) {
      enrolledList.innerHTML = '<p class="sub-text">Student is not enrolled in any classes.</p>';
    } else {
      data.enrolledClasses.forEach(c => {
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
          <button onclick="dropStudentClass(${c.class_id})" class="btn btn-outline-sm" style="color: #ef4444; border-color: #fca5a5;">Drop</button>
        `;
        enrolledList.appendChild(item);
      });
    }

    // Student Weekly Schedule Timetable Grid
    renderClassGrid(data.studentSchedule, 'stu-weekly-schedule', openClassDetailModal);

    // Read-Only Tasks List
    const tasksList = document.getElementById('stu-tasks-list');
    tasksList.innerHTML = '';
    if (data.tasks.length === 0) {
      tasksList.innerHTML = '<p class="sub-text">No assigned tasks found.</p>';
    } else {
      data.tasks.forEach(t => {
        const item = document.createElement('div');
        item.className = 'card-item';
        item.innerHTML = `
          <div>
            <strong>[${t.task_type.toUpperCase()}] ${t.course_code}</strong>: ${t.title}<br>
            <small class="sub-text">Due: ${t.due_date ? new Date(t.due_date).toLocaleString() : 'N/A'}</small>
          </div>
        `;
        tasksList.appendChild(item);
      });
    }

    showView('admin-student-view');
  } catch (err) {
    console.error('Failed to open student admin view:', err);
  }
}

// Assign Class API
async function assignClassToStudent() {
  const classId = document.getElementById('assign-class-select').value;
  if (!classId) return alert('Please select a class to assign.');

  try {
    const res = await fetch(`/admin/student/${currentSelectedStudentId}/enroll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ class_id: classId })
    });

    const data = await res.json();
    if (res.ok) {
      openAdminStudentView(currentSelectedStudentId);
    } else {
      alert(data.error || 'Failed to assign class.');
    }
  } catch (err) {
    console.error('Error assigning class:', err);
  }
}

// Drop Class API
async function dropStudentClass(classId) {
  if (!confirm('Are you sure you want to drop this class for the student?')) return;

  try {
    const res = await fetch(`/admin/student/${currentSelectedStudentId}/enroll/${classId}`, {
      method: 'DELETE'
    });

    if (res.ok) {
      openAdminStudentView(currentSelectedStudentId);
    } else {
      alert('Failed to drop class.');
    }
  } catch (err) {
    console.error('Error dropping class:', err);
  }
}

// System Search Implementation
async function executeAdminSearch() {
  const query = document.getElementById('admin-search-query').value.trim();
  const type = document.getElementById('admin-search-type').value;
  const container = document.getElementById('admin-search-results');

  if (!query) {
    container.classList.add('hidden');
    return;
  }

  try {
    const res = await fetch(`/admin/search?query=${encodeURIComponent(query)}&type=${type}`);
    const results = await res.json();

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
      container.innerHTML += '<strong style="display:block; margin-top:0.5rem;">Instructors:</strong>';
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
        div.innerHTML = `Class: <strong>${c.course_code} (Sec ${c.section})</strong> - ${c.course_name}`;
        div.onclick = () => openClassDetailModal(c.class_id);
        container.appendChild(div);
      });
    }

    if (!hasResults) {
      container.innerHTML += '<p class="sub-text">No matching entities found.</p>';
    }
  } catch (err) {
    console.error('Search error:', err);
  }
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.add('hidden');
}