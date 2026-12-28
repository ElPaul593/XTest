import { test, expect } from '@playwright/test';
import { setup, json, seen, openSeats, seat, choose, openAdmin, token, USER, RES, HOTEL, RID, DATE, routes } from './scenario-fixtures.js';

const scenario=(id,name,fn)=>test(`XT-E2E-${id} | ${name}`,fn);
const click=(page,name)=>page.getByRole('button',{name,exact:true}).click();
const pay=page=>page.getByRole('button',{name:/Pagar.*con PayPal/});
const login=async page=>{
  await page.goto('/login');
  await page.locator('#identificacion').fill('0999999999');
  await page.locator('#password').fill('ClaveE2E123!');
  await click(page,'Entrar');
};
const profile=async (page,edit=true)=>{
  const api=await setup(page);
  await page.goto('/profile');
  await expect(page.getByRole('heading',{name:'Mi Perfil'})).toBeVisible();
  if(edit) await click(page,'Editar Perfil');
  return api;
};
const recovery=async(page,success)=>{
  const api=await setup(page,{role:null,handlers:{
    'POST /auth/recovery/request':()=>json({recoveryId:'recovery-e2e',message:'Código enviado'}),
    'POST /auth/recovery/confirm':()=>success?json({ok:true}):json({error:'Código inválido o expirado.'},400)
  }});
  await page.goto('/recuperar-contrasena');
  await page.locator('#recovery-id').fill('0999999999');
  await page.locator('#recovery-email').fill(USER.email);
  await click(page,'Enviar código');
  await page.locator('#recovery-code').fill('123456');
  await page.locator('#recovery-password').fill('NuevaClave123!');
  await click(page,'Confirmar recuperación');
  await seen(api,'/auth/recovery/confirm','POST',c=>c.body.code==='123456');
};
const reset=async(page,valid=true)=>{
  const api=await setup(page,{role:null,handlers:{
    'GET /auth/reset-password/test-token':()=>json({valid}),
    'POST /auth/reset-password/test-token':()=>json({ok:true})
  }});
  await page.goto('/login?resetToken=test-token');
  return api;
};

