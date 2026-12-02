-- Up Migration

CREATE DOMAIN transport_mode AS text
    CONSTRAINT transport_mode_check CHECK (VALUE IN ('sea', 'air', 'rail', 'road'));

CREATE TABLE emission_factor (
    id bigint GENERATED ALWAYS AS IDENTITY,
    mode transport_mode NOT NULL,
    tank_to_wheel_gram_per_tonne_kilometre numeric(10, 3) NOT NULL,
    well_to_wheel_gram_per_tonne_kilometre numeric(10, 3) NOT NULL,
    source text NOT NULL,
    valid_from date NOT NULL,

    CONSTRAINT emission_factor_primary_key PRIMARY KEY (id),
    CONSTRAINT emission_factor_tank_to_wheel_check
        CHECK (tank_to_wheel_gram_per_tonne_kilometre >= 0),
    CONSTRAINT emission_factor_well_to_wheel_check
        CHECK (well_to_wheel_gram_per_tonne_kilometre >= tank_to_wheel_gram_per_tonne_kilometre),
    CONSTRAINT emission_factor_source_check CHECK (btrim(source) <> ''),
    CONSTRAINT emission_factor_mode_valid_from_unique UNIQUE (mode, valid_from)
);

-- Down Migration

DROP TABLE emission_factor;
DROP DOMAIN transport_mode;
