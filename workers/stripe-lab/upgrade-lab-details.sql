-- Apply once to existing Open Lab databases. Existing bookings keep an empty request.
ALTER TABLE ol_references ADD COLUMN materials TEXT NOT NULL DEFAULT '';
ALTER TABLE ol_bookings ADD COLUMN materials TEXT NOT NULL DEFAULT '';
