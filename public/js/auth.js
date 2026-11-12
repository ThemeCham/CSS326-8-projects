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

      if (data.user.role === 'student') window.location.href = '/student.html';
      else if (data.user.role === 'teacher' || data.user.role === 'instructor') window.location.href = '/teacher.html';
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

function fillTestCredentials(role) {
  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');

  if (role === 'student') {
    emailInput.value = 'mali.park@siit-demo.edu';
    passwordInput.value = 'student1234';
  } else if (role === 'instructor') {
    emailInput.value = 'pornthip.wattana@siit-demo.edu';
    passwordInput.value = 'teacher1234';
  } else if (role === 'admin') {
    emailInput.value = 'registrar.admin@siit-demo.edu';
    passwordInput.value = 'admin1234';
  }
}

async function logout() {
  try {
    await fetch('/auth/logout', { method: 'POST' });
  } finally {
    localStorage.removeItem('currentUser');
    window.location.href = '/index.html';
  }
}
window.logout = logout;