-- Include every eligible photographed player; keep existing private RPC authorization.
create or replace view vu_website_internal.vu_current_caricature_sources as
select player_id, category_id, category_name, birth_year, role_code,
       photo_updated_at, source_preview, source_digest
from vu_website_internal.vu_current_portrait_sources;
