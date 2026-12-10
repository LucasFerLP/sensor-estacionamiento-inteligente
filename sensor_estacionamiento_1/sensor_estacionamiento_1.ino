// ============================================================
// PROYECTO: Sensor de Estacionamiento Inteligente
// ALUMNOS:  Hirzfeld Esteban | Fernandez Pico Lucas
// DOCENTE:  Romero, Facundo Ivan
// ESCUELA:  Da Vinci — Tecnicatura en Análisis de Sistemas
// FECHA:    Junio 2026 (2do parcial) — Diciembre 2026 (final)
// ============================================================
//
// VERSIÓN EXAMEN FINAL:
// Además de responder en el entorno (LEDs + buzzer), cada
// lectura se envía por el puerto Serie (USB) con el formato:
//
//     DATOS,<distancia_cm>,<zona>      ej: DATOS,12.35,PRECAUCION_MEDIA
//
// Un script en Python (puente/puente_serial.py) lee esas líneas
// y las guarda en una base de datos Supabase. Una página web
// (web/index.html) consulta la base y muestra los datos.
// ============================================================

// ── DECLARACIÓN DE VARIABLES Y CONSTANTES ───────────────────
// Se utilizan constantes (const int) para identificar cada pin
// del Arduino. Esto facilita la lectura y el mantenimiento:
// si cambia un pin, solo se modifica en un lugar.

const int TRIG = 9;        // Pin de salida: dispara el pulso ultrasónico
const int ECHO = 10;       // Pin de entrada: recibe el eco del pulso
const int LED_VERDE = 4;   // Pin de salida: LED verde (zona libre)
const int LED_AMARILLO = 3;// Pin de salida: LED amarillo (zona de precaución)
const int LED_ROJO = 2;    // Pin de salida: LED rojo (zona de peligro)
const int BUZZER = 8;      // Pin de salida: buzzer activo 5V (alerta sonora)

// Distancia máxima que mide el HC-SR04 (en cm). Si el sensor no
// recibe eco (no hay obstáculo en rango) se informa este valor.
const float DISTANCIA_MAXIMA = 400.0;

// Tiempo máximo de espera del eco en microsegundos (~30 ms
// equivale a unos 5 metros). Evita que pulseIn() bloquee
// el programa 1 segundo entero cuando no hay eco.
const unsigned long TIMEOUT_ECO = 30000;

// No se utilizan librerías externas. Todas las funciones
// usadas (pinMode, digitalWrite, pulseIn, tone, noTone)
// son parte de la librería estándar de Arduino.


// ── FUNCIÓN setup() ─────────────────────────────────────────
// Se ejecuta UNA SOLA VEZ al encender o reiniciar el Arduino.
// Su propósito es configurar el hardware antes de que
// comience el ciclo principal del programa.

void setup() {

  // Configura el pin TRIG como SALIDA: el Arduino enviará
  // pulsos ultrasónicos a través de este pin.
  pinMode(TRIG, OUTPUT);

  // Configura el pin ECHO como ENTRADA: el Arduino recibirá
  // la señal de retorno del sensor HC-SR04.
  pinMode(ECHO, INPUT);

  // Configura los pines de los LEDs como SALIDAS: el Arduino
  // controlará el encendido y apagado de cada LED.
  pinMode(LED_VERDE, OUTPUT);
  pinMode(LED_AMARILLO, OUTPUT);
  pinMode(LED_ROJO, OUTPUT);

  // Configura el pin del buzzer como SALIDA: el Arduino
  // enviará señales de audio al buzzer.
  pinMode(BUZZER, OUTPUT);

  // Inicializa la comunicación serie a 9600 baudios.
  // Por este canal (cable USB) se envían las lecturas a la PC,
  // donde el script puente las guarda en la base de datos.
  // También se pueden ver en el Monitor Serie del IDE.
  Serial.begin(9600);
}


// ── FUNCIÓN PERSONALIZADA: medirDistancia() ─────────────────
// Genera un pulso ultrasónico y calcula la distancia
// al obstáculo en centímetros.
// Retorna: float con la distancia medida en cm.
// No recibe parámetros; usa las constantes TRIG y ECHO.

float medirDistancia() {

  // Asegura que el pin TRIG esté en LOW antes del pulso
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2); // Espera 2 microsegundos

  // Envía un pulso HIGH de 10 microsegundos al sensor
  // Este pulso activa la emisión de ondas ultrasónicas
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);

  // pulseIn() mide cuánto tiempo (en microsegundos) tarda
  // el pin ECHO en pasar de LOW a HIGH y volver a LOW.
  // Ese tiempo representa el viaje de ida y vuelta del sonido.
  // Si pasa TIMEOUT_ECO sin respuesta, devuelve 0.
  long duracion = pulseIn(ECHO, HIGH, TIMEOUT_ECO);

  // Sin eco = no hay obstáculo dentro del rango del sensor.
  // Se informa la distancia máxima (antes daba 0 cm y el
  // sistema lo tomaba por error como "peligro máximo").
  if (duracion == 0) {
    return DISTANCIA_MAXIMA;
  }

  // Fórmula de conversión:
  // velocidad del sonido = 0.034 cm/microsegundo
  // se divide por 2 porque el sonido hace el viaje de ida Y vuelta
  return duracion * 0.034 / 2;
}


