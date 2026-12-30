DROP TRIGGER ol_guard;
DROP TRIGGER ol_capacity;
DROP TRIGGER ol_created;
DROP TRIGGER ol_changed;
DROP TRIGGER ol_adjust;
DROP VIEW ol_free;
DROP VIEW ol_balance;
DROP INDEX ol_dates;
DROP INDEX ol_invoice;
ALTER TABLE ol_jf_watch RENAME TO ol_jf_watch_pre120;
ALTER TABLE ol_bookings RENAME TO ol_bookings_pre120;
-- All time boundaries are Unix seconds. Slots last 30 minutes.
CREATE TABLE IF NOT EXISTS ol_access(
 digest TEXT PRIMARY KEY, customer INTEGER NOT NULL, role TEXT NOT NULL CHECK(role IN ('staff','member')),
 expires INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('code','session'))
);
CREATE TABLE IF NOT EXISTS ol_plans(
 invoice TEXT PRIMARY KEY, plan TEXT NOT NULL, allowance INTEGER NOT NULL CHECK(allowance>=0)
);
CREATE TABLE IF NOT EXISTS ol_slots(
 time INTEGER PRIMARY KEY CHECK(time%1800=0),
 quiet INTEGER NOT NULL CHECK(quiet BETWEEN 0 AND 20),
 middle INTEGER NOT NULL CHECK(middle BETWEEN 0 AND 45),
 teen INTEGER NOT NULL CHECK(teen BETWEEN 0 AND 20),
 basic INTEGER NOT NULL CHECK(basic BETWEEN 0 AND 16),
 gpu INTEGER NOT NULL CHECK(gpu BETWEEN 0 AND 12),
 teen_gpu INTEGER NOT NULL CHECK(teen_gpu BETWEEN 0 AND 4),
 staffed INTEGER NOT NULL CHECK(staffed BETWEEN 0 AND 85),
 admin INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ol_bookings(
 id TEXT PRIMARY KEY, invoice TEXT NOT NULL REFERENCES ol_plans(invoice), customer INTEGER NOT NULL,
 student TEXT NOT NULL, age INTEGER NOT NULL CHECK(age BETWEEN 6 AND 18),
 activity TEXT NOT NULL, room TEXT NOT NULL CHECK(room IN ('quiet','middle','teen')),
 adult INTEGER NOT NULL CHECK(adult IN (0,1)), staffed INTEGER NOT NULL CHECK(staffed IN (0,1)),
 start INTEGER NOT NULL CHECK(start%1800=0), minutes INTEGER NOT NULL CHECK(minutes IN(60,90,120)),
 state TEXT NOT NULL DEFAULT 'booked' CHECK(state IN ('booked','checked_in','no_show','cancelled','late_cancel','staff_cancel')),
 created INTEGER NOT NULL, changed INTEGER NOT NULL, actor INTEGER NOT NULL,
 CHECK(staffed=1 OR age>=13 OR adult=1)
);
INSERT INTO ol_bookings SELECT * FROM ol_bookings_pre120;
CREATE INDEX IF NOT EXISTS ol_dates ON ol_bookings(start,state);
CREATE INDEX IF NOT EXISTS ol_invoice ON ol_bookings(invoice);
CREATE TABLE IF NOT EXISTS ol_history(
 id TEXT, state TEXT, actor INTEGER, changed INTEGER, PRIMARY KEY(id,state)
);
CREATE TABLE IF NOT EXISTS ol_adjustments(
 id TEXT PRIMARY KEY, invoice TEXT NOT NULL REFERENCES ol_plans(invoice),
 minutes INTEGER NOT NULL CHECK(minutes BETWEEN -960 AND 960 AND minutes%30=0 AND minutes<>0),
 reason TEXT NOT NULL, actor INTEGER NOT NULL, created INTEGER NOT NULL
);
CREATE VIEW IF NOT EXISTS ol_balance AS
SELECT c.invoice,c.customer,c.start,c.expiry,c.checked,p.plan,p.allowance,
 c.minutes AS instruction, c.minutes-COALESCE((SELECT SUM(minutes) FROM claims WHERE invoice=c.invoice AND state!='released'),0) AS class_left,
 COALESCE((SELECT SUM(minutes) FROM ol_adjustments WHERE invoice=c.invoice),0) AS adjustments,
 COALESCE((SELECT SUM(minutes) FROM ol_bookings WHERE invoice=c.invoice AND state NOT IN ('cancelled','staff_cancel')),0) AS used
 FROM credits c JOIN ol_plans p ON p.invoice=c.invoice;
CREATE VIEW IF NOT EXISTS ol_free AS
 SELECT s.time,
 s.quiet-SUM(CASE WHEN b.room='quiet' THEN 1+b.adult ELSE 0 END) AS quiet,
 s.middle-SUM(CASE WHEN b.room='middle' THEN 1+b.adult ELSE 0 END) AS middle,
 s.teen-SUM(CASE WHEN b.room='teen' THEN 1+b.adult ELSE 0 END) AS teen,
 s.basic-SUM(CASE WHEN b.activity='basic' THEN 1 ELSE 0 END) AS basic,
 s.gpu-SUM(CASE WHEN b.activity='gpu' THEN 1 ELSE 0 END) AS gpu,
 s.teen_gpu-SUM(CASE WHEN b.activity='teen_gpu' THEN 1 ELSE 0 END) AS teen_gpu,
 s.staffed-COALESCE(SUM(b.staffed),0) AS staffed
 FROM ol_slots s LEFT JOIN ol_bookings b ON b.start BETWEEN s.time-5400 AND s.time
 AND b.start+b.minutes*60>s.time AND b.state IN ('booked','checked_in')
 GROUP BY s.time;
CREATE TRIGGER IF NOT EXISTS ol_guard BEFORE INSERT ON ol_bookings BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ol_balance WHERE invoice=NEW.invoice AND customer=NEW.customer
 AND start<=NEW.created AND checked>=NEW.created-1200 AND expiry>=NEW.start+NEW.minutes*60
 AND NEW.start>NEW.created AND NEW.start<=NEW.created+2592000
 AND NEW.staffed=(plan!='open_workshop') AND allowance+adjustments-used>=NEW.minutes)
 THEN RAISE(ABORT,'Membership or hours unavailable') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM ol_bookings WHERE customer=NEW.customer AND
 (student=NEW.student COLLATE NOCASE OR invoice=NEW.invoice) AND state IN ('booked','checked_in')
 AND start<NEW.start+NEW.minutes*60 AND start+minutes*60>NEW.start)
 THEN RAISE(ABORT,'Overlapping reservation') END;
 SELECT CASE WHEN (SELECT COUNT(*) FROM ol_free WHERE time>=NEW.start AND time<NEW.start+NEW.minutes*60
 AND CASE NEW.room WHEN 'quiet' THEN quiet WHEN 'middle' THEN middle ELSE teen END>=1+NEW.adult
 AND (NEW.activity!='basic' OR basic>=1) AND (NEW.activity!='gpu' OR gpu>=1)
 AND (NEW.activity!='teen_gpu' OR teen_gpu>=1) AND staffed>=NEW.staffed)<>NEW.minutes/30 THEN RAISE(ABORT,'Session full or closed') END;
