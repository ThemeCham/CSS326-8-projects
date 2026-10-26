// controllers/admin.controller.js
const pool = require('../db');

// 1. GET /admin/weekly-schedule
exports.getWeeklySchedule = async (req, res) => {
  try {
    const query = `
      SELECT 
        s.schedule_id,
        s.day_of_week,
        s.start_time,
        s.end_time,
        s.room,
        c.class_id,
        co.code AS course_code,
        co.title AS course_title,
        c.section,
        u.user_id AS teacher_id,
        u.name AS teacher_name
      FROM Schedule s
      JOIN Class c ON s.class_id = c.class_id
      JOIN Course co ON c.course_id = co.course_id
      JOIN User u ON c.teacher_id = u.user_id
      ORDER BY 
        FIELD(s.day_of_week, 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'),
        s.start_time ASC
    `;

    const [schedules] = await pool.execute(query);

    res.json({ success: true, count: schedules.length, schedules });
  } catch (err) {
    console.error('Weekly Schedule Error:', err);
    res.status(500).json({ error: 'Failed to retrieve weekly schedule.' });
  }
};

// 2. GET /admin/search?type=student|teacher|class&q=keyword
exports.searchEntities = async (req, res) => {
  const { type, q } = req.query;

  if (!type || !q || q.trim() === '') {
    return res.status(400).json({ error: 'Search type and query parameter (q) are required.' });
  }

  const searchTerm = `%${q.trim()}%`;
  const exactId = isNaN(q) ? -1 : parseInt(q, 10);

  try {
    let results = [];

    if (type === 'student' || type === 'teacher') {
      const [rows] = await pool.execute(
        `SELECT user_id, name, email, role 
         FROM User 
         WHERE role = ? AND (user_id = ? OR name LIKE ? OR email LIKE ?)
         LIMIT 20`,
        [type, exactId, searchTerm, searchTerm]
      );
      results = rows;
    } else if (type === 'class') {
      const [rows] = await pool.execute(
        `SELECT 
           c.class_id, 
           co.code AS course_code, 
           co.title AS course_title, 
           c.section, 
           u.user_id AS teacher_id,
           u.name AS teacher_name
         FROM Class c
         JOIN Course co ON c.course_id = co.course_id
         JOIN User u ON c.teacher_id = u.user_id
         WHERE c.class_id = ? OR co.code LIKE ? OR co.title LIKE ? OR u.name LIKE ?
         LIMIT 20`,
        [exactId, searchTerm, searchTerm, searchTerm]
      );
      results = rows;
    } else {
      return res.status(400).json({ error: 'Invalid search type. Use student, teacher, or class.' });
    }

    res.json({ success: true, type, count: results.length, results });

  } catch (err) {
    console.error('Search Entities Error:', err);
    res.status(500).json({ error: 'Failed to execute search.' });
  }
};