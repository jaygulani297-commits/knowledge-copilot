-- Sign-in with email and password. Only the owner connection can read this table,
-- so a customer request cannot reach a password hash.
ALTER TABLE users
  ADD COLUMN email text,
  ADD COLUMN password_hash text,
  ADD COLUMN failed_logins int NOT NULL DEFAULT 0,
  ADD COLUMN locked_until timestamptz,
  -- Raised at sign-out and password change, which ends every session issued before.
  ADD COLUMN session_version int NOT NULL DEFAULT 1;

-- .example addresses cannot belong to anyone.
UPDATE users SET email = lower(name) || '@' || CASE customer_id
  WHEN 'org01' THEN 'northwind.example' WHEN 'org02' THEN 'eastfield.example' ELSE 'platform.example' END;
CREATE UNIQUE INDEX users_email ON users (lower(email));
