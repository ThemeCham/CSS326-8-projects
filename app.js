// app.js — mount the auth, students, teachers, tasks and admin routers, and serve public/.
// Setup:
//   1. In MySQL Workbench, run sql/01_base.sql, sql/02_class_task_sample_data.sql,
//      and sql/03_security_and_passwords_patch.sql.
//   2. Copy .env.example to .env and verify DB_USER / DB_PASS.
//   3. Run npm install (once) and node app.js (or npm run dev).
const express = require('express');
const path = require('path');
const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const authRouter = require('./routes/auth.routes');
app.use('/auth', authRouter);

const studentsRouter = require('./routes/students.routes');
app.use('/students', studentsRouter);

const teachersRouter = require('./routes/teachers.routes');
app.use('/teachers', teachersRouter);

const tasksRouter = require('./routes/tasks.routes');
app.use('/tasks', tasksRouter);

const adminRouter = require('./routes/admin.routes');
app.use('/admin', adminRouter);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`TaskHub Calendar server running on http://localhost:${PORT}`));
