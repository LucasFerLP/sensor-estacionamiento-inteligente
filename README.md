# Sensor de Estacionamiento Inteligente

Proyecto de **Integración Tecnológica** (Escuela Da Vinci, Tecnicatura en Análisis de Sistemas).
Alumnos: Hirzfeld Esteban · Fernandez Pico Lucas. Docente: Romero, Facundo Ivan.

Un Arduino UNO con un sensor ultrasónico HC-SR04 mide la distancia a un obstáculo mientras el conductor estaciona y avisa con 3 LEDs y un buzzer. Cada lectura se envía por USB a la PC, que la guarda en una base de datos **Supabase**. Una **página web** consulta esa base y muestra los datos.

```
 HC-SR04 ──► Arduino UNO ──► LEDs + buzzer          (respuesta en el entorno)
                 │
                 │ USB / Serial  "DATOS,12.35,PRECAUCION_MEDIA"
                 ▼
         puente_serial.py (PC) ──HTTP──► Supabase (tabla lecturas)
                                              │
                                              ▼
                                    web/index.html (panel de datos)
```

| Requisito del final | Dónde se cumple |
|---|---|
| Recuperar y cargar datos del entorno en una base de datos | `sensor_estacionamiento_1.ino` → `puente/puente_serial.py` → Supabase |
| Procesar datos en el microcontrolador y/o backend | El Arduino calcula la distancia y la zona; el puente decide qué lecturas se guardan |
| Efectuar respuestas en el entorno | LEDs (semáforo) y buzzer con pitido progresivo |
| Sistema web que recupera la información persistida | `web/index.html` |

## Estructura

```
sensor_estacionamiento_1/sensor_estacionamiento_1.ino   código del Arduino
puente/puente_serial.py                                 Serial → Supabase
puente/config.example.env                               plantilla de configuración
sql/supabase_schema.sql                                 tabla y permisos de la base
web/index.html                                          panel de datos (estructura)
web/css/estilos.css                                     diseño del panel
web/js/panel.js                                         lógica del panel (Supabase, gráfico, tabla)
web/config.js                                           URL y clave pública de Supabase
```

## Zonas de distancia

| Distancia | Zona | LED | Buzzer |
|---|---|---|---|
| > 20 cm | LIBRE | Verde | Silencio |
| 15–20 cm | PRECAUCION_LEVE | Amarillo | Pitido lento (800 ms) |
| 8–15 cm | PRECAUCION_MEDIA | Amarillo | Pitido medio (400 ms) |
| 4–8 cm | PELIGRO | Rojo | Pitido rápido (150 ms) |
| < 4 cm | PELIGRO_MAXIMO | Rojo | Sonido continuo |

## Conexiones

| Componente | Pin Arduino |
|---|---|
| HC-SR04 TRIG | 9 |
| HC-SR04 ECHO | 10 |
| HC-SR04 VCC / GND | 5V / GND |
| LED verde (con resistencia 150 Ω) | 4 |
| LED amarillo (con resistencia 150 Ω) | 3 |
| LED rojo (con resistencia 150 Ω) | 2 |
| Buzzer activo 5V | 8 |

Simulación en Tinkercad: https://www.tinkercad.com/things/3QLM8uE0mbZ-proxi-v1

## Cómo ponerlo en marcha

1. **Arduino:** abrir `sensor_estacionamiento_1/sensor_estacionamiento_1.ino` en el IDE de Arduino y subirlo a la placa (Arduino UNO).
2. **Base de datos:** crear un proyecto gratis en [supabase.com](https://supabase.com). En *SQL Editor*, pegar y ejecutar `sql/supabase_schema.sql`.
3. **Puente:**
   ```bash
   cd puente
   pip install -r requirements.txt
   copy config.example.env config.env   # completar SUPABASE_URL y SUPABASE_KEY
   python puente_serial.py
   ```
   El Monitor Serie del IDE tiene que estar cerrado, porque el puerto lo usa un programa a la vez.
4. **Web:** completar `web/config.js` con la misma URL y la clave pública, y abrir `web/index.html` en el navegador. También se puede publicar con GitHub Pages. Si `config.js` está vacío, el panel muestra datos de demostración simulados.

> La clave `anon`/`publishable` de Supabase es pública por diseño. Las políticas de la tabla solo permiten **leer e insertar** lecturas; nunca se debe usar la clave `service_role`.
