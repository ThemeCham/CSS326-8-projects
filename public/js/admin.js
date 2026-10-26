// public/js/admin.js
document.addEventListener('DOMContentLoaded', () => {
  const user = JSON.parse(localStorage.getItem('currentUser'));

  if (!user || user.role !== 'admin') {
    window.location.href = '/index.html';
    return;
  }

  document.getElementById('user-display-name').textContent = `Admin: ${user.name}`;
  loadWeeklySchedule();
});

async function loadWeeklySchedule() {
  try {
    const res = await fetch('/admin/weekly-schedule');
    const data = await res.json();

    if (res.ok) {
      renderWeeklySchedule(data.schedules);
    }
  } catch (err) {
    console.error('Weekly schedule error:', err);
  }
}

function renderWeeklySchedule(schedules) {
  const container = document.getElementById('admin-weekly-schedule');
  container.innerHTML = '';

  if (!schedules || schedules.length === 0) {
    container.innerHTML = '<p class="empty-msg">No ongoing class schedules found.</p>';
    return;
  }

  let currentDay = '';
  schedules.forEach(s => {
    if (s.day_of_week !== currentDay) {
      currentDay = s.day_of_week;
      const dayHeader = document.createElement('h5');
      dayHeader.className = 'day-heading';
      dayHeader.textContent = `=== ${currentDay} ===`;
      container.appendChild(dayHeader);
    }

    const card = document.createElement('div');
    card.className = 'info-card';
    card.innerHTML = `
      <div>
        <strong>${s.course_code} - ${s.course_title}</strong> (Section ${s.section})
        <p class="sub-text">Time: ${s.start_time} - ${s.end_time} | Room: ${s.room}</p>
      </div>
      <div>
        <span class="instructor-tag">Instructor: ${s.teacher_name}</span>
      </div>
    `;
    container.appendChild(card);
  });
}

async function executeAdminSearch() {
  const type = document.getElementById('admin-search-type').value;
  const q = document.getElementById('admin-search-query').value;
  const resultsContainer = document.getElementById('admin-search-results');

  if (!q.trim()) {
    resultsContainer.innerHTML = '<p class="error-msg">Please enter a search query.</p>';
    return;
  }

  try {
    const res = await fetch(`/admin/search?type=${type}&q=${encodeURIComponent(q)}`);
    const data = await res.json();

    if (res.ok) {
      renderSearchResults(data.results, type);
    } else {
      resultsContainer.innerHTML = `<p class="error-msg">${data.error}</p>`;
    }
  } catch (err) {
    console.error('Search error:', err);
  }
}

function renderSearchResults(results, type) {
  const container = document.getElementById('admin-search-results');
  container.innerHTML = '';

  if (!results || results.length === 0) {
    container.innerHTML = '<p class="empty-msg">No matching records found.</p>';
    return;
  }

  results.forEach(item => {
    const row = document.createElement('div');
    row.className = 'search-result-row';

    if (type === 'student' || type === 'teacher') {
      row.innerHTML = `
        <div>
          <strong>[ID: ${item.user_id}] ${item.name}</strong> (${item.email})
          <span class="badge">${item.role}</span>
        </div>
      `;
    } else if (type === 'class') {
      row.innerHTML = `
        <div>
          <strong>[Class ID: ${item.class_id}] ${item.course_code} - ${item.course_title}</strong> (Section ${item.section})
          <p class="sub-text">Teacher: ${item.teacher_name}</p>
        </div>
      `;
    }

    container.appendChild(row);
  });
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.add('hidden');
}