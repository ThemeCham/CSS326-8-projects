-- =====================================================================
-- Class & Task Management System  (MySQL 8.0.16+)
-- =====================================================================
DROP DATABASE IF EXISTS class_task_manager;
CREATE DATABASE class_task_manager CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE class_task_manager;

-- ---------------------------------------------------------------------
-- TABLES
-- ---------------------------------------------------------------------

-- Roles live in their own table so new roles are just new rows (no schema change)
CREATE TABLE Role (
    role_id    TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    role_name  VARCHAR(30) NOT NULL,
    CONSTRAINT uq_role_name UNIQUE (role_name)
) ENGINE=InnoDB;

INSERT INTO Role (role_name) VALUES ('student'), ('teacher'), ('admin');
-- Add more any time, e.g.: INSERT INTO Role (role_name) VALUES ('teaching_assistant');

CREATE TABLE `User` (
    user_id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name           VARCHAR(100) NOT NULL,
    email          VARCHAR(255) NOT NULL,
    -- NULL = no password set yet (testing phase). Before real login goes live, fill the hashes in and run:
    --   ALTER TABLE `User` MODIFY password_hash VARCHAR(255) NOT NULL;
    -- Login code must reject users whose hash is NULL before calling bcrypt.compare.
    password_hash  VARCHAR(255) NULL,
    role_id        TINYINT UNSIGNED NOT NULL,
    CONSTRAINT uq_user_email UNIQUE (email),
    CONSTRAINT fk_user_role FOREIGN KEY (role_id) REFERENCES Role(role_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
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
    teacher_id   INT UNSIGNED NOT NULL,
    CONSTRAINT uq_class_course_section UNIQUE (course_code, section),
    CONSTRAINT fk_class_course  FOREIGN KEY (course_code) REFERENCES Course(course_code)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_class_teacher FOREIGN KEY (teacher_id)  REFERENCES `User`(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE Enrollment (
    enrollment_id  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    student_id     INT UNSIGNED NOT NULL,
    class_id       INT UNSIGNED NOT NULL,
    enrolled_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- added
    CONSTRAINT uq_enrollment UNIQUE (student_id, class_id),        -- hard backstop for the trigger
    CONSTRAINT fk_enr_student FOREIGN KEY (student_id) REFERENCES `User`(user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_enr_class   FOREIGN KEY (class_id)   REFERENCES Class(class_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE Task (
    task_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    class_id     INT UNSIGNED NOT NULL,
    created_by   INT UNSIGNED NOT NULL,
    title        VARCHAR(200) NOT NULL,
    description  TEXT NULL,
    task_type    ENUM('assignment','exam','quiz','presentation','other') NOT NULL DEFAULT 'assignment',
    start_date   DATETIME NOT NULL,
    due_date     DATETIME NOT NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_task_dates CHECK (due_date >= start_date),
    CONSTRAINT fk_task_class   FOREIGN KEY (class_id)   REFERENCES Class(class_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_task_creator FOREIGN KEY (created_by) REFERENCES `User`(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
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
-- TRIGGERS
-- ---------------------------------------------------------------------
DELIMITER $$

-- Helper: does this user have this role? (returns FALSE if the user doesn't exist)
CREATE FUNCTION fn_user_has_role (p_user_id INT UNSIGNED, p_role_name VARCHAR(30))
RETURNS BOOLEAN
DETERMINISTIC
READS SQL DATA
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM `User` u
        JOIN Role r ON r.role_id = u.role_id
        WHERE u.user_id = p_user_id AND r.role_name = p_role_name
    );
END$$

-- Class.teacher_id must point to a teacher (insert + update)
CREATE TRIGGER trg_class_before_insert
BEFORE INSERT ON Class
FOR EACH ROW
BEGIN
    IF NOT fn_user_has_role(NEW.teacher_id, 'teacher') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Class teacher must have the teacher role';
    END IF;
END$$

CREATE TRIGGER trg_class_before_update
BEFORE UPDATE ON Class
FOR EACH ROW
BEGIN
    IF NOT fn_user_has_role(NEW.teacher_id, 'teacher') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Class teacher must have the teacher role';
    END IF;
END$$

-- Enrollment: no duplicates, and only students can enroll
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

    -- same teacher, same time (also catches a class overlapping with itself)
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

-- Task: due date must not be earlier than start date (insert + update)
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
-- STORED PROCEDURES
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
    SELECT u.user_id, u.name, u.password_hash, r.role_name AS role
    FROM `User` u
    JOIN Role r ON r.role_id = u.role_id
    WHERE u.email = p_email;
END$$

-- Enroll a student: role check here, duplicate check via trigger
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
