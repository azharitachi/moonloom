-- When a warehouse sends less than a branch asked for, it says why. The branch sees this on the request.
ALTER TABLE stock_transfers ADD COLUMN short_reason TEXT;
