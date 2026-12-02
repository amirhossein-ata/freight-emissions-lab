-- Up Migration

CREATE TABLE customer (
    id bigint GENERATED ALWAYS AS IDENTITY,
    name text NOT NULL,
    CONSTRAINT customer_primary_key PRIMARY KEY (id),
    CONSTRAINT customer_name_check CHECK (btrim(name) <> '')
);

-- Down Migration

DROP TABLE customer;
