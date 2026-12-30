-- Apply once after january-2027.sql. Existing shift limits stay at one until edited.
ALTER TABLE ol_slots ADD COLUMN robotics INTEGER NOT NULL DEFAULT 1 CHECK(robotics BETWEEN 0 AND 45);
ALTER TABLE ol_slots ADD COLUMN math INTEGER NOT NULL DEFAULT 1 CHECK(math BETWEEN 0 AND 20);
CREATE TABLE ol_sets(model TEXT PRIMARY KEY, quantity INTEGER NOT NULL CHECK(typeof(quantity)='integer' AND quantity BETWEEN 0 AND 65));
INSERT INTO ol_sets VALUES
 ('VEX 123',1),('Sphero',1),('LEGO Education SPIKE Essential',1),('LEGO WeDo',1),('VEX GO',1),
 ('micro:bit',1),('LEGO Education SPIKE Prime',1),('VEX IQ',1),('Arduino Uno',1),
 ('Shield Bot',1),('Jetson Bot',1),('Jetson Orin Nano',1),('other',1);
ALTER TABLE ol_bookings ADD COLUMN model TEXT REFERENCES ol_sets(model);
UPDATE ol_bookings SET model=COALESCE((SELECT model FROM ol_sets WHERE materials=model OR instr(materials,model||' - ')=1),'other')
 WHERE activity IN ('robotics','teen_robotics');
CREATE INDEX ol_booked_model ON ol_bookings(model,start,state);
DROP TRIGGER ol_launch_guard;
DROP VIEW ol_launch_free;
DROP TABLE ol_launch_caps;
CREATE VIEW ol_launch_free AS SELECT f.*,
 s.robotics-(SELECT COUNT(*) FROM ol_bookings b WHERE b.activity='robotics' AND b.state IN ('booked','checked_in') AND b.start BETWEEN f.time-5400 AND f.time AND b.start+60*b.minutes>f.time) AS robotics,
 s.math-(SELECT COUNT(*) FROM ol_bookings b WHERE b.activity='math' AND b.state IN ('booked','checked_in') AND b.start BETWEEN f.time-5400 AND f.time AND b.start+60*b.minutes>f.time) AS math
 FROM ol_free f JOIN ol_slots s ON s.time=f.time;
CREATE VIEW ol_set_usage AS SELECT s.time,b.model,COUNT(*) AS used
 FROM ol_slots s JOIN ol_bookings b ON b.start BETWEEN s.time-5400 AND s.time AND b.start+b.minutes*60>s.time
 WHERE b.model IS NOT NULL AND b.state IN ('booked','checked_in') GROUP BY s.time,b.model;
CREATE TRIGGER ol_launch_guard BEFORE INSERT ON ol_bookings BEGIN
 SELECT CASE WHEN NEW.activity IN ('robotics','math') AND EXISTS(
 SELECT 1 FROM ol_launch_free WHERE time>=NEW.start AND time<NEW.start+NEW.minutes*60
 AND (CASE NEW.activity WHEN 'math' THEN math ELSE robotics END)<1)
 THEN RAISE(ABORT,'Session full or closed') END;
 SELECT CASE WHEN NEW.activity IN ('robotics','teen_robotics') AND NOT EXISTS(
 SELECT 1 FROM ol_sets WHERE model=NEW.model AND quantity>COALESCE((SELECT MAX(used) FROM ol_set_usage
 WHERE model=NEW.model AND time>=NEW.start AND time<NEW.start+NEW.minutes*60),0))
 THEN RAISE(ABORT,'Session full or closed') END;
END;
CREATE TRIGGER ol_set_guard BEFORE UPDATE ON ol_sets BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM ol_set_usage WHERE model=NEW.model AND time+1800>unixepoch() AND used>NEW.quantity)
 THEN RAISE(ABORT,'Capacity below current bookings') END;
END;
CREATE TRIGGER ol_shift_guard AFTER UPDATE OF robotics,math ON ol_slots BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM ol_launch_free WHERE time=NEW.time AND min(robotics,math)<0)
 THEN RAISE(ABORT,'Capacity below current bookings') END;
END;
