// controllers/auth.controller.js
const bcrypt = require('bcryptjs');
const pool = require('../db');

exports.loginUser = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const [rows] = await pool.execute(
      'SELECT user_id, name, email, role, password_hash FROM User WHERE email = ?',
      [email]
    );

    const user = rows[0];

    // Generic error to avoid leaking user existence
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    let isMatch = false;

    // Fallback for unhashed sample database records
    if (user.password_hash === null) {
      isMatch = true; 
    } else {
      isMatch = await bcrypt.compare(password, user.password_hash);
    }

    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const sessionUser = {
      id: user.user_id,
      name: user.name,
      email: user.email,
      role: user.role
    };

    req.session.regenerate((sessionError) => {
      if (sessionError) {
        console.error('Session Error:', sessionError);
        return res.status(500).json({ error: 'Could not create login session.' });
      }

      req.session.user = sessionUser;
      req.session.save((saveError) => {
        if (saveError) {
          console.error('Session Save Error:', saveError);
          return res.status(500).json({ error: 'Could not save login session.' });
        }

        res.json({ message: 'Login successful', user: sessionUser });
      });
    });

  } catch (err) {
    console.error('Login Error:', err);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
};

exports.registerUser = async (req, res) => {
  const { name, email, password, role } = req.body;

  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'All fields are required.' });
  }

  if (role !== 'student') {
    return res.status(403).json({ error: 'Public registration is available for student accounts only.' });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10);

    const [procedureResults] = await pool.execute(
      'CALL sp_register_student(?, ?, ?)',
      [name, email, hashedPassword]
    );
    const userId = procedureResults[0][0].userId;

    res.status(201).json({
      message: 'Account created successfully.',
      userId
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Email address is already registered.' });
    }
    console.error('Registration Error:', err);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
};