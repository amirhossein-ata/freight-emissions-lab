-- Up Migration
CREATE TABLE location(
    id bigint GENERATED ALWAYS AS IDENTITY,
    name text NOT NULL,
    latitude numeric(8, 6) NOT NULL,
    longitude numeric(9, 6) NOT NULL,
    
    CONSTRAINT location_primary_key PRIMARY KEY (id),
    CONSTRAINT location_name_check CHECK (btrim(name) <> ''),
    CONSTRAINT location_latitude_check CHECK (latitude BETWEEN -90 AND 90),
    CONSTRAINT location_longitude_check CHECK (longitude BETWEEN -180 AND 180)
);

CREATE TABLE location_code(
    id bigint GENERATED ALWAYS AS IDENTITY,
    location_id bigint NOT NULL,
    code text NOT NULL,
    is_primary boolean NOT NULL DEFAULT false,

    CONSTRAINT location_code_primary_key PRIMARY KEY (id),
    CONSTRAINT location_code_code_unique UNIQUE (code),
    CONSTRAINT location_code_code_check CHECK (code ~ '^[A-Z]{2}[A-Z2-9]{3}$'),

    CONSTRAINT location_code_location_id_foreign_key
        FOREIGN KEY (location_id) REFERENCES location (id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX location_code_one_primary_per_location
  ON location_code (location_id)
  WHERE is_primary;


CREATE INDEX location_code_location_id_index ON location_code (location_id);


-- Down Migration
DROP TABLE location_code;
DROP TABLE location;