scenario(16,'inicio de sesión correcto establece sesión y abre reservas',async({page})=>{
  await setup(page,{role:null}); await login(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading',{name:'Mis Reservas'})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('token'))).toBeTruthy();
});
scenario(17,'cerrar sesión elimina el token y protege la ruta',async({page})=>{
  await setup(page); await page.goto('/dashboard');
  await page.getByRole('button',{name:'Cerrar sesión',exact:true}).first().click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(()=>localStorage.getItem('token'))).toBeNull();
  await page.goto('/dashboard'); await expect(page).toHaveURL(/\/login$/);
});
for(const [id,path] of [[18,'admin'],[19,'agente']]){
  scenario(id,`usuario viajero no puede entrar al panel ${path}`,async({page})=>{
    await setup(page); await page.goto('/'+path);
    await expect(page).not.toHaveURL(new RegExp('/'+path+'$'));
    await expect(page.getByRole('heading',{name:'Mis Reservas'})).toBeVisible();
  });
}
scenario(20,'recuperar contraseña con código correcto',async({page})=>{
  await recovery(page,true); await expect(page.getByText('Cuenta recuperada exitosamente. Ya puedes iniciar sesión.')).toBeVisible();
  await click(page,'Ir a iniciar sesión'); await expect(page).toHaveURL(/\/login$/);
});
scenario(21,'recuperación informa código inválido',async({page})=>{
  await recovery(page,false); await expect(page.getByText('Código inválido o expirado.')).toBeVisible();
  await expect(page.locator('#recovery-code')).toBeVisible();
});
scenario(22,'enlace de restablecimiento inválido no permite cambiar clave',async({page})=>{
  await reset(page,false); await expect(page.getByRole('alert')).toContainText('no es válido');
  await expect(page.locator('#reset-new-password')).toHaveCount(0);
});
scenario(23,'enlace válido envía la nueva contraseña',async({page})=>{
  const api=await reset(page); await page.locator('#reset-new-password').fill('ClaveNueva123!');
  await page.locator('#reset-confirm-password').fill('ClaveNueva123!'); await click(page,'Cambiar contraseña');
  await seen(api,'/auth/reset-password/test-token','POST',c=>c.body.password==='ClaveNueva123!');
  await expect(page.locator('#reset-new-password')).toHaveCount(0);
});
scenario(24,'confirmación de contraseña diferente impide solicitud',async({page})=>{
  const api=await reset(page); await page.locator('#reset-new-password').fill('ClaveNueva123!');
  await page.locator('#reset-confirm-password').fill('OtraClave123!'); await click(page,'Cambiar contraseña');
  await expect(page.getByRole('alert')).toContainText('Las contraseñas no coinciden');
  expect(api.calls.filter(c=>c.method==='POST')).toHaveLength(0);
});
scenario(25,'registro duplicado muestra error del servicio',async({page})=>{
  await setup(page,{role:null,handlers:{'POST /auth/register':()=>json({error:'El correo ya está registrado'},409)}});
  await page.goto('/register'); await click(page,'Extranjeros');
  await page.getByLabel('Pasaporte').fill('E2E-PA-104928'); await page.getByLabel('País de Origen').selectOption('México');
  await page.getByLabel('Correo electrónico').fill('registro.e2e@example.com'); await page.getByLabel('Nombre',{exact:true}).fill('Alex');
  await page.getByLabel('Apellido').fill('Prueba'); await page.getByLabel('Teléfono').fill('5512345678'); await page.locator('#password').fill('clave-e2e-segura');
  await click(page,'Crear cuenta'); await expect(page.getByText(/El correo ya está registrado/)).toBeVisible();
});
scenario(26,'correo no verificado solicita confirmación antes de continuar',async({page})=>{
  await setup(page,{role:null,handlers:{'POST /auth/login':()=>json({token:token(),role:'user',email:USER.email,emailVerificado:false})}});
  await login(page); await expect(page.getByRole('heading',{name:'Confirma tu correo electrónico'})).toBeVisible();
  await click(page,'Lo haré luego'); await expect(page).toHaveURL(/\/dashboard$/);
});
scenario(27,'perfil muestra datos del titular',async({page})=>{
  await profile(page,false); await expect(page.getByText(USER.email,{exact:true})).toBeVisible();
});
scenario(28,'editar perfil envía nombre y muestra el cambio',async({page})=>{
  const api=await profile(page); await page.locator('#profile-nombre').fill('Nombre editado'); await click(page,'Guardar Cambios');
  await seen(api,'/users/me','PUT',c=>c.body.nombre==='Nombre editado');
  await expect(page.getByText('Nombre editado',{exact:true})).toBeVisible();
});
scenario(29,'documento y país de origen no se editan',async({page})=>{
  await profile(page); await expect(page.locator('#profile-cedula')).toBeDisabled(); await expect(page.locator('#profile-pais-origen')).toBeDisabled();
});
scenario(30,'actualizar preferencias selecciona Parque',async({page})=>{
  const api=await profile(page); await page.getByLabel('Parque',{exact:true}).check(); await click(page,'Guardar Cambios');
  await seen(api,'/users/me','PUT',c=>c.body.preferencias.includes('Parque'));
});
scenario(31,'cancelar edición descarta cambios sin enviar PUT',async({page})=>{
  const api=await profile(page); await page.locator('#profile-nombre').fill('No guardar'); await click(page,'Cancelar');
  await expect(page.getByText(USER.nombre,{exact:true})).toBeVisible(); expect(api.calls.some(c=>c.method==='PUT')).toBe(false);
});
scenario(32,'baja de cuenta exige confirmación explícita',async({page})=>{
  const api=await profile(page,false); await click(page,'Dar de baja mi cuenta');
  await expect(page.getByRole('heading',{name:'¿Dar de baja tu cuenta?'})).toBeVisible();
  await click(page,'Conservar mi cuenta'); expect(api.calls.some(c=>c.method==='DELETE')).toBe(false);
});
scenario(33,'mapa permite seleccionar varios asientos',async({page})=>{
  await openSeats(page); await choose(page,3); await expect(page.locator('.seat-chip')).toHaveCount(3);
  await expect(seat(page,3)).toHaveAttribute('aria-pressed','true');
});
scenario(34,'quitar asiento actualiza selección y precio',async({page})=>{
  const api=await openSeats(page); await choose(page,2); await click(page,'Quitar el asiento 2');
  await expect(page.locator('.seat-chip')).toHaveCount(1); await seen(api,'/pricing/calcular-precio','POST',c=>c.body.cantidad===1);
});
scenario(35,'asiento vendido no admite selección',async({page})=>{
  await openSeats(page,{handlers:{'GET /asientos/disponibles':()=>json({ok:true,total:40,available:[1,2,4]})}});
  await expect(seat(page,3)).toBeDisabled(); await expect(seat(page,3)).toHaveAccessibleName(/vendido/);
});
scenario(36,'límite de 10 asientos bloquea el undécimo',async({page})=>{
  // Viewport alto para que el carrito fijo no tape filas del bus durante esta comprobación del límite.
  await page.setViewportSize({width:1600,height:1100});
  await openSeats(page); await choose(page,10); await seat(page,11).click();
  await expect(page.locator('.seat-chip')).toHaveCount(10); await expect(page.getByRole('alert')).toContainText('Máximo 10 asientos');
});
scenario(37,'cinco asientos requieren razón social',async({page})=>{
  await openSeats(page); await choose(page,5);
  await expect(page.locator('#razon-social')).toBeVisible(); await expect(pay(page)).toBeDisabled();
  await page.locator('#razon-social').fill('Empresa de prueba'); await expect(pay(page)).toBeEnabled();
});
scenario(38,'dos asientos muestran descuento del servicio y total',async({page})=>{
  const api=await openSeats(page); await choose(page,2);
  await seen(api,'/pricing/calcular-precio','POST',c=>c.body.cantidad===2&&c.body.rutaId===RID);
  await expect(page.getByText('Descuento 5%',{exact:true})).toBeVisible(); await expect(page.locator('.pricing-total')).toContainText(/28[,.]50/);
});
scenario(39,'conflicto de bloqueo informa error y no crea orden',async({page})=>{
  const api=await openSeats(page,{handlers:{'POST /asientos/reservar':()=>json({error:'Asiento ocupado'},409)}});
  await choose(page,1); await pay(page).click(); await seen(api,'/asientos/reservar','POST');
  await expect(page.getByText(/Asiento ocupado/)).toBeVisible(); expect(api.baseCalls.some(c=>c.path==='/pagos/crear-orden')).toBe(false);
});
scenario(40,'regreso de checkout cancelado no captura orden',async({page})=>{
  const api=await setup(page); await page.goto('/seat-booking?orden=ORDER-E2E&estado=cancelada');
  await expect(page.getByRole('heading',{name:'Pago cancelado'})).toBeVisible(); expect(api.baseCalls.some(c=>c.path==='/pagos/capturar-orden')).toBe(false);
});
scenario(41,'pago en revisión no se anuncia como confirmado',async({page})=>{
  await setup(page,{handlers:{'POST /pagos/capturar-orden':()=>json({enRevision:true,asientos:[1],cobro:{valor:15}})}});
  await page.goto('/seat-booking?orden=ORDER-E2E&estado=aprobada'); await expect(page.getByRole('heading',{name:'Tu pago está en revisión'})).toBeVisible();
});
scenario(42,'captura fallida comunica error',async({page})=>{
  await setup(page,{handlers:{'POST /pagos/capturar-orden':()=>json({error:'Servicio de pago no disponible'},502)}});
  await page.goto('/seat-booking?orden=ORDER-E2E&estado=aprobada'); await expect(page.getByRole('heading',{name:'No pudimos confirmar el pago'})).toBeVisible();
});
scenario(43,'reservas filtran por fecha de viaje',async({page})=>{
  const api=await setup(page); await page.goto('/dashboard'); await expect(page.locator('.boleto-card')).toHaveCount(1);
  await page.getByLabel('Hasta',{exact:true}).fill('2099-12-29');
  await seen(api,'/reservas/mine','GET',c=>c.query.fechaHasta==='2099-12-29'); await expect(page.getByText('No hay reservas para las fechas de viaje seleccionadas.')).toBeVisible();
});
scenario(44,'boleto de reserva muestra QR',async({page})=>{
  await setup(page); await page.goto('/dashboard'); await click(page,'Ver QR'); await expect(page.getByRole('dialog',{name:'Tu boleto'})).toBeVisible();
});
scenario(45,'reenviar boleto invoca endpoint de la reserva',async({page})=>{
  const api=await setup(page); await page.goto('/dashboard'); await click(page,'Reenviar boleto por correo'); await seen(api,'/boletos/'+RES.id+'/reenviar-correo','POST');
});
scenario(46,'cancelar reserva confirmada actualiza listado',async({page})=>{
  const api=await setup(page); await page.goto('/dashboard'); await click(page,'Cancelar Reserva'); await click(page,'Sí, cancelar');
  await seen(api,'/reservas/'+RES.id,'DELETE'); await expect(page.locator('.boleto-card')).toHaveCount(0);
});
scenario(47,'mantener reserva no llama al servicio de cancelación',async({page})=>{
  const api=await setup(page); await page.goto('/dashboard'); await click(page,'Cancelar Reserva'); await click(page,'Mantener reserva');
  await expect(page.locator('.boleto-card')).toHaveCount(1); expect(api.calls.some(c=>c.method==='DELETE')).toBe(false);
});
scenario(48,'destino lista hoteles de la ciudad',async({page})=>{
  await setup(page); await page.goto('/destino?ciudad=Guayaquil'); await page.getByRole('button',{name:/Hoteles/}).click();
  await expect(page.locator('.item-card').filter({hasText:HOTEL.nombre})).toBeVisible();
});
scenario(49,'calificar hotel envía referencia del hotel',async({page})=>{
  const api=await setup(page); await page.goto('/destino?ciudad=Guayaquil'); await page.getByRole('button',{name:/Hoteles/}).click();
  await page.locator('.item-card').filter({hasText:HOTEL.nombre}).getByRole('button',{name:'Calificar y Recomendar'}).click();
  await page.getByLabel('Calificación (1-5 estrellas)').selectOption('5'); await page.getByLabel('Recomendación').fill('Bueno');
  await click(page,'Guardar'); await seen(api,'/calificaciones','POST',c=>c.body.tipo==='hotel'&&c.body.referencia===HOTEL._id&&c.body.calificacion===5);
});
scenario(50,'administración permite buscar usuarios',async({page})=>{
  const api=await openAdmin(page,'Usuarios'); await page.getByPlaceholder('Buscar por nombre/cédula…').fill('No coincide');
  await seen(api,'/users','GET',c=>Object.values(c.query).includes('No coincide'));
});
scenario(51,'administración filtra rutas por origen',async({page})=>{
  await openAdmin(page,'Rutas'); await page.getByLabel('Filtrar por origen').selectOption('Quito');
  await expect(page.getByRole('heading',{name:'Rutas (1 de 2)'})).toBeVisible();
});
scenario(52,'administración filtra lugares turísticos por búsqueda',async({page})=>{
  await openAdmin(page,'Lugares'); await page.getByPlaceholder('Buscar lugar...').fill('Malecón');
  await expect(page.getByRole('heading',{name:'Listado (1 de 2)'})).toBeVisible();
});

