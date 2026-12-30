ALTER TABLE ol_slots ADD COLUMN teen_robotics INTEGER NOT NULL DEFAULT 0 CHECK(teen_robotics BETWEEN 0 AND 20);
ALTER TABLE ol_slots ADD COLUMN printer INTEGER NOT NULL DEFAULT 0 CHECK(printer BETWEEN 0 AND 45);
DROP TRIGGER ol_guard;
DROP TRIGGER ol_capacity;
DROP VIEW ol_free;
CREATE VIEW IF NOT EXISTS ol_free AS
 SELECT s.time,
 s.quiet-SUM(CASE WHEN b.room='quiet' THEN 1+b.adult ELSE 0 END) AS quiet,
 s.middle-SUM(CASE WHEN b.room='middle' THEN 1+b.adult ELSE 0 END) AS middle,
 s.teen-SUM(CASE WHEN b.room='teen' THEN 1+b.adult ELSE 0 END) AS teen,
 s.basic-SUM(CASE WHEN b.activity='basic' THEN 1 ELSE 0 END) AS basic,
 s.gpu-SUM(CASE WHEN b.activity='gpu' THEN 1 ELSE 0 END) AS gpu,
 s.teen_gpu-SUM(CASE WHEN b.activity='teen_gpu' THEN 1 ELSE 0 END) AS teen_gpu,
 s.teen_robotics-SUM(CASE WHEN b.activity='teen_robotics' THEN 1 ELSE 0 END) AS teen_robotics,
 s.printer-SUM(CASE WHEN b.activity='printer' THEN 1 ELSE 0 END) AS printer,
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
 SELECT CASE WHEN (NEW.activity='robotics' AND NEW.age>12) OR (NEW.activity='teen_robotics' AND NEW.age<13) THEN RAISE(ABORT,'Check robotics kit age') END;
 SELECT CASE WHEN (SELECT COUNT(*) FROM ol_free WHERE time>=NEW.start AND time<NEW.start+NEW.minutes*60
 AND CASE NEW.room WHEN 'quiet' THEN quiet WHEN 'middle' THEN middle ELSE teen END>=1+NEW.adult
 AND (NEW.activity!='basic' OR basic>=1) AND (NEW.activity!='gpu' OR gpu>=1)
 AND (NEW.activity!='teen_robotics' OR teen_robotics>=1) AND (NEW.activity!='printer' OR printer>=1)
 AND (NEW.activity!='teen_gpu' OR teen_gpu>=1) AND staffed>=NEW.staffed)<>NEW.minutes/30 THEN RAISE(ABORT,'Session full or closed') END;
END;
CREATE TRIGGER IF NOT EXISTS ol_capacity AFTER UPDATE ON ol_slots BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM ol_free WHERE time=NEW.time AND min(quiet,middle,teen,basic,gpu,teen_gpu,staffed,teen_robotics,printer)<0)
 THEN RAISE(ABORT,'Capacity below current bookings') END;
END;
