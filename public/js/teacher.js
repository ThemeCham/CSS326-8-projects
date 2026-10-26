// public/js/teacher.js
document.addEventListener('DOMContentLoaded', () => {
  const user = JSON.parse(localStorage.getItem('currentUser'));

  if (!user || user.role !== 'teacher') {
    window.location.href = '/index.html';
    return;
  }

  document.getElementById('user-display-name').textContent = `Teacher: ${user.name}`;
  loadTeacherDashboard();

  document.getElementById('create-task-form').addEventListener('submit', handleCreateTask);
});

async function loadTeacherDashboard() {
  const user = JSON.parse(localStorage.getItem('currentUser'));

  try {
    const res = await fetch(`/teachers/${user.id}/dashboard`);
    const data = await res.json();

    if (res.ok) {
      renderClasses(data.classes);
      renderTasks(data.tasks);
      populateClassDropdown(data.classes);
    }
  } catch (err) {
    console.error('Teacher dashboard error:', err);
  }
}

function renderClasses(classes) {
  const container = document.getElementById('teacher-classes-list');
  container.innerHTML = '';

  if (!classes || classes.length === 0) {
    container.innerHTML = '<p class="empty-msg">No assigned classes found.</p>';
    return;
  }

  classes.forEach(c => {
    const card = document.createElement('div');
    card.className = 'info-card';
    card.innerHTML = `
      <div>
        <strong>${c.course_code} - ${c.course_title}</strong> (Section ${c.section})
        <p class="sub-text">Room: ${c.room || 'TBD'} | Day: ${c.day_of_week || 'N/A'}</p>
      </div>
      <button onclick="viewRoster(${c.class_id}, '${c.course_code}')" class="btn btn-secondary btn-sm">View Roster</button>
    `;
    container.appendChild(card);
  });
}

function renderTasks(tasks) {
  const container = document.getElementById('teacher-tasks-list');
  container.innerHTML = '';

  if (!tasks || tasks.length === 0) {
    container.innerHTML = '<p class="empty-msg">No tasks assigned yet.</p>';
    return;
  }

  tasks.forEach(t => {
    const card = document.createElement('div');
    card.className = 'info-card';
    card.innerHTML = `
      <div>
        <strong>${t.title}</strong> <span class="badge">${t.task_type}</span>
        <p class="sub-text">Due: ${t.due_date} | Class Section: ${t.section}</p>
      </div>
      <button onclick="deleteTask(${t.task_id})" class="btn btn-danger btn-sm">Delete</button>
    `;
    container.appendChild(card);
  });
}

function populateClassDropdown(classes) {
  const select = document.getElementById('task-class-id');
  select.innerHTML = '<option value="">Select a Class Section</option>';
  classes.forEach(c => {
    select.innerHTML += `<option value="${c.class_id}">${c.course_code} (Sec ${c.section})</option>`;
  });
}

async function handleCreateTask(e) {
  e.preventDefault();
  const user = JSON.parse(localStorage.getItem('currentUser'));

  const payload = {
    class_id: document.getElementById('task-class-id').value,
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
      closeModal('modal-create-task');
      document.getElementById('create-task-form').reset();
      loadTeacherDashboard();
    } else {
      alert(data.error || 'Failed to create task.');
    }
  } catch (err) {
    console.error('Create task error:', err);
  }
}

async function viewRoster(classId, courseCode) {
  const user = JSON.parse(localStorage.getItem('currentUser'));

  try {
    const res = await fetch(`/teachers/${user.id}/classes/${classId}/roster`);
    const data = await res.json();

    if (res.ok) {
      document.getElementById('modal-roster-title').textContent = `Roster for ${courseCode}`;
      const listContainer = document.getElementById('modal-roster-list');
      listContainer.innerHTML = '';

      if (data.roster.length === 0) {
        listContainer.innerHTML = '<p>No students enrolled in this section.</p>';
      } else {
        data.roster.forEach(student => {
          listContainer.innerHTML += `<div class="roster-item"><strong>${student.student_name}</strong> (${student.email})</div>`;
        });
      }

      document.getElementById('modal-class-roster').classList.remove('hidden');
    }
  } catch (err) {
    console.error('Fetch roster error:', err);
  }
}

async function deleteTask(taskId) {
  if (!confirm('Are you sure you want to delete this task?')) return;
  const user = JSON.parse(localStorage.getItem('currentUser'));

  try {
    const res = await fetch(`/teachers/${user.id}/tasks/${taskId}`, { method: 'DELETE' });
    if (res.ok) {
      loadTeacherDashboard();
    }
  } catch (err) {
    console.error('Delete task error:', err);
  }
}

function openCreateTaskModal() {
  document.getElementById('modal-create-task').classList.remove('hidden');
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.add('hidden');
}