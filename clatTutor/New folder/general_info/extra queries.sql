use clatutor;

create table demoClass(id int primary key auto_increment,
name varchar(50), email varchar(50),
phone bigint, interested_in varchar(50),
created_at timestamp default current_timestamp);

select *from demoClass;

ALTER TABLE demoClass
ADD COLUMN response_message varchar(100);

create table student_attendance(id int primary key auto_increment,
student_id varchar(10), name varchar(50), batch varchar(50), branch varchar(50),
target_year varchar(30), isPresent bool default false, isAbsent bool default false,
created_at timestamp default current_timestamp, added_by varchar(50));

select *from student_attendance;


create table add_counceler(user_id bigint primary key auto_increment,
name varchar(50),branch varchar(30), access json, 
password varchar(30), isDrop bool default false,
created_at timestamp default current_timestamp)AUTO_INCREMENT = 10101;

select *from add_counceler;


create table julyWorkship(id int primary key auto_increment,
branch varchar(20), fullName varchar(30), email varchar(30),
phoneNumber bigint unique, message varchar(400),
responded bool default false, respondMessage varchar(200),
created_at timestamp default current_timestamp);

select *from julyWorship;


CREATE TABLE IF NOT EXISTS attendance_notifications (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  attendance_date DATE NOT NULL,
  batch VARCHAR(50) NOT NULL,
  branch VARCHAR(50) NOT NULL,
  target_year VARCHAR(50) NOT NULL,
  student_id VARCHAR(50) NOT NULL,
  recipient_email VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  ses_message_id VARCHAR(255),
  attempts INT NOT NULL DEFAULT 0,
  error_message TEXT,
  sent_at DATETIME,
  added_by varchar(30),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_attendance_email (
    attendance_date,
    batch,
    branch,
    target_year,
    student_id
  )
);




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



create table leads(id int primary key auto_increment,
name varchar(100), email varchar(100), phone bigint, source varchar(100),
interested varchar(50), stage varchar(50), added_by varchar(50),
created_at timestamp default current_timestamp);

create table batches(id int primary key auto_increment,
branch varchar(50), batch varchar(30), added_by varchar(50),
created_at timestamp default current_timestamp);



create table assignStudent(id int primary key auto_increment, student_id varchar(50),
student_name varchar(100), batch varchar(100), branch varchar(100),
added_by varchar(100), created_at timestamp default current_timestamp);



create table parent_credentials(id int auto_increment primary key,
student_id varchar(30), branch varchar(30), parents_id varchar(30),
password varchar(30), added_by varchar(30), created_at timestamp default current_timestamp);

