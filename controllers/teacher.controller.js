// controllers/teacher.controller.js
const pool = require('../db');

// 1. GET /teachers/:id/dashboard?month=2026-10&section=1,2
exports.getTeacherDashboard = async (req, res) => {
  const teacherId = req.params.id;
  const { month, section } = req.query;

  if (!teacherId) {
    return res.status(400).json({ error: 'Teacher ID is required.' });
  }

  try {
    // Fetch classes assigned to this teacher
    let classQuery = 'SELECT * FROM vw_teacher_classes WHERE teacher_id = ?';
    const classParams = [teacherId];

    if (section) {
      const sections = section.split(',');
      classQuery += ` AND section IN (${sections.map(() => '?').join(',')})`;
      classParams.push(...sections);
    }

    const [classes] = await pool.execute(classQuery, classParams);

    // Fetch tasks created for these classes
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
      'SELECT * FROM vw_class_roster WHERE class_id = ? ORDER BY student_name ASC',
      [class_id]
    );

    res.json({ success: true, count: roster.length, roster });
  } catch (err) {
    console.error('Fetch Roster Error:', err);
    res.status(500).json({ error: 'Failed to fetch class roster.' });
  }
};

// 3. POST /teachers/:id/tasks (Calls sp_create_task)
// POST /teachers/:id/tasks (In controllers/teacher.controller.js)
exports.createTask = async (req, res) => {
  const teacherId = req.params.id;
  const { class_id, title, description, task_type, start_date, due_date } = req.body;

  if (!class_id || !title || !due_date) {
    return res.status(400).json({ error: 'Class ID, title, and due date are required.' });
  }

  try {
    // Passes teacherId (p_user_id) first to satisfy sp_create_task role and ownership checks
    await pool.execute(
      'CALL sp_create_task(?, ?, ?, ?, ?, ?, ?, @out_task_id)',
      [
        teacherId,
        class_id,
        title,
        description || '',
        task_type || 'assignment',
        start_date || null,
        due_date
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

// 4. PUT /teachers/:id/tasks/:task_id (Fires trg_task_after_update -> Task_Audit)
exports.updateTask = async (req, res) => {
  const taskId = req.params.task_id;
  const { title, description, task_type, start_date, due_date } = req.body;

  try {
    const [result] = await pool.execute(
      `UPDATE Task 
       SET title = ?, description = ?, task_type = ?, start_date = ?, due_date = ? 
       WHERE task_id = ?`,
      [title, description, task_type, start_date, due_date, taskId]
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
    const [result] = await pool.execute('DELETE FROM Task WHERE task_id = ?', [taskId]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    res.json({ message: 'Task deleted successfully.' });
  } catch (err) {
    console.error('Delete Task Error:', err);
    res.status(500).json({ error: 'Failed to delete task.' });
  }
};