const boleto = {
  id: 'res-1',
  codigo: 'BOL-001',
  estado: 'ACTIVO',
  fecha: '2026-12-20',
  horaSalida: '10:00',
  asientos: [1, 2],
  pasajero: { nombre: 'Ana Pérez', documento: '0102030405', email: 'ana@example.com' },
  ruta: { id: 'ruta-1', from: 'Quito', to: 'Ambato' },
  total: 20,
  descuento: 10,
  abordaje: { verificadoEn: '2026-12-20T10:00:00Z', verificadoPor: 'Verificador' }
};

const respuesta = {
  data: [boleto],
  pagination: { page: 1, totalPages: 1, total: 1 },
  resumen: { boletos: 1, asientos: 2, activos: 1, abordados: 0, cancelados: 0, ingresos: 20 }
};



const stats = {
  general: {
    ingresos: 120,
    reservasActivas: 6,
    asientosVendidos: 8,
    pasajerosAbordados: 3,
    ticketPromedio: 20,
    precioPromedioAsiento: 15,
    tasaCancelacion: 5,
    reservasCanceladas: 1,
    totalReservas: 20,
    ahorroClientes: 4
  },
  porRuta: [
    { from: 'Quito', to: 'Ambato', asientos: 8, ingresos: 120, precio: 15 },
    { from: 'Quito', to: 'Cuenca', asientos: 0, ingresos: 0, precio: 12 }
  ],
  porDestino: [{ ciudad: 'Ambato', asientos: 8 }],
  porMes: [{ month: 12, year: 2026, ingresos: 120, reservas: 6 }],
  porDiaSemana: [{ dia: 2, asientos: 3 }],
  descuentos: [
    { porcentaje: 0.1, reservas: 2, ahorro: 4 },
    { porcentaje: 0, reservas: 4, ahorro: 0 }
  ],
  pagos: [
    { estado: 'PAGADO', cantidad: 5, total: 100 },
    { estado: 'EN_REVISION', cantidad: 1, total: 20 }
  ],
  catalogo: {
    porRango: [{ etiqueta: '$0–$25', rutas: 4 }],
    rutas: 10,
    precioPromedio: 15,
    rutasConVentas: 3,
    masBarata: { from: 'Quito', to: 'Ambato', precio: 10 },
    masCara: { from: 'Quito', to: 'Cuenca', precio: 30 }
  }
};


