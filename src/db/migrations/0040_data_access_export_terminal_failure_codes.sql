ALTER TABLE "data_access_export_artifacts"
  DROP CONSTRAINT "data_access_export_artifacts_failure_code_check";
--> statement-breakpoint
ALTER TABLE "data_access_export_artifacts"
  ADD CONSTRAINT "data_access_export_artifacts_failure_code_check"
  CHECK ("failure_code" IS NULL OR "failure_code" in ('storage_unavailable', 'storage_integrity_mismatch', 'generation_drift', 'cleanup_failed'));
