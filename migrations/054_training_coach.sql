-- Interview-Training mit Fragen, die der Coach vorgibt: by_coach = vom Coach angelegt, der Coachee übt es selbst.
ALTER TABLE interview_trainings ADD COLUMN by_coach boolean NOT NULL DEFAULT false;
