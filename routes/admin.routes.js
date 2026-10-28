const express = require('express');
const router = express.Router();
const pool = require('../db');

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
    res.json(rows);
  } catch (err) {
    console.error('Error fetching weekly schedule:', err);
    res.status(500).json({ error: 'Failed to fetch weekly schedule' });
  }
});

// GET /admin/search — Multi-entity search for Students, Instructors, and Classes
router.get('/search', async (req, res) => {
  const { query, type } = req.query;
  const searchTerm = `%${query || ''}%`;

  try {
    let results = { students: [], instructors: [], classes: [] };

    if (!type || type === 'all' || type === 'student') {
      const [students] = await pool.execute(
        `SELECT user_id, name, email FROM User WHERE role = 'student' AND (name LIKE ? OR email LIKE ?) LIMIT 20`,
        [searchTerm, searchTerm]
      );
      results.students = students;
    }

    if (!type || type === 'all' || type === 'instructor') {
      const [instructors] = await pool.execute(
        `SELECT user_id, name, email FROM User WHERE role IN ('teacher', 'instructor') AND (name LIKE ? OR email LIKE ?) LIMIT 20`,
        [searchTerm, searchTerm]
      );
      results.instructors = instructors;
    }

    if (!type || type === 'all' || type === 'class') {
      const [classes] = await pool.execute(
        `SELECT c.class_id, c.course_code, c.section, co.course_name, u.name AS teacher_name
         FROM Class c
         JOIN Course co ON c.course_code = co.course_code
         LEFT JOIN User u ON c.teacher_id = u.user_id
         WHERE c.course_code LIKE ? OR co.course_name LIKE ? OR c.section LIKE ? LIMIT 20`,
        [searchTerm, searchTerm, searchTerm]
      );
      results.classes = classes;
    }

    res.json(results);
  } catch (err) {
    console.error('Error executing admin search:', err);
    res.status(500).json({ error: 'Search failed' });
  }
});

// GET /admin/class/:id — Class details and enrolled student roster
router.get('/class/:id', async (req, res) => {
  const classId = req.params.id;
  try {
    const [classRows] = await pool.execute(
      `SELECT c.class_id, c.course_code, c.section, co.course_name, co.course_description, u.user_id AS teacher_id, u.name AS teacher_name,
              (SELECT GROUP_CONCAT(CONCAT(s.day_of_week, ' ', TIME_FORMAT(s.start_time, '%H:%i'), '-', TIME_FORMAT(s.end_time, '%H:%i'), IFNULL(CONCAT(' (', s.room, ')'), '')) SEPARATOR ', ') FROM Schedule s WHERE s.class_id = c.class_id) AS schedule_info
       FROM Class c
       JOIN Course co ON c.course_code = co.course_code
       LEFT JOIN User u ON c.teacher_id = u.user_id
       WHERE c.class_id = ?`,
      [classId]
    );

    if (classRows.length === 0) return res.status(404).json({ error: 'Class not found' });

    const [roster] = await pool.execute(
      `SELECT u.user_id, u.name, u.email, e.enrolled_at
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

// GET /admin/instructor/:id — Read-only view for an instructor (matches full instructor view structure)
router.get('/instructor/:id', async (req, res) => {
  const instructorId = req.params.id;
  try {
    const [userRows] = await pool.execute(
      `SELECT user_id, name, email FROM User WHERE user_id = ? AND role IN ('teacher', 'instructor')`,
      [instructorId]
    );
    if (userRows.length === 0) return res.status(404).json({ error: 'Instructor not found' });

    const [classes] = await pool.execute(
      `SELECT c.class_id, c.course_code, c.section, co.course_name,
              (SELECT COUNT(*) FROM Enrollment e WHERE e.class_id = c.class_id) AS student_count,
              (SELECT GROUP_CONCAT(CONCAT(s.day_of_week, ' ', TIME_FORMAT(s.start_time, '%H:%i'), '-', TIME_FORMAT(s.end_time, '%H:%i'), ' (', IFNULL(s.room, 'N/A'), ')') SEPARATOR ', ') FROM Schedule s WHERE s.class_id = c.class_id) AS schedule
       FROM Class c
       JOIN Course co ON c.course_code = co.course_code
       WHERE c.teacher_id = ?`,
      [instructorId]
    );

    const [scheduleSlots] = await pool.execute(
      `SELECT s.day_of_week, s.start_time, s.end_time, s.room, c.class_id, c.course_code, c.section, co.course_name
       FROM Class c
       JOIN Schedule s ON c.class_id = s.class_id
       JOIN Course co ON c.course_code = co.course_code
       WHERE c.teacher_id = ?
       ORDER BY FIELD(s.day_of_week, 'Mon','Tue','Wed','Thu','Fri','Sat','Sun'), s.start_time`,
      [instructorId]
    );

    const [tasks] = await pool.execute(
      `SELECT t.task_id, t.title, t.task_type, t.due_date, c.course_code, c.section
       FROM Task t
       JOIN Class c ON t.class_id = c.class_id
       WHERE t.created_by = ?
       ORDER BY t.due_date`,
      [instructorId]
    );

    res.json({ instructor: userRows[0], classes, scheduleSlots, tasks });
  } catch (err) {
    console.error('Error fetching instructor info:', err);
    res.status(500).json({ error: 'Failed to load instructor profile' });
  }
});

// GET /admin/student/:id — Admin student view with timetable grid, tasks, and non-conflicting available classes
router.get('/student/:id', async (req, res) => {
  const studentId = req.params.id;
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

    // Student timetable schedule slots
    const [studentSchedule] = await pool.execute(
      `SELECT s.day_of_week, s.start_time, s.end_time, s.room, c.class_id, c.course_code, c.section, co.course_name
       FROM Enrollment e
       JOIN Schedule s ON e.class_id = s.class_id
       JOIN Class c ON e.class_id = c.class_id
       JOIN Course co ON c.course_code = co.course_code
       WHERE e.student_id = ?
       ORDER BY FIELD(s.day_of_week, 'Mon','Tue','Wed','Thu','Fri','Sat','Sun'), s.start_time`,
      [studentId]
    );

    // Read-only student tasks
    const [tasks] = await pool.execute(
      `SELECT t.task_id, t.title, t.task_type, t.due_date, c.course_code, c.section
       FROM Enrollment e
       JOIN Task t ON e.class_id = t.class_id
       JOIN Class c ON t.class_id = c.class_id
       WHERE e.student_id = ?
       ORDER BY t.due_date`,
      [studentId]
    );

    // All classes and schedules for conflict checking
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

    // Filter available classes: exclude enrolled classes and time conflicts
    const availableClasses = allClasses.filter(candidateClass => {
      if (enrolledClassIds.has(candidateClass.class_id)) return false;

      const candidateSchedules = allSchedules.filter(s => s.class_id === candidateClass.class_id);

      for (const candSlot of candidateSchedules) {
        for (const existingSlot of studentSchedule) {
          if (candSlot.day_of_week === existingSlot.day_of_week) {
            // Overlap condition: cand_start < exist_end AND exist_start < cand_end
            if (candSlot.start_time < existingSlot.end_time && existingSlot.start_time < candSlot.end_time) {
              return false;
            }
          }
        }
      }
      return true;
    });

    res.json({
      student: userRows[0],
      enrolledClasses,
      studentSchedule,
      tasks,
      availableClasses
    });
  } catch (err) {
    console.error('Error fetching admin student data:', err);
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