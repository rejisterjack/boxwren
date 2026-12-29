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
