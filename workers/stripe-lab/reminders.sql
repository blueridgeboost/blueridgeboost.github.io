-- No email address, student name, or survey response is stored here.
CREATE TABLE IF NOT EXISTS ol_visit_reminders (
 booking TEXT PRIMARY KEY REFERENCES ol_bookings(id),
 status TEXT NOT NULL CHECK(status IN ('claimed','accepted','review')),
 attempted INTEGER NOT NULL,
 updated INTEGER NOT NULL
);
