// controllers/student.controller.js
const pool = require('../db');

// GET /students/:id/dashboard
exports.getStudentDashboard = async (req, res) => {
  const studentId = req.params.id;

  if (!studentId) {
    return res.status(400).json({ error: 'Student ID is required.' });
  }

  try {
    const query = 'SELECT * FROM vw_student_timetable WHERE student_id = ?';
    const [rows] = await pool.execute(query, [studentId]);
    res.json({ success: true, count: rows.length, timetable: rows });
  } catch (err) {
    console.error('Fetch Student Dashboard Error:', err);
    res.status(500).json({ error: 'Failed to retrieve student schedule.' });
  }
};

// POST /students/:id/tasks/:taskId/toggle-complete
exports.toggleTaskCompletion = async (req, res) => {
  const studentId = req.params.id;
  const taskId = req.params.taskId;

  if (!studentId || !taskId || taskId === 'null') {
    return res.status(400).json({ error: 'Valid Student ID and Task ID are required.' });
  }

  try {
    const [allowedTasks] = await pool.execute(
      'SELECT 1 FROM vw_student_timetable WHERE student_id = ? AND task_id = ? LIMIT 1',
      [studentId, taskId]
    );

    if (allowedTasks.length === 0) {
      return res.status(404).json({ error: 'Task not found for this student.' });
    }

    const [existing] = await pool.execute(
      'SELECT is_completed FROM Student_Task_Completion WHERE student_id = ? AND task_id = ?',
      [studentId, taskId]
    );

    let newStatus = 1;

    if (existing.length > 0) {
      newStatus = existing[0].is_completed === 1 ? 0 : 1;
      await pool.execute(
        'UPDATE Student_Task_Completion SET is_completed = ? WHERE student_id = ? AND task_id = ?',
        [newStatus, studentId, taskId]
      );
    } else {
      await pool.execute(
        'INSERT INTO Student_Task_Completion (student_id, task_id, is_completed) VALUES (?, ?, 1)',
        [studentId, taskId]
      );
    }

    res.json({ success: true, task_id: taskId, is_completed: newStatus });
  } catch (err) {
    console.error('Toggle Task Completion Error:', err);
    res.status(500).json({ error: 'Failed to update task completion.' });
  }
};