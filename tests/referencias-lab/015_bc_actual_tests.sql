-- INVENTA 0.32.6 · referencias desde la importación BC vigente cuando la campaña no tiene teórico propio. LAB ONLY.
\set ON_ERROR_STOP 1
do $$ begin if current_database()<>'inventa_tramos_test' then raise exception 'LAB ONLY'; end if; end $$;
-- Campaña activa sin stock_snapshot (como en el unificado) y una importación BC vigente ficticia.
insert into inventa.campaigns(id,name,kind,status,created_by) values
 ('00000000-0000-4000-8000-00000000ca03','LAB · Campaña sin teórico propio','annual','draft','00000000-0000-4000-8000-0000000000a1');
update inventa.campaigns set status='active',starts_at=now() where id='00000000-0000-4000-8000-00000000ca03';
create function lab.arts3(loc text) returns jsonb language sql as $$ select inventa.location_articles('00000000-0000-4000-8000-00000000ca03',loc) $$;
grant execute on function lab.arts3(text) to authenticated;
select lab.as_user('00000000-0000-4000-8000-0000000000b1'); set role authenticated;
select lab.ok(lab.assign('00000000-0000-4000-8000-00000000ca03','K00-P01','K00-P02',1::smallint,'00000000-0000-4000-8000-0000000000c1',null) is not null,'tramo en la campaña sin teórico propio');
reset role;
-- Un recuento previo del lote L1 en esta campaña.
insert into inventa.counts(campaign_id,location_code,product_code,lot,quantity,actor_id,client_mutation_id)
 values('00000000-0000-4000-8000-00000000ca03','K00-P01','ART-LAB-2','L1',1,'00000000-0000-4000-8000-0000000000c1',gen_random_uuid());
select lab.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
do $$ declare r jsonb; begin
 r=lab.arts3('K00-P01');
 perform lab.ok(r->>'source'='none' and jsonb_array_length(r->'articles')=0,'sin teórico ni importación BC: lista vacía y origen «none»');
end $$;
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000a1');
insert into inventa.bc_import_batches(id,created_by,file_name,warehouse,expected_rows) values
 ('00000000-0000-4000-8000-0000000bc001','00000000-0000-4000-8000-0000000000a1','ficticio.xlsx','ALM-FICTICIO',3);
insert into inventa.bc_import_lines(import_id,row_number,product_code,description,unit,location_code,lot,quantity) values
 ('00000000-0000-4000-8000-0000000bc001',1,'ART-LAB-1','Cerveza ficticia BC','CJ','K00-P01','',4321),
 ('00000000-0000-4000-8000-0000000bc001',2,'ART-LAB-2','Barril ficticio BC','UD','K00-P01','L5',8765),
 ('00000000-0000-4000-8000-0000000bc001',3,'ART-LAB-1','Cerveza ficticia BC','CJ','K00-P02','',11);
update inventa.bc_import_batches set status='committed',committed_at=now() where id='00000000-0000-4000-8000-0000000bc001';
insert into inventa.bc_import_current(import_id) values ('00000000-0000-4000-8000-0000000bc001');
select lab.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
do $$ declare r jsonb; begin
 r=lab.arts3('K00-P01');
 perform lab.ok(r->>'source'='bc_current' and jsonb_array_length(r->'articles')=2,'sin teórico de campaña: 2 referencias de la importación BC vigente');
 perform lab.ok(r->'articles'->0->>'description'='Cerveza ficticia BC' and r->'articles'->1->>'lot'='L5' and r->'articles'->1->>'unit'='UD','descripción, unidad y lote de la línea BC');
 perform lab.ok(r::text !~ 'quantity' and r::text !~ '4321|8765','sin existencias de BC');
 perform lab.ok(not (r->'articles'->1->>'counted')::boolean,'«contado» compara también el lote (L5 sin contar; el recuento era del lote L1)');
end $$;
select lab.ok((select count(*) from inventa.bc_import_lines)=0,'el Operario sigue sin poder leer las líneas BC');
reset role;
-- Si la campaña tiene teórico propio, manda ese y no se mezclan fuentes.
insert into inventa.stock_snapshot(campaign_id,location_code,product_code,lot,quantity)
 values ('00000000-0000-4000-8000-00000000ca03','K00-P02','ART-LAB-2','L1',1);
select lab.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
do $$ declare r jsonb; begin
 r=lab.arts3('K00-P01');
 perform lab.ok(r->>'source'='campaign' and jsonb_array_length(r->'articles')=0,'con teórico de campaña se usa solo ese (K00-P01 no tiene)');
 r=lab.arts3('K00-P02');
 perform lab.ok(jsonb_array_length(r->'articles')=1 and r->'articles'->0->>'product_code'='ART-LAB-2','K00-P02: solo la referencia del teórico de campaña');
end $$;
reset role;
do $$ begin raise notice 'REFERENCIAS BC VIGENTE: PRUEBAS SQL COMPLETAS'; end $$;
