INSERT OR IGNORE INTO teams (id, name, updated_at) VALUES ('team_smoketest00000000000', 'Smoke test', unixepoch() * 1000);
INSERT OR IGNORE INTO api_keys (id, team_id, name, key_hash, prefix, updated_at) VALUES ('key_smoketest000000000000', 'team_smoketest00000000000', 'smoke', 'o7EgYgigSunKe0CDztX3S2v_8Pum9tD-Rw8KxHa8pp0', 'wk_live_smoke0', unixepoch() * 1000);
INSERT OR IGNORE INTO teams (id, name, updated_at) VALUES ('team_smokeother0000000000', 'Smoke other', unixepoch() * 1000);
INSERT OR IGNORE INTO teams (id, name, updated_at) VALUES ('team_smokestranger0000000', 'Smoke stranger', unixepoch() * 1000);
INSERT OR IGNORE INTO users (id, email, name, updated_at) VALUES ('user_smoketest00000000000', 'smoke@example.test', 'Smoke', unixepoch() * 1000);
INSERT OR IGNORE INTO memberships (team_id, user_id, role, updated_at) VALUES ('team_smoketest00000000000', 'user_smoketest00000000000', 'owner', unixepoch() * 1000);
INSERT OR IGNORE INTO memberships (team_id, user_id, role, updated_at) VALUES ('team_smokeother0000000000', 'user_smoketest00000000000', 'member', unixepoch() * 1000);
INSERT OR REPLACE INTO sessions (token_hash, user_id, expires_at, updated_at) VALUES ('AuhbCgJaypaD0XPo6P_AF9AZj0kkMrlnB2qh9FjIyFI', 'user_smoketest00000000000', (unixepoch() + 86400 * 365) * 1000, unixepoch() * 1000);
