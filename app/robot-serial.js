// robot-serial.js — Comunicación por USB con el Xbot usando el protocolo "raw REPL" de MicroPython
// Se usa desde el proceso de Electron (main o renderer con nodeIntegration) vía require('./robot-serial.js')

const { SerialPort } = require('serialport');

const BAUD_RATE = 115200;
// Trozos de base64 por comando — margen de sobra para el buffer de entrada del ESP32-S3
const TAMANO_CHUNK = 200;
const TIMEOUT_MS = 8000;

// Devuelve la lista de puertos serie disponibles en el sistema
function listarPuertos() {
    return SerialPort.list();
}

function abrirPuerto(pathPuerto) {
    return new Promise((resolve, reject) => {
        const port = new SerialPort({ path: pathPuerto, baudRate: BAUD_RATE }, (err) => {
            if (err) reject(err);
        });
        port.on('open', () => resolve(port));
        port.on('error', reject);
    });
}

// Envía datos crudos y espera hasta que aparezca el patrón indicado en lo recibido, o hace timeout
function esperarPatron(port, patron) {
    return new Promise((resolve, reject) => {
        let buffer = '';
        const timer = setTimeout(() => {
            port.removeListener('data', onData);
            reject(new Error('Tiempo de espera agotado esperando respuesta del robot'));
        }, TIMEOUT_MS);

        function onData(data) {
            buffer += data.toString('binary');
            if (buffer.includes(patron)) {
                clearTimeout(timer);
                port.removeListener('data', onData);
                resolve(buffer);
            }
        }
        port.on('data', onData);
    });
}

// Entra en modo raw REPL (interrumpe cualquier ejecución en curso primero con Ctrl-C)
async function entrarRawRepl(port) {
    const espera = esperarPatron(port, 'raw REPL; CTRL-B to exit');
    port.write('\x03\x03\x01'); // Ctrl-C, Ctrl-C, Ctrl-A
    await espera;
}

async function salirRawRepl(port) {
    port.write('\x02'); // Ctrl-B: vuelve al REPL normal
    await new Promise((resolve) => setTimeout(resolve, 200));
}

// Reinicio suave: hace que el robot vuelva a ejecutar boot.py + main.py,
// que a su vez importará el program.py recién subido con el código nuevo
async function reiniciarRobot(port) {
    port.write('\x04'); // Ctrl-D en REPL normal = soft reset
    await new Promise((resolve) => setTimeout(resolve, 300));
}

// Ejecuta una porción de código en modo raw REPL y espera su resultado.
// En raw REPL las variables definidas en una llamada persisten para las siguientes,
// así que se puede ir construyendo el archivo en varias llamadas encadenadas.
async function ejecutarRaw(port, codigo) {
    const espera = esperarPatron(port, '\x04>');
    port.write(codigo + '\x04');
    const respuesta = await espera;

    // Formato de respuesta: OK<salida>\x04<error>\x04>
    const sinOK = respuesta.startsWith('OK') ? respuesta.slice(2) : respuesta;
    const partes = sinOK.split('\x04');
    const error = (partes[1] || '').trim();
    if (error.length > 0) {
        throw new Error(error);
    }
    return partes[0];
}

// Sube un archivo de texto al robot y lo guarda con el nombre indicado (p. ej. 'main.py')
async function subirArchivo(pathPuerto, nombreArchivo, contenido) {
    const port = await abrirPuerto(pathPuerto);

    try {
        await entrarRawRepl(port);
        const nombreEscapado = nombreArchivo.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        await ejecutarRaw(port, `import ubinascii\nf = open('${nombreEscapado}', 'wb')`);

        const base64 = Buffer.from(contenido, 'utf-8').toString('base64');
        for (let i = 0; i < base64.length; i += TAMANO_CHUNK) {
            const chunk = base64.slice(i, i + TAMANO_CHUNK);
            await ejecutarRaw(port, `f.write(ubinascii.a2b_base64('${chunk}'))`);
        }

        await ejecutarRaw(port, 'f.close()');
        await salirRawRepl(port);
        await reiniciarRobot(port);
    } finally {
        port.close();
    }
}

// Consulta el nombre configurado del robot, vía OTA_link._nombre_dispositivo()
async function obtenerNombre(pathPuerto) {
    const port = await abrirPuerto(pathPuerto);
    try {
        await entrarRawRepl(port);
        const salida = await ejecutarRaw(port, 'import OTA_link\nprint(OTA_link._nombre_dispositivo())');
        await salirRawRepl(port);
        return salida.trim();
    } finally {
        port.close();
    }
}

// Cambia el nombre configurado del robot, vía OTA_link.new_name()
async function renombrar(pathPuerto, nuevoNombre) {
    // Escapamos comillas simples y barras invertidas para no romper el literal de Python
    const nombreEscapado = nuevoNombre.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const port = await abrirPuerto(pathPuerto);
    try {
        await entrarRawRepl(port);
        await ejecutarRaw(port, `import OTA_link\nOTA_link.new_name('${nombreEscapado}')`);
        await salirRawRepl(port);
    } finally {
        port.close();
    }
}

module.exports = { listarPuertos, subirArchivo, obtenerNombre, renombrar };