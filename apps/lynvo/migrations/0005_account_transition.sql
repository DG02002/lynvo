ALTER TABLE users ADD COLUMN do_migrated_at INTEGER;
CREATE INDEX users_awaiting_migration ON users(id) WHERE do_migrated_at IS NULL;
CREATE INDEX sessions_revoked ON sessions(revoked_at) WHERE revoked_at IS NOT NULL;

CREATE TABLE pending_erasures (
  user_id TEXT PRIMARY KEY NOT NULL,
  requested_at INTEGER NOT NULL
);

CREATE TABLE custom_server_refresh_index (
  server_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  next_refresh_at INTEGER NOT NULL
);
CREATE INDEX refresh_due ON custom_server_refresh_index(next_refresh_at);
CREATE INDEX refresh_by_user ON custom_server_refresh_index(user_id);

INSERT INTO custom_server_refresh_index(server_id, user_id, next_refresh_at)
SELECT id, user_id, COALESCE(last_manifest_refresh_at + 21600000, 0)
FROM user_plugin_servers WHERE credential_status = 'ready';
