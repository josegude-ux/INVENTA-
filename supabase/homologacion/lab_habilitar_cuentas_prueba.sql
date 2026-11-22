-- LAB D3 (wlejxnpphysogrzcxjfh) · SOLO HOMOLOGACIÓN DE «MI TRAMO» · DATOS FICTICIOS. Línea 100, CP000-039.
-- NO EJECUTAR en el Supabase unificado ni sin «AUTORIZO». Paso P3 del guion docs/HOMOLOGACION_MI_TRAMO.md.
-- Antes: el usuario crea en el panel del LAB (Authentication → Users → Add user → Create new user, con
-- «Auto Confirm User») las 4 cuentas de prueba. El alta crea perfiles Operario deshabilitados.
-- Este script les pone nombre visible y rol, y las habilita con el motivo «homologación».
-- Los correos se sustituyen en el momento de ejecutar y no se guardan en el repositorio ni en Drive.
do $$
declare v_missing int; v_done int;
begin
 if not exists(select 1 from inventa.campaigns where id='00000000-0000-4000-8000-0000000a0100') then
  raise exception 'No es el LAB de homologación: falta la campaña ficticia HOMOLOGACIÓN 100';
 end if;
 if exists(select 1 from inventa.campaigns where status='active' and id<>'00000000-0000-4000-8000-0000000a0100') then
  raise exception 'Hay otra campaña activa: este script solo se usa en el LAB con datos ficticios';
 end if;
 create temp table cuentas(email text primary key,nombre text not null,rol text not null) on commit drop;
 insert into cuentas values
  ('__CORREO_SUPERVISION__','Prueba Supervisión','supervisor'),
  ('__CORREO_UNO__','Prueba Uno','operator'),
  ('__CORREO_DOS__','Prueba Dos','operator'),
  ('__CORREO_TRES__','Prueba Tres','operator');
 if exists(select 1 from cuentas where email like '\_\_%') then raise exception 'Faltan los correos de prueba'; end if;
 select count(*) into v_missing from cuentas c where not exists(select 1 from auth.users u where lower(u.email)=lower(c.email));
 if v_missing>0 then raise exception 'Faltan % cuentas por crear en el panel del LAB',v_missing; end if;
 update inventa.profiles p set display_name=c.nombre,role=c.rol,enabled=true,permission_reason='homologación'
  from cuentas c join auth.users u on lower(u.email)=lower(c.email) where p.user_id=u.id;
 get diagnostics v_done=row_count;
 if v_done<>4 then raise exception 'Se esperaban 4 perfiles y se actualizaron %',v_done; end if;
 raise notice 'OK: 4 cuentas de prueba habilitadas (1 Supervisión, 3 Operario)';
end $$;
