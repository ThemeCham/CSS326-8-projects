// app.js
const express = require('express');
const path = require('path');
const app = express();

app.use(express.json());

// Serve all static files (HTML, CSS, JS) from the public/ folder
app.use(express.static(path.join(__dirname, 'public')));

// Mount backend API routers
const authRouter = require('./routes/auth.routes');
app.use('/auth', authRouter);

const studentsRouter = require('./routes/students.routes');
app.use('/students', studentsRouter);

const teachersRouter = require('./routes/teachers.routes');
app.use('/teachers', teachersRouter);

const adminRouter = require('./routes/admin.routes');
app.use('/admin', adminRouter);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));