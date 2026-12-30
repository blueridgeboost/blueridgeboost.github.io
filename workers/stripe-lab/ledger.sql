CREATE TABLE IF NOT EXISTS lab_reservations(
 ref TEXT PRIMARY KEY, customer INTEGER NOT NULL, invoice TEXT NOT NULL,
 selection TEXT NOT NULL, minutes INTEGER NOT NULL, cents INTEGER NOT NULL,
 created INTEGER NOT NULL, UNIQUE(invoice,selection)
);
CREATE TABLE IF NOT EXISTS lab_receipts(
 order_id TEXT PRIMARY KEY, ref TEXT NOT NULL UNIQUE REFERENCES lab_reservations(ref),
 paid_at INTEGER NOT NULL, recorded INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS settle_lab AFTER INSERT ON lab_receipts BEGIN
 UPDATE claims SET state='spent' WHERE cart=NEW.ref AND state='held';
 SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'missing active hold') END;
END;
CREATE INDEX IF NOT EXISTS lab_claim_invoice ON claims(invoice,state);
CREATE TRIGGER IF NOT EXISTS hold_lab AFTER INSERT ON lab_reservations BEGIN
 INSERT INTO claims(cart,invoice,products,minutes,created)
 VALUES(NEW.ref,NEW.invoice,NEW.selection,NEW.minutes,NEW.created);
END;
CREATE TABLE IF NOT EXISTS staging_checks(name TEXT PRIMARY KEY, result TEXT, checked INTEGER);
