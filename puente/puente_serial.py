"""
============================================================
 PUENTE SERIE -> SUPABASE
 Sensor de Estacionamiento Inteligente — Examen final
 Alumnos: Hirzfeld Esteban | Fernandez Pico Lucas
============================================================

 Qué hace:
   1. Abre el puerto serie (USB) donde está conectado el Arduino.
   2. Lee las líneas con formato  DATOS,<distancia_cm>,<zona>
   3. Guarda lecturas en la tabla "lecturas" de Supabase (API REST).

 Para no llenar la base con 5 lecturas por segundo, se guarda:
   - SIEMPRE que la zona cambia (ej: LIBRE -> PELIGRO), y
   - además una lectura cada INTERVALO_SEGUNDOS aunque no cambie.

 Si se corta internet, las lecturas quedan en una cola en memoria
 y se reintentan en el siguiente envío.

 Uso:
   1. Copiar config.example.env a config.env y completar los datos.
   2. Cerrar el Monitor Serie del IDE de Arduino (el puerto se usa
      de a un programa por vez).
   3. python puente_serial.py
============================================================
"""

import os
import re
import sys
import time
from datetime import datetime, timezone

import requests
import serial
from serial.tools import list_ports

# Usa los certificados de Windows en vez de la lista propia de Python.
# Necesario si un antivirus (ej. Avast) inspecciona las conexiones HTTPS.
try:
    import truststore
    truststore.inject_into_ssl()
except ImportError:
    pass

CARPETA = os.path.dirname(os.path.abspath(__file__))
ZONAS_VALIDAS = {
    "LIBRE",
    "PRECAUCION_LEVE",
    "PRECAUCION_MEDIA",
    "PELIGRO",
    "PELIGRO_MAXIMO",
}
MAX_COLA = 1000  # máximo de lecturas pendientes guardadas en memoria


# ── CONFIGURACIÓN ────────────────────────────────────────────
def cargar_config():
    """Lee config.env (formato CLAVE=valor). Las variables de entorno
    del sistema tienen prioridad sobre el archivo."""
    config = {}
    ruta = os.path.join(CARPETA, "config.env")
    if os.path.exists(ruta):
        with open(ruta, encoding="utf-8") as f:
            for linea in f:
                linea = linea.strip()
                if linea and not linea.startswith("#") and "=" in linea:
                    clave, valor = linea.split("=", 1)
                    config[clave.strip()] = valor.strip()
    for clave in ("SUPABASE_URL", "SUPABASE_KEY", "PUERTO", "BAUDIOS", "INTERVALO_SEGUNDOS"):
        if os.environ.get(clave):
            config[clave] = os.environ[clave]

    # Si no hay config.env, usa la misma URL y clave pública que la web
    # (web/config.js), así el proyecto funciona en otra PC sin configurar nada.
    if not config.get("SUPABASE_URL") or not config.get("SUPABASE_KEY"):
        ruta_web = os.path.join(CARPETA, "..", "web", "config.js")
        if os.path.exists(ruta_web):
            with open(ruta_web, encoding="utf-8") as f:
                texto = f.read()
            for clave in ("SUPABASE_URL", "SUPABASE_KEY"):
                encontrado = re.search(clave + r'\s*:\s*"([^"]+)"', texto)
                if encontrado and not config.get(clave):
                    config[clave] = encontrado.group(1)

    faltan = [c for c in ("SUPABASE_URL", "SUPABASE_KEY") if not config.get(c)]
    if faltan:
        sys.exit(f"Falta configurar {', '.join(faltan)} en puente/config.env")

    config["SUPABASE_URL"] = config["SUPABASE_URL"].rstrip("/")
    config["BAUDIOS"] = int(config.get("BAUDIOS") or 9600)
    config["INTERVALO_SEGUNDOS"] = float(config.get("INTERVALO_SEGUNDOS") or 5)
    return config


def detectar_puerto():
    """Busca un Arduino (original o clon CH340) entre los puertos COM."""
    for p in list_ports.comports():
        texto = f"{p.description} {p.manufacturer or ''}".lower()
        if any(x in texto for x in ("arduino", "ch340", "usb-serial", "usb serial")):
            return p.device
    return None


