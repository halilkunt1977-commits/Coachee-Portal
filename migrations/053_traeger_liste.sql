-- Bildungsträger als eigene Liste, damit der Coach neue Träger anlegen und bestehende bearbeiten kann.
-- Der Schlüssel (key) bleibt fest; Name, Kontakt und Art der Anwesenheit sind frei änderbar.
CREATE TABLE traeger (
  key text PRIMARY KEY,
  name text NOT NULL,
  attendance text NOT NULL DEFAULT 'manuell' CHECK (attendance IN ('mail', 'manuell')),
  contact_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  builtin boolean NOT NULL DEFAULT false,
  sort int NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO traeger (key, name, attendance, builtin, sort) VALUES
  ('erfolgspfad', 'Erfolgspfad', 'mail', true, 10),
  ('avocons', 'AVOCONS', 'manuell', true, 20),
  ('genialstart', 'genialstart', 'manuell', true, 30),
  ('diwb', 'DIWB', 'manuell', false, 40),
  ('sonstige', 'Anderer Träger', 'manuell', true, 999)
ON CONFLICT (key) DO NOTHING;
UPDATE traeger SET email = 'info@erfolgspfad.de' WHERE key = 'erfolgspfad';

ALTER TABLE coachees DROP CONSTRAINT IF EXISTS coachees_traeger_check;
ALTER TABLE coachees ADD CONSTRAINT coachees_traeger_fkey FOREIGN KEY (traeger) REFERENCES traeger(key) ON UPDATE CASCADE ON DELETE SET NULL;
