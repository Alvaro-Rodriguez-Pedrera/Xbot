// robot-wifi.js — Comunicación por WiFi con el/los Xbot: la app anuncia su IP+puerto por
// broadcast UDP, y es el propio robot quien inicia la conexión TCP hacia la app (el robot
// nunca escucha en ningún puerto, solo hace de cliente saliente).
//
// Protocolo sobre TCP: cada mensaje va precedido de 4 bytes (uint32 big-endian) con la
// longitud del mensaje, seguido del mensaje en JSON codificado en UTF-8. Esto es necesario
// porque TCP es un flujo continuo sin fronteras entre mensajes (a diferencia de UDP, donde
// cada datagrama ya es una unidad completa).

const dgram = require('dgram');
const net = require('net');
const EventEmitter = require('events');

const UDP_PORT = 41234;   // Puerto donde el robot escucha el broadcast de la app
const TCP_PORT = 41235;   // Puerto donde la app escucha las conexiones entrantes de los robots
const INTERVALO_BROADCAST_MS = 2000;

class ServidorWifiXbot extends EventEmitter {
    constructor() {
        super();
        this.servidorTcp = null;
        this.socketUdp = null;
        this.intervaloBroadcast = null;
        this.robots = new Map(); // mac -> { nombre, mac, socket }
    }

    iniciar() {
        this._iniciarServidorTcp();
        this._iniciarBroadcastUdp();
    }

    detener() {
        if (this.intervaloBroadcast) clearInterval(this.intervaloBroadcast);
        if (this.socketUdp) this.socketUdp.close();
        if (this.servidorTcp) this.servidorTcp.close();
        this.robots.forEach((r) => r.socket.destroy());
        this.robots.clear();
    }

    listarRobots() {
        return Array.from(this.robots.values()).map((r) => ({ nombre: r.nombre, mac: r.mac }));
    }

    // Envía un archivo de código al robot identificado por su MAC
    async enviarCodigo(mac, nombreArchivo, contenido) {
        const robot = this.robots.get(mac);
        if (!robot) {
            throw new Error('Ese robot ya no está conectado');
        }
        const mensaje = JSON.stringify({ tipo: 'codigo', nombreArchivo: nombreArchivo, contenido: contenido });
        await this._enviarFrame(robot.socket, mensaje);
    }

    // Pide al robot que cambie su nombre configurado (llama a new_name() en el propio robot)
    async renombrarRobot(mac, nuevoNombre) {
        const robot = this.robots.get(mac);
        if (!robot) {
            throw new Error('Ese robot ya no está conectado');
        }
        const mensaje = JSON.stringify({ tipo: 'renombrar', nombre: nuevoNombre });
        await this._enviarFrame(robot.socket, mensaje);
        robot.nombre = nuevoNombre; // actualizamos localmente; el robot no tiene por qué reenviar la identificación
    }

    _enviarFrame(socket, textoUtf8) {
        return new Promise((resolve, reject) => {
            const datos = Buffer.from(textoUtf8, 'utf-8');
            const cabecera = Buffer.alloc(4);
            cabecera.writeUInt32BE(datos.length, 0);
            socket.write(Buffer.concat([cabecera, datos]), (err) => {
                if (err) reject(err); else resolve();
            });
        });
    }

    _iniciarServidorTcp() {
        this.servidorTcp = net.createServer((socket) => {
            let buffer = Buffer.alloc(0);
            let macRobot = null;

            socket.on('data', (chunk) => {
                buffer = Buffer.concat([buffer, chunk]);

                // Puede haber varios mensajes completos acumulados en el buffer, o solo uno a medias
                while (buffer.length >= 4) {
                    const longitud = buffer.readUInt32BE(0);
                    if (buffer.length < 4 + longitud) break; // aún no ha llegado el mensaje completo

                    const mensajeBuf = buffer.slice(4, 4 + longitud);
                    buffer = buffer.slice(4 + longitud);

                    const idRecibido = this._procesarMensaje(socket, mensajeBuf);
                    if (idRecibido) macRobot = idRecibido;
                }
            });

            socket.on('close', () => {
                if (macRobot && this.robots.has(macRobot)) {
                    this.robots.delete(macRobot);
                    this.emit('robotDesconectado', macRobot);
                }
            });

            socket.on('error', () => {
                // 'close' se dispara igualmente después de 'error', la limpieza ya está ahí
            });
        });

        this.servidorTcp.listen(TCP_PORT);
        this.servidorTcp.on('error', (err) => {
            console.error('[robot-wifi] Error en el servidor TCP:', err.message);
        });
    }

    // Devuelve la MAC si el mensaje era una identificación, o null en otro caso
    _procesarMensaje(socket, mensajeBuf) {
        let mensaje;
        try {
            mensaje = JSON.parse(mensajeBuf.toString('utf-8'));
        } catch (err) {
            return null; // mensaje corrupto o incompleto, se ignora
        }

        if (mensaje.tipo === 'identificacion' && mensaje.mac) {
            this.robots.set(mensaje.mac, { nombre: mensaje.nombre || mensaje.mac, mac: mensaje.mac, socket: socket });
            this.emit('robotConectado', { nombre: mensaje.nombre || mensaje.mac, mac: mensaje.mac });
            return mensaje.mac;
        }
        return null;
    }

    _iniciarBroadcastUdp() {
        this.socketUdp = dgram.createSocket('udp4');
        this.socketUdp.on('error', (err) => {
            console.error('[robot-wifi] Error en el broadcast UDP:', err.message);
        });
        this.socketUdp.bind(() => {
            this.socketUdp.setBroadcast(true);
        });

        const mensaje = Buffer.from(JSON.stringify({ tipo: 'xbot-app', puerto: TCP_PORT }));

        this.intervaloBroadcast = setInterval(() => {
            this.socketUdp.send(mensaje, 0, mensaje.length, UDP_PORT, '255.255.255.255');
        }, INTERVALO_BROADCAST_MS);
    }
}

module.exports = { ServidorWifiXbot, UDP_PORT, TCP_PORT };