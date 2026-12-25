-- WhatsApp delivery reports for a shared sending number. The Console writes the store's short name here; every message carries it,
-- so the report that comes back from WhatsApp can be sent to the store that sent the message.
ALTER TABLE store_whatsapp ADD COLUMN tag TEXT;
