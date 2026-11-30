-- Datos ficticios para el reparto: pasillos A, B, C, D (no se elegirá), E; una deshabilitada y una de otro formato.
\set ON_ERROR_STOP 1
do $$ begin if current_database()<>'inventa_tramos_test' then raise exception 'LAB ONLY'; end if; end $$;
create schema if not exists lab; grant usage on schema lab to authenticated,anon;
create or replace function lab.ok(cond boolean,msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FALLO: %',msg; end if; raise notice 'OK: %',msg; end $$;
create or replace function lab.fails(stmt text,pattern text,msg text) returns void language plpgsql as $$ begin null; end $$;
create or replace function lab.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub',u,false) $$;
grant execute on all functions in schema lab to authenticated,anon;
insert into inventa.locations(code,aisle)
select format('%s%s-P%s',a,lpad(k::text,2,'0'),lpad(p::text,2,'0')),format('%s%s',a,lpad(k::text,2,'0'))
from unnest(array['A','B','C','D','E']) a,generate_series(0,5) k,generate_series(1,4) p;
update inventa.locations set enabled=false where code='A02-P03';
insert into inventa.locations(code,aisle) values ('A01-P02-X','A01');
insert into inventa.campaigns(id,name,kind,status,created_by) values ('00000000-0000-4000-8000-00000000ca05','Preparar lab','annual','draft','00000000-0000-4000-8000-0000000000a1');
update inventa.campaigns set status='closed' where status='active';
update inventa.campaigns set status='active' where id='00000000-0000-4000-8000-00000000ca05';
