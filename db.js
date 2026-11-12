require('dotenv').config();
const mysql = require('mysql2/promise');
const { AsyncLocalStorage } = require('async_hooks');

const roleContext = new AsyncLocalStorage();
const commonConfig = {
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'class_task_manager_test',
  connectionLimit: 10,
  dateStrings: true
};

function createRolePool(userKey, passwordKey) {
  const user = process.env[userKey];
  const password = process.env[passwordKey];
  if (!user || !password) {
    throw new Error(`${userKey} and ${passwordKey} must be configured in .env`);
  }
  return mysql.createPool({ ...commonConfig, user, password });
}

const pools = {
  auth: createRolePool('DB_AUTH_USER', 'DB_AUTH_PASS'),
  student: createRolePool('DB_STUDENT_USER', 'DB_STUDENT_PASS'),
  teacher: createRolePool('DB_TEACHER_USER', 'DB_TEACHER_PASS'),
  admin: createRolePool('DB_ADMIN_USER', 'DB_ADMIN_PASS')
};

function currentPool() {
  const role = roleContext.getStore();
  return pools[role] || pools.auth;
}

module.exports = {
  execute: (...args) => currentPool().execute(...args),
  query: (...args) => currentPool().query(...args),
  getConnection: (...args) => currentPool().getConnection(...args),
  withRole: (role, callback) => roleContext.run(role, callback),
  pools
};
