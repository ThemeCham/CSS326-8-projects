-- =====================================================================
-- Class & Task Management System  (MySQL 8.0.16+)
--
-- Contents
--   1. Tables
--   2. Functions + triggers   (role checks, enrollment, schedule clashes, task dates, audit)
--   3. Stored procedures      (create task, login lookup, enroll student)
--   4. Views                  (student / teacher / admin read-only reports)
-- =====================================================================
DROP DATABASE IF EXISTS class_task_manager;
CREATE DATABASE class_task_manager CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE class_task_manager;

-- ---------------------------------------------------------------------
-- 1. TABLES
-- Columns are NOT NULL only where a row would be meaningless without them.
-- ---------------------------------------------------------------------

CREATE TABLE `User` (
    user_id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name           VARCHAR(100) NOT NULL,
    email          VARCHAR(255) NOT NULL,
    -- NULL = no password set yet (testing phase). Before real login goes live, fill the hashes in and run:
    --   ALTER TABLE `User` MODIFY password_hash VARCHAR(255) NOT NULL;
    -- Login code must reject users whose hash is NULL before calling bcrypt.compare.
    password_hash  VARCHAR(255) NULL,
    -- Plain text role, set by the application. Current values: 'student', 'teacher', 'admin'.
    -- Keep them lowercase (trim + lowercase in JavaScript before saving). A new role is just a new
    -- value, no schema change, BUT the triggers/procedures only know 'student' and 'teacher',
    -- and nothing stops a typo, so a misspelled role simply fails every role check.
    -- If typos ever become a problem, add:
    --   ALTER TABLE `User` ADD CONSTRAINT chk_user_role CHECK (role IN ('student','teacher','admin'));
    role           VARCHAR(20) NOT NULL,
    CONSTRAINT uq_user_email UNIQUE (email)
) ENGINE=InnoDB;

CREATE TABLE Course (
    course_code         VARCHAR(20)  PRIMARY KEY,
    course_name         VARCHAR(150) NOT NULL,
    course_description  TEXT NULL
) ENGINE=InnoDB;

