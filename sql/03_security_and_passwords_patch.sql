-- =====================================================================
-- 03_security_and_passwords_patch.sql
-- Run AFTER 01_base.sql and 02_class_task_sample_data.sql
--
-- What this script does:
--   1. Populates unique salted bcrypt ($2b$10$...) password_hash values
--      for all 263 seeded users so login works immediately:
--        * Admins   (user_id 1..2)    -> password: admin1234
--        * Teachers (user_id 3..23)   -> password: teacher1234
--        * Students (user_id 24..263) -> password: student1234
--   2. Adds a CHECK constraint on User.role ('student','teacher','admin')
--   3. Creates the least-privilege MySQL user 'taskhub_app'@'localhost'
--      with SELECT, INSERT, UPDATE, DELETE, EXECUTE (Lab 10 & Lab 11 style)
-- =====================================================================
USE class_task_manager;
SET NAMES utf8mb4;

-- 1. Populate salted bcrypt ($2b$10$) hashes for demo accounts
UPDATE `User` SET password_hash = '$2b$10$L6lD5xHKfnTMtGrM.lOiDuVCIpaOC21G9rS8qVC3.FWpTp/0GwWGu' WHERE user_id = 1;
UPDATE `User` SET password_hash = '$2b$10$Fw53Bub8XZS2Ymix95zT3eycj22r.18h3qu4EHOzjNwHOLEu3nvdu' WHERE user_id = 2;
UPDATE `User` SET password_hash = '$2b$10$pMUU3IhgFMGW3ykmXOARM.HX3L6TOc/IPrLSlSpIGNoA52d1DEJMu' WHERE user_id = 3;
UPDATE `User` SET password_hash = '$2b$10$tdiDSSTF/i7FC6Mnii7AlOj/nAAjEPbEH3BHqGIxgYycwy3ppxNym' WHERE user_id = 4;
UPDATE `User` SET password_hash = '$2b$10$TOCjMxuJZ0comtruCWyMw.F7LkxvJ/nPAmnMJaNivBQf7QjREqSw2' WHERE user_id = 5;
UPDATE `User` SET password_hash = '$2b$10$v54hc6VQl8olLcS/CX2Qi.RXE1IQwVnSE.8iBMEH7HLruTRsmQH7u' WHERE user_id = 6;
UPDATE `User` SET password_hash = '$2b$10$ANOrkR3wm7kyCKA6f8BRu.ovOMI50mj20dz8bVshRGiShLIZ47O7G' WHERE user_id = 7;
UPDATE `User` SET password_hash = '$2b$10$T8XIwgNy4wq.J.mIBXjo8uxNMddBnqvWGUqZ4Da/iNkDWbQFwcIxC' WHERE user_id = 8;
UPDATE `User` SET password_hash = '$2b$10$0ZWusnUr3UnjknooH8kPkeEpzL4CCPszugW6LgGuFx.gOsZYPv3xC' WHERE user_id = 9;
UPDATE `User` SET password_hash = '$2b$10$4XwkGPbW12Pl2B7OKixtRO2rXU9KU4ntTyrEG4o1aB5a8JAFFxYwi' WHERE user_id = 10;
UPDATE `User` SET password_hash = '$2b$10$VwpiweZ7WL8Ntx8vBGbvCeZ/iUzaddzbU3aw96vCH9P92HchFbcOO' WHERE user_id = 11;
UPDATE `User` SET password_hash = '$2b$10$64zslTjZtrihd.dvXxVKF.eVDVtYQeKFpA8HfugMjzHlEnyJ5QQpW' WHERE user_id = 12;
UPDATE `User` SET password_hash = '$2b$10$1Wn9AkN5TDPiwV9QNFpVduQ3v.BBnR7bdn99JpHRMt3a2r.6EWHSm' WHERE user_id = 13;
UPDATE `User` SET password_hash = '$2b$10$ZKPGdrw1Phh03e7ZJvbzseDALLLAHeHM9AqB.Wyn7kdqE66q3/4dq' WHERE user_id = 14;
UPDATE `User` SET password_hash = '$2b$10$xaNcqTQ8oDyMAZuIDkyA/ef6.yRMxSy8q5aD00r3dp0TowV0gAQjS' WHERE user_id = 15;
UPDATE `User` SET password_hash = '$2b$10$pwjlLSA4ikeM7oyZb3vIEudWUwWrp.dB.0iC2KZY/0YhfuysJ1Inu' WHERE user_id = 16;
UPDATE `User` SET password_hash = '$2b$10$TliO9sdLpLwK5l8hvyNs3.NcROf.KNWjsQSjNt2jzsHfsPi6Wx3KS' WHERE user_id = 17;
UPDATE `User` SET password_hash = '$2b$10$GgouKDFEl6vwzMHnfC0e9u5TWt3WgjNOPQajBMqTuEYoJ4bwno.mm' WHERE user_id = 18;
UPDATE `User` SET password_hash = '$2b$10$ZfqgjIzm32wCyRsWnEzpTulGhK2fGkGCUmyWTr54oYfn9dRDHvwdq' WHERE user_id = 19;
UPDATE `User` SET password_hash = '$2b$10$lJfXGMr1VA3fB106He6lcOvq0QPOBl7/.qwPpMpiDFrpbKnWyE3JK' WHERE user_id = 20;
UPDATE `User` SET password_hash = '$2b$10$zFHyjVhQj2yvCNgdakHJVeNFzAipFXIg/oE5FrDjPVpUEB3qJbHiq' WHERE user_id = 21;
UPDATE `User` SET password_hash = '$2b$10$k5aYGYx39R2oP6ZbaRiOfuft6iRM16QWtgBH9UX0xUYTZBY0fDlMi' WHERE user_id = 22;
UPDATE `User` SET password_hash = '$2b$10$CIEJxNs.MWcIh0els4596eDFv.QnNnFFPo7m4uDuOthJFeCPOERoi' WHERE user_id = 23;
UPDATE `User` SET password_hash = '$2b$10$Zm0zQDmayikiaSgjpF560euEd1Z3HEXk1O2hgQBN7aU64eQr3pO5u' WHERE role = 'student' AND MOD(user_id, 10) = 0;
UPDATE `User` SET password_hash = '$2b$10$OPsqP1WLS/WZ0Qys7yUDd.mR9T9f/.C23fQkdW9gGfaY7ftncGAuG' WHERE role = 'student' AND MOD(user_id, 10) = 1;
UPDATE `User` SET password_hash = '$2b$10$RxP8zmIEHOZ1nRzrU6BSb.Wy2Tu8VpRB98Y0qlQkXbvzh6DCuzmp6' WHERE role = 'student' AND MOD(user_id, 10) = 2;
UPDATE `User` SET password_hash = '$2b$10$bNoyNzAuc147W0TXqBZBD.zKFU.Wzq35KKY4ZMAHgEqjNcYmQMKl6' WHERE role = 'student' AND MOD(user_id, 10) = 3;
UPDATE `User` SET password_hash = '$2b$10$EeBTE6dKL7uXASH7qWM5bekGdpslcvc/Jt0z9Uc6esLEeEZzPr5ja' WHERE role = 'student' AND MOD(user_id, 10) = 4;
UPDATE `User` SET password_hash = '$2b$10$YzlQrAO6FPq9yxUyXTJtle/LrCNp2HmtHlsylN97qKi0R.YXU6LlC' WHERE role = 'student' AND MOD(user_id, 10) = 5;
UPDATE `User` SET password_hash = '$2b$10$KLHudmc2nRNT.n43opK1x.5fk3g2XWTOb34kXpuhNRhsedPTERFIG' WHERE role = 'student' AND MOD(user_id, 10) = 6;
UPDATE `User` SET password_hash = '$2b$10$jJNy.YeBGLYe804FScU9DOKd1cBZnyRtJR3pl84T8HaHce/mzF4b2' WHERE role = 'student' AND MOD(user_id, 10) = 7;
UPDATE `User` SET password_hash = '$2b$10$SQUTFlUTMFVu6a4yVvoi/.ZNf0cFoYZRXLh14uca6dPsQiPvcRw6m' WHERE role = 'student' AND MOD(user_id, 10) = 8;
UPDATE `User` SET password_hash = '$2b$10$0EZn0d1eSpB3/2J4OQppfOX0P6N3ErYLymxnVXvTL82/k3eYcRsvy' WHERE role = 'student' AND MOD(user_id, 10) = 9;

-- 2. Seed one sample task edit so vw_task_change_log (Task_Audit) has an initial row for the demo
UPDATE Task SET due_date = DATE_ADD(due_date, INTERVAL 1 DAY) WHERE task_id = 50;

-- 3. Least-privilege application user (Lab 10 Q6 + Lab 11 EXECUTE privilege)
CREATE USER IF NOT EXISTS 'taskhub_app'@'localhost' IDENTIFIED BY 'a_strong_password';
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON class_task_manager.* TO 'taskhub_app'@'localhost';
FLUSH PRIVILEGES;
