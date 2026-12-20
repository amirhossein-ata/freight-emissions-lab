-- Up Migration

ALTER TABLE emission_result ADD COLUMN version integer;

UPDATE emission_result
SET version = numbered.version
FROM (
    SELECT id, row_number() OVER (PARTITION BY leg_id ORDER BY calculated_at, id) AS version
    FROM emission_result
) AS numbered
WHERE emission_result.id = numbered.id;

ALTER TABLE emission_result ALTER COLUMN version SET NOT NULL;

ALTER TABLE emission_result
    ADD CONSTRAINT emission_result_version_check CHECK (version >= 1);

ALTER TABLE emission_result
    ADD CONSTRAINT emission_result_leg_id_version_unique UNIQUE (leg_id, version);

DROP INDEX emission_result_leg_id_calculated_at_index;

-- Down Migration

CREATE INDEX emission_result_leg_id_calculated_at_index ON emission_result (leg_id, calculated_at);

ALTER TABLE emission_result DROP CONSTRAINT emission_result_leg_id_version_unique;

ALTER TABLE emission_result DROP CONSTRAINT emission_result_version_check;

ALTER TABLE emission_result DROP COLUMN version;
