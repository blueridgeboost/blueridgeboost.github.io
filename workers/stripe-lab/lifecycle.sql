CREATE TABLE IF NOT EXISTS lab_activity(
 ref TEXT PRIMARY KEY REFERENCES lab_reservations(ref),
 touched INTEGER NOT NULL, missing_since INTEGER, review TEXT,
 reason TEXT, released_at INTEGER
);
INSERT OR IGNORE INTO lab_activity(ref,touched) SELECT ref,created FROM lab_reservations;
CREATE TRIGGER IF NOT EXISTS track_lab AFTER INSERT ON lab_reservations BEGIN
 INSERT INTO lab_activity(ref,touched) VALUES(NEW.ref,NEW.created);
END;
CREATE TABLE IF NOT EXISTS lab_events(
 ref TEXT NOT NULL, event TEXT NOT NULL, at_time INTEGER NOT NULL,
 PRIMARY KEY(ref,event)
);
CREATE TRIGGER IF NOT EXISTS release_lab AFTER UPDATE OF reason ON lab_activity
 WHEN OLD.reason IS NULL AND NEW.reason IS NOT NULL BEGIN
 UPDATE claims SET state='released' WHERE cart=NEW.ref AND state IN ('held','spent');
 SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'invalid release') END;
 -- Keep the exact original selection in claims.products for late order checks.
 UPDATE lab_reservations SET selection='archived:'||NEW.ref WHERE ref=NEW.ref;
 INSERT INTO lab_events VALUES(NEW.ref,NEW.reason,NEW.released_at);
END;
CREATE TRIGGER IF NOT EXISTS late_lab BEFORE INSERT ON lab_receipts
 WHEN EXISTS(SELECT 1 FROM lab_activity WHERE ref=NEW.ref AND reason='abandoned') BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM lab_receipts WHERE order_id=NEW.order_id OR ref=NEW.ref)
 THEN RAISE(IGNORE) END;
 UPDATE claims SET state='held' WHERE cart=NEW.ref AND state='released';
 UPDATE lab_activity SET reason=NULL,review='late payment: check balance',released_at=NULL WHERE ref=NEW.ref;
 INSERT INTO lab_events VALUES(NEW.ref,'late payment',NEW.recorded);
END;
