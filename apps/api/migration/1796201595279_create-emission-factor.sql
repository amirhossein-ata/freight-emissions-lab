-- Up Migration

-- One list of transport modes, shared by emission_factor now and leg later
-- (ADR 0001). Inside a domain's CHECK, VALUE is the value being stored.
CREATE DOMAIN transport_mode AS text
    CONSTRAINT transport_mode_check CHECK (VALUE IN ('sea', 'air', 'rail', 'road'));

CREATE TABLE emission_factor (
    id bigint GENERATED ALWAYS AS IDENTITY,
    mode transport_mode NOT NULL,
    -- Grams CO2e per tonne-kilometre, exact decimals (issue #5).
    tank_to_wheel_gram_per_tonne_kilometre numeric(10, 3) NOT NULL,
    well_to_wheel_gram_per_tonne_kilometre numeric(10, 3) NOT NULL,
    -- Where the numbers came from, for example the GLEC Framework v3.0.
    source text NOT NULL,
    -- The first day this factor applies. A leg uses the row with the latest
    -- valid_from on or before the shipment date (issue #8).
    valid_from date NOT NULL,

    CONSTRAINT emission_factor_primary_key PRIMARY KEY (id),
    CONSTRAINT emission_factor_tank_to_wheel_check
        CHECK (tank_to_wheel_gram_per_tonne_kilometre >= 0),
    -- A CHECK can compare two columns of the same row. Well-to-wheel includes
    -- tank-to-wheel, so it can never be smaller. Together with the check
    -- above, this also makes well-to-wheel >= 0.
    CONSTRAINT emission_factor_well_to_wheel_check
        CHECK (well_to_wheel_gram_per_tonne_kilometre >= tank_to_wheel_gram_per_tonne_kilometre),
    CONSTRAINT emission_factor_source_check CHECK (btrim(source) <> ''),
    -- Two rows for the same mode and date would make "which factor applies?"
    -- ambiguous. The index this creates also serves that lookup:
    -- WHERE mode = ... AND valid_from <= ... ORDER BY valid_from DESC LIMIT 1.
    CONSTRAINT emission_factor_mode_valid_from_unique UNIQUE (mode, valid_from)
);

-- Down Migration

DROP TABLE emission_factor;
DROP DOMAIN transport_mode;
