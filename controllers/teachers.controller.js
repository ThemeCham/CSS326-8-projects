// controllers/teachers.controller.js
// Teacher flows from Proposal (Pages 3 & 13):
//   Flow 2: Teacher Dashboard & Calendar View (vw_teacher_classes, Schedule, vw_teacher_tasks)
//   Flow 3: Filtering by Class Sections (AND Class.section IN (?))
//   Flow 4: Switching to Task List View (chronological ORDER BY due_date ASC)
//   Flow 5 & CRUD Create: Create a New Task / Exam via Stored Procedure sp_create_task
//   CRUD Update: Edit Class Schedule (UPDATE Schedule -> fires trg_schedule_before_update)
//                Edit Task (UPDATE Task -> fires trg_task_before_update + trg_task_after_update)
//   CRUD Delete: Delete Task (DELETE FROM Task)
const pool = require('../db');

function fail(res, err) {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again later.' });
}

const isPosInt = (v) => Number.isInteger(v) && v > 0;
const VALID_TASK_TYPES = new Set(['assignment', 'exam', 'quiz', 'presentation', 'other']);
const VALID_DAYS = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

async function verifyTeacherAccess(teacherId) {
  const [rows] = await pool.execute(
    `SELECT user_id, name, email, role,
            fn_user_has_role(?, 'teacher') AS is_teacher,
            fn_user_has_role(?, 'admin')   AS is_admin
       FROM \`User\` WHERE user_id = ?`,
    [teacherId, teacherId, teacherId]
  );
  return rows[0] || null;
}

