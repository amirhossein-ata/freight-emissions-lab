-- Up Migration

CREATE TABLE emission_result (
    id uuid NOT NULL DEFAULT uuidv7(),
    shipment_id uuid NOT NULL,
    leg_id uuid NOT NULL,
    factor_id bigint NOT NULL,
    weight_kilogram numeric(12, 3) NOT NULL,
    distance_kilometre numeric(9, 3) NOT NULL,
    tank_to_wheel_kilogram_co2e numeric(20, 6) NOT NULL,
    well_to_wheel_kilogram_co2e numeric(20, 6) NOT NULL,
    calculated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT emission_result_primary_key PRIMARY KEY (id),
    CONSTRAINT emission_result_weight_kilogram_check CHECK (weight_kilogram > 0),
    CONSTRAINT emission_result_distance_kilometre_check CHECK (distance_kilometre > 0),
    CONSTRAINT emission_result_tank_to_wheel_check CHECK (tank_to_wheel_kilogram_co2e >= 0),
    CONSTRAINT emission_result_well_to_wheel_check
        CHECK (well_to_wheel_kilogram_co2e >= tank_to_wheel_kilogram_co2e),

    CONSTRAINT emission_result_shipment_id_foreign_key
        FOREIGN KEY (shipment_id) REFERENCES shipment (id) ON DELETE RESTRICT,
    CONSTRAINT emission_result_leg_id_shipment_id_foreign_key
        FOREIGN KEY (leg_id, shipment_id) REFERENCES leg (id, shipment_id) ON DELETE RESTRICT,
    CONSTRAINT emission_result_factor_id_foreign_key
        FOREIGN KEY (factor_id) REFERENCES emission_factor (id) ON DELETE RESTRICT
);

CREATE INDEX emission_result_shipment_id_index ON emission_result (shipment_id);
CREATE INDEX emission_result_leg_id_calculated_at_index ON emission_result (leg_id, calculated_at);
CREATE INDEX emission_result_factor_id_index ON emission_result (factor_id);

-- Down Migration

DROP TABLE emission_result;
