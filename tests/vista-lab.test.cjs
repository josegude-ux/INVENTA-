'use strict';
// Compilación LAB (línea 100): apunta al LAB D3 y no se conecta si se abre en la dirección publicada.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const code=fs.readFileSync(path.join(root,'warehouse-management.js'),'utf8');
const real=fs.readFileSync(path.join(root,'real-counts.js'),'utf8');
const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
async function firstUrl(hostname){
 const urls=[];const storage=new Map();
 const fetch=async(url)=>{urls.push(url);return {ok:false,status:400,text:async()=>JSON.stringify({message:'prueba'})};};
 const doc={getElementById(id){return {value:id==='managerEmail'?'a@example.invalid':'clave-de-prueba-larga',files:[],textContent:'',checked:true};}};
 const f=new Function('window','document','fetch','localStorage','crypto','place','go','location','homeIcon',code+';\nreturn window.INVENTA_MGMT;');
 const m=f({addEventListener(){}},doc,fetch,{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},{randomUUID:()=>'x'},()=>{},()=>{},{hostname},n=>n);
 try{await m.signIn();}catch(e){}
 return {urls,storage};
}
test('en la vista previa (raw.githack.com) se conecta al LAB D3',async()=>{
 const r=await firstUrl('raw.githack.com');
 assert.ok(r.urls.length>0);
 assert.ok(r.urls.every(u=>u.startsWith('https://wlejxnpphysogrzcxjfh.supabase.co/')),r.urls.join(' '));
});
test('en la dirección publicada (github.io) no se conecta a ningún Supabase',async()=>{
 const r=await firstUrl('josegude-ux.github.io');
 assert.ok(r.urls.length>0,'se intentó conectar');
 assert.ok(r.urls.every(u=>u.startsWith('https://compilacion-lab-no-publicable.invalid/')),r.urls.join(' '));
 assert.ok(!r.urls.some(u=>/supabase\.co/.test(u)));
});
test('la sesión del LAB no comparte clave con la app publicada',()=>{
 assert.match(code,/'visura-inventa-auth-v2-lab'/);
 assert.match(real,/'visura-inventa-auth-v2-lab'/);
 assert.doesNotMatch(code+real,/'visura-inventa-auth-v2'/);
 assert.doesNotMatch(code,/oevetnszmfxeukcncwji/,'no apunta al unificado de producción');
});
test('la versión y el aviso LAB se ven en pantalla',()=>{
 assert.match(index,/const APP_VERSION='0\.32\.3-LAB';/);
 assert.match(index,/class="lab-banner"[^>]*>LAB · v0\.32\.3-LAB · DATOS FICTICIOS/);
});