# ── LECTURA DEL ARDUINO ──────────────────────────────────────
def interpretar_linea(linea):
    """Convierte 'DATOS,12.35,PELIGRO' en (12.35, 'PELIGRO').
    Devuelve None si la línea no es una lectura válida."""
    partes = linea.strip().split(",")
    if len(partes) != 3 or partes[0] != "DATOS":
        return None
    try:
        distancia = float(partes[1])
    except ValueError:
        return None
    zona = partes[2].strip()
    if zona not in ZONAS_VALIDAS or distancia < 0:
        return None
    return distancia, zona


# ── ENVÍO A SUPABASE ─────────────────────────────────────────
def enviar(config, filas):
    """Inserta una lista de lecturas en Supabase. True si salió bien."""
    url = f"{config['SUPABASE_URL']}/rest/v1/lecturas"
    headers = {
        "apikey": config["SUPABASE_KEY"],
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }
    # La clave "anon" clásica es un JWT (empieza con "eyJ") y también va
    # en Authorization. La nueva "sb_publishable_..." solo va en apikey.
    if config["SUPABASE_KEY"].startswith("eyJ"):
        headers["Authorization"] = f"Bearer {config['SUPABASE_KEY']}"
    try:
        r = requests.post(url, json=filas, headers=headers, timeout=10)
    except requests.RequestException as e:
        print(f"  ! Sin conexión con Supabase ({e.__class__.__name__}). Se reintenta luego.")
        return False
    if r.status_code >= 300:
        print(f"  ! Supabase respondió {r.status_code}: {r.text[:200]}")
        return False
    return True


def abrir_serie(puerto, baudios):
    s = serial.Serial(puerto, baudios, timeout=2)
    time.sleep(2)  # el Arduino se reinicia al abrir el puerto
    s.reset_input_buffer()
    return s


def main():
    config = cargar_config()
    puerto = config.get("PUERTO") or detectar_puerto()
    if not puerto:
        sys.exit("No se encontró el Arduino. Conectalo o poné PUERTO=COMx en config.env")

    print(f"Puente iniciado — puerto {puerto} a {config['BAUDIOS']} baudios")
    print(f"Guardando en {config['SUPABASE_URL']} (cambio de zona o cada "
          f"{config['INTERVALO_SEGUNDOS']:g} s). Ctrl+C para salir.\n")

    cola = []             # lecturas pendientes de subir
    ultima_zona = None
    ultimo_guardado = 0.0
    conexion = None

    while True:
        try:
            if conexion is None:
                conexion = abrir_serie(puerto, config["BAUDIOS"])
                print(f"Conectado a {puerto}.")

            linea = conexion.readline().decode("utf-8", errors="replace")
            dato = interpretar_linea(linea)
            if dato is None:
                continue
            distancia, zona = dato

            ahora = time.monotonic()
            cambio_zona = zona != ultima_zona
            if not cambio_zona and ahora - ultimo_guardado < config["INTERVALO_SEGUNDOS"]:
                continue

            cola.append({
                "creado_en": datetime.now(timezone.utc).isoformat(),
                "distancia_cm": round(distancia, 2),
                "zona": zona,
            })
            del cola[:-MAX_COLA]
            motivo = "cambio de zona" if cambio_zona else "periódica"
            ultima_zona, ultimo_guardado = zona, ahora

            if enviar(config, cola):
                print(f"[{datetime.now():%H:%M:%S}] {distancia:7.2f} cm  {zona:<17} "
                      f"guardada ({motivo}{', +' + str(len(cola) - 1) + ' pendientes' if len(cola) > 1 else ''})")
                cola.clear()

        except serial.SerialException as e:
            print(f"  ! Se perdió el puerto {puerto} ({e}). Reintentando en 3 s...")
            if conexion:
                conexion.close()
            conexion = None
            time.sleep(3)
        except KeyboardInterrupt:
            print("\nPuente detenido.")
            if cola:
                print(f"Subiendo {len(cola)} lecturas pendientes...")
                enviar(config, cola)
            if conexion:
                conexion.close()
            break


if __name__ == "__main__":
    main()
