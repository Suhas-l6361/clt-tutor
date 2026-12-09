CREATE TABLE attendance_notifications (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  attendance_date DATE NOT NULL,
  batch VARCHAR(50) NOT NULL,
  branch VARCHAR(50) NOT NULL,
  target_year VARCHAR(50) NOT NULL,
  student_id VARCHAR(50) NOT NULL,
  student_name VARCHAR(100),
  recipient_email VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  ses_message_id VARCHAR(255),
  attempts INT NOT NULL DEFAULT 0,
  error_message TEXT,
  sent_at DATETIME,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_attendance_email (
    attendance_date,
    batch,
    branch,
    target_year,
    student_id
  ),
  KEY idx_attendance_notification_status (status),
  KEY idx_attendance_notification_student (student_id)
);
