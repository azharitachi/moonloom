-- People who sign in to the Console now have a role.
--   admin    full access (and must approve what managers ask for). The owner login is separate and always works.
--   manager  limited access: every change they ask for waits until all owners and admins approve it.
ALTER TABLE admins ADD COLUMN role TEXT NOT NULL DEFAULT 'admin';
