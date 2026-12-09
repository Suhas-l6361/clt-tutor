CREATE TABLE user_complete_profile (
    -- User Details
    userId BIGINT NOT NULL,
    firebase_uid VARCHAR(255),
    fullName VARCHAR(255),
    email VARCHAR(255),
    gender VARCHAR(50),
    dateOfBirth DATE,
    callingNumber VARCHAR(50),
    whatsappNumber VARCHAR(50),
    email_verify BOOLEAN DEFAULT FALSE,
    verified_at DATETIME,

    -- Permanent Address
    permanent_country_name VARCHAR(100),
    permanent_state_name VARCHAR(100),
    permanent_city_name VARCHAR(100),
    house_no_and_street VARCHAR(500),
    pincode VARCHAR(20),

    -- Present Address
    present_country_name VARCHAR(100),
    present_state_name VARCHAR(100),
    present_city_name VARCHAR(100),

    -- Languages
    languages TEXT,

    -- Additional Information 1
    computer_skills TEXT,
    accounting_knowledge TEXT,
    projects TEXT,
    accomplishments TEXT,
    certifications TEXT,
    research_publications TEXT,
    patents TEXT,
    marital_status VARCHAR(50),
    spouse_need_job BOOLEAN DEFAULT FALSE,
    spouse_name VARCHAR(255),
    spouse_qualification TEXT,
    spouse_work_experience TEXT,
    spouse_expertise TEXT,
    accommodation_required BOOLEAN DEFAULT FALSE,

    -- Additional Information 2
    religion VARCHAR(100),
    differently_abled VARCHAR(100),
    health_issues TEXT,
    aadhaar_number VARCHAR(50),
    citizenship VARCHAR(100),
    preferable_timings VARCHAR(255),
    passport_available BOOLEAN DEFAULT FALSE,
    passport_expiry_date DATE,
    work_permit_details TEXT,
    criminal_charges TEXT,
    additional_info TEXT,

    -- Social Profiles
    facebook VARCHAR(500),
    linkedin VARCHAR(500),

    -- Profile Picture / Resume
    profile_image_id VARCHAR(255),
    profile_video_id VARCHAR(255),
    resume_id VARCHAR(255),

    -- Job Preferences
    full_time_offline BOOLEAN DEFAULT FALSE,
    full_time_online BOOLEAN DEFAULT FALSE,

    part_time_weekdays_offline BOOLEAN DEFAULT FALSE,
    part_time_weekdays_online BOOLEAN DEFAULT FALSE,

    part_time_weekends_offline BOOLEAN DEFAULT FALSE,
    part_time_weekends_online BOOLEAN DEFAULT FALSE,

    part_time_vacations_offline BOOLEAN DEFAULT FALSE,
    part_time_vacations_online BOOLEAN DEFAULT FALSE,

    school_college_university_offline BOOLEAN DEFAULT FALSE,
    school_college_university_online BOOLEAN DEFAULT FALSE,

    coaching_institute_offline BOOLEAN DEFAULT FALSE,
    coaching_institute_online BOOLEAN DEFAULT FALSE,

    Ed_TechCompanies_offline BOOLEAN DEFAULT FALSE,
    Ed_TechCompanies_online BOOLEAN DEFAULT FALSE,

    Home_Tutor_offline BOOLEAN DEFAULT FALSE,
    Home_Tutor_online BOOLEAN DEFAULT FALSE,

    Private_Tutor_offline BOOLEAN DEFAULT FALSE,
    Private_Tutor_online BOOLEAN DEFAULT FALSE,

    Group_Tutor_offline BOOLEAN DEFAULT FALSE,
    Group_Tutor_online BOOLEAN DEFAULT FALSE,

    Private_Tutions_online_online BOOLEAN DEFAULT FALSE,

    full_time_2_offline BOOLEAN DEFAULT FALSE,
    full_time_2_online BOOLEAN DEFAULT FALSE,

    part_time_weekdays_2_offline BOOLEAN DEFAULT FALSE,
    part_time_weekdays_2_online BOOLEAN DEFAULT FALSE,

    part_time_weekends_2_offline BOOLEAN DEFAULT FALSE,
    part_time_weekends_2_online BOOLEAN DEFAULT FALSE,

    part_time_vacations_2_offline BOOLEAN DEFAULT FALSE,
    part_time_vacations_2_online BOOLEAN DEFAULT FALSE,

    tuitions_2_offline BOOLEAN DEFAULT FALSE,
    tuitions_2_online BOOLEAN DEFAULT FALSE,

    Job_Type VARCHAR(100),
    expected_salary DECIMAL(12,2),

    teaching_designations TEXT,
    teaching_curriculum TEXT,
    teaching_subjects TEXT,
    teaching_grades TEXT,
    teaching_coreExpertise TEXT,

    administrative_designations TEXT,
    administrative_curriculum TEXT,

    teaching_administrative_designations TEXT,
    teaching_administrative_curriculum TEXT,
    teaching_administrative_subjects TEXT,
    teaching_administrative_grades TEXT,
    teaching_administrative_coreExpertise TEXT,

    preferred_country VARCHAR(100),
    preferred_state VARCHAR(100),
    preferred_city VARCHAR(100),

    notice_period VARCHAR(100),
    job_preferences_created_at DATETIME,

    -- Education Details
    education_details_json LONGTEXT,

    -- Work Experience
    total_experience_years INT DEFAULT 0,
    total_experience_months INT DEFAULT 0,

    teaching_experience_years INT DEFAULT 0,
    teaching_experience_months INT DEFAULT 0,

    teaching_exp_fulltime_years INT DEFAULT 0,
    teaching_exp_fulltime_months INT DEFAULT 0,

    teaching_exp_partime_years INT DEFAULT 0,
    teaching_exp_partime_months INT DEFAULT 0,

    administration_fulltime_years INT DEFAULT 0,
    administration_fulltime_months INT DEFAULT 0,

    administration_partime_years INT DEFAULT 0,
    administration_partime_months INT DEFAULT 0,

    administration_parttime_years INT DEFAULT 0,
    administration_parttime_months INT DEFAULT 0,

    anyrole_fulltime_years INT DEFAULT 0,
    anyrole_fulltime_months INT DEFAULT 0,

    anyrole_partime_years INT DEFAULT 0,
    anyrole_parttime_months INT DEFAULT 0,

    Ed_Tech_Company TEXT,
    on_line TEXT,
    coaching_tuitions_center TEXT,
    group_tuitions TEXT,
    private_tuitions TEXT,
    home_tuitions TEXT,

    PRIMARY KEY (userId),
    INDEX idx_firebase_uid (firebase_uid),
    INDEX idx_email (email)
);
