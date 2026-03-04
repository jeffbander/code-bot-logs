CREATE TABLE IF NOT EXISTS activity_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  user VARCHAR(255) NOT NULL,
  platform VARCHAR(100) NOT NULL,
  project VARCHAR(255) NOT NULL,
  event_type VARCHAR(100) NOT NULL,
  summary TEXT NOT NULL,
  details JSON,
  api_key_name VARCHAR(100),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  INDEX idx_timestamp (timestamp DESC),
  INDEX idx_project (project),
  INDEX idx_platform (platform),
  INDEX idx_user (user),
  INDEX idx_event_type (event_type)
);
