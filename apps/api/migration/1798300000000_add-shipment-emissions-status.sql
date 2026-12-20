-- Up Migration

-- Every shipment created before this migration was calculated in its own request, so it is 'calculated'.
-- A constant default fills existing rows without rewriting the table; the default then changes for new rows.
ALTER TABLE shipment
    ADD COLUMN emissions_status text NOT NULL DEFAULT 'calculated'
    CONSTRAINT shipment_emissions_status_check CHECK (emissions_status IN ('pending', 'calculated', 'failed'));

ALTER TABLE shipment ALTER COLUMN emissions_status SET DEFAULT 'pending';

-- Down Migration

ALTER TABLE shipment DROP COLUMN emissions_status;