// ---------------------------------------------------------------------
// GET /teachers/:id/dashboard
// Query params:
//   month=YYYY-MM (optional)
//   section=1,2 (optional comma-separated section filter, Proposal Teacher Flow 3)
//   class_id=... (optional class filter)
//   search=... (optional keyword search)
// ---------------------------------------------------------------------
exports.getDashboard = async (req, res) => {
  const teacherId = Number(req.params.id);
  if (!isPosInt(teacherId)) {
    return res.status(400).json({ error: 'teacher id must be a positive integer' });
  }

  try {
    const user = await verifyTeacherAccess(teacherId);
    if (!user || (!user.is_teacher && !user.is_admin)) {
      return res.status(403).json({ error: 'Access denied: teacher role required' });
    }

    const { month, section, class_id, search } = req.query;
    const sectionList = section
      ? String(section).split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    // 1. Classes taught by this teacher (from vw_teacher_classes)
    const [classes] = await pool.execute(
      `SELECT teacher_id, teacher_name, class_id, course_code, course_name,
              section, student_count, meetings, task_count, next_due
         FROM vw_teacher_classes
        WHERE teacher_id = ?
        ORDER BY course_code, section`,
      [teacherId]
    );

    // 2. Detailed schedule rows for classes taught by this teacher (for Calendar & Edit Class Schedule)
    let schedSql = `
      SELECT sc.schedule_id, sc.class_id, co.course_code, co.course_name, cl.section,
             sc.day_of_week,
             TIME_FORMAT(sc.start_time, '%H:%i') AS start_time,
             TIME_FORMAT(sc.end_time, '%H:%i')   AS end_time,
             sc.room
        FROM Schedule sc
        JOIN Class cl  ON cl.class_id = sc.class_id
        JOIN Course co ON co.course_code = cl.course_code
       WHERE cl.teacher_id = ?`;
    const schedParams = [teacherId];

    if (sectionList.length > 0) {
      schedSql += ` AND cl.section IN (${sectionList.map(() => '?').join(',')})`;
      schedParams.push(...sectionList);
    }
    if (class_id && isPosInt(Number(class_id))) {
      schedSql += ' AND cl.class_id = ?';
      schedParams.push(Number(class_id));
    }
    schedSql += ' ORDER BY sc.day_of_week, sc.start_time';
    const [schedules] = await pool.execute(schedSql, schedParams);

    // 3. Tasks assigned by this teacher (from vw_teacher_tasks)
    let taskSql = `
      SELECT teacher_id, teacher_name, task_id, class_id, course_code, course_name,
             section, task_title, task_type, description, assigned_at,
             due_day, due_date, time_left, students_assigned
        FROM vw_teacher_tasks
       WHERE teacher_id = ?`;
    const taskParams = [teacherId];

    if (month && /^\d{4}-\d{2}$/.test(String(month))) {
      taskSql += ' AND DATE_FORMAT(due_date, "%Y-%m") = ?';
      taskParams.push(String(month));
    }
    if (sectionList.length > 0) {
      taskSql += ` AND section IN (${sectionList.map(() => '?').join(',')})`;
      taskParams.push(...sectionList);
    }
    if (class_id && isPosInt(Number(class_id))) {
      taskSql += ' AND class_id = ?';
      taskParams.push(Number(class_id));
    }
    if (search) {
      taskSql += ' AND (course_code LIKE ? OR course_name LIKE ? OR task_title LIKE ?)';
      const pat = `%${String(search)}%`;
      taskParams.push(pat, pat, pat);
    }
    taskSql += ' ORDER BY due_date ASC, task_id ASC';

    const [tasks] = await pool.execute(taskSql, taskParams);

    // Summary stats for the top cards in Teacher View (Proposal Page 7 & 8)
    const totalStudents = classes.reduce((acc, c) => acc + Number(c.student_count || 0), 0);

    res.json({
      teacher: { user_id: user.user_id, name: user.name, email: user.email, role: user.role },
      stats: {
        totalStudents,
        classesTaught: classes.length,
        tasksCount: tasks.length,
        monthlySessions: schedules.length * 4
      },
      classes,
      schedules,
      tasks
    });
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// GET /teachers/:id/classes/:classId/roster
// Uses vw_class_roster from base.sql
// ---------------------------------------------------------------------
exports.getClassRoster = async (req, res) => {
  const teacherId = Number(req.params.id);
  const classId = Number(req.params.classId);
  if (!isPosInt(teacherId) || !isPosInt(classId)) {
    return res.status(400).json({ error: 'ids must be positive integers' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT class_id, course_code, course_name, section, student_id,
              student_name, student_email, enrolled_at
         FROM vw_class_roster
        WHERE class_id = ? AND teacher_id = ?
        ORDER BY student_name ASC`,
      [classId, teacherId]
    );
    res.json(rows);
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// POST /teachers/:id/tasks
// Proposal Flow 5 & CRUD Create: Calls stored procedure sp_create_task
//   sp_create_task(p_user_id, p_class_id, p_title, p_description, p_task_type, p_start_date, p_due_date, OUT p_task_id)
// Inside sp_create_task:
//   - Verifies fn_user_has_role(p_user_id, 'teacher')
//   - Verifies Class.teacher_id = p_user_id
//   - Inserts into Task within a transaction (which also fires trg_task_before_insert)
// ---------------------------------------------------------------------
exports.createTask = async (req, res) => {
  const teacherId = Number(req.params.id);
  const classId = Number(req.body.class_id);
  const title = String(req.body.title || '').trim();
  const description = req.body.description ? String(req.body.description).trim() : null;
  const taskType = String(req.body.task_type || 'assignment').trim().toLowerCase();
  const startDate = req.body.start_date || null;
  const dueDate = req.body.due_date || null;

  if (!isPosInt(teacherId) || !isPosInt(classId) || !title) {
    return res.status(400).json({ error: 'teacher id, class_id, and title are required' });
  }
  if (!VALID_TASK_TYPES.has(taskType)) {
    return res.status(400).json({ error: 'Invalid task_type (must be assignment, exam, quiz, presentation, or other)' });
  }

  try {
    try {
      await pool.execute(
        'CALL sp_create_task(?, ?, ?, ?, ?, ?, ?, @task_id)',
        [teacherId, classId, title, description, taskType, startDate, dueDate]
      );
    } catch (innerErr) {
      if (innerErr.code === 'ER_MALFORMED_PACKET' || innerErr.code === 'ER_PS_NO_RECURSION') {
        await pool.query(
          'CALL sp_create_task(?, ?, ?, ?, ?, ?, ?, @task_id)',
          [teacherId, classId, title, description, taskType, startDate, dueDate]
        );
      } else {
        throw innerErr;
      }
    }
    const [[outRow]] = await pool.query('SELECT @task_id AS task_id');
    res.status(201).json({
      ok: true,
      task_id: outRow ? outRow.task_id : null,
      class_id: classId,
      title,
      task_type: taskType,
      start_date: startDate,
      due_date: dueDate
    });
  } catch (err) {
    if (err.sqlState === '45000') {
      return res.status(409).json({ error: err.sqlMessage });
    }
    if (err.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
      return res.status(400).json({ error: 'Due date cannot be earlier than start date' });
    }
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// PUT /teachers/:id/tasks/:taskId
// Updates a task and triggers:
//   - trg_task_before_update (validates due_date >= start_date)
//   - trg_task_after_update (logs old/new values to Task_Audit / vw_task_change_log)
// ---------------------------------------------------------------------
exports.updateTask = async (req, res) => {
  const teacherId = Number(req.params.id);
  const taskId = Number(req.params.taskId);
  const title = String(req.body.title || '').trim();
  const description = req.body.description !== undefined ? String(req.body.description).trim() : null;
  const taskType = String(req.body.task_type || 'assignment').trim().toLowerCase();
  const startDate = req.body.start_date || null;
  const dueDate = req.body.due_date || null;

  if (!isPosInt(teacherId) || !isPosInt(taskId) || !title) {
    return res.status(400).json({ error: 'teacher id, taskId, and title are required' });
  }
  if (!VALID_TASK_TYPES.has(taskType)) {
    return res.status(400).json({ error: 'Invalid task_type' });
  }

  try {
    const [result] = await pool.execute(
      `UPDATE Task tk
         JOIN Class cl ON cl.class_id = tk.class_id
          SET tk.title = ?,
              tk.description = ?,
              tk.task_type = ?,
              tk.start_date = ?,
              tk.due_date = ?
        WHERE tk.task_id = ? AND cl.teacher_id = ?`,
      [title, description, taskType, startDate, dueDate, taskId, teacherId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Task not found or not owned by this teacher' });
    }
    res.json({ ok: true, task_id: taskId, message: 'Task updated (logged to Task_Audit via trigger)' });
  } catch (err) {
    if (err.sqlState === '45000') {
      return res.status(409).json({ error: err.sqlMessage });
    }
    if (err.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
      return res.status(400).json({ error: 'Due date cannot be earlier than start date' });
    }
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// DELETE /teachers/:id/tasks/:taskId
// Deletes a task owned by this teacher.
// ---------------------------------------------------------------------
exports.deleteTask = async (req, res) => {
  const teacherId = Number(req.params.id);
  const taskId = Number(req.params.taskId);
  if (!isPosInt(teacherId) || !isPosInt(taskId)) {
    return res.status(400).json({ error: 'ids must be positive integers' });
  }

  try {
    const [result] = await pool.execute(
      `DELETE tk FROM Task tk
         JOIN Class cl ON cl.class_id = tk.class_id
        WHERE tk.task_id = ? AND cl.teacher_id = ?`,
      [taskId, teacherId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Task not found or not owned by this teacher' });
    }
    res.json({ ok: true, message: 'Task deleted' });
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------
// PUT /teachers/:id/schedules/:scheduleId
// Proposal Page 13 CRUD Plan (Update - Edit Class Schedule):
// "Teacher changes the day, time, or room for a class meeting and saves the change."
// Fires trg_schedule_before_update -> fn_schedule_conflict (checks room & teacher clashes).
// ---------------------------------------------------------------------
exports.updateSchedule = async (req, res) => {
  const teacherId = Number(req.params.id);
  const scheduleId = Number(req.params.scheduleId);
  const dayOfWeek = String(req.body.day_of_week || '').trim();
  const startTime = String(req.body.start_time || '').trim();
  const endTime = String(req.body.end_time || '').trim();
  const room = req.body.room ? String(req.body.room).trim() : null;

  if (!isPosInt(teacherId) || !isPosInt(scheduleId) || !VALID_DAYS.has(dayOfWeek) || !startTime || !endTime) {
    return res.status(400).json({ error: 'Valid scheduleId, day_of_week (Mon..Sun), start_time, and end_time are required' });
  }

  try {
    // Verify teacher owns the class for this schedule row
    const [ownRows] = await pool.execute(
      `SELECT sc.schedule_id, sc.class_id
         FROM Schedule sc
         JOIN Class cl ON cl.class_id = sc.class_id
        WHERE sc.schedule_id = ? AND cl.teacher_id = ?`,
      [scheduleId, teacherId]
    );
    if (ownRows.length === 0) {
      return res.status(404).json({ error: 'Schedule not found or not owned by this teacher' });
    }

    await pool.execute(
      `UPDATE Schedule
          SET day_of_week = ?, start_time = ?, end_time = ?, room = ?
        WHERE schedule_id = ?`,
      [dayOfWeek, startTime, endTime, room, scheduleId]
    );

    res.json({
      ok: true,
      schedule_id: scheduleId,
      day_of_week: dayOfWeek,
      start_time: startTime,
      end_time: endTime,
      room
    });
  } catch (err) {
    if (err.sqlState === '45000') {
      return res.status(409).json({ error: err.sqlMessage });
    }
    if (err.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
      return res.status(400).json({ error: 'End time must be later than start time' });
    }
    fail(res, err);
  }
};
