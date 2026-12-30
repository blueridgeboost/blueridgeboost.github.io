-- Staging only. Provision one verified household privately in D1.
CREATE TABLE IF NOT EXISTS staging_owner (
 id INTEGER PRIMARY KEY CHECK(id=1), email TEXT NOT NULL, customer INTEGER NOT NULL,
 sub TEXT, status TEXT, updated INTEGER, until_ts INTEGER DEFAULT 0, result TEXT
);
INSERT OR IGNORE INTO class_sessions VALUES(836469781,'January 24, 31',120,7999);
