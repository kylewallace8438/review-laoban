-- Accent-insensitive full-text search for Vietnamese ("pho" finds "phở"),
-- plus trigram matching for typo-tolerant provider name autocomplete.
CREATE EXTENSION IF NOT EXISTS unaccent;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
-- unaccent() is only STABLE; this wrapper pins the dictionary so it can be used in indexes.
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;
--> statement-breakpoint
-- Vietnamese has no stemmer in Postgres, so use the 'simple' config on unaccented text.
CREATE OR REPLACE FUNCTION f_search_text(text) RETURNS tsvector
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT to_tsvector('simple', f_unaccent(coalesce($1, ''))) $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION providers_search_update() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_vector :=
    setweight(f_search_text(NEW.name), 'A') ||
    setweight(f_search_text(NEW.services_text), 'B') ||
    setweight(f_search_text(NEW.description), 'C') ||
    setweight(f_search_text(array_to_string(NEW.areas, ' ')), 'C');
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER providers_search_trg
  BEFORE INSERT OR UPDATE OF name, services_text, description, areas ON providers
  FOR EACH ROW EXECUTE FUNCTION providers_search_update();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION posts_search_update() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_vector :=
    setweight(f_search_text(NEW.title), 'A') ||
    setweight(f_search_text(array_to_string(NEW.pros, ' ') || ' ' || array_to_string(NEW.cons, ' ')), 'B') ||
    setweight(f_search_text(NEW.body), 'C');
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER posts_search_trg
  BEFORE INSERT OR UPDATE OF title, body, pros, cons ON posts
  FOR EACH ROW EXECUTE FUNCTION posts_search_update();
--> statement-breakpoint
CREATE INDEX providers_name_trgm_idx ON providers USING gin (f_unaccent(lower(name)) gin_trgm_ops);
