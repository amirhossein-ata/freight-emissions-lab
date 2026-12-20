-- Up Migration

-- Postgres delivers a notification only when the inserting transaction commits, and folds identical
-- notifications from one transaction into one, so the relay is woken once per committed batch of rows.
CREATE FUNCTION notify_outbox_row_created() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM pg_notify('outbox_row_created', '');
    RETURN NULL;
END;
$$;

CREATE TRIGGER outbox_row_created_trigger
    AFTER INSERT ON outbox
    FOR EACH STATEMENT
    EXECUTE FUNCTION notify_outbox_row_created();

-- Down Migration

DROP TRIGGER outbox_row_created_trigger ON outbox;
DROP FUNCTION notify_outbox_row_created();
