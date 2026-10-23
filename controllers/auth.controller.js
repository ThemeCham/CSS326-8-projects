// controllers/auth.controller.js
// Implements CSS326 Password Hashing Handout (bcryptjs) + Stored Procedure sp_login_lookup.
const bcrypt = require('bcryptjs');
const pool = require('../db');

// Log details on the server; send only a generic message to the client (Lab 11 pattern).
function fail(res, err) {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again later.' });
}

const VALID_ROLES = new Set(['student', 'teacher', 'admin']);

// ---------------------------------------------------------------------
// POST /auth/register
// Body: { name, email, password, role }
// Hashes password with bcrypt.hash(password, 10) BEFORE the parameterized INSERT.
// ---------------------------------------------------------------------
exports.register = async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const role = String(req.body.role || 'student').trim().toLowerCase();

  if (!name || !email || !password || password.length < 8) {
    return res.status(400).json({ error: 'Need name, email, and at least an 8-character password' });
  }
  if (!VALID_ROLES.has(role)) {
    return res.status(400).json({ error: 'Role must be student, teacher, or admin' });
  }

  try {
    const hash = await bcrypt.hash(password, 10); // hash BEFORE the INSERT (Password Hashing Handout 6.1)
    const [result] = await pool.execute(
      'INSERT INTO `User` (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name, email, hash, role]
    );
    res.status(201).json({
      message: 'Account created',
      user: { user_id: result.insertId, name, email, role }
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Email already registered' });
    }
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// POST /auth/login
// Body: { email, password }
// Calls stored procedure sp_login_lookup(p_email) from base.sql, rejects NULL
// password_hash (per base.sql comment), and verifies via bcrypt.compare().
// ---------------------------------------------------------------------
exports.login = async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Invalid email or password' });
  }

  try {
    // Call stored procedure sp_login_lookup defined in base.sql
    const [sets] = await pool.execute('CALL sp_login_lookup(?)', [email]);
    const rows = Array.isArray(sets[0]) ? sets[0] : sets;
    const user = rows[0];

    // base.sql line 21: "Login code must reject users whose hash is NULL before calling bcrypt.compare."
    const ok = Boolean(
      user &&
      user.password_hash !== null &&
      await bcrypt.compare(password, user.password_hash)
    );

    if (!ok) {
      // Same generic message for 'no such email' and 'wrong password' (Handout Section 6.2 & 7)
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Never send password_hash back to the client
    res.json({
      user_id: user.user_id,
      name: user.name,
      email,
      role: user.role
    });
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// GET /auth/demo-users
// Returns sample accounts (without password_hash) to switch roles quickly in demo.
// ---------------------------------------------------------------------
exports.demoUsers = async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT user_id, name, email, role,
              (password_hash IS NOT NULL) AS has_password
         FROM \`User\`
        WHERE user_id IN (1, 2, 16, 18, 22, 24, 25, 156, 158, 216)
        ORDER BY FIELD(role, 'student', 'teacher', 'admin'), user_id`
    );
    res.json(rows);
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// GET /auth/sync-state
// Hydrates the frontend SPA with the live MySQL tables & views so any
// CRUD changes (courses, classes, schedules, enrollments, tasks, audits, users)
// persist across account switches, browser tabs, and page refreshes.
// Never exposes password_hash to the client.
// ---------------------------------------------------------------------
exports.syncState = async (req, res) => {
  try {
    const [users] = await pool.execute(
      'SELECT user_id, name, email, role FROM `User` ORDER BY user_id'
    );
    const [courses] = await pool.execute(
      'SELECT course_code, course_name, course_description FROM Course ORDER BY course_code'
    );
    const [classes] = await pool.execute(
      `SELECT c.class_id, c.course_code, c.section, c.teacher_id,
              COUNT(e.enrollment_id) AS student_count
         FROM Class c
         LEFT JOIN Enrollment e ON e.class_id = c.class_id
        GROUP BY c.class_id, c.course_code, c.section, c.teacher_id
        ORDER BY c.class_id`
    );
    const [schedules] = await pool.execute(
      `SELECT schedule_id, class_id, day_of_week,
              TIME_FORMAT(start_time, '%H:%i') AS start_time,
              TIME_FORMAT(end_time, '%H:%i')   AS end_time,
              room
         FROM Schedule
        ORDER BY schedule_id`
    );
    const [enrollments] = await pool.execute(
      `SELECT enrollment_id, student_id, class_id,
              DATE_FORMAT(enrolled_at, '%Y-%m-%d %H:%i:%s') AS enrolled_at
         FROM Enrollment
        ORDER BY enrollment_id`
    );
    const [tasks] = await pool.execute(
      `SELECT task_id, class_id, created_by, title, description, task_type,
              DATE_FORMAT(start_date, '%Y-%m-%d %H:%i:%s') AS start_date,
              DATE_FORMAT(due_date, '%Y-%m-%d %H:%i:%s')   AS due_date
         FROM Task
        ORDER BY task_id`
    );
    const [taskAudit] = await pool.execute(
      `SELECT audit_id,
              DATE_FORMAT(changed_at, '%Y-%m-%d %H:%i:%s') AS changed_at,
              task_id, course_code, section, teacher_name, task_title, change_summary
         FROM vw_task_change_log
        ORDER BY audit_id DESC
        LIMIT 50`
    );

    res.json({
      users,
      courses,
      classes,
      schedules,
      enrollments,
      tasks,
      taskAudit
    });
  } catch (err) {
    fail(res, err);
  }
};
