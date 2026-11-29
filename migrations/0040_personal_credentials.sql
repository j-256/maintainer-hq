CREATE TABLE personal_credentials (
  id TEXT PRIMARY KEY,
  owner_subject TEXT NOT NULL,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  grant_write_id TEXT UNIQUE
) STRICT;

ALTER TABLE credentials ADD COLUMN personal_credential_id TEXT REFERENCES personal_credentials(id);

CREATE UNIQUE INDEX personal_credential_workspace
ON credentials (personal_credential_id, workspace_id)
WHERE personal_credential_id IS NOT NULL;
