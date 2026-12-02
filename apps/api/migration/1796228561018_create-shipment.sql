-- Up Migration

CREATE FUNCTION update_updated_at() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

CREATE TABLE shipment (
    id uuid NOT NULL DEFAULT uuidv7(),
    customer_id bigint NOT NULL,
    reference text NOT NULL,
    direction text NOT NULL,
    weight_kilogram numeric(12, 3) NOT NULL,
    shipment_date date NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT shipment_primary_key PRIMARY KEY (id),
    CONSTRAINT shipment_customer_id_reference_unique UNIQUE (customer_id, reference),
    CONSTRAINT shipment_reference_check CHECK (btrim(reference) <> ''),
    CONSTRAINT shipment_direction_check CHECK (direction IN ('inbound', 'outbound')),
    CONSTRAINT shipment_weight_kilogram_check CHECK (weight_kilogram > 0),

    CONSTRAINT shipment_customer_id_foreign_key
        FOREIGN KEY (customer_id) REFERENCES customer (id) ON DELETE RESTRICT
);

CREATE TRIGGER shipment_updated_at_trigger
    BEFORE UPDATE ON shipment
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at();

-- Down Migration

DROP TABLE shipment;
DROP FUNCTION update_updated_at();