// ── FUNCIÓN PERSONALIZADA: apagarLEDs() ─────────────────────
// Apaga los tres LEDs simultáneamente.
// Se llama al inicio de cada ciclo del loop() para asegurar
// que solo el LED correspondiente esté encendido.
// No recibe parámetros ni retorna valores.

void apagarLEDs() {
  digitalWrite(LED_VERDE, LOW);
  digitalWrite(LED_AMARILLO, LOW);
  digitalWrite(LED_ROJO, LOW);
}


// ── FUNCIÓN PERSONALIZADA: pitarConIntervalo(int intervalo) ──
// Emite un pitido corto y luego espera el tiempo indicado.
// Genera la sensación de urgencia progresiva: cuanto menor
// es el intervalo, más frecuentes son los pitidos.
//
// Parámetro:
//   intervalo (int): tiempo de silencio en milisegundos
//                    entre pitidos. A menor valor, más rápido.

void pitarConIntervalo(int intervalo) {

  // Activa el buzzer con una frecuencia de 1000 Hz
  tone(BUZZER, 1000);

  // Mantiene el sonido por 100 milisegundos
  delay(100);

  // Apaga el buzzer
  noTone(BUZZER);

  // Espera el tiempo de silencio indicado por el parámetro
  // Ejemplos: 800ms = pitido lento, 150ms = pitido rápido
  delay(intervalo);
}


// ── FUNCIÓN PERSONALIZADA: obtenerZona(float distancia) ─────
// Clasifica la distancia medida en una de las 5 zonas del
// sistema. Centraliza los umbrales en un solo lugar.
//
// Parámetro:
//   distancia (float): distancia medida en cm.
// Retorna: texto con el nombre de la zona (se guarda en la BD).

const char* obtenerZona(float distancia) {
  if (distancia > 20) return "LIBRE";             // > 20 cm
  if (distancia > 15) return "PRECAUCION_LEVE";   // 15 a 20 cm
  if (distancia > 8)  return "PRECAUCION_MEDIA";  // 8 a 15 cm
  if (distancia > 4)  return "PELIGRO";           // 4 a 8 cm
  return "PELIGRO_MAXIMO";                        // < 4 cm
}


// ── FUNCIÓN PERSONALIZADA: enviarDatos(distancia, zona) ─────
// Envía una lectura por el puerto Serie en formato CSV para
// que el script puente (Python) la guarde en Supabase.
//
// Formato:  DATOS,<distancia_cm>,<zona>
// Ejemplo:  DATOS,12.35,PRECAUCION_MEDIA
//
// El prefijo "DATOS" permite al script distinguir las
// lecturas de cualquier otro mensaje que llegue por Serie.

void enviarDatos(float distancia, const char* zona) {
  Serial.print("DATOS,");
  Serial.print(distancia, 2);   // distancia con 2 decimales
  Serial.print(",");
  Serial.println(zona);
}


// ── FUNCIÓN loop() ──────────────────────────────────────────
// Se ejecuta CONTINUAMENTE en un ciclo infinito.
// Contiene la lógica principal del sensor de estacionamiento:
// mide la distancia y activa los indicadores correspondientes.

void loop() {

  // Llama a medirDistancia() y guarda el resultado en cm
  float distancia = medirDistancia();

  // Clasifica la distancia en una zona y envía la lectura
  // por Serie hacia la PC (para guardarla en la base de datos)
  const char* zona = obtenerZona(distancia);
  enviarDatos(distancia, zona);

  // Apaga todos los LEDs antes de evaluar la distancia
  // Evita que varios LEDs estén encendidos al mismo tiempo
  apagarLEDs();

  // ── CONDICIONES DE DISTANCIA ─────────────────────────────
  // Se evalúan de mayor a menor distancia.
  // Solo se ejecuta el primer bloque cuya condición sea verdadera.

  if (distancia > 20) {
    // ZONA LIBRE: el obstáculo está lejos (más de 20 cm)
    // Enciende el LED verde y silencia el buzzer
    digitalWrite(LED_VERDE, HIGH);
    noTone(BUZZER);
    delay(200);

  } else if (distancia > 15) {
    // PRECAUCIÓN LEVE: entre 15 y 20 cm
    // Enciende el LED amarillo con pitido lento (800ms de pausa)
    digitalWrite(LED_AMARILLO, HIGH);
    pitarConIntervalo(800);

  } else if (distancia > 8) {
    // PRECAUCIÓN MEDIA: entre 8 y 15 cm
    // Enciende el LED amarillo con pitido medio (400ms de pausa)
    digitalWrite(LED_AMARILLO, HIGH);
    pitarConIntervalo(400);

  } else if (distancia > 4) {
    // PELIGRO: entre 4 y 8 cm
    // Enciende el LED rojo con pitido rápido (150ms de pausa)
    digitalWrite(LED_ROJO, HIGH);
    pitarConIntervalo(150);

  } else {
    // PELIGRO MÁXIMO: menos de 4 cm
    // Enciende el LED rojo y activa el buzzer de forma continua
    digitalWrite(LED_ROJO, HIGH);
    tone(BUZZER, 1000);
    delay(200);
  }

  // El loop() vuelve a empezar automáticamente
}
