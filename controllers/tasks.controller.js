// controllers/tasks.controller.js
// Proposal Student Flow 6: Viewing Task Details
// "Click on a specific task (e.g., an assignment or quiz) from the calendar or the Day Detail pop-up ->
//  View the full task detail page showing the title, instructor name, assigned date, due date, and detailed instructions."
const pool = require('../db');

function fail(res, err) {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again later.' });
}

const isPosInt = (v) => Number.isInteger(v) && v > 0;

// ---------------------------------------------------------------------
// GET /tasks/:id
// Joins Task, Class, Course, and User (instructor) + fetches Task_Audit history via vw_task_change_log.
// ---------------------------------------------------------------------
exports.getOne = async (req, res) => {
  const taskId = Number(req.params.id);
  if (!isPosInt(taskId)) {
    return res.status(400).json({ error: 'task id must be a positive integer' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT tk.task_id, tk.class_id, co.course_code, co.course_name, cl.section,
              tk.title, tk.description, tk.task_type,
              tk.start_date, tk.due_date, tk.created_at, tk.updated_at,
              u.name AS instructor_name, u.email AS instructor_email
         FROM Task tk
         JOIN Class cl       ON cl.class_id = tk.class_id
         JOIN Course co      ON co.course_code = cl.course_code
         LEFT JOIN \`User\` u ON u.user_id = COALESCE(tk.created_by, cl.teacher_id)
        WHERE tk.task_id = ?`,
      [taskId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const [auditHistory] = await pool.execute(
      `SELECT audit_id, changed_at, change_summary,
              old_title, new_title, old_task_type, new_task_type,
              old_start_date, new_start_date, old_due_date, new_due_date
         FROM vw_task_change_log
        WHERE task_id = ?
        ORDER BY changed_at DESC`,
      [taskId]
    );

    res.json({
      ...rows[0],
      auditHistory
    });
  } catch (err) {
    fail(res, err);
  }
};
