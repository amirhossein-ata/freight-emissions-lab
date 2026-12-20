-- Up Migration

-- Every result so far comes from default emission factors. The default is dropped afterwards so that,
-- like version, whoever writes a result states its data quality.
ALTER TABLE emission_result
    ADD COLUMN data_quality text NOT NULL DEFAULT 'default'
    CONSTRAINT emission_result_data_quality_check CHECK (data_quality IN ('default', 'primary'));

ALTER TABLE emission_result ALTER COLUMN data_quality DROP DEFAULT;

-- Down Migration

ALTER TABLE emission_result DROP COLUMN data_quality;
