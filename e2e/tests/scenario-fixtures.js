import { expect } from '@playwright/test';
import { mockApi, routes, traveler } from './fixtures.js';

export { routes };
export const DATE = '2099-12-30';
export const RID = routes[0]._id;
export const USER = { ...traveler, email: 'viajero@example.test', telefono: '0991234567', paisOrigen: 'Ecuador', provincia: 'Pichincha', preferencias: ['Museo'], estado: 'ACTIVO' };
export const RES = { id: 'res-e2e-001', _id: 'res-e2e-001', ruta: routes[0], seatNumbers: [1,2], seatNumber: 1, fecha: DATE, status: 'reserved', pricing: { total: 28.5 }, createdAt: '2026-12-01T00:00:00Z' };
export const HOTEL = { _id: '507f191e810c19729de860ac', nombre: 'Hotel E2E', ciudad: 'Guayaquil', direccion: 'Terminal Centro', precioPromedio: 45 };
export function token(role = 'user', id = USER._id) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return [encode({alg:'none',typ:'JWT'}),encode({id,role,exp:9999999999}),'test'].join('.');
}
export const json = (body, status=200) => ({body,status});

// Los fixtures se limitan a las API del servidor local. Las rutas no cubiertas
// pasan al mock base (que falla explícitamente con 501), nunca a producción.
export async function setup(page, { role='user', handlers={}, ...options } = {}) {
  if (role) await page.addInitScript(({t,role}) => {
    // No restaurar una sesión después de cerrar sesión.
    if (!sessionStorage.getItem('e2e-initialized')) {
      localStorage.setItem('token',t);
      localStorage.setItem('role',role);
      sessionStorage.setItem('e2e-initialized','1');
    }
  }, {t:token(role),role});
  const api = await mockApi(page, options);
  const calls = [];
  let profile = {...USER, role};
  let reservations = [RES];
  const adminUsers = [{...USER, role:'USER'}];
  const handlersDefault = {
    'GET /users/me': () => json(profile),
    'PUT /users/me': ({body}) => { profile={...profile,...body}; return json(profile); },
    'POST /users/me/verify-password': () => json({ok:true}),
    'DELETE /users/me': () => json({ok:true}),
    'GET /reservas/mine': ({query}) => json({data:reservations.filter(r => (!query.fechaDesde || r.fecha>=query.fechaDesde) && (!query.fechaHasta || r.fecha<=query.fechaHasta)),pagination:{page:1,totalPages:1,total:reservations.length}}),
    ['DELETE /reservas/'+RES.id]: () => {reservations=reservations.map(r=>({...r,status:'cancelled'}));return json({ok:true});},
    ['POST /boletos/'+RES.id+'/reenviar-correo']: () => json({ok:true,message:'Boleto enviado'}),
    'GET /users': ({query}) => json({data:adminUsers.filter(u=>(!query.estado||query.estado===u.estado)&&(!query.search||u.nombre.toLowerCase().includes(query.search.toLowerCase()))&&(!query.role||query.role.split(',').includes(u.role))),pagination:{page:1,totalPages:1,total:adminUsers.length}}),
    'GET /users/count': () => json({total:adminUsers.length}),
    'GET /rutas/ciudades': () => json(['Quito','Guayaquil','Cuenca']),
    'GET /rutas/terminales': () => json({}),
    'GET /hoteles': () => json([HOTEL]),
    'GET /asientos/disponibles': () => json({ok:true,total:40,available:Array.from({length:40},(_,i)=>i+1)}),
    'POST /pricing/calcular-precio': ({body}) => {
      const cantidad=Number(body.cantidad||1), porcentajeDescuento=({2:5,3:7,4:10})[cantidad]||(cantidad>=5?10:0);
      const subtotal=cantidad*15, montoDescuento=Math.round(subtotal*porcentajeDescuento)/100;
      return json({ok:true,cantidad,precioUnitario:15,subtotal,porcentajeDescuento,montoDescuento,total:subtotal-montoDescuento});
    },
    'GET /agente/rutas': () => json({rutas:[{id:RID,from:'Quito',to:'Guayaquil',proximaSalida:{fecha:DATE,horaSalida:'08:00',reservas:1,verificados:0}}],fallback:false})
  };
  await page.route('**/api/**', async route => {
    const req=route.request(), url=new URL(req.url()), path=url.pathname.replace(/^\/api/,'');
    const call={path,method:req.method(),query:Object.fromEntries(url.searchParams),body:req.postData() ? req.postDataJSON() : undefined};
    const fn=handlers[call.method+' '+path]??handlersDefault[call.method+' '+path];
    if (!fn) return route.fallback();
    calls.push(call);
    const response=await fn(call);
    return route.fulfill({status:response.status,contentType:'application/json',body:JSON.stringify(response.body)});
  });
  return {calls,baseCalls:api.calls};
}
export async function seen(api, path, method='GET', match=()=>true) {
  await expect.poll(()=>[...api.calls,...api.baseCalls].some(c=>c.path===path&&c.method===method&&match(c))).toBe(true);
}
export async function openSeats(page, opts={}) {
  const api=await setup(page,opts);
  await page.goto('/seat-booking?ruta='+RID+'&fecha='+DATE+'&hora=08:00');
  await expect(page.getByRole('group',{name:'Mapa de asientos del bus'})).toBeVisible();
  await expect(seat(page,1)).toBeVisible();
  return api;
}
export const seat=(page,n)=>page.getByRole('button',{name:new RegExp('^Asiento '+n+',')});
export async function choose(page,n) { for(let i=1;i<=n;i++) await seat(page,i).click(); }
export async function openAdmin(page,tab,handlers={}) {
  const api=await setup(page,{role:'admin',handlers});
  await page.goto('/admin');
  await expect(page.getByRole('heading',{name:'Panel de Administración'})).toBeVisible();
  if(tab!=='Usuarios') await page.getByRole('button',{name:tab,exact:true}).click();
  return api;
}
