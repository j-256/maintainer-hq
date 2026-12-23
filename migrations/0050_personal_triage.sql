CREATE TABLE personal_triage (
  workspace_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  state_json TEXT NOT NULL CHECK (json_valid(state_json)),
  PRIMARY KEY (workspace_id, subject),
  FOREIGN KEY (workspace_id, subject) REFERENCES members(workspace_id, subject) ON DELETE CASCADE
) STRICT;
