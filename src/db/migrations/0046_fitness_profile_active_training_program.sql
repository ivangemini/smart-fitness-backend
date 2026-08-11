ALTER TABLE "fitness_profiles"
ADD COLUMN IF NOT EXISTS "active_training_program_id" uuid;
