-- Neuer Bildungsträger DIWB (Anwesenheit trägt der Coach selbst ein, wie bei AVOCONS)
ALTER TABLE coachees DROP CONSTRAINT IF EXISTS coachees_traeger_check;
ALTER TABLE coachees ADD CONSTRAINT coachees_traeger_check CHECK (traeger IN ('erfolgspfad', 'avocons', 'genialstart', 'diwb', 'sonstige'));
