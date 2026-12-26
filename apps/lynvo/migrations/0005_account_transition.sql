ALTER TABLE users ADD COLUMN do_migrated_at INTEGER;
CREATE INDEX users_awaiting_migration ON users(do_migrated_at) WHERE do_migrated_at IS NULL;
CREATE INDEX remote_commands_by_session ON remote_commands(target_session_id);
CREATE INDEX device_codes_by_exchange_session ON device_codes(exchange_session_id) WHERE exchange_session_id IS NOT NULL;
CREATE INDEX device_codes_by_consumed_session ON device_codes(consumed_session_id) WHERE consumed_session_id IS NOT NULL;
CREATE INDEX sessions_revoked ON sessions(revoked_at) WHERE revoked_at IS NOT NULL;

CREATE TABLE pending_erasures (
  user_id TEXT PRIMARY KEY NOT NULL,
  requested_at INTEGER NOT NULL
);
CREATE INDEX pending_erasures_requested ON pending_erasures(requested_at);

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
