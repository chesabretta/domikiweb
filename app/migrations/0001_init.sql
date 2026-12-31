-- Деньги везде в центах (целые числа), даты в виде ГГГГ-ММ-ДД, время в миллисекундах UTC.

CREATE TABLE houses (
  id        INTEGER PRIMARY KEY,
  position  INTEGER NOT NULL DEFAULT 0,
  active    INTEGER NOT NULL DEFAULT 1,
  beds      INTEGER NOT NULL CHECK (beds > 0),
  area_m2   INTEGER,
  tags      TEXT NOT NULL DEFAULT '[]'
);

-- Все тексты сайта: ключ + язык. Например house.1.name / de
CREATE TABLE texts (
  key   TEXT NOT NULL,
  lang  TEXT NOT NULL CHECK (lang IN ('de','ru','uk','fr')),
  value TEXT NOT NULL,
  PRIMARY KEY (key, lang)
);

-- Строка сезона: с, по (последняя ночь включительно), цена за ночь, минимум ночей.
-- Строки могут перекрываться: побеждает более короткая (так задают отдельные выходные).
CREATE TABLE seasons (
  id          INTEGER PRIMARY KEY,
  house_id    INTEGER NOT NULL REFERENCES houses(id),
  date_from   TEXT NOT NULL,
  date_to     TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  min_nights  INTEGER NOT NULL DEFAULT 1 CHECK (min_nights > 0),
  CHECK (date_to >= date_from)
);
CREATE INDEX seasons_house ON seasons(house_id, date_from);

CREATE TABLE settings (
  section TEXT PRIMARY KEY,
  value   TEXT NOT NULL
);

-- Статусы:
--   hold      гость на шаге оплаты картой, даты придержаны на полчаса
--   request   заявка без оплаты: даты заняты, пока хозяйка не решит
--   confirmed бронь
--   declined / cancelled / expired  даты свободны
CREATE TABLE bookings (
  id            INTEGER PRIMARY KEY,
  token         TEXT NOT NULL UNIQUE,
  house_id      INTEGER NOT NULL REFERENCES houses(id),
  date_from     TEXT NOT NULL,
  date_to       TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('hold','request','confirmed','declined','cancelled','expired')),
  source        TEXT NOT NULL CHECK (source IN ('site','owner')),
  name          TEXT NOT NULL,
  phone         TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL DEFAULT '',
  address       TEXT NOT NULL DEFAULT '',
  lang          TEXT NOT NULL DEFAULT 'de',
  adults        INTEGER NOT NULL DEFAULT 1,
  children      INTEGER NOT NULL DEFAULT 0,
  comment       TEXT NOT NULL DEFAULT '',
  owner_note    TEXT NOT NULL DEFAULT '',
  lines         TEXT NOT NULL DEFAULT '[]',
  on_arrival    TEXT NOT NULL DEFAULT '[]',
  total_cents   INTEGER NOT NULL CHECK (total_cents >= 0),
  first_cents   INTEGER NOT NULL CHECK (first_cents >= 0),
  second_cents  INTEGER NOT NULL CHECK (second_cents >= 0),
  second_due    TEXT,
  first_paid_at   INTEGER,
  first_method    TEXT,
  second_paid_at  INTEGER,
  second_method   TEXT,
  hold_until    INTEGER,
  created_at    INTEGER NOT NULL,
  confirmed_at  INTEGER,
  confirmed_on  TEXT,
  closed_at     INTEGER,
  -- связь со Stripe
  live_mode          INTEGER,
  stripe_customer    TEXT,
  stripe_intent      TEXT,
  stripe_invoice     TEXT,
  invoice_number     TEXT,
  invoice_url        TEXT,
  invoice_pdf        TEXT,
  invoice_status     TEXT,
  first_attached     INTEGER NOT NULL DEFAULT 0,
  second_attached    INTEGER NOT NULL DEFAULT 0,
  needs_sync         INTEGER NOT NULL DEFAULT 0,
  sync_after         INTEGER NOT NULL DEFAULT 0,
  sync_attempts      INTEGER NOT NULL DEFAULT 0,
  sync_error         TEXT,
  CHECK (date_to > date_from),
  CHECK (first_cents + second_cents = total_cents)
);
CREATE INDEX bookings_dates ON bookings(status, date_from);
CREATE INDEX bookings_intent ON bookings(stripe_intent);
CREATE INDEX bookings_invoice ON bookings(stripe_invoice);
CREATE INDEX bookings_customer ON bookings(stripe_customer);

-- Главная защита от двойной брони. Одна строка = одна занятая ночь одного домика.
-- Первичный ключ не даст вставить вторую, даже если двое нажали одновременно.
-- booking_id пустой, когда дату закрыла хозяйка.
CREATE TABLE nights (
  house_id   INTEGER NOT NULL REFERENCES houses(id),
  night      TEXT NOT NULL,
  booking_id INTEGER REFERENCES bookings(id),
  PRIMARY KEY (house_id, night)
) WITHOUT ROWID;
CREATE INDEX nights_booking ON nights(booking_id);

CREATE TABLE refunds (
  charge_id  TEXT PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  cents      INTEGER NOT NULL
);

CREATE TABLE waitlist (
  id         INTEGER PRIMARY KEY,
  house_id   INTEGER NOT NULL REFERENCES houses(id),
  date_from  TEXT NOT NULL,
  date_to    TEXT NOT NULL,
  name       TEXT NOT NULL DEFAULT '',
  contact    TEXT NOT NULL,
  lang       TEXT NOT NULL DEFAULT 'de',
  status     TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','offered','done')),
  created_at INTEGER NOT NULL
);

-- Очередь писем. dedupe_key не даёт отправить одно и то же письмо дважды.
CREATE TABLE emails (
  id          INTEGER PRIMARY KEY,
  dedupe_key  TEXT NOT NULL UNIQUE,
  booking_id  INTEGER,
  kind        TEXT NOT NULL,
  recipient   TEXT NOT NULL,
  subject     TEXT NOT NULL,
  body        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','not_sent')),
  attempts    INTEGER NOT NULL DEFAULT 0,
  locked_at   INTEGER,
  error       TEXT,
  created_at  INTEGER NOT NULL,
  sent_at     INTEGER
);
CREATE INDEX emails_status ON emails(status, id);
CREATE INDEX emails_booking ON emails(booking_id);

CREATE TABLE photos (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('house','place','review')),
  house_id   INTEGER REFERENCES houses(id),
  position   INTEGER NOT NULL DEFAULT 0,
  mime       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE reviews (
  id         INTEGER PRIMARY KEY,
  author     TEXT NOT NULL,
  body       TEXT NOT NULL,
  lang       TEXT NOT NULL DEFAULT 'de',
  position   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE users (
  login    TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL
);
CREATE TABLE sessions (
  id_hash    TEXT PRIMARY KEY,
  login      TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE rate (
  key        TEXT PRIMARY KEY,
  n          INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Счётчики без кук и без данных о посетителе
CREATE TABLE stats (
  day    TEXT NOT NULL,
  event  TEXT NOT NULL,
  lang   TEXT NOT NULL,
  source TEXT NOT NULL,
  n      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event, lang, source)
) WITHOUT ROWID;