CREATE TABLE Class (
    class_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    course_code  VARCHAR(20)  NOT NULL,
    section      VARCHAR(10)  NOT NULL,
    teacher_id   INT UNSIGNED NULL,          -- optional: a class can exist before a professor is assigned
    CONSTRAINT uq_class_course_section UNIQUE (course_code, section),
    CONSTRAINT fk_class_course  FOREIGN KEY (course_code) REFERENCES Course(course_code)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_class_teacher FOREIGN KEY (teacher_id)  REFERENCES `User`(user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE Enrollment (
    enrollment_id  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    student_id     INT UNSIGNED NOT NULL,
    class_id       INT UNSIGNED NOT NULL,
    enrolled_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_enrollment UNIQUE (student_id, class_id),        -- hard backstop for the trigger
    CONSTRAINT fk_enr_student FOREIGN KEY (student_id) REFERENCES `User`(user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_enr_class   FOREIGN KEY (class_id)   REFERENCES Class(class_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE Task (
    task_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    class_id     INT UNSIGNED NOT NULL,
    created_by   INT UNSIGNED NULL,          -- becomes NULL if the teacher account is deleted
    title        VARCHAR(200) NOT NULL,
    description  TEXT NULL,
    task_type    ENUM('assignment','exam','quiz','presentation','other') NOT NULL DEFAULT 'assignment',
    start_date   DATETIME NULL,              -- optional: when the task is assigned / opens
    due_date     DATETIME NULL,              -- optional: tasks without a deadline are allowed
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_task_dates CHECK (due_date >= start_date),      -- passes when either date is NULL
    CONSTRAINT fk_task_class   FOREIGN KEY (class_id)   REFERENCES Class(class_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_task_creator FOREIGN KEY (created_by) REFERENCES `User`(user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE Schedule (
    schedule_id  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    class_id     INT UNSIGNED NOT NULL,
    day_of_week  ENUM('Mon','Tue','Wed','Thu','Fri','Sat','Sun') NOT NULL,
    start_time   TIME NOT NULL,
    end_time     TIME NOT NULL,
    room         VARCHAR(50) NULL,
    CONSTRAINT chk_schedule_times CHECK (end_time > start_time),
    CONSTRAINT fk_schedule_class FOREIGN KEY (class_id) REFERENCES Class(class_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

-- Audit table for task changes (see trg_task_after_update)
-- just ignore this the trigger will take care of it
CREATE TABLE Task_Audit (
    audit_id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    task_id        INT UNSIGNED NOT NULL,      -- intentionally no FK: the log survives task deletion
    changed_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    old_title      VARCHAR(200),
    new_title      VARCHAR(200),
    old_task_type  VARCHAR(20),
    new_task_type  VARCHAR(20),
    old_start_date DATETIME,
    new_start_date DATETIME,
    old_due_date   DATETIME,
    new_due_date   DATETIME
) ENGINE=InnoDB;

CREATE INDEX idx_task_class_due   ON Task (class_id, due_date);
CREATE INDEX idx_schedule_class   ON Schedule (class_id, day_of_week);

-- ---------------------------------------------------------------------
-- 2. FUNCTIONS + TRIGGERS
-- ---------------------------------------------------------------------
DELIMITER $$

-- Helper: does this user have this role? Just wraps "role = 'teacher'" and returns FALSE
-- when the user doesn't exist (or the id is NULL), so callers don't have to handle that.
CREATE FUNCTION fn_user_has_role (p_user_id INT UNSIGNED, p_role VARCHAR(20))
RETURNS BOOLEAN
DETERMINISTIC
READS SQL DATA
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM `User` u
        WHERE u.user_id = p_user_id AND u.role = p_role
    );
END$$

-- Class.teacher_id, when set, must point to a teacher (insert + update)
CREATE TRIGGER trg_class_before_insert
BEFORE INSERT ON Class
FOR EACH ROW
BEGIN
    IF NEW.teacher_id IS NOT NULL AND NOT fn_user_has_role(NEW.teacher_id, 'teacher') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Class teacher must have the teacher role';
    END IF;
END$$

CREATE TRIGGER trg_class_before_update
BEFORE UPDATE ON Class
FOR EACH ROW
BEGIN
    IF NEW.teacher_id IS NOT NULL AND NOT fn_user_has_role(NEW.teacher_id, 'teacher') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Class teacher must have the teacher role';
    END IF;
END$$

-- Enrollment: no duplicates, only students, and no timetable clash
CREATE TRIGGER trg_enrollment_before_insert
BEFORE INSERT ON Enrollment
FOR EACH ROW
BEGIN
    IF EXISTS (SELECT 1 FROM Enrollment
               WHERE student_id = NEW.student_id AND class_id = NEW.class_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Student is already enrolled in this class';
    END IF;

    IF NOT fn_user_has_role(NEW.student_id, 'student') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only users with the student role can enroll';
    END IF;

    -- Timetable clash: the student already has a class meeting at an overlapping time
    IF EXISTS (
        SELECT 1
        FROM Enrollment e
        JOIN Schedule s_old ON s_old.class_id = e.class_id
        JOIN Schedule s_new ON s_new.class_id = NEW.class_id
        WHERE e.student_id = NEW.student_id
          AND s_old.day_of_week = s_new.day_of_week
          AND s_old.start_time < s_new.end_time
          AND s_old.end_time   > s_new.start_time
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Student already has a class at an overlapping time';
    END IF;
END$$

-- Schedule clash detector. Returns an error message, or NULL when there is no conflict.
-- Two sessions overlap when they are on the same day and start_a < end_b AND end_a > start_b
-- (so a class ending at 15:00 and another starting at 15:00 do NOT clash).
CREATE FUNCTION fn_schedule_conflict (
    p_schedule_id INT UNSIGNED,
    p_class_id    INT UNSIGNED,
    p_day         VARCHAR(3),
    p_start       TIME,
    p_end         TIME,
    p_room        VARCHAR(50)
)
RETURNS VARCHAR(100)
READS SQL DATA
BEGIN
    -- same room, same time
    IF p_room IS NOT NULL AND EXISTS (
        SELECT 1 FROM Schedule s
        WHERE s.schedule_id <> IFNULL(p_schedule_id, 0)
          AND s.day_of_week = p_day
          AND s.room = p_room
          AND s.start_time < p_end AND s.end_time > p_start
    ) THEN
        RETURN 'Room is already booked at this time';
    END IF;

    -- same teacher, same time (also catches a class overlapping with itself).
    -- A class with no teacher never clashes on this check (NULL = NULL is not true).
    IF EXISTS (
        SELECT 1
        FROM Schedule s
        JOIN Class c ON c.class_id = s.class_id
        WHERE s.schedule_id <> IFNULL(p_schedule_id, 0)
          AND s.day_of_week = p_day
          AND c.teacher_id = (SELECT teacher_id FROM Class WHERE class_id = p_class_id)
          AND s.start_time < p_end AND s.end_time > p_start
    ) THEN
        RETURN 'Teacher already has a class at this time';
    END IF;

    RETURN NULL;
END$$

CREATE TRIGGER trg_schedule_before_insert
BEFORE INSERT ON Schedule
FOR EACH ROW
BEGIN
    DECLARE v_msg VARCHAR(100);
    SET v_msg = fn_schedule_conflict(NEW.schedule_id, NEW.class_id, NEW.day_of_week,
                                     NEW.start_time, NEW.end_time, NEW.room);
    IF v_msg IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;
END$$

CREATE TRIGGER trg_schedule_before_update
BEFORE UPDATE ON Schedule
FOR EACH ROW
BEGIN
    DECLARE v_msg VARCHAR(100);
    SET v_msg = fn_schedule_conflict(NEW.schedule_id, NEW.class_id, NEW.day_of_week,
                                     NEW.start_time, NEW.end_time, NEW.room);
    IF v_msg IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;
END$$

-- Task: due date must not be earlier than start date (insert + update).
-- If either date is NULL the comparison is not true, so nothing is raised.
CREATE TRIGGER trg_task_before_insert
BEFORE INSERT ON Task
FOR EACH ROW
BEGIN
    IF NEW.due_date < NEW.start_date THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Due date cannot be earlier than start date';
    END IF;
END$$

CREATE TRIGGER trg_task_before_update
BEFORE UPDATE ON Task
FOR EACH ROW
BEGIN
    IF NEW.due_date < NEW.start_date THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Due date cannot be earlier than start date';
    END IF;
END$$

-- Task: log changes to metadata. (MySQL doesn't allow an AFTER UPDATE trigger to modify
-- the same table, so the modified timestamp lives in Task.updated_at and the trigger
-- writes the before/after values to Task_Audit instead.)
CREATE TRIGGER trg_task_after_update
AFTER UPDATE ON Task
FOR EACH ROW
BEGIN
    IF NOT (OLD.title      <=> NEW.title
        AND OLD.task_type  <=> NEW.task_type
        AND OLD.start_date <=> NEW.start_date
        AND OLD.due_date   <=> NEW.due_date) THEN
        INSERT INTO Task_Audit
            (task_id, old_title, new_title, old_task_type, new_task_type,
             old_start_date, new_start_date, old_due_date, new_due_date)
        VALUES
            (NEW.task_id, OLD.title, NEW.title, OLD.task_type, NEW.task_type,
             OLD.start_date, NEW.start_date, OLD.due_date, NEW.due_date);
    END IF;
END$$

-- ---------------------------------------------------------------------
-- 3. STORED PROCEDURES
-- ---------------------------------------------------------------------

-- Create a task: caller must be a teacher AND the teacher of that class
CREATE PROCEDURE sp_create_task (
    IN  p_user_id     INT UNSIGNED,
    IN  p_class_id    INT UNSIGNED,
    IN  p_title       VARCHAR(200),
    IN  p_description TEXT,
    IN  p_task_type   VARCHAR(20),
    IN  p_start_date  DATETIME,
    IN  p_due_date    DATETIME,
    OUT p_task_id     INT UNSIGNED
)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    IF NOT fn_user_has_role(p_user_id, 'teacher') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'User does not have instructor privileges';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM Class WHERE class_id = p_class_id AND teacher_id = p_user_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'User is not the teacher of this class';
    END IF;

    INSERT INTO Task (class_id, created_by, title, description, task_type, start_date, due_date)
    VALUES (p_class_id, p_user_id, p_title, p_description, p_task_type, p_start_date, p_due_date);

    SET p_task_id = LAST_INSERT_ID();

    COMMIT;
END$$

-- Login lookup: backend compares the password hash and starts the session
CREATE PROCEDURE sp_login_lookup (IN p_email VARCHAR(255))
BEGIN
    SELECT user_id, name, password_hash, role
    FROM `User`
    WHERE email = p_email;
END$$

-- Enroll a student: role check here, duplicate + clash checks via trigger
CREATE PROCEDURE sp_enroll_student (
    IN  p_student_id    INT UNSIGNED,
    IN  p_class_id      INT UNSIGNED,
    OUT p_enrollment_id INT UNSIGNED
)
BEGIN
    IF NOT fn_user_has_role(p_student_id, 'student') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'User is not a student';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM Class WHERE class_id = p_class_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Class does not exist';
    END IF;

    INSERT INTO Enrollment (student_id, class_id) VALUES (p_student_id, p_class_id);
    SET p_enrollment_id = LAST_INSERT_ID();
END$$

DELIMITER ;

-- ---------------------------------------------------------------------
-- 4. VIEWS  (read-only reports; filter them in your query, e.g. WHERE student_id = ?)
-- Notes
--   * Views can't take parameters, so the Node code adds the WHERE clause.
--   * Sorting also happens in your query (ORDER BY day_of_week, start_time sorts Mon..Sun).
--   * time_left / minutes_left use NOW() and are NULL for tasks with no deadline or a passed one.
-- ---------------------------------------------------------------------

-- Student timetable: one row per class meeting. Class details (description) are left out.
CREATE OR REPLACE VIEW vw_student_timetable AS
SELECT
    e.student_id,
    st.name       AS student_name,
    st.email      AS student_email,
    cl.class_id,
    co.course_code,
    co.course_name,
    cl.section,
    t.name        AS professor,
    t.email       AS professor_email,
    sc.day_of_week,
    sc.start_time,
    sc.end_time,
    TIME_TO_SEC(TIMEDIFF(sc.end_time, sc.start_time)) DIV 60 AS duration_minutes,
    sc.room
FROM Enrollment e
JOIN `User` st       ON st.user_id    = e.student_id
JOIN Class cl        ON cl.class_id   = e.class_id
JOIN Course co       ON co.course_code = cl.course_code
LEFT JOIN `User` t   ON t.user_id     = cl.teacher_id
LEFT JOIN Schedule sc ON sc.class_id  = cl.class_id;

-- Student tasks: one row per student per task.
CREATE OR REPLACE VIEW vw_student_tasks AS
SELECT
    e.student_id,
    st.name       AS student_name,
    cl.class_id,
    co.course_code,
    co.course_name,
    cl.section,
    tk.task_id,
    tk.title      AS task_title,
    tk.task_type,
    tk.description,
    t.name        AS assigned_by,
    tk.start_date AS assigned_at,
    ELT(WEEKDAY(tk.due_date) + 1, 'Mon','Tue','Wed','Thu','Fri','Sat','Sun') AS due_day,
    tk.due_date,
    CASE WHEN tk.due_date IS NULL OR tk.due_date < NOW() THEN NULL
         ELSE CONCAT(TIMESTAMPDIFF(DAY,    NOW(), tk.due_date), 'd ',
                     MOD(TIMESTAMPDIFF(HOUR,   NOW(), tk.due_date), 24), 'h ',
                     MOD(TIMESTAMPDIFF(MINUTE, NOW(), tk.due_date), 60), 'm')
    END AS time_left,
    CASE WHEN tk.due_date IS NULL OR tk.due_date < NOW() THEN NULL
         ELSE TIMESTAMPDIFF(MINUTE, NOW(), tk.due_date)
    END AS minutes_left
FROM Enrollment e
JOIN `User` st       ON st.user_id     = e.student_id
JOIN Class cl        ON cl.class_id    = e.class_id
JOIN Course co       ON co.course_code = cl.course_code
JOIN Task tk         ON tk.class_id    = cl.class_id
LEFT JOIN `User` t   ON t.user_id      = tk.created_by;

-- Teacher classes: one row per class, with a summary. Filter with WHERE teacher_id = ?
CREATE OR REPLACE VIEW vw_teacher_classes AS
SELECT
    cl.teacher_id,
    t.name        AS teacher_name,
    t.email       AS teacher_email,
    cl.class_id,
    co.course_code,
    co.course_name,
    cl.section,
    (SELECT COUNT(*) FROM Enrollment e WHERE e.class_id = cl.class_id) AS student_count,
    (SELECT GROUP_CONCAT(
                CONCAT(sc.day_of_week, ' ',
                       TIME_FORMAT(sc.start_time, '%H:%i'), '-', TIME_FORMAT(sc.end_time, '%H:%i'),
                       IFNULL(CONCAT(' (', sc.room, ')'), ''))
                ORDER BY sc.day_of_week, sc.start_time SEPARATOR ', ')
       FROM Schedule sc WHERE sc.class_id = cl.class_id) AS meetings,
    (SELECT COUNT(*) FROM Task tk WHERE tk.class_id = cl.class_id) AS task_count,
    (SELECT MIN(tk.due_date) FROM Task tk
      WHERE tk.class_id = cl.class_id AND tk.due_date >= NOW()) AS next_due
FROM Class cl
JOIN Course co     ON co.course_code = cl.course_code
LEFT JOIN `User` t ON t.user_id      = cl.teacher_id;

-- Teacher tasks: one row per task they created. Filter with WHERE teacher_id = ?
CREATE OR REPLACE VIEW vw_teacher_tasks AS
SELECT
    tk.created_by AS teacher_id,
    t.name        AS teacher_name,
    tk.task_id,
    cl.class_id,
    co.course_code,
    co.course_name,
    cl.section,
    tk.title      AS task_title,
    tk.task_type,
    tk.description,
    tk.start_date AS assigned_at,
    ELT(WEEKDAY(tk.due_date) + 1, 'Mon','Tue','Wed','Thu','Fri','Sat','Sun') AS due_day,
    tk.due_date,
    CASE WHEN tk.due_date IS NULL OR tk.due_date < NOW() THEN NULL
         ELSE CONCAT(TIMESTAMPDIFF(DAY,    NOW(), tk.due_date), 'd ',
                     MOD(TIMESTAMPDIFF(HOUR,   NOW(), tk.due_date), 24), 'h ',
                     MOD(TIMESTAMPDIFF(MINUTE, NOW(), tk.due_date), 60), 'm')
    END AS time_left,
    (SELECT COUNT(*) FROM Enrollment e WHERE e.class_id = tk.class_id) AS students_assigned
FROM Task tk
JOIN Class cl      ON cl.class_id    = tk.class_id
JOIN Course co     ON co.course_code = cl.course_code
LEFT JOIN `User` t ON t.user_id      = tk.created_by;

-- Class roster: who is in each class (for teachers / admins)
CREATE OR REPLACE VIEW vw_class_roster AS
SELECT
    cl.class_id,
    co.course_code,
    co.course_name,
    cl.section,
    cl.teacher_id,
    t.name        AS teacher_name,
    e.student_id,
    st.name       AS student_name,
    st.email      AS student_email,
    e.enrolled_at
FROM Enrollment e
JOIN `User` st     ON st.user_id     = e.student_id
JOIN Class cl      ON cl.class_id    = e.class_id
JOIN Course co     ON co.course_code = cl.course_code
LEFT JOIN `User` t ON t.user_id      = cl.teacher_id;

-- Room schedule: when each room is used (rooms that are still unset are left out)
CREATE OR REPLACE VIEW vw_room_schedule AS
SELECT
    sc.room,
    sc.day_of_week,
    sc.start_time,
    sc.end_time,
    cl.class_id,
    co.course_code,
    co.course_name,
    cl.section,
    t.name        AS teacher_name,
    (SELECT COUNT(*) FROM Enrollment e WHERE e.class_id = cl.class_id) AS student_count
FROM Schedule sc
JOIN Class cl      ON cl.class_id    = sc.class_id
JOIN Course co     ON co.course_code = cl.course_code
LEFT JOIN `User` t ON t.user_id      = cl.teacher_id
WHERE sc.room IS NOT NULL;

-- Student summary: one row per student (students with no classes show 0 / NULL)
CREATE OR REPLACE VIEW vw_student_summary AS
SELECT
    u.user_id     AS student_id,
    u.name        AS student_name,
    u.email       AS student_email,
    (SELECT COUNT(*) FROM Enrollment e WHERE e.student_id = u.user_id) AS classes,
    (SELECT ROUND(SUM(TIME_TO_SEC(TIMEDIFF(sc.end_time, sc.start_time))) / 3600, 1)
       FROM Enrollment e JOIN Schedule sc ON sc.class_id = e.class_id
      WHERE e.student_id = u.user_id) AS weekly_hours,
    (SELECT COUNT(*)
       FROM Enrollment e JOIN Task tk ON tk.class_id = e.class_id
      WHERE e.student_id = u.user_id AND tk.due_date >= NOW()) AS upcoming_tasks,
    (SELECT MIN(tk.due_date)
       FROM Enrollment e JOIN Task tk ON tk.class_id = e.class_id
      WHERE e.student_id = u.user_id AND tk.due_date >= NOW()) AS next_due
FROM `User` u
WHERE u.role = 'student';

-- Task change log: readable version of Task_Audit (course / teacher are NULL if the task was deleted)
CREATE OR REPLACE VIEW vw_task_change_log AS
SELECT
    a.audit_id,
    a.changed_at,
    a.task_id,
    co.course_code,
    cl.section,
    t.name        AS teacher_name,
    COALESCE(tk.title, a.new_title) AS task_title,
    CONCAT_WS('; ',
        IF(NOT (a.old_title <=> a.new_title),
           CONCAT('title: ', IFNULL(a.old_title, 'none'), ' -> ', IFNULL(a.new_title, 'none')), NULL),
        IF(NOT (a.old_task_type <=> a.new_task_type),
           CONCAT('type: ', IFNULL(a.old_task_type, 'none'), ' -> ', IFNULL(a.new_task_type, 'none')), NULL),
        IF(NOT (a.old_start_date <=> a.new_start_date),
           CONCAT('start: ', IFNULL(DATE_FORMAT(a.old_start_date, '%Y-%m-%d %H:%i'), 'none'),
                  ' -> ', IFNULL(DATE_FORMAT(a.new_start_date, '%Y-%m-%d %H:%i'), 'none')), NULL),
        IF(NOT (a.old_due_date <=> a.new_due_date),
           CONCAT('due: ', IFNULL(DATE_FORMAT(a.old_due_date, '%Y-%m-%d %H:%i'), 'none'),
                  ' -> ', IFNULL(DATE_FORMAT(a.new_due_date, '%Y-%m-%d %H:%i'), 'none')), NULL)
    ) AS change_summary,
    a.old_title, a.new_title,
    a.old_task_type, a.new_task_type,
    a.old_start_date, a.new_start_date,
    a.old_due_date, a.new_due_date
FROM Task_Audit a
LEFT JOIN Task tk      ON tk.task_id     = a.task_id
LEFT JOIN Class cl     ON cl.class_id    = tk.class_id
LEFT JOIN Course co    ON co.course_code = cl.course_code
LEFT JOIN `User` t     ON t.user_id      = tk.created_by;

-- ---------------------------------------------------------------------
-- QUICK TEST (optional)
-- ---------------------------------------------------------------------
-- INSERT INTO `User` (name,email,role) VALUES
--   ('Dr. Smith','smith@uni.edu','teacher'),
--   ('Alice','alice@uni.edu','student');
-- INSERT INTO Course VALUES ('CSS326','Database Programming','Intro to DB programming');
-- INSERT INTO Class (course_code,section,teacher_id) VALUES ('CSS326','1',1);
-- CALL sp_enroll_student(2, 1, @eid);
-- CALL sp_enroll_student(2, 1, @eid);   -- should fail: duplicate
-- CALL sp_create_task(1, 1, 'Lab 1', 'Do it', 'assignment', NOW(), NOW() + INTERVAL 7 DAY, @tid);
--
-- Example view queries:
-- SELECT * FROM vw_student_timetable WHERE student_id = 2 ORDER BY day_of_week, start_time;
-- SELECT * FROM vw_student_tasks     WHERE student_id = 2 ORDER BY due_date;
-- SELECT * FROM vw_teacher_classes   WHERE teacher_id = 1;