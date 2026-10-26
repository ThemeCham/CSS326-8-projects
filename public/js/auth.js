// public/js/auth.js
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;

  try {
    const res = await fetch('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();

    if (res.ok) {
      localStorage.setItem('currentUser', JSON.stringify(data.user));

      // Redirect to the role-specific page
      if (data.user.role === 'student') window.location.href = '/student.html';
      else if (data.user.role === 'teacher') window.location.href = '/teacher.html';
      else if (data.user.role === 'admin') window.location.href = '/admin.html';
    } else {
      const errBox = document.getElementById('auth-error');
      errBox.textContent = data.error;
      errBox.classList.remove('hidden');
    }
  } catch (err) {
    console.error('Login error:', err);
  }
});

function logout() {
  localStorage.removeItem('currentUser');
  window.location.href = '/index.html';
}