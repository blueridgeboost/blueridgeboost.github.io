CREATE TABLE IF NOT EXISTS credits (
  subscription TEXT PRIMARY KEY, invoice TEXT UNIQUE NOT NULL, customer INTEGER NOT NULL,
  start INTEGER NOT NULL, expiry INTEGER NOT NULL, minutes INTEGER NOT NULL,
  checked INTEGER NOT NULL
);
-- One row per priced Ecwid class. Use total instructional minutes for the whole SKU.
CREATE TABLE IF NOT EXISTS classes (
  product INTEGER PRIMARY KEY, minutes INTEGER NOT NULL CHECK(minutes>0),
  cents INTEGER NOT NULL CHECK(cents>0)
);
CREATE TABLE IF NOT EXISTS claims (
  cart TEXT PRIMARY KEY, invoice TEXT NOT NULL, products TEXT NOT NULL,
  minutes INTEGER NOT NULL CHECK(minutes>0), created INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'held' CHECK(state IN ('held','spent','released'))
);
CREATE INDEX IF NOT EXISTS claims_invoice ON claims(invoice);
CREATE INDEX IF NOT EXISTS household ON credits(customer);

CREATE TABLE IF NOT EXISTS class_sessions (
 product INTEGER NOT NULL, session TEXT NOT NULL, minutes INTEGER NOT NULL CHECK(minutes>0),
 cents INTEGER NOT NULL CHECK(cents>0), PRIMARY KEY(product,session)
);