scenario(53,'administrador abre QR de boleto',async({page})=>{
  await openAdmin(page,'Boletos',{'GET /boletos/admin':()=>json(respuesta)});
  await expect(page.getByText('#BOL-001')).toBeVisible(); await page.getByRole('button',{name:/QR/}).click();
  await expect(page.getByRole('dialog',{name:'Tu boleto'})).toBeVisible();
});
scenario(54,'administrador consulta boletos cancelados',async({page})=>{
  const api=await openAdmin(page,'Boletos',{'GET /boletos/admin':({query})=>json(query.estado==='cancelado'?{...respuesta,data:[],pagination:{page:1,totalPages:1,total:0}}:respuesta)});
  await click(page,'Cancelados'); await seen(api,'/boletos/admin','GET',c=>c.query.estado==='cancelado');
  await expect(page.getByText('Ningún boleto coincide con los filtros.')).toBeVisible();
});
scenario(55,'administrador crea un verificador con ruta asignada',async({page})=>{
  const api=await openAdmin(page,'Verificadores',{'POST /users':()=>json({_id:'verificador-e2e',role:'VERIFICADOR'},201)});
  await page.getByLabel('Cédula',{exact:true}).fill('0102030405');
  await page.getByLabel('Nombre',{exact:true}).fill('María');
  await page.getByLabel('Apellido',{exact:true}).fill('Vera');
  await page.getByLabel('Correo',{exact:true}).fill('maria@example.com');
  await page.getByLabel('Teléfono',{exact:true}).fill('0912345678');
  await page.locator('input[autocomplete="new-password"]').fill('clave-e2e-segura');
  await page.getByPlaceholder('Buscar ruta para asignar (p. ej. Quito)').fill('Quito');
  await page.getByRole('button',{name:'Quito → Guayaquil'}).click();
  await expect(page.getByRole('button',{name:'Quitar Quito a Guayaquil'})).toBeVisible();
  await click(page,'Crear verificador');
  await seen(api,'/users','POST',c=>c.body.role==='VERIFICADOR'&&c.body.assignedRutas.includes(RID));
  await expect(page.getByText('Verificador creado',{exact:true})).toBeVisible();
});
scenario(56,'estadísticas cambian la métrica a ingresos',async({page})=>{
  await openAdmin(page,'Estadísticas',{'GET /stats/panel':()=>json(stats)});
  await click(page,'Ingresos'); await expect(page.getByRole('button',{name:'Ingresos',exact:true})).toHaveAttribute('aria-pressed','true');
});
scenario(57,'finanzas filtra el resumen por fechas',async({page})=>{
  const api=await openAdmin(page,'Finanzas',{'GET /pagos/admin/resumen':()=>json({ventas:{total:15,cantidad:1,ultimas:[]},pasarela:null}), 'GET /pagos/admin/pendientes':()=>json([])});
  await page.locator('#finanzas-desde').fill('2026-12-01'); await page.locator('#finanzas-hasta').fill('2026-12-31');
  await click(page,'Aplicar'); await seen(api,'/pagos/admin/resumen','GET',c=>c.query.from==='2026-12-01'&&c.query.to==='2026-12-31');
});
const verifierCases=[
  [58,'VERIFICADO','Boleto válido · puede abordar'],
  [59,'YA_VERIFICADO','Este boleto ya se usó'],
  [60,'CANCELADO','Boleto cancelado · no puede abordar']
];
for(const [id,estado,heading] of verifierCases){
  scenario(id,`verificador presenta resultado ${estado}`,async({page})=>{
    const api=await setup(page,{role:'verificador',handlers:{
      'POST /agente/verificar':()=>json({estado,mensaje:heading,pasajero:'Ana Pérez',ruta:{from:'Quito',to:'Guayaquil'},asientos:[1],fechaViaje:DATE})
    }});
    await page.goto('/agente'); await page.getByLabel('Código del boleto').fill('BOL-001'); await click(page,'Verificar');
    await seen(api,'/agente/verificar','POST',c=>c.body.codigo==='BOL-001'); await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible();
  });
}
