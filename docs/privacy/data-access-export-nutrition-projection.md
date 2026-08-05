# Nutrition and meal data export projection

Status: P9-D provider-neutral source projection. Not composed by export preparation or any route.

## Scope

The source implementation covers the registered `nutrition_and_meal_data` surface through:

- `src/repositories/data-access-export-nutrition-repository.ts`;
- `src/repositories/data-access-export-nutrition-snapshot-parser.ts`;
- `src/privacy/data-access-export-nutrition-projection.ts`;
- focused PostgreSQL tests.

It reads only the authenticated account owner's active food entries, meal templates, nutrition targets and saved Nutrition library items. It does not activate the optional export route, assemble multiple surfaces, generate an archive or deliver data.

## Ownership and snapshot boundary

The repository verifies an active owner and reads all four nutrition tables inside one PostgreSQL read-only repeatable-read transaction. Every query includes the authenticated owner predicate and excludes tombstoned rows.

Missing or deleted owners return no projection. Another account's records are never selected. A concurrent write cannot split the four result groups across different snapshots.

## Explicit allowlists

Food-entry output may include only user-facing names, brand, source label, consumption/meal fields, quantity/unit, calories/macronutrients, notes and record timestamp.

Meal-template output is rebuilt from a strict version-1 snapshot parser. It may include only template name/timestamps and item name, date, meal type, brand, calories/macronutrients, source label, serving fields and item timestamp.

Nutrition-target output may include only effective dates, calories, protein, carbohydrates, fat, optional fiber/water and record timestamp.

Saved-library output is rebuilt from a strict version-1 snapshot parser. It may include only kind, name/brand, nutritional values, serving fields, source label and saved/updated/record timestamps.

Internal row IDs, account/device ownership fields, revisions, tombstones, catalog/library IDs, external provider IDs, raw attribution objects, raw `entryData`, raw `templateData`, raw `snapshot` values and provider URLs are excluded before serialization.

Malformed JSON, duplicate meal-template item IDs, item-count mismatches and library row/snapshot name or kind mismatches fail closed. Records are not silently skipped.

## Determinism and bounds

All groups use deterministic chronological ordering with stable user-facing tie-breakers. The source fails closed rather than truncating above:

- 1,000 active food entries;
- 250 active meal templates;
- 250 active nutrition-target records;
- 500 active saved-library items;
- 200 items inside one validated meal template.

These are source safety bounds, not retention periods or approved legal response limits. Multi-surface maximum size, pagination and delivery semantics remain unresolved.

## Output contract

The pure projection emits schema version `1` and surface ID `nutrition_and_meal_data`. Event timestamps use ISO 8601 UTC strings. User-entered nutrition values and notes are preserved without provider payloads or inferred recommendations.

## Evidence

Disposable PostgreSQL tests prove:

- owner-scoped reads exclude another user's records;
- deleted owners and tombstones are excluded;
- explicit output excludes IDs, password hashes, sync metadata, provider identifiers and raw JSON containers;
- malformed/inconsistent JSON fails closed;
- all four source bounds fail closed rather than truncate;
- all four table reads share one repeatable-read snapshot;
- the projection ID remains aligned with the canonical candidate-export registry.

## Explicit non-activation

This slice does not invoke the projection from export preparation, compose or activate a route, create audit/idempotency state, define multi-surface assembly, generate an archive, select a delivery provider, deploy code, access production/staging data, add mobile UI or approve policy/legal wording.
