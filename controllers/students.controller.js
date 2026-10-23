// controllers/students.controller.js
// Student flows from Proposal (Pages 2 & 13):
//   Flow 2: Day Detail pop-up (Today's Schedule + Due Assignments)
//   Flow 3 & 4: Monthly Calendar + Sidebar Filters (Morning/Afternoon/Due Tasks Only/Course)
//   Flow 5: Specific Date Details
//   CRUD Delete: Drop Class (DELETE FROM Enrollment)
//   Stored Procedure + Trigger: Enroll Student (CALL sp_enroll_student + trg_enrollment_before_insert)
const pool = require('../db');

function fail(res, err) {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again later.' });
}

const isPosInt = (v) => Number.isInteger(v) && v > 0;

// Helper: verify user has student (or admin) role using stored function fn_user_has_role
async function verifyStudentAccess(studentId) {
  const [rows] = await pool.execute(
    `SELECT user_id, name, email, role,
            fn_user_has_role(?, 'student') AS is_student,
            fn_user_has_role(?, 'admin')   AS is_admin
       FROM \`User\` WHERE user_id = ?`,
    [studentId, studentId, studentId]
  );
  return rows[0] || null;
}

// ---------------------------------------------------------------------
// GET /students/:id/dashboard
// Query params:
//   month=YYYY-MM (optional, e.g. 2026-10)
//   period=morning|afternoon (optional filter on Schedule.start_time)
//   dueOnly=true|false (optional filter to hide recurring lectures on calendar)
//   course=CSS326 (optional course_code filter)
//   search=... (optional keyword search on course/task title)
// Reads from vw_student_timetable and vw_student_tasks defined in base.sql.
// ---------------------------------------------------------------------
exports.getDashboard = async (req, res) => {
  const studentId = Number(req.params.id);
  if (!isPosInt(studentId)) {
    return res.status(400).json({ error: 'student id must be a positive integer' });
  }

  try {
    const user = await verifyStudentAccess(studentId);
    if (!user || (!user.is_student && !user.is_admin)) {
      return res.status(403).json({ error: 'Access denied: student role required' });
    }

    const { month, period, dueOnly, course, search } = req.query;

    // 1. Student's enrolled classes & weekly timetable (vw_student_timetable)
    let schedSql = `
      SELECT student_id, student_name, class_id, course_code, course_name,
             section, professor, professor_email, day_of_week,
             TIME_FORMAT(start_time, '%H:%i') AS start_time,
             TIME_FORMAT(end_time, '%H:%i')   AS end_time,
             duration_minutes, room
        FROM vw_student_timetable
       WHERE student_id = ?`;
    const schedParams = [studentId];

    if (period === 'morning') {
      schedSql += " AND start_time < '12:00:00'";
    } else if (period === 'afternoon') {
      schedSql += " AND start_time >= '12:00:00'";
    }
    if (course) {
      schedSql += ' AND course_code = ?';
      schedParams.push(String(course));
    }
    if (search) {
      schedSql += ' AND (course_code LIKE ? OR course_name LIKE ?)';
      const pat = `%${String(search)}%`;
      schedParams.push(pat, pat);
    }
    schedSql += ' ORDER BY day_of_week, start_time';

    const [timetable] = dueOnly === 'true'
      ? [[]]
      : await pool.execute(schedSql, schedParams);

    // Always fetch full enrolled course list for the left sidebar
    const [enrolledCourses] = await pool.execute(
      `SELECT DISTINCT class_id, course_code, course_name, section, professor, day_of_week,
              TIME_FORMAT(start_time, '%H:%i') AS start_time,
              TIME_FORMAT(end_time, '%H:%i')   AS end_time, room
         FROM vw_student_timetable
        WHERE student_id = ?
        ORDER BY course_code, section`,
      [studentId]
    );

    // 2. Student's tasks (vw_student_tasks)
    let taskSql = `
      SELECT student_id, class_id, course_code, course_name, section,
             task_id, task_title, task_type, description, assigned_by,
             assigned_at, due_day, due_date, time_left, minutes_left
        FROM vw_student_tasks
       WHERE student_id = ?`;
    const taskParams = [studentId];

    if (month && /^\d{4}-\d{2}$/.test(String(month))) {
      taskSql += ' AND DATE_FORMAT(due_date, "%Y-%m") = ?';
      taskParams.push(String(month));
    }
    if (course) {
      taskSql += ' AND course_code = ?';
      taskParams.push(String(course));
    }
    if (search) {
      taskSql += ' AND (course_code LIKE ? OR course_name LIKE ? OR task_title LIKE ?)';
      const pat = `%${String(search)}%`;
      taskParams.push(pat, pat, pat);
    }
    taskSql += ' ORDER BY due_date ASC, task_id ASC';

    const [tasks] = await pool.execute(taskSql, taskParams);

    res.json({
      student: { user_id: user.user_id, name: user.name, email: user.email, role: user.role },
      enrolledCourses,
      timetable,
      tasks
    });
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// GET /students/:id/day-detail?date=YYYY-MM-DD
// Proposal Flow 2 ("Day Detail pop-up") & Flow 5 ("Viewing Specific Date Details").
// Returns classes meeting on that day of week + tasks due on that date.
// ---------------------------------------------------------------------
exports.getDayDetail = async (req, res) => {
  const studentId = Number(req.params.id);
  const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10));

  if (!isPosInt(studentId) || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return res.status(400).json({ error: 'Valid student id and date (YYYY-MM-DD) are required' });
  }

  try {
    // Map YYYY-MM-DD to 'Mon'..'Sun' in MySQL using ELT(WEEKDAY(?)+1, ...)
    const [schedules] = await pool.execute(
      `SELECT class_id, course_code, course_name, section, professor,
              day_of_week,
              TIME_FORMAT(start_time, '%H:%i') AS start_time,
              TIME_FORMAT(end_time, '%H:%i')   AS end_time,
              IF(start_time < '12:00:00', 'MORNING SESSION', 'AFTERNOON SESSION') AS session_label,
              room
         FROM vw_student_timetable
        WHERE student_id = ?
          AND day_of_week = ELT(WEEKDAY(?) + 1, 'Mon','Tue','Wed','Thu','Fri','Sat','Sun')
        ORDER BY start_time ASC`,
      [studentId, dateStr]
    );

    const [dueTasks] = await pool.execute(
      `SELECT task_id, class_id, course_code, course_name, section,
              task_title, task_type, description, assigned_by,
              assigned_at, due_date, time_left
         FROM vw_student_tasks
        WHERE student_id = ?
          AND DATE(due_date) = ?
        ORDER BY due_date ASC`,
      [studentId, dateStr]
    );

    res.json({
      date: dateStr,
      schedules,
      dueTasks
    });
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// GET /students/:id/available-classes
// Lists all classes in the catalog so the student can enroll (and test clash/duplicate triggers).
// ---------------------------------------------------------------------
exports.getAvailableClasses = async (req, res) => {
  const studentId = Number(req.params.id);
  if (!isPosInt(studentId)) {
    return res.status(400).json({ error: 'student id must be a positive integer' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT vc.class_id, vc.course_code, vc.course_name, vc.section,
              vc.teacher_name, vc.meetings, vc.student_count,
              EXISTS(SELECT 1 FROM Enrollment e WHERE e.student_id = ? AND e.class_id = vc.class_id) AS is_enrolled
         FROM vw_teacher_classes vc
        ORDER BY vc.course_code, vc.section`,
      [studentId]
    );
    res.json(rows);
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// POST /students/:id/enrollments      body: { "class_id": 8 }
// Calls stored procedure sp_enroll_student(p_student_id, p_class_id, OUT p_enrollment_id).
// Trigger trg_enrollment_before_insert checks:
//   1. Duplicate enrollment -> SIGNAL 45000 'Student is already enrolled in this class'
//   2. Role check           -> SIGNAL 45000 'Only users with the student role can enroll'
//   3. Timetable clash      -> SIGNAL 45000 'Student already has a class at an overlapping time'
// ---------------------------------------------------------------------
exports.enrollClass = async (req, res) => {
  const studentId = Number(req.params.id);
  const classId = Number(req.body.class_id);

  if (!isPosInt(studentId) || !isPosInt(classId)) {
    return res.status(400).json({ error: 'student id and class_id must be positive integers' });
  }

  try {
    try {
      await pool.execute('CALL sp_enroll_student(?, ?, @enrollment_id)', [studentId, classId]);
    } catch (innerErr) {
      if (innerErr.code === 'ER_MALFORMED_PACKET' || innerErr.code === 'ER_PS_NO_RECURSION') {
        await pool.query('CALL sp_enroll_student(?, ?, @enrollment_id)', [studentId, classId]);
      } else {
        throw innerErr;
      }
    }
    const [[outRow]] = await pool.query('SELECT @enrollment_id AS enrollment_id');
    res.status(201).json({
      ok: true,
      enrollment_id: outRow ? outRow.enrollment_id : null,
      student_id: studentId,
      class_id: classId
    });
  } catch (err) {
    if (err.sqlState === '45000') {
      return res.status(409).json({ error: err.sqlMessage });
    }
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Student is already enrolled in this class' });
    }
    if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_NO_REFERENCED_ROW') {
      return res.status(404).json({ error: 'Student or class not found' });
    }
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// DELETE /students/:id/enrollments/:classId
// Proposal Page 13 CRUD Plan (Delete):
// "Student clicks 'Drop Class' to remove themselves from a section they're enrolled in."
// ---------------------------------------------------------------------
exports.dropClass = async (req, res) => {
  const studentId = Number(req.params.id);
  const classId = Number(req.params.classId);

  if (!isPosInt(studentId) || !isPosInt(classId)) {
    return res.status(400).json({ error: 'student id and classId must be positive integers' });
  }

  try {
    const [result] = await pool.execute(
      'DELETE FROM Enrollment WHERE student_id = ? AND class_id = ?',
      [studentId, classId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Enrollment not found' });
    }
    res.status(200).json({ ok: true, message: 'Dropped class section successfully' });
  } catch (err) {
    fail(res, err);
  }
};
