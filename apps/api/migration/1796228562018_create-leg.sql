-- Up Migration

CREATE TABLE leg (
    id uuid NOT NULL DEFAULT uuidv7(),
    shipment_id uuid NOT NULL,
    sequence integer NOT NULL,
    mode transport_mode NOT NULL,
    origin_location_id bigint NOT NULL,
    destination_location_id bigint NOT NULL,
    distance_kilometre numeric(9, 1) NOT NULL,

    CONSTRAINT leg_primary_key PRIMARY KEY (id),
    CONSTRAINT leg_id_shipment_id_unique UNIQUE (id, shipment_id),
    CONSTRAINT leg_shipment_id_sequence_unique UNIQUE (shipment_id, sequence),
    CONSTRAINT leg_sequence_check CHECK (sequence >= 1),
    CONSTRAINT leg_origin_destination_check CHECK (origin_location_id <> destination_location_id),
    CONSTRAINT leg_distance_kilometre_check CHECK (distance_kilometre > 0),

    CONSTRAINT leg_shipment_id_foreign_key
        FOREIGN KEY (shipment_id) REFERENCES shipment (id) ON DELETE CASCADE,
    CONSTRAINT leg_origin_location_id_foreign_key
        FOREIGN KEY (origin_location_id) REFERENCES location (id) ON DELETE RESTRICT,
    CONSTRAINT leg_destination_location_id_foreign_key
        FOREIGN KEY (destination_location_id) REFERENCES location (id) ON DELETE RESTRICT
);

-- Down Migration

DROP TABLE leg;
