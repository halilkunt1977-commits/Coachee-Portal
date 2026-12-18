-- Stellensuche: optional nach Firma (Arbeitgeber) suchen
ALTER TABLE job_searches ADD COLUMN firma text NOT NULL DEFAULT '';
