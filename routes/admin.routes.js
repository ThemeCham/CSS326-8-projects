const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authenticate, authorizeRole } = require('../middleware/role-auth');

router.use(authenticate, authorizeRole('admin'));

// GET /admin/weekly-schedule — Get all weekly classes chronologically grouped by day
router.get('/weekly-schedule', async (req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT 
        s.schedule_id, s.day_of_week, s.start_time, s.end_time, s.room,
        c.class_id, c.section, c.course_code, co.course_name,
        u.user_id AS teacher_id, u.name AS teacher_name
      FROM Schedule s
      JOIN Class c ON s.class_id = c.class_id
      JOIN Course co ON c.course_code = co.course_code
      LEFT JOIN User u ON c.teacher_id = u.user_id
      ORDER BY FIELD(s.day_of_week, 'Mon','Tue','Wed','Thu','Fri','Sat','Sun'), s.start_time
    `);
    res.json({ schedules: rows });
  } catch (err) {
    console.error('Error fetching weekly schedule:', err);
    res.status(500).json({ error: 'Failed to fetch weekly schedule' });
  }
});

// GET /admin/search — Unified search for Student, Teacher/Instructor, or Class
router.get('/search', async (req, res) => {
  const { type, q } = req.query;
  const searchTerm = `%${q || ''}%`;

  try {
    let results = { students: [], instructors: [], classes: [] };

    if (!type || type === 'all' || type === 'student') {
      const [students] = await pool.execute(
        `SELECT user_id, name, email, role FROM User WHERE role = 'student' AND (name LIKE ? OR email LIKE ?) LIMIT 20`,
        [searchTerm, searchTerm]
      );
      results.students = students;
    }

    if (!type || type === 'all' || type === 'teacher' || type === 'instructor') {
      const [instructors] = await pool.execute(
        `SELECT user_id, name, email, role FROM User WHERE role IN ('teacher', 'instructor') AND (name LIKE ? OR email LIKE ?) LIMIT 20`,
        [searchTerm, searchTerm]
      );
      results.instructors = instructors;
    }

    if (!type || type === 'all' || type === 'class') {
      const [classes] = await pool.execute(
        `SELECT c.class_id, c.course_code, c.section, co.course_name AS course_title, u.name AS teacher_name
         FROM Class c
         JOIN Course co ON c.course_code = co.course_code
         LEFT JOIN User u ON c.teacher_id = u.user_id
         WHERE c.course_code LIKE ? OR co.course_name LIKE ? OR c.section LIKE ? LIMIT 20`,
        [searchTerm, searchTerm, searchTerm]
      );
      results.classes = classes;
    }

    res.json({ results });
  } catch (err) {
    console.error('Error executing admin search:', err);
    res.status(500).json({ error: 'Search failed' });
  }
});

// GET /admin/class/:id — Class info and enrolled student roster
router.get('/class/:id', async (req, res) => {
  const classId = req.params.id;
  try {
    const [classRows] = await pool.execute(
      `SELECT c.class_id, c.course_code, c.section, co.course_name, co.course_description,
              u.user_id AS teacher_id, u.name AS teacher_name,
              (SELECT GROUP_CONCAT(CONCAT(s.day_of_week, ' ', TIME_FORMAT(s.start_time, '%H:%i'), '-', TIME_FORMAT(s.end_time, '%H:%i'), IFNULL(CONCAT(' (', s.room, ')'), '')) SEPARATOR ', ') FROM Schedule s WHERE s.class_id = c.class_id) AS schedule_info
       FROM Class c
       JOIN Course co ON c.course_code = co.course_code
       LEFT JOIN User u ON c.teacher_id = u.user_id
       WHERE c.class_id = ?`,
      [classId]
    );

    if (classRows.length === 0) return res.status(404).json({ error: 'Class not found' });

    const [roster] = await pool.execute(
      `SELECT u.user_id, u.name AS student_name, u.email AS student_email, e.enrolled_at
       FROM Enrollment e
       JOIN User u ON e.student_id = u.user_id
       WHERE e.class_id = ?
       ORDER BY u.name`,
      [classId]
    );

    res.json({ details: classRows[0], roster });
  } catch (err) {
    console.error('Error fetching class details:', err);
    res.status(500).json({ error: 'Failed to load class info' });
  }
});

// GET /admin/instructor/:id — Read-only teacher dashboard view
router.get('/instructor/:id', async (req, res) => {
  const instructorId = req.params.id;
  const month = req.query.month || '2026-10';

  try {
    const [userRows] = await pool.execute(
      `SELECT user_id, name, email FROM User WHERE user_id = ? AND role IN ('teacher', 'instructor')`,
      [instructorId]
    );
    if (userRows.length === 0) return res.status(404).json({ error: 'Instructor not found' });

    const [classes] = await pool.execute(
      `SELECT c.class_id, c.course_code, c.section, co.course_name,
              (SELECT COUNT(*) FROM Enrollment e WHERE e.class_id = c.class_id) AS student_count
       FROM Class c
       JOIN Course co ON c.course_code = co.course_code
       WHERE c.teacher_id = ?`,
      [instructorId]
    );

    const [schedules] = await pool.execute(
      `SELECT s.schedule_id, s.class_id, s.day_of_week, TIME_FORMAT(s.start_time, '%H:%i') AS start_time, TIME_FORMAT(s.end_time, '%H:%i') AS end_time, s.room, c.course_code, c.section
       FROM Class c
       JOIN Schedule s ON c.class_id = s.class_id
       WHERE c.teacher_id = ?`,
      [instructorId]
    );

    const [tasks] = await pool.execute(
        `SELECT t.task_id, t.class_id, t.title, t.description, t.task_type,
                DATE_FORMAT(t.due_date, '%Y-%m-%d %H:%i') AS start_date,
                DATE_FORMAT(t.due_date, '%Y-%m-%d %H:%i') AS due_date,
                c.course_code, c.section
        FROM Task t
        JOIN Class c ON t.class_id = c.class_id
        WHERE t.created_by = ? AND DATE_FORMAT(t.due_date, '%Y-%m') = ?
        ORDER BY t.due_date`,
        [instructorId, month]
    );

    res.json({ instructor: userRows[0], classes, schedules, tasks });
  } catch (err) {
    console.error('Error fetching teacher data:', err);
    res.status(500).json({ error: 'Failed to load teacher data' });
  }
});

// GET /admin/student/:id — Admin student dashboard view with timetable, tasks, and conflict-free available classes
router.get('/student/:id', async (req, res) => {
  const studentId = req.params.id;
  const month = req.query.month || '2026-10';

  try {
    const [userRows] = await pool.execute(
      `SELECT user_id, name, email FROM User WHERE user_id = ? AND role = 'student'`,
      [studentId]
    );
    if (userRows.length === 0) return res.status(404).json({ error: 'Student not found' });

    // Enrolled classes
    const [enrolledClasses] = await pool.execute(
      `SELECT e.enrollment_id, c.class_id, c.course_code, c.section, co.course_name, u.name AS teacher_name
       FROM Enrollment e
       JOIN Class c ON e.class_id = c.class_id
       JOIN Course co ON c.course_code = co.course_code
       LEFT JOIN User u ON c.teacher_id = u.user_id
       WHERE e.student_id = ?`,
      [studentId]
    );

    // Timetable items for calendar rendering
    const [timetable] = await pool.execute(
      `SELECT e.enrollment_id, c.class_id, c.course_code, c.section, co.course_name AS course_title,
              s.day_of_week, TIME_FORMAT(s.start_time, '%H:%i') AS start_time, TIME_FORMAT(s.end_time, '%H:%i') AS end_time, s.room,
              u.name AS teacher_name
       FROM Enrollment e
       JOIN Class c ON e.class_id = c.class_id
       JOIN Course co ON c.course_code = co.course_code
       JOIN Schedule s ON c.class_id = s.class_id
       LEFT JOIN User u ON c.teacher_id = u.user_id
       WHERE e.student_id = ?`,
      [studentId]
    );

    // Tasks for calendar/task list
    const [tasks] = await pool.execute(
        `SELECT t.task_id, t.class_id, t.title AS task_title, t.description, t.task_type,
                DATE_FORMAT(t.due_date, '%Y-%m-%d %H:%i') AS start_date,
                DATE_FORMAT(t.due_date, '%Y-%m-%d %H:%i') AS due_date,
                c.course_code, c.section, u.name AS teacher_name, u.email AS teacher_email
        FROM Enrollment e
        JOIN Task t ON e.class_id = t.class_id
        JOIN Class c ON t.class_id = c.class_id
        LEFT JOIN User u ON c.teacher_id = u.user_id
        WHERE e.student_id = ? AND DATE_FORMAT(t.due_date, '%Y-%m') = ?
        ORDER BY t.due_date`,
        [studentId, month]
    );

    // Conflict-free class calculation
    const [studentSchedules] = await pool.execute(
      `SELECT s.day_of_week, s.start_time, s.end_time
       FROM Enrollment e
       JOIN Schedule s ON e.class_id = s.class_id
       WHERE e.student_id = ?`,
      [studentId]
    );

    const [allClasses] = await pool.execute(
      `SELECT c.class_id, c.course_code, c.section, co.course_name, u.name AS teacher_name
       FROM Class c
       JOIN Course co ON c.course_code = co.course_code
       LEFT JOIN User u ON c.teacher_id = u.user_id`
    );

    const [allSchedules] = await pool.execute(
      `SELECT class_id, day_of_week, start_time, end_time FROM Schedule`
    );

    const enrolledClassIds = new Set(enrolledClasses.map(c => c.class_id));

    const availableClasses = allClasses.filter(candidateClass => {
      if (enrolledClassIds.has(candidateClass.class_id)) return false;

      const candidateSlots = allSchedules.filter(s => s.class_id === candidateClass.class_id);

      for (const candSlot of candidateSlots) {
        for (const existingSlot of studentSchedules) {
          if (candSlot.day_of_week === existingSlot.day_of_week) {
            // Check time overlap: cand_start < exist_end AND exist_start < cand_end
            if (candSlot.start_time < existingSlot.end_time && existingSlot.start_time < candSlot.end_time) {
              return false; // Time conflict detected
            }
          }
        }
      }
      return true;
    });

    res.json({
      student: userRows[0],
      enrolledClasses,
      timetable,
      tasks,
      availableClasses
    });
  } catch (err) {
    console.error('Error fetching student admin data:', err);
    res.status(500).json({ error: 'Failed to load student data' });
  }
});

// POST /admin/student/:id/enroll — Assign student to class
router.post('/student/:id/enroll', async (req, res) => {
  const studentId = req.params.id;
  const { class_id } = req.body;

  try {
    await pool.execute(
      `INSERT INTO Enrollment (student_id, class_id) VALUES (?, ?)`,
      [studentId, class_id]
    );
    res.json({ message: 'Class assigned successfully' });
  } catch (err) {
    console.error('Enrollment error:', err);
    res.status(400).json({ error: err.sqlMessage || 'Failed to assign class' });
  }
});

// DELETE /admin/student/:id/enroll/:class_id — Drop class for student
router.delete('/student/:id/enroll/:class_id', async (req, res) => {
  const { id: studentId, class_id: classId } = req.params;

  try {
    await pool.execute(
      `DELETE FROM Enrollment WHERE student_id = ? AND class_id = ?`,
      [studentId, classId]
    );
    res.json({ message: 'Class dropped successfully' });
  } catch (err) {
    console.error('Drop class error:', err);
    res.status(500).json({ error: 'Failed to drop class' });
  }
});

module.exports = router;