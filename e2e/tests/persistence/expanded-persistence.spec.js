import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { API_URL, newUser, registerAndLogin, loginAsAdmin, createRoute } from './helpers.js';

const scenario=(id,name,fn)=>test(`XT-E2E-${id} | ${name}`,fn);
const headers=token=>({Authorization:`Bearer ${token}`});
const date='2099-12-30';
const call=(request,method,path,token,data)=>request[method](API_URL+path,{...(token?{headers:headers(token)}:{}),...(data!==undefined?{data}:{})});
async function status(response,expected){
  expect(response.status(),await response.text()).toBe(expected);
  return response;
}
const register=(request,user)=>call(request,'post','/auth/register',null,user);
const login=(request,user,password=user.password)=>call(request,'post','/auth/login',null,{pasaporte:user.pasaporte,password});
const me=async(request,user)=>(await status(await call(request,'get','/users/me',user.token),200)).json();
const createReservation=async(request,user,route,seats=[1],fecha=date)=>{
  const response=await status(await call(request,'post','/reservas',user.token,{ruta:route._id,seatNumbers:seats,fecha}),201);
  const item=(await response.json()).data;
  return item._id||item.id;
};
const reservations=async(request,user,query='')=>(await status(await call(request,'get','/reservas/mine'+query,user.token),200)).json();
const routeAndUser=async request=>{
  const admin=await loginAsAdmin(request),user=await registerAndLogin(request),route=await createRoute(request,admin);
  return {admin,user,route};
};
const ratingData={tipo:'lugarTuristico',referencia:'507f1f77bcf86cd799439011',calificacion:4,recomendacion:'Prueba E2E'};
const holdData=(route,owner,asientos,extra={})=>({rutaId:route._id,fecha:date,userId:owner,asientos,...extra});
const hold=async(request,route,owner,seats,extra)=>call(request,'post','/asientos/reservar',null,holdData(route,owner,seats,extra));
const holds=async(request,route)=> (await status(await call(request,'get',`/asientos/holds?rutaId=${route._id}&fecha=${date}`),200)).json();
const available=async(request,route)=>(await status(await call(request,'get',`/asientos/disponibles?rutaId=${route._id}&fecha=${date}`),200)).json();

