import uasyncio
import socket
import ujson
import network
import machine

UDP_DISCOVERY_PORT = 41234
BUFFER_SIZE = 2048
CONFIG_FILE = "name.json"


def _mac_address():
    """MAC de la interfaz WiFi en formato AA:BB:CC:DD:EE:FF."""
    wlan = network.WLAN(network.STA_IF)
    mac_bytes = wlan.config('mac')
    return ':'.join('%02X' % b for b in mac_bytes)

def cargar_config():
    try:
        with open(CONFIG_FILE, "r") as f:
            config = ujson.load(f)
        return config["name"]
    except (OSError, ValueError, KeyError):
        return None

def _nombre_dispositivo():
    nombre_guardado = cargar_config()
    if nombre_guardado is None:
        mac = _mac_address()
        sufijo = mac.replace(':', '')[-4:]
        return "Xbot-%s" % sufijo
    else:
        return nombre_guardado

def new_name(name):
    newname = {"name": name}
    with open(CONFIG_FILE, "w") as f:
        ujson.dump(newname, f)

async def _esperar_broadcast_app():
    """Espera de forma NO bloqueante el mensaje UDP de descubrimiento.

    El socket se pone en modo no bloqueante (setblocking(False)): en
    vez de quedarse parado esperando datos, recvfrom() lanza un
    OSError inmediatamente si todavia no ha llegado nada. Aprovechamos
    ese error para ceder el control al event loop con sleep_ms y
    volver a intentarlo, en vez de bloquear el resto de tareas.

    Devuelve (ip_app, puerto_tcp_app).
    """
    udp_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    udp_sock.bind(('0.0.0.0', UDP_DISCOVERY_PORT))
    udp_sock.setblocking(False)

    while True:
        try:
            datos, direccion = udp_sock.recvfrom(BUFFER_SIZE)
        except OSError:
            # todavia no ha llegado nada (EAGAIN/EWOULDBLOCK):
            # cedemos el control a otras tareas y reintentamos
            await uasyncio.sleep_ms(100)
            continue

        ip_app = direccion[0]
        try:
            mensaje = ujson.loads(datos.decode('utf-8'))
        except ValueError:
            continue  # datos corruptos o no-JSON: ignorar y seguir escuchando

        if mensaje.get('tipo') == 'xbot-app' and 'puerto' in mensaje:
            udp_sock.close()
            return ip_app, mensaje['puerto']


async def _enviar_mensaje(writer, mensaje):
    """Envia un dict como JSON, precedido de 4 bytes con su longitud."""
    datos = ujson.dumps(mensaje).encode('utf-8')
    longitud = len(datos).to_bytes(4, 'big')
    writer.write(longitud + datos)
    await writer.drain()


async def _recibir_exactos(reader, n):
    """Lee exactamente n bytes del stream. Devuelve None si la
    conexion se cierra antes de completar la lectura.

    reader.read() es la version async de uasyncio: por dentro ya usa
    un socket no bloqueante, asi que cada await cede el control al
    event loop mientras espera datos, sin bloquear otras tareas.
    """
    datos = b''
    while len(datos) < n:
        trozo = await reader.read(n - len(datos))
        if not trozo:
            return None  # conexion cerrada por el otro lado
        datos += trozo
    return datos


async def _recibir_mensaje(reader):
    """Lee un mensaje con framing (4 bytes de longitud + JSON).
    Devuelve el dict decodificado, o None si la conexion se ha cerrado."""
    cabecera = await _recibir_exactos(reader, 4)
    if cabecera is None:
        return None
    longitud = int.from_bytes(cabecera, 'big')
    cuerpo = await _recibir_exactos(reader, longitud)
    if cuerpo is None:
        return None
    return ujson.loads(cuerpo.decode('utf-8'))


async def _conectar_con_app(ip_app, puerto_app):
    """Abre la conexion TCP hacia la app (de forma async, sin bloquear
    el event loop) y manda el mensaje de identificacion.

    Devuelve (reader, writer): los streams async de uasyncio para
    leer y escribir en esta conexion.
    """
    reader, writer = await uasyncio.open_connection(ip_app, puerto_app)

    identificacion = {
        "tipo": "identificacion",
        "nombre": _nombre_dispositivo(),
        "mac": _mac_address(),
    }
    await _enviar_mensaje(writer, identificacion)
    return reader, writer


def _procesar_mensaje(mensaje):
    """Actua segun el campo 'tipo' del mensaje recibido por TCP.

    No necesita ser async: escribir el archivo y reiniciar son
    operaciones que no tiene sentido interrumpir a medias.
    """
    tipo = mensaje.get('tipo')

    if tipo == 'codigo':
        nombre_archivo = mensaje['nombreArchivo']
        contenido = mensaje['contenido']
        with open(nombre_archivo, 'w') as f:
            f.write(contenido)
        _reiniciar_tras_subida()

    elif tipo == 'renombrar':
        new_name(mensaje['nombre'])
        # sin reinicio: el cambio de nombre no necesita recargar el programa

    # aqui se pueden anadir mas tipos de mensaje en el futuro
    # (listar programas, borrar programa, ping, etc.)


def _reiniciar_tras_subida():
    """Mismo soft-reset que ya se hace al subir un programa por USB.
    OJO: sustituye esta llamada por tu funcion de reset existente si
    no es un machine.reset() directo."""
    machine.reset()


async def iniciar_servidor_wifi():
    """Tarea principal: pensada para lanzarse con uasyncio.create_task()
    junto a las demas tareas de fondo (giroscopio, etc.).

    Espera a que la app aparezca en la red, se conecta, se identifica,
    y atiende sus mensajes indefinidamente sin bloquear el resto de
    tareas del robot mientras tanto.

    Si la conexion TCP se pierde (la app se cierra, se cae el WiFi,
    etc.), vuelve a esperar un nuevo broadcast en vez de terminar,
    para poder reconectar sin tener que reiniciar el robot.
    """
    while True:
        ip_app, puerto_app = await _esperar_broadcast_app()

        try:
            reader, writer = await _conectar_con_app(ip_app, puerto_app)
        except OSError:
            continue  # no se pudo conectar; volvemos a esperar broadcast

        try:
            while True:
                mensaje = await _recibir_mensaje(reader)
                if mensaje is None:
                    break  # la app cerro la conexion
                _procesar_mensaje(mensaje)
        finally:
            writer.close()
            await writer.wait_closed()