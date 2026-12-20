INSERT INTO customer (name)
SELECT seed.name
FROM (
    VALUES
        ('Northwind Coffee Importers'),
        ('Blue Harbour Furniture')
) AS seed (name)
WHERE NOT EXISTS (
    SELECT 1 FROM customer WHERE customer.name = seed.name
);
