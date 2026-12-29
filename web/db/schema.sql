CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  status TEXT NOT NULL,
  duration_ms BIGINT NOT NULL,
  fuel_used BIGINT NOT NULL,
  report_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS runs_account_created ON runs (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);

-- Functions execute with caller privileges, under READ COMMITTED.
CREATE OR REPLACE FUNCTION bw_revoke(owner_id text, key_id text)
RETURNS integer LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM accounts WHERE id=owner_id FOR UPDATE;
 IF NOT EXISTS (SELECT FROM api_keys WHERE account_id=owner_id AND id=key_id) THEN RETURN 404; END IF;
 IF (SELECT count(*) FROM api_keys WHERE account_id=owner_id) <= 1 THEN RETURN 400; END IF;
 DELETE FROM api_keys WHERE account_id=owner_id AND id=key_id;
 RETURN 204;
END $$;

CREATE OR REPLACE FUNCTION bw_issue(owner_id text, key_id text, label text, short_key text, digest text)
RETURNS timestamptz LANGUAGE plpgsql AS $$
DECLARE issued timestamptz;
BEGIN
 PERFORM id FROM accounts WHERE id=owner_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO api_keys(id,account_id,name,prefix,hash) VALUES(key_id,owner_id,label,short_key,digest) RETURNING created_at INTO issued;
 RETURN issued;
END $$;

CREATE OR REPLACE FUNCTION bw_delete(owner_id text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM accounts WHERE id=owner_id FOR UPDATE;
 DELETE FROM runs WHERE account_id=owner_id;
 DELETE FROM api_keys WHERE account_id=owner_id;
 DELETE FROM accounts WHERE id=owner_id;
END $$;
CREATE INDEX IF NOT EXISTS rate_window ON rate_limits (window_start);
CREATE TABLE IF NOT EXISTS oauth_flows(
 state_hash text PRIMARY KEY, verifier_hash text NOT NULL,
 owner_id text REFERENCES accounts(id) ON DELETE CASCADE,
 expires timestamptz NOT NULL DEFAULT now()+interval '10 minutes'
);
CREATE TABLE IF NOT EXISTS identities(
 account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 github_id text UNIQUE NOT NULL, verified_email text NOT NULL,
 customer_id text UNIQUE, subscription_id text UNIQUE, subscription_status text,
 checkout_until timestamptz
);
CREATE TABLE IF NOT EXISTS sessions(
 digest text PRIMARY KEY, account_id text NOT NULL REFERENCES identities(account_id) ON DELETE CASCADE,
 expires timestamptz NOT NULL DEFAULT now()+interval '24 hours'
);
CREATE TABLE IF NOT EXISTS billing_events(
 event_id text PRIMARY KEY, received_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS notices(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 account_id text NOT NULL REFERENCES identities(account_id) ON DELETE CASCADE,
 kind text NOT NULL, attempts integer NOT NULL DEFAULT 0, due timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS due_notices ON notices(due) WHERE attempts<5;
CREATE OR REPLACE FUNCTION bw_notice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id text;
BEGIN
 IF TG_OP='DELETE' THEN owner_id:=OLD.account_id; ELSE owner_id:=NEW.account_id; END IF;
 INSERT INTO notices(account_id,kind)
 SELECT account_id, CASE WHEN TG_TABLE_NAME='identities' THEN 'GitHub connected'
 WHEN TG_OP='DELETE' THEN 'API key revoked' ELSE 'API key created' END
 FROM identities WHERE account_id=owner_id;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS key_notice ON api_keys;
CREATE TRIGGER key_notice AFTER INSERT OR DELETE ON api_keys FOR EACH ROW EXECUTE FUNCTION bw_notice();
DROP TRIGGER IF EXISTS link_notice ON identities;
CREATE TRIGGER link_notice AFTER INSERT ON identities FOR EACH ROW EXECUTE FUNCTION bw_notice();

CREATE OR REPLACE FUNCTION bw_protect_subscription() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- Serialize removal with concurrent checkout reservations and subscription updates.
 PERFORM account_id FROM identities WHERE account_id=OLD.id FOR UPDATE;
 IF EXISTS(SELECT FROM identities WHERE account_id=OLD.id AND
  (checkout_until>now() OR subscription_status NOT IN ('canceled','incomplete_expired')))
 THEN RAISE EXCEPTION 'subscription still active'; END IF;
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS protect_subscription ON accounts;
CREATE TRIGGER protect_subscription BEFORE DELETE ON accounts FOR EACH ROW EXECUTE FUNCTION bw_protect_subscription();
