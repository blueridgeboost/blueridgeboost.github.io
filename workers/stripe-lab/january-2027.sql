-- Launch schedule in Charlottesville, UTC-05:00 throughout January 2027.
-- The initial grant is 1 of each requested material, with two shared coach places.
CREATE TABLE IF NOT EXISTS ol_launch_caps(time INTEGER PRIMARY KEY REFERENCES ol_slots(time));
CREATE VIEW IF NOT EXISTS ol_launch_free AS
 SELECT f.*, CASE WHEN l.time IS NOT NULL THEN 1-(SELECT COUNT(*) FROM ol_bookings b WHERE b.activity='robotics' AND b.state IN ('booked','checked_in') AND b.start BETWEEN f.time-5400 AND f.time AND b.start+60*b.minutes>f.time) END AS robotics,
 CASE WHEN l.time IS NOT NULL THEN 1-(SELECT COUNT(*) FROM ol_bookings b WHERE b.activity='math' AND b.state IN ('booked','checked_in') AND b.start BETWEEN f.time-5400 AND f.time AND b.start+60*b.minutes>f.time) END AS math
 FROM ol_free f LEFT JOIN ol_launch_caps l ON l.time=f.time;
CREATE TRIGGER IF NOT EXISTS ol_launch_guard BEFORE INSERT ON ol_bookings
WHEN NEW.activity IN ('robotics','math') BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM ol_launch_free WHERE time>=NEW.start AND time<NEW.start+NEW.minutes*60
 AND (CASE NEW.activity WHEN 'math' THEN math ELSE robotics END)<1)
 THEN RAISE(ABORT,'Session full or closed') END;
END;
WITH RECURSIVE half_hours(t) AS (
 SELECT unixepoch('2027-01-04 00:00:00-05:00')
 UNION ALL SELECT t+1800 FROM half_hours WHERE t+1800<unixepoch('2027-02-01 00:00:00-05:00')
), blocks AS (SELECT t,strftime('%w',t,'unixepoch','-5 hours') AS weekday,strftime('%H',t,'unixepoch','-5 hours') AS hour FROM half_hours)
INSERT INTO ol_slots(time,quiet,middle,teen,basic,gpu,teen_gpu,staffed,admin,teen_robotics,printer)
SELECT t,2,8,1,1,1,0,2,-1,1,1 FROM blocks
WHERE (weekday IN ('2','3') AND hour>='08' OR weekday='0' AND hour>='10') AND hour<'14'
ON CONFLICT(time) DO NOTHING;
INSERT OR IGNORE INTO ol_launch_caps(time) SELECT time FROM ol_slots
 WHERE time>=unixepoch('2027-01-04 00:00:00-05:00') AND time<unixepoch('2027-02-01 00:00:00-05:00');