scenario(65,'registro rechaza correo duplicado en MongoDB',async({request})=>{
  const user=newUser(); await status(await register(request,user),201);
  await status(await register(request,{...newUser(),email:user.email}),409);
});
scenario(66,'registro rechaza pasaporte duplicado',async({request})=>{
  const user=newUser(); await status(await register(request,user),201);
  await status(await register(request,{...newUser(),pasaporte:user.pasaporte}),409);
});
scenario(67,'registro público no permite autoasignar rol ADMIN',async({request})=>{
  const user=newUser(); await status(await register(request,{...user,role:'ADMIN'}),201);
  const {token,role}=await (await status(await login(request,user),200)).json();
  expect(role.toLowerCase()).toBe('user'); await status(await call(request,'get','/users',token),403);
});
scenario(68,'registro valida correo mal formado y contraseña corta',async({request})=>{
  await status(await register(request,{...newUser(),email:'invalido',password:'123'}),400);
});
scenario(69,'token inválido no accede al perfil',async({request})=>{
  await status(await call(request,'get','/users/me','invalid.jwt.signature'),403);
});
scenario(70,'perfil real persiste actualización de nombre y preferencias',async({request})=>{
  const user=await registerAndLogin(request);
  await status(await call(request,'put','/users/me',user.token,{nombre:'Nombre nuevo',preferencias:['Museo','Parque']}),200);
  expect(await me(request,user)).toMatchObject({nombre:'Nombre nuevo',preferencias:['Museo','Parque'],pasaporte:user.pasaporte});
});
scenario(71,'perfil no expone hash de contraseña',async({request})=>{
  const user=await registerAndLogin(request); const profile=await me(request,user);
  expect(profile.email).toBe(user.email); expect(profile).not.toHaveProperty('password');
});
scenario(72,'verificación de contraseña acepta la clave del titular',async({request})=>{
  const user=await registerAndLogin(request);
  await status(await call(request,'post','/users/me/verify-password',user.token,{password:user.password}),200);
});
scenario(73,'cambio de contraseña real invalida credencial anterior',async({request})=>{
  const user=await registerAndLogin(request), password='NuevaClave123!';
  await status(await call(request,'put','/users/me',user.token,{currentPassword:user.password,password,passwordConfirmation:password}),200);
  await status(await login(request,user),401); await status(await login(request,user,password),200);
});
scenario(74,'baja lógica de cuenta impide nuevo login',async({request})=>{
  const user=await registerAndLogin(request);
  await status(await call(request,'delete','/users/me',user.token),200);
  await status(await login(request,user),410);
});
scenario(75,'admin bloquea y reactiva una cuenta',async({request})=>{
  const user=await registerAndLogin(request),admin=await loginAsAdmin(request);
  await status(await call(request,'patch','/users/'+user.id+'/estado',admin,{estado:'BLOQUEADO',motivo:'Prueba E2E'}),200);
  await status(await login(request,user),403);
  await status(await call(request,'patch','/users/'+user.id+'/estado',admin,{estado:'ACTIVO'}),200);
  await status(await login(request,user),200);
});
scenario(76,'viajero no accede a administración de boletos ni finanzas',async({request})=>{
  const user=await registerAndLogin(request);
  await status(await call(request,'get','/boletos/admin',user.token),403);
  await status(await call(request,'get','/pagos/admin/resumen',user.token),403);
  await status(await call(request,'get','/stats/panel',user.token),403);
});
scenario(77,'rutas rechazan precio fuera del rango de negocio',async({request})=>{
  const admin=await loginAsAdmin(request);
  await status(await call(request,'post','/rutas',admin,{from:'Quito',to:'Guayaquil',price:21,duration:8}),400);
});
scenario(78,'rutas guardan varias salidas con estado activo',async({request})=>{
  const admin=await loginAsAdmin(request), route=await createRoute(request,admin);
  expect(route.salidas).toEqual(expect.arrayContaining([expect.objectContaining({fecha:date,horaSalida:'08:00',activo:true})]));
  expect(route.salidas).toHaveLength(2);
});
scenario(79,'administrador crea, consulta y edita lugar turístico',async({request})=>{
  const admin=await loginAsAdmin(request),nombre='Museo E2E '+randomUUID();
  await status(await call(request,'post','/lugares-turisticos',admin,{nombre,ciudad:'Quito',direccion:'Centro Histórico',tipo:'Museo',precioEntrada:3}),201);
  const places=await (await status(await call(request,'get','/lugares-turisticos?ciudad=Quito'),200)).json();
  const place=places.find(p=>p.nombre===nombre); expect(place).toBeDefined();
  await status(await call(request,'put','/lugares-turisticos/'+place._id,admin,{precioEntrada:4}),200);
  expect(await (await status(await call(request,'get','/lugares-turisticos/'+place._id),200)).json()).toMatchObject({precioEntrada:4});
});
scenario(80,'administrador crea y elimina hotel del catálogo',async({request})=>{
  const admin=await loginAsAdmin(request),nombre='Hotel E2E '+randomUUID();
  await status(await call(request,'post','/hoteles',admin,{nombre,ciudad:'Quito',direccion:'Centro Histórico',precioPromedio:50}),201);
  const hotels=await (await status(await call(request,'get','/hoteles?ciudad=Quito'),200)).json();
  const hotel=hotels.find(h=>h.nombre===nombre); expect(hotel).toBeDefined();
  await status(await call(request,'delete','/hoteles/'+hotel._id,admin),204);
  await status(await call(request,'get','/hoteles/'+hotel._id),404);
});
scenario(81,'calificación fuera de escala se rechaza',async({request})=>{
  const user=await registerAndLogin(request); await status(await call(request,'post','/calificaciones',user.token,{...ratingData,calificacion:0}),400);
});
scenario(82,'otro viajero no puede modificar calificación ajena',async({request})=>{
  const a=await registerAndLogin(request),b=await registerAndLogin(request);
  const rating=await (await status(await call(request,'post','/calificaciones',a.token,ratingData),201)).json();
  await status(await call(request,'put','/calificaciones/'+rating._id,b.token,{calificacion:1}),403);
  const unchanged=await (await status(await call(request,'get','/calificaciones/'+rating._id,a.token),200)).json();
  expect(unchanged.calificacion).toBe(4);
});
scenario(83,'reservas persisten múltiples asientos y se aíslan por titular',async({request})=>{
  const {user,route}=await routeAndUser(request),other=await registerAndLogin(request);
  const id=await createReservation(request,user,route,[8,9]);
  expect((await reservations(request,user)).data).toEqual(expect.arrayContaining([expect.objectContaining({id,seatNumbers:expect.arrayContaining([8,9])})]));
  expect((await reservations(request,other)).data.some(r=>r.id===id)).toBe(false);
});
scenario(84,'reserva ajena no se cancela ni se reenvía',async({request})=>{
  const {user,route}=await routeAndUser(request),other=await registerAndLogin(request);
  const id=await createReservation(request,user,route);
  await status(await call(request,'delete','/reservas/'+id,other.token),403);
  await status(await call(request,'post','/boletos/'+id+'/reenviar-correo',other.token),403);
  expect((await reservations(request,user)).data).toEqual(expect.arrayContaining([expect.objectContaining({id,status:'reserved'})]));
});
scenario(85,'filtro real de reservas por fecha excluye otras salidas',async({request})=>{
  const {user,route}=await routeAndUser(request), id=await createReservation(request,user,route);
  expect((await reservations(request,user,'?fechaDesde='+date+'&fechaHasta='+date)).data).toEqual(expect.arrayContaining([expect.objectContaining({id})]));
  expect((await reservations(request,user,'?fechaHasta=2099-12-29')).data.some(r=>r.id===id)).toBe(false);
});
scenario(86,'asiento vendido no se ofrece y cancelación lo libera',async({request})=>{
  const {user,route}=await routeAndUser(request),id=await createReservation(request,user,route,[3]);
  expect((await available(request,route)).available).not.toContain(3);
  await status(await call(request,'delete','/reservas/'+id,user.token),200);
  expect((await available(request,route)).available).toContain(3);
});
scenario(87,'hold local persiste y bloquea a otro titular',async({request})=>{
  const {user,route}=await routeAndUser(request),other=await registerAndLogin(request);
  const result=await (await status(await hold(request,route,user.id,[4]),200)).json();
  expect(result._isFallback).toBe(true); expect((await holds(request,route)).holds).toEqual(expect.arrayContaining([expect.objectContaining({asiento:4,userId:user.id})]));
  await status(await hold(request,route,other.id,[4]),409);
});
scenario(88,'liberar hold devuelve disponibilidad real',async({request})=>{
  const {user,route}=await routeAndUser(request);
  const result=await (await status(await hold(request,route,user.id,[5]),200)).json();
  expect((await available(request,route)).available).not.toContain(5);
  await status(await call(request,'delete','/asientos/holds',null,{holdId:result.holdId,rutaId:route._id,fecha:date}),200);
  expect((await available(request,route)).available).toContain(5);
});
scenario(89,'hold supera límites de volumen y requiere razón social',async({request})=>{
  const {user,route}=await routeAndUser(request);
  await status(await hold(request,route,user.id,[1,2,3,4,5]),400);
  await status(await hold(request,route,user.id,Array.from({length:11},(_,i)=>i+1),{companyName:'Empresa E2E'}),400);
  expect((await holds(request,route)).holds).toHaveLength(0);
});
scenario(90,'dos solicitudes simultáneas no deben conseguir el mismo asiento',async({request})=>{
  const {user,route}=await routeAndUser(request),other=await registerAndLogin(request);
  const responses=await Promise.all([hold(request,route,user.id,[7]),hold(request,route,other.id,[7])]);
  expect(responses.map(r=>r.status()).sort()).toEqual([200,409]);
  expect((await holds(request,route)).holds.filter(h=>h.asiento===7)).toHaveLength(1);
});
