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
