-- =====================================================================
-- 04_role_access_control.sql
-- Run AFTER 01_base.sql, 02_class_task_sample_data.sql, and 03_security_and_passwords_patch.sql.
--
-- Creates separate database accounts for the three application roles.
-- taskhub_auth is a technical account used only by login/registration; it is
-- not an additional application role.
--
-- IMPORTANT:
--   1. Replace every CHANGE_ME password before running this script.
--   2. Run this script as a MySQL administrator (not from the application).
--   3. These are table/view-level grants. Per-user row ownership is enforced
--      by the authenticated backend routes; MySQL table grants alone do not
--      provide row-level security.
-- =====================================================================

USE class_task_manager_test;

CREATE USER IF NOT EXISTS 'taskhub_auth'@'localhost'
  IDENTIFIED BY 'Auth@Example123!';
CREATE USER IF NOT EXISTS 'taskhub_student'@'localhost'
  IDENTIFIED BY 'Student@Example123!';
CREATE USER IF NOT EXISTS 'taskhub_teacher'@'localhost'
  IDENTIFIED BY 'Teacher@Example123!';
CREATE USER IF NOT EXISTS 'taskhub_admin'@'localhost'
  IDENTIFIED BY 'Admin@Example123!';

-- Authentication service: lookup account credentials and create accounts.
-- No access to other application tables is granted.
GRANT SELECT (user_id, name, email, password_hash, role)
  ON class_task_manager_test.`User` TO 'taskhub_auth'@'localhost';
-- Public registration can create student accounts only. The procedure runs
-- with its definer's privileges so the auth account does not get direct INSERT.
DROP PROCEDURE IF EXISTS class_task_manager_test.sp_register_student;
DELIMITER $$
CREATE PROCEDURE class_task_manager_test.sp_register_student (
  IN p_name VARCHAR(100),
  IN p_email VARCHAR(255),
  IN p_password_hash VARCHAR(255)
)
SQL SECURITY DEFINER
BEGIN
  INSERT INTO class_task_manager_test.`User` (name, email, password_hash, role)
  VALUES (p_name, p_email, p_password_hash, 'student');
  SELECT LAST_INSERT_ID() AS userId;
END$$
DELIMITER ;
GRANT EXECUTE ON PROCEDURE class_task_manager_test.sp_register_student
  TO 'taskhub_auth'@'localhost';

-- STUDENT: read the student timetable view and manage completion status.
GRANT SELECT ON class_task_manager_test.vw_student_timetable
  TO 'taskhub_student'@'localhost';
GRANT SELECT (student_id, task_id, is_completed),
      INSERT (student_id, task_id, is_completed),
      UPDATE (is_completed)
  ON class_task_manager_test.Student_Task_Completion
  TO 'taskhub_student'@'localhost';

-- TEACHER: read assigned classes/tasks/rosters; create tasks through the
-- existing ownership-checking procedure; update/delete own tasks; update
-- schedule fields for assigned classes (ownership is checked in the backend).
GRANT SELECT ON class_task_manager_test.vw_teacher_classes
  TO 'taskhub_teacher'@'localhost';
GRANT SELECT ON class_task_manager_test.vw_teacher_tasks
  TO 'taskhub_teacher'@'localhost';
GRANT SELECT ON class_task_manager_test.vw_class_roster
  TO 'taskhub_teacher'@'localhost';
GRANT SELECT (schedule_id, class_id, day_of_week, start_time, end_time, room)
  ON class_task_manager_test.Schedule TO 'taskhub_teacher'@'localhost';
GRANT UPDATE (day_of_week, start_time, end_time, room)
  ON class_task_manager_test.Schedule TO 'taskhub_teacher'@'localhost';
GRANT SELECT (class_id, course_code, section, teacher_id)
  ON class_task_manager_test.Class TO 'taskhub_teacher'@'localhost';
GRANT SELECT (course_code, course_name)
  ON class_task_manager_test.Course TO 'taskhub_teacher'@'localhost';
GRANT SELECT (task_id, created_by)
  ON cclass_task_manager_test.Task TO 'taskhub_teacher'@'localhost';
GRANT UPDATE (title, description, task_type, start_date, due_date)
  ON class_task_manager_test.Task TO 'taskhub_teacher'@'localhost';
GRANT DELETE ON class_task_manager_test.Task TO 'taskhub_teacher'@'localhost';
GRANT EXECUTE ON PROCEDURE class_task_manager_test.sp_create_task
  TO 'taskhub_teacher'@'localhost';

-- ADMIN: read the records used by the existing admin routes and manage
-- student enrollment. No schema-management or user-management privileges.
GRANT SELECT ON class_task_manager_test.`User` TO 'taskhub_admin'@'localhost';
GRANT SELECT ON class_task_manager_test.Schedule TO 'taskhub_admin'@'localhost';
GRANT SELECT ON class_task_manager_test.Class TO 'taskhub_admin'@'localhost';
GRANT SELECT ON class_task_manager_test.Course TO 'taskhub_admin'@'localhost';
GRANT SELECT ON class_task_manager_test.Enrollment TO 'taskhub_admin'@'localhost';
GRANT INSERT, DELETE ON class_task_manager_test.Enrollment
  TO 'taskhub_admin'@'localhost';
GRANT SELECT ON class_task_manager_test.Task TO 'taskhub_admin'@'localhost';

FLUSH PRIVILEGES;

-- The legacy taskhub_app account from script 03 is no longer used by db.js.
-- After confirming the new accounts work, its old broad grants can be
-- revoked separately if no other process depends on that account.
