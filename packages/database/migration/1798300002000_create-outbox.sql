-- Up Migration

CREATE TABLE outbox (
    id bigint GENERATED ALWAYS AS IDENTITY,
    event_id uuid NOT NULL,
    aggregate_id uuid NOT NULL,
    event_type text NOT NULL,
    payload jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz,

    CONSTRAINT outbox_primary_key PRIMARY KEY (id),
    CONSTRAINT outbox_event_id_unique UNIQUE (event_id),
    CONSTRAINT outbox_event_type_check CHECK (event_type IN ('shipment.created')),
    CONSTRAINT outbox_payload_event_id_check CHECK (payload ->> 'event_id' = event_id::text)
);

CREATE INDEX outbox_unpublished_index ON outbox (id) WHERE published_at IS NULL;

-- Down Migration

DROP TABLE outbox;
