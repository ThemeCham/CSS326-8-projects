const pool = require('../db');

// 1. GET /teachers/:id/dashboard?month=2026-10&section=1,2
exports.getTeacherDashboard = async (req, res) => {
  const teacherId = req.params.id;
  const { month, section } = req.query;

  if (!teacherId) {
    return res.status(400).json({ error: 'Teacher ID is required.' });
  }

  try {
    let classQuery = 'SELECT * FROM vw_teacher_classes WHERE teacher_id = ?';
    const classParams = [teacherId];

    if (section) {
      const sections = section.split(',');
      classQuery += ` AND section IN (${sections.map(() => '?').join(',')})`;
      classParams.push(...sections);
    }

    const [classes] = await pool.execute(classQuery, classParams);

    const [schedules] = await pool.execute(
      `SELECT sc.schedule_id, sc.class_id, sc.day_of_week, sc.start_time, sc.end_time, sc.room,
              cl.course_code, co.course_name, cl.section
       FROM Schedule sc
       JOIN Class cl ON sc.class_id = cl.class_id
       JOIN Course co ON cl.course_code = co.course_code
       WHERE cl.teacher_id = ?`,
      [teacherId]
    );

    let taskQuery = 'SELECT * FROM vw_teacher_tasks WHERE teacher_id = ?';
    const taskParams = [teacherId];

    if (month) {
      taskQuery += ' AND due_date LIKE ?';
      taskParams.push(`${month}%`);
    }

    const [tasks] = await pool.execute(taskQuery, taskParams);

    res.json({
      success: true,
      classes,
      schedules,
      tasks
    });
  } catch (err) {
    console.error('Teacher Dashboard Error:', err);
    res.status(500).json({ error: 'Failed to load teacher dashboard.' });
  }
};

// 2. GET /teachers/:id/classes/:class_id/roster
exports.getClassRoster = async (req, res) => {
  const { class_id } = req.params;

  try {
    const [roster] = await pool.execute(
      'SELECT * FROM vw_class_roster WHERE class_id = ? AND teacher_id = ? ORDER BY student_name ASC',
      [class_id, req.user.id]
    );

    res.json({ success: true, count: roster.length, roster });
  } catch (err) {
    console.error('Fetch Roster Error:', err);
    res.status(500).json({ error: 'Failed to fetch class roster.' });
  }
};

// 3. POST /teachers/:id/tasks (Executes sp_create_task with all 8 parameters)
exports.createTask = async (req, res) => {
  const teacherId = req.params.id;
  const { class_id, title, description, task_type, start_date, due_date } = req.body;

  if (!class_id || !title || !due_date) {
    return res.status(400).json({ error: 'Class ID, title, and due date are required.' });
  }

  // Format dates for MySQL DATETIME and default start_date to NOW if empty
  const startDateToUse = start_date 
    ? new Date(start_date).toISOString().slice(0, 19).replace('T', ' ')
    : new Date().toISOString().slice(0, 19).replace('T', ' ');

  const dueDateFormatted = new Date(due_date).toISOString().slice(0, 19).replace('T', ' ');

  try {
    // Calls sp_create_task(p_user_id, p_class_id, p_title, p_description, p_task_type, p_start_date, p_due_date, OUT p_task_id)
    await pool.execute(
      'CALL sp_create_task(?, ?, ?, ?, ?, ?, ?, @new_task_id)',
      [
        teacherId,
        class_id,
        title,
        description || '',
        task_type || 'assignment',
        startDateToUse,
        dueDateFormatted
      ]
    );

    res.status(201).json({ message: 'Task assigned successfully.' });
  } catch (err) {
    if (err.sqlState === '45000' || err.code === 'ER_SIGNAL_EXCEPTION') {
      return res.status(409).json({ error: err.sqlMessage });
    }
    console.error('Create Task Error:', err);
    res.status(500).json({ error: 'Failed to create task.' });
  }
};

// 4. PUT /teachers/:id/tasks/:task_id
exports.updateTask = async (req, res) => {
  const taskId = req.params.task_id;
  const { title, description, task_type, start_date, due_date } = req.body;

  const startDateToUse = start_date 
    ? new Date(start_date).toISOString().slice(0, 19).replace('T', ' ')
    : new Date().toISOString().slice(0, 19).replace('T', ' ');

  const dueDateFormatted = due_date 
    ? new Date(due_date).toISOString().slice(0, 19).replace('T', ' ')
    : null;

  try {
    const [result] = await pool.execute(
      `UPDATE Task 
       SET title = ?, description = ?, task_type = ?, start_date = ?, due_date = ? 
       WHERE task_id = ? AND created_by = ?`,
      [title, description, task_type, startDateToUse, dueDateFormatted, taskId, req.user.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    res.json({ message: 'Task updated successfully.' });
  } catch (err) {
    if (err.sqlState === '45000' || err.code === 'ER_SIGNAL_EXCEPTION') {
      return res.status(409).json({ error: err.sqlMessage });
    }
    console.error('Update Task Error:', err);
    res.status(500).json({ error: 'Failed to update task.' });
  }
};

// 5. DELETE /teachers/:id/tasks/:task_id
exports.deleteTask = async (req, res) => {
  const taskId = req.params.task_id;

  try {
    const [result] = await pool.execute('DELETE FROM Task WHERE task_id = ? AND created_by = ?', [taskId, req.user.id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    res.json({ message: 'Task deleted successfully.' });
  } catch (err) {
    console.error('Delete Task Error:', err);
    res.status(500).json({ error: 'Failed to delete task.' });
  }
};

// 6. PUT /teachers/:id/schedules/:class_id
exports.updateSchedule = async (req, res) => {
  const classId = req.params.class_id;
  const { day_of_week, start_time, end_time, room } = req.body;

  try {
    const [result] = await pool.execute(
      `UPDATE Schedule sc
       JOIN Class cl ON cl.class_id = sc.class_id
       SET sc.day_of_week = ?, sc.start_time = ?, sc.end_time = ?, sc.room = ?
       WHERE sc.class_id = ? AND cl.teacher_id = ?`,
      [day_of_week, start_time, end_time, room, classId, req.user.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Schedule record not found for this class.' });
    }

    res.json({ message: 'Schedule updated successfully.' });
  } catch (err) {
    if (err.sqlState === '45000' || err.code === 'ER_SIGNAL_EXCEPTION') {
      return res.status(409).json({ error: err.sqlMessage });
    }
    console.error('Update Schedule Error:', err);
    res.status(500).json({ error: 'Failed to update schedule.' });
  }
};