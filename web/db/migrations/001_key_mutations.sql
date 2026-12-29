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