END;
CREATE TRIGGER IF NOT EXISTS ol_capacity AFTER UPDATE ON ol_slots BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM ol_free WHERE time=NEW.time AND min(quiet,middle,teen,basic,gpu,teen_gpu,staffed)<0)
 THEN RAISE(ABORT,'Capacity below current bookings') END;
END;
CREATE TRIGGER IF NOT EXISTS ol_created AFTER INSERT ON ol_bookings BEGIN
 INSERT INTO ol_history VALUES(NEW.id,NEW.state,NEW.actor,NEW.changed);
END;
CREATE TRIGGER IF NOT EXISTS ol_changed AFTER UPDATE OF state ON ol_bookings BEGIN
 INSERT INTO ol_history VALUES(NEW.id,NEW.state,NEW.actor,NEW.changed);
END;
CREATE TRIGGER IF NOT EXISTS ol_adjust BEFORE INSERT ON ol_adjustments BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ol_balance WHERE invoice=NEW.invoice AND allowance+adjustments-used+NEW.minutes>=0)
 THEN RAISE(ABORT,'Adjustment exceeds balance') END;
END;

CREATE TABLE IF NOT EXISTS ol_test_requests (digest TEXT PRIMARY KEY, customer INTEGER NOT NULL, invoice TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ol_jf_watch (booking TEXT PRIMARY KEY REFERENCES ol_bookings(id), submission TEXT UNIQUE NOT NULL, handle TEXT UNIQUE NOT NULL, last_check INTEGER DEFAULT 0, result TEXT DEFAULT 'waiting');

INSERT INTO ol_jf_watch SELECT * FROM ol_jf_watch_pre120;
