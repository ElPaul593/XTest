# Trazabilidad de los 93 criterios de Playwright

La columna de pruebas usa la numeración XT-E2E, salvo COMP, que corresponde a XT-COMP. Los números identifican las comprobaciones implementadas. El resultado de cada ejecución se consulta en el informe de GitHub Actions del mismo commit.

| N.º | Criterio | Pruebas | Alcance observado |
|---:|---|---|---|
| **1** | **Autenticación y registro** | | |
| 01 | Cédula ecuatoriana | 91 | Dígito correcto, incorrecto y duplicado |
| 02 | Pasaporte | 11, 61 | Formulario, persistencia e inicio de sesión |
| 03 | Duplicados | 25, 65, 66, 91 | Correo y documentos |
| 04 | Datos requeridos y formatos | 68, 92 | Validación del servidor |
| 05 | Acceso desde la interfaz | 03, 16, 61 | Rechazo y sesión válida |
| 06 | Registro y acceso con Google | 98, 130 | Identidad y botón simulados, cuenta local real |
| 07 | Verificación y reenvío | 26, 93 | Espera y consumo único en buzón aislado |
| 08 | Recuperación con código | 20, 21, 94 | Reactivación y rechazo de código usado |
| 09 | Restablecimiento por enlace | 22–24, 95, 96 | Válido, usado y vencido |
| 10 | Salida y permisos | 02, 17–19, 109 | Sesión y paneles |
| **2** | **Perfil** | | |
| 11 | Ver datos | 27, 71 | Perfil y campos privados |
| 12 | Editar datos | 28, 31, 70, 97 | Nombre, correo y teléfono |
| 13 | Preferencias | 30, 70, 131 | Persistencia y efecto en recomendaciones |
| 14 | Contraseña | 72, 73, 97 | Clave actual correcta e incorrecta |
| 15 | Documento de identidad | 29, 131 | Campo de solo lectura y pasaporte conservado |
| 16 | Baja de cuenta | 32, 74, 94 | Confirmación, denegación y recuperación |
| **3** | **Rutas y mapas** | | |
| 17 | Origen, destino y provincia | 04, 08 | Filtros de búsqueda |
| 18 | Horarios | 09, 78 | Salidas activas y propagación de la selección |
| 19 | Salidas inactivas y pasadas | 09, 105 | Selector y rechazo de la orden de compra |
| 20 | Vista lateral | 05, 09 | Panel del trayecto |
| 21 | Terminales, duración y llegada | 09, 119 | Nombres, direcciones y hora estimada |
| 22 | Sin resultados o sin mapa | 10, 119, 120 | Error de consulta y alternativa sin mapa |
| **4** | **Asientos y concurrencia** | | |
| 23 | Seleccionar y quitar | 33, 34 | Varios asientos |
| 24 | Vendidos y bloqueados | 35, 86, 87, 121, 133, 134 | Rechazo de reventa con HTTP 409 y asiento vendido tras vencer el bloqueo local |
| 25 | Bloqueo temporal | 87, 101, 121, 133 | Vencimiento y cuenta regresiva |
| 26 | Liberación | 88, 101, 133 | Manual y por vencimiento inducido |
| 27 | Usuarios simultáneos | 90, 133, 134 | Peticiones concurrentes y dos sesiones de navegador con recarga del mapa |
| 28 | Aislamiento | 102 | Misma numeración en fechas y rutas distintas |
| 29 | Duplicación | 105, 121, COMP-02 | Carrito y orden |
| 30 | Máximo de diez | 36, 89 | Interfaz a 1600 × 1100 y API |
| 31 | Razón social desde cinco | 37, 89 | Interfaz y API |
| 32 | Respaldo de Seat API | 87, 88, 101 | MongoDB local con servicio externo indisponible |
| **5** | **Precios y pagos** | | |
| 33 | Precio decimal | 100, 127 | Edición y cálculo en centavos |
| 34 | Descuentos | 38, 100 | 5 % con dos, 7 % con tres, 10 % con cuatro a seis en el respaldo local |
| 35 | Importe del carrito y de la orden | 103, 117, 118 | USD 28,50 por dos asientos, proveedor simulado |
| 36 | Compra aprobada | 15, 103, 117, 134, COMP-03 | Checkout local, reserva y PDF |
| 37 | Pago cancelado | 40, 118, COMP-04 | Sin captura ni reserva |
| 38 | Fallos de creación y captura | 39, 41, 42, 105, 122 | Mensajes y estado persistido |
| 39 | Captura repetida | 103 | Reintento secuencial, una reserva y un correo |
| 40 | Orden ajena | 104 | Rechazo y posterior captura por su titular |
| **6** | **Reservas y boletos** | | |
| 41 | Mis reservas tras la compra | 103, 117, 134 | Titular, listado y QR |
| 42 | Reserva rápida | 117, 118 | Recorrido desde el panel del viajero |
| 43 | Intervalo de fechas | 43, 85 | Vista y consulta a MongoDB |
| 44 | Detalle y QR | 44, 117, COMP-05 | Diálogo del boleto confirmado |
| 45 | Reenvío | 45, 103 | Destinatario y adjunto |
| 46 | Confirmación de cancelación | 46, 47, COMP-05 | Confirmar o conservar |
| 47 | Disponibilidad e historial | 62, 86 | Estado cancelado y asiento libre |
| 48 | Reserva de otro titular | 83, 84, 111 | Cancelación y reenvío denegados. No existe PUT de edición |
| **7** | **Turismo** | | |
| 49 | Hoteles y lugares por destino | 06, 48, 80, 128 | Catálogo y vista de viajero |
| 50 | Calificar atractivos y hoteles | 12, 49, 81, 132 | Envío y validación de escala |
| 51 | Actualizar y eliminar votos | 64, 82, 132 | Persistencia y titularidad |
| 52 | Recomendaciones generadas | 07, 99, 131 | Lugares y votos almacenados |
| 53 | Preferencias nacionales y extranjeras | 13, 14, 99, 131 | Orden provincial y global con preferencias opuestas |
| 54 | Consulta fallida o vacía | 123, 132 | El fallo de hoteles se presenta como lista vacía |
| **8** | **Administración de usuarios** | | |
| 55 | Crear desde el panel | 125 | Alta y consulta |
| 56 | Editar y asignar rol | 109, 125 | Rol efectivo al iniciar sesión |
| 57 | Bloquear y reactivar | 75, 115, 125 | Efecto en acceso y sesión |
| 58 | Baja administrativa | 125, 126 | Eliminación sin actividad y bloqueo con historial |
| 59 | Búsqueda, filtros y paginación | 50, 124, 125 | Cambio de página y filtro por estado |
| 60 | Acceso del viajero | 18, 76 | Panel y API denegados |
| **9** | **Administración de rutas y lugares** | | |
| 61 | Alta, lectura, edición y eliminación de ruta | 63, 127 | Interfaz y API |
| 62 | Alta y modificación de horarios | 78, 100, 127 | Calendario y persistencia |
| 63 | Decimales y fechas | 77, 100, 105, 127 | Rango, salida incompleta y compra fuera de plazo |
| 64 | Búsqueda y filtros de rutas | 51, 127 | Origen y destino |
| 65 | Gestión de lugares | 52, 79, 128 | Alta, consulta, edición y eliminación |
| 66 | Reflejo de cambios | 127, 128 | Catálogo público y segundo navegador de viajero |
| **10** | **Administración de boletos** | | |
| 67 | Pasajero, documento o ruta | 114, 129 | Consulta y búsqueda desde panel |
| 68 | Fecha y estado | 54, 114, 129 | Filtrado positivo y negativo |
| 69 | Visualizar QR | 53 | Diálogo administrativo |
| 70 | Marcar abordaje | 110, 129 | Cambio y reversión |
| 71 | Reenvío administrativo | 114, 129 | Correo capturado con PDF |
| 72 | Cancelar boleto | 114, 129 | Cambio de estado y retiro de acciones |
| **11** | **Verificación y abordaje** | | |
| 73 | Alta de verificador | 55, 109 | Formulario y cuenta persistida |
| 74 | Modificar asignaciones | 109 | Visibilidad en la misma sesión |
| 75 | Acceso del verificador | 109, 113 | Inicio de sesión y panel |
| 76 | Escanear QR | 113 | Vídeo sintético, lector real y una única verificación |
| 77 | Introducir código | 58, 110 | Entrada manual y estado persistido |
| 78 | Inexistente, cancelado o usado | 59, 60, 110, 111 | Respuestas diferenciadas |
| 79 | Fecha o ruta distinta | 112 | La aplicación avisa y registra el abordaje |
| 80 | Ocupación del bus | 110, 113 | Mapa y progreso del viaje |
| 81 | Marcar y desmarcar | 110, 129 | Dos asientos para una reserva y recuentos |
| **12** | **Estadísticas y finanzas** | | |
| 82 | Datos conocidos | 116 | Una compra, dos asientos e ingreso de USD 28,50 |
| 83 | Intervalo de fechas | 57, 116 | Estadística por creación, ventas por fecha del viaje |
| 84 | Cambio de métrica | 56, 116 | Asientos e ingresos |
| 85 | Series y gráficos | 116 | Ruta, destino, ingreso y tabla mensual |
| 86 | Movimientos de pasarela | 108 | Ingresos, comisiones y retiros sintéticos |
| 87 | Aprobar y rechazar | 106, 107 | Pendientes preparados y decisión única por API |
| 88 | Conciliación | 103, 116–118 | Total, orden, reserva y efecto de cancelación |
| **13** | **Permisos y compatibilidad** | | |
| 89 | Cuatro roles | 18, 19, 67, 76, 109 | Viajero, administrador, agente y verificador |
| 90 | Sesión inválida o vencida | 69, 115 | Token inválido, expirado y cuenta bloqueada |
| 91 | Aislamiento de titulares | 82–84, 87, 104, 133, 134 | Calificación, reserva, bloqueo y cobro |
| 92 | Navegadores adicionales | COMP-01 a COMP-05 | Firefox y WebKit de escritorio |
| 93 | Tamaño móvil | COMP-01 a COMP-05 | Acceso, reservas, carrito, compra aprobada o cancelada, QR y cancelación de la reserva en dos perfiles emulados |

## Límites de interpretación

Los 93 puntos se refieren a criterios funcionales y de compatibilidad. No equivalen a 93 pruebas de navegador independientes. El criterio 19 corresponde al proceso de compra. El 48 no implica que se pueda cambiar el asiento de una reserva confirmada. El 79 documenta un aviso y no demuestra que se impida abordar. La compatibilidad se limita a cinco flujos con API simulada. La [guía de ejecución](README.md) identifica los proveedores simulados y la evidencia disponible.
