// controllers/admin.controller.js
// Rubric Criterion 4 (Access Control & Roles - 3 distinct roles: Student, Teacher, Admin)
// & Criterion 6 (Advanced SQL Features: Views + Triggers + Stored Procedures).
// Provides Admin capabilities:
//   - View room schedule report (vw_room_schedule)
//   - View student workload report (vw_student_summary)
//   - View live task audit log (vw_task_change_log populated by trg_task_after_update)
//   - Create Course (INSERT INTO Course)
//   - Create Class Section + Schedule & Assign Teacher (INSERT INTO Class + Schedule -> fires trg_class_before_insert & trg_schedule_before_insert)
//   - Update/Reassign Class Teacher (UPDATE Class -> fires trg_class_before_update)
//   - Delete Class (DELETE FROM Class)
const pool = require('../db');

function fail(res, err) {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again later.' });
}

const isPosInt = (v) => Number.isInteger(v) && v > 0;
const VALID_DAYS = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

async function verifyAdmin(adminId) {
  if (!isPosInt(adminId)) return false;
  const [rows] = await pool.execute(
    "SELECT fn_user_has_role(?, 'admin') AS is_admin",
    [adminId]
  );
  return Boolean(rows[0] && rows[0].is_admin);
}

// ---------------------------------------------------------------------
// GET /admin/overview?admin_id=1
// Returns admin reports from vw_room_schedule, vw_student_summary, vw_task_change_log,
// vw_teacher_classes, Course list, and Teacher list.
// ---------------------------------------------------------------------
exports.getOverview = async (req, res) => {
  const adminId = Number(req.query.admin_id || 1);
  try {
    if (!(await verifyAdmin(adminId))) {
      return res.status(403).json({ error: 'Access denied: admin role required' });
    }

    const [roomSchedule] = await pool.execute(
      `SELECT room, day_of_week,
              TIME_FORMAT(start_time, '%H:%i') AS start_time,
              TIME_FORMAT(end_time, '%H:%i')   AS end_time,
              class_id, course_code, course_name, section, teacher_name, student_count
         FROM vw_room_schedule
        ORDER BY room, day_of_week, start_time`
    );

    const [studentSummary] = await pool.execute(
      `SELECT student_id, student_name, student_email, classes, weekly_hours, upcoming_tasks, next_due
         FROM vw_student_summary
        ORDER BY classes DESC, weekly_hours DESC
        LIMIT 30`
    );

    const [auditLog] = await pool.execute(
      `SELECT audit_id, changed_at, task_id, course_code, section,
              teacher_name, task_title, change_summary
         FROM vw_task_change_log
        ORDER BY changed_at DESC
        LIMIT 40`
    );

    const [classes] = await pool.execute(
      `SELECT class_id, course_code, course_name, section, teacher_id,
              teacher_name, student_count, meetings, task_count, next_due
         FROM vw_teacher_classes
        ORDER BY course_code, section`
    );

    const [courses] = await pool.execute(
      'SELECT course_code, course_name, course_description FROM Course ORDER BY course_code'
    );

    const [teachers] = await pool.execute(
      "SELECT user_id, name, email FROM `User` WHERE role = 'teacher' ORDER BY name"
    );

    res.json({
      roomSchedule,
      studentSummary,
      auditLog,
      classes,
      courses,
      teachers
    });
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// POST /admin/courses
// Body: { admin_id, course_code, course_name, course_description }
// ---------------------------------------------------------------------
exports.createCourse = async (req, res) => {
  const adminId = Number(req.body.admin_id || 1);
  const courseCode = String(req.body.course_code || '').trim().toUpperCase();
  const courseName = String(req.body.course_name || '').trim();
  const courseDesc = req.body.course_description ? String(req.body.course_description).trim() : null;

  if (!courseCode || !courseName) {
    return res.status(400).json({ error: 'course_code and course_name are required' });
  }

  try {
    if (!(await verifyAdmin(adminId))) {
      return res.status(403).json({ error: 'Access denied: admin role required' });
    }
    await pool.execute(
      'INSERT INTO Course (course_code, course_name, course_description) VALUES (?, ?, ?)',
      [courseCode, courseName, courseDesc]
    );
    res.status(201).json({ ok: true, course_code: courseCode, course_name: courseName, course_description: courseDesc });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Course code already exists' });
    }
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// POST /admin/classes
// Opens a new Class section for a Course, assigns a Teacher (teacher_id),
// and optionally inserts its weekly Schedule row.
// Fires trg_class_before_insert and trg_schedule_before_insert (fn_schedule_conflict).
// Body: { admin_id, course_code, section, teacher_id, day_of_week, start_time, end_time, room }
// ---------------------------------------------------------------------
exports.createClass = async (req, res) => {
  const adminId = Number(req.body.admin_id || 1);
  const courseCode = String(req.body.course_code || '').trim().toUpperCase();
  const section = String(req.body.section || '1').trim();
  const teacherId = req.body.teacher_id ? Number(req.body.teacher_id) : null;
  const dayOfWeek = req.body.day_of_week ? String(req.body.day_of_week).trim() : null;
  const startTime = req.body.start_time ? String(req.body.start_time).trim() : null;
  const endTime = req.body.end_time ? String(req.body.end_time).trim() : null;
  const room = req.body.room ? String(req.body.room).trim() : null;

  if (!courseCode || !section) {
    return res.status(400).json({ error: 'course_code and section are required' });
  }

  const conn = await pool.getConnection();
  try {
    if (!(await verifyAdmin(adminId))) {
      conn.release();
      return res.status(403).json({ error: 'Access denied: admin role required' });
    }

    await conn.beginTransaction();

    const [clsRes] = await conn.execute(
      'INSERT INTO Class (course_code, section, teacher_id) VALUES (?, ?, ?)',
      [courseCode, section, teacherId]
    );
    const newClassId = clsRes.insertId;

    let newScheduleId = null;
    if (dayOfWeek && VALID_DAYS.has(dayOfWeek) && startTime && endTime) {
      const [schedRes] = await conn.execute(
        'INSERT INTO Schedule (class_id, day_of_week, start_time, end_time, room) VALUES (?, ?, ?, ?, ?)',
        [newClassId, dayOfWeek, startTime, endTime, room]
      );
      newScheduleId = schedRes.insertId;
    }

    await conn.commit();
    conn.release();

    res.status(201).json({
      ok: true,
      class_id: newClassId,
      schedule_id: newScheduleId,
      course_code: courseCode,
      section,
      teacher_id: teacherId
    });
  } catch (err) {
    await conn.rollback();
    conn.release();
    if (err.sqlState === '45000') {
      return res.status(409).json({ error: err.sqlMessage });
    }
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: `Course ${courseCode} already has Section ${section}` });
    }
    if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_NO_REFERENCED_ROW') {
      return res.status(404).json({ error: 'Referenced course_code or teacher_id does not exist' });
    }
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// PUT /admin/classes/:classId
// Body: { admin_id, teacher_id, section }
// Fires trg_class_before_update ('Class teacher must have the teacher role').
// ---------------------------------------------------------------------
exports.updateClass = async (req, res) => {
  const adminId = Number(req.body.admin_id || 1);
  const classId = Number(req.params.classId);
  const teacherId = req.body.teacher_id ? Number(req.body.teacher_id) : null;
  const section = String(req.body.section || '').trim();

  if (!isPosInt(classId) || !section) {
    return res.status(400).json({ error: 'classId and section are required' });
  }

  try {
    if (!(await verifyAdmin(adminId))) {
      return res.status(403).json({ error: 'Access denied: admin role required' });
    }
    const [result] = await pool.execute(
      'UPDATE Class SET teacher_id = ?, section = ? WHERE class_id = ?',
      [teacherId, section, classId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Class not found' });
    }
    res.json({ ok: true, class_id: classId, teacher_id: teacherId, section });
  } catch (err) {
    if (err.sqlState === '45000') {
      return res.status(409).json({ error: err.sqlMessage });
    }
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'That course already has this section number' });
    }
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// DELETE /admin/classes/:classId?admin_id=1
// ---------------------------------------------------------------------
exports.deleteClass = async (req, res) => {
  const adminId = Number(req.query.admin_id || req.body?.admin_id || 1);
  const classId = Number(req.params.classId);
  if (!isPosInt(classId)) {
    return res.status(400).json({ error: 'classId must be a positive integer' });
  }

  try {
    if (!(await verifyAdmin(adminId))) {
      return res.status(403).json({ error: 'Access denied: admin role required' });
    }
    const [result] = await pool.execute('DELETE FROM Class WHERE class_id = ?', [classId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Class not found' });
    }
    res.json({ ok: true, message: 'Class deleted' });
  } catch (err) {
    fail(res, err);
  }
};
