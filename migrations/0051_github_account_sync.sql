CREATE TABLE github_account_sync (
  workspace_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  owner TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('manual','review','automatic')),
  subject TEXT NOT NULL,
  member_revision INTEGER NOT NULL,
  token_id TEXT,
  source_revision INTEGER NOT NULL,
  credential_hash TEXT NOT NULL,
  baseline_json TEXT NOT NULL CHECK(json_valid(baseline_json)),
  records_json TEXT NOT NULL CHECK(json_valid(records_json)),
  checked_at TEXT NOT NULL,
  next_scan_at TEXT,
  issue TEXT,
  PRIMARY KEY(workspace_id, source_id),
  FOREIGN KEY(workspace_id, source_id) REFERENCES connections(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY(workspace_id, subject) REFERENCES members(workspace_id, subject) ON DELETE CASCADE
) STRICT;
CREATE INDEX github_account_due ON github_account_sync(next_scan_at) WHERE next_scan_at IS NOT NULL;
