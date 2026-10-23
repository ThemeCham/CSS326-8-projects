// db.js
// Lab 10 Q6, Q7: connection settings come from the .env file (process.env), never from the code,
// and the app connects as the least-privilege user taskhub_app, not root.
require('dotenv').config();
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST ,
  port: process.env.DB_PORT,
  user: process.env.DB_USER ,
  password: process.env.DB_PASS ,
  database: process.env.DB_NAME,
  connectionLimit: 10,
  dateStrings: true
});

module.exports = pool;
