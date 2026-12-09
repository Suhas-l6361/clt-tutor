CREATE TABLE IF NOT EXISTS attendance_change_log (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  attendance_id BIGINT NOT NULL,
  attendance_date DATE NOT NULL,
  student_id VARCHAR(50) NOT NULL,
  student_name VARCHAR(100),
  batch VARCHAR(50),
  branch VARCHAR(50),
  target_year VARCHAR(50),
  old_status VARCHAR(20) NOT NULL,
  new_status VARCHAR(20) NOT NULL,
  reason VARCHAR(255),
  changed_by VARCHAR(150),
  changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_attendance_change_record (attendance_id),
  KEY idx_attendance_change_student (student_id),
  KEY idx_attendance_change_date (attendance_date)
);
