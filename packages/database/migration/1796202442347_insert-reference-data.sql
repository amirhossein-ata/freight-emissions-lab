-- Up Migration

INSERT INTO location (name, latitude, longitude)
VALUES
    ('Rotterdam', 51.922500, 4.479170),
    ('Antwerp', 51.219400, 4.402500),
    ('Hamburg', 53.551100, 9.993700),
    ('Duisburg', 51.434400, 6.762300),
    ('Amsterdam', 52.367600, 4.904100),
    ('Frankfurt', 50.110900, 8.682100),
    ('Shanghai', 31.230400, 121.473700),
    ('Shenzhen', 22.543100, 114.057900),
    ('Singapore', 1.290300, 103.851900),
    ('Los Angeles', 34.052200, -118.243700),
    ('New York', 40.712800, -74.006000);

INSERT INTO location_code (location_id, code, is_primary)
SELECT location.id, seed.code, true
FROM (
    VALUES
        ('Rotterdam', 'NLRTM'),
        ('Antwerp', 'BEANR'),
        ('Hamburg', 'DEHAM'),
        ('Duisburg', 'DEDUI'),
        ('Amsterdam', 'NLAMS'),
        ('Frankfurt', 'DEFRA'),
        ('Shanghai', 'CNSHA'),
        ('Shenzhen', 'CNSZX'),
        ('Singapore', 'SGSIN'),
        ('Los Angeles', 'USLAX'),
        ('New York', 'USNYC')
) AS seed (location_name, code)
JOIN location ON location.name = seed.location_name;

INSERT INTO emission_factor (
    mode,
    tank_to_wheel_gram_per_tonne_kilometre,
    well_to_wheel_gram_per_tonne_kilometre,
    source,
    valid_from
)
VALUES
    ('sea', 7.7, 8.9, 'Global Logistics Emissions Council Framework version 3.0, Table 16: container shipping industry average, dry containers, per twenty-foot equivalent unit kilometre divided by 10 tonnes per twenty-foot equivalent unit', '2023-01-01'),
    ('road', 64.0, 84.0, 'Global Logistics Emissions Council Framework version 3.0, Table 9: Europe, articulated truck up to 44 tonnes, diesel, average load', '2023-01-01'),
    ('rail', 23.2, 30.2, 'Global Logistics Emissions Council Framework version 3.0, Table 4: Europe, diesel traction, average load', '2023-01-01'),
    ('air', 646.0, 817.0, 'Global Logistics Emissions Council Framework version 3.0, air Table 1: unknown aircraft type, long-haul over 1,500 kilometres', '2023-01-01');

-- Down Migration

DELETE FROM emission_factor
WHERE valid_from = '2023-01-01'
    AND source LIKE 'Global Logistics Emissions Council Framework version 3.0%';

DELETE FROM location
WHERE name IN (
    'Rotterdam', 'Antwerp', 'Hamburg', 'Duisburg', 'Amsterdam', 'Frankfurt',
    'Shanghai', 'Shenzhen', 'Singapore', 'Los Angeles', 'New York'
);
