# CSS326 Final Project – TaskHub Class & Task Management Calendar (Group 3)

Full-stack web application (Node.js + Express + MySQL 8 + Vanilla HTML/CSS/JS) built in the style of **CSS326 Lab 10 & Lab 11**, implementing the **Group 3 Project Proposal**, **Final Project Evaluation Criteria & Grading Rubric (30 pts)**, and **Password Hashing Handout (`bcryptjs`)**.

---

## 1. Set Up the Database (MySQL Workbench, as `root`)

Run the three SQL scripts inside `sql/` in order:

1. `sql/01_base.sql` — Creates `class_task_manager` schema, 7 tables (`User`, `Course`, `Class`, `Enrollment`, `Task`, `Schedule`, `Task_Audit`), 2 stored functions (`fn_user_has_role`, `fn_schedule_conflict`), 8 triggers, 3 stored procedures (`sp_create_task`, `sp_login_lookup`, `sp_enroll_student`), and 8 views.
2. `sql/02_class_task_sample_data.sql` — Loads the SIIT 2026 sample data (263 users, 38 courses, 55 classes, 55 schedules, 1,770 enrollments, 315 tasks).
3. `sql/03_security_and_passwords_patch.sql` — Populates unique salted `bcrypt` (`$2b$10$...`) password hashes for all 263 sample users and creates the least-privilege MySQL account `'taskhub_app'@'localhost'` with `SELECT, INSERT, UPDATE, DELETE, EXECUTE` permissions on `class_task_manager.*`.

### Demo Login Credentials (after running `03_security_and_passwords_patch.sql`)

| Role | Name | Email | Password | User ID |
|---|---|---|---|---|
| **Student** | Mali Park | `mali.park@siit-demo.edu` | `student1234` | `24` |
| **Student** | Duangjai Thongchai (CSS325/326) | `duangjai.thongchai@siit-demo.edu` | `student1234` | `158` |
| **Teacher** | Asst. Prof. Dr. Ekkachai Preecha | `ekkachai.preecha@siit-demo.edu` | `teacher1234` | `18` |
| **Teacher** | Dr. Patrick Hale | `patrick.hale@siit-demo.edu` | `teacher1234` | `16` |
| **Admin** | Registrar Admin | `registrar.admin@siit-demo.edu` | `admin1234` | `1` |

---

## 2. Run the Web Application

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies and start the server:
   ```bash
   npm install
   npm run dev
   ```
3. Open **http://localhost:3000** in your browser.

---

## 3. How Every Grading Rubric Criterion (30 pts) Is Met

| Criterion | Pts | Implementation in This Project |
|---|---|---|
| **1. ER Diagram & Database Schema** | 6 | 6 core entities (`User`, `Course`, `Class`, `Enrollment`, `Task`, `Schedule`) + `Task_Audit` log table and 8 read-only Views (`vw_student_timetable`, `vw_student_tasks`, `vw_teacher_classes`, `vw_teacher_tasks`, `vw_class_roster`, `vw_room_schedule`, `vw_student_summary`, `vw_task_change_log`). |
| **2. CRUD Functionality** | 7 | **Create**: Register account (`INSERT INTO User`), Teacher adds task (`CALL sp_create_task`), Student enrolls in class (`CALL sp_enroll_student`), Admin creates course (`INSERT INTO Course`).<br>**Read**: Student/Teacher monthly calendar & chronological list views, Day Detail modal, Task Detail modal, Admin room/student/audit reports.<br>**Update**: Teacher edits class schedule (`UPDATE Schedule`), Teacher edits task (`UPDATE Task`), Admin updates class teacher/section (`UPDATE Class`).<br>**Delete**: Student drops class (`DELETE FROM Enrollment`), Teacher deletes task (`DELETE FROM Task`), Admin deletes class (`DELETE FROM Class`). |
| **3. User Interface & Navigation** | 3 | Multi-view responsive TaskHub interface matching the Proposal mockups (Login/Register screen, Student Calendar + Task List + Day Detail Pop-up + Manage Enrollment modal, Teacher Calendar + Task List + Section Bubble Filters + Create/Edit Task + Edit Schedule modal, Admin Overview + Room Schedule + Audit Log + Live API & SQL Inspector). |
| **4. Access Control & Roles** | 4 | Enforces all 3 roles (`student`, `teacher`, `admin`) both in UI navigation and on backend routes via `fn_user_has_role(user_id, role)` and ownership checks. |
| **5. Database Security** | 4 | 100% parameterized queries (`?` placeholders with `pool.execute`), DB credentials loaded from `.env` via least-privilege user `taskhub_app`, generic `500` error messages (`fail(res, err)`), and salted `bcryptjs` password hashing (`bcrypt.hash(pw, 10)` & `bcrypt.compare()`). |
| **6. Advanced SQL Features** | 3 | Live demonstration of 3 Stored Procedures (`sp_login_lookup`, `sp_create_task`, `sp_enroll_student`), 2 Stored Functions (`fn_user_has_role`, `fn_schedule_conflict`), and 8 Triggers (`trg_enrollment_before_insert`, `trg_task_before_insert/update`, `trg_task_after_update`, `trg_schedule_before_insert/update`, `trg_class_before_insert/update`). |
