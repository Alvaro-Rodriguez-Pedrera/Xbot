const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const path = require('path')
const fs = require('fs')
const robotSerial = require('./robot-serial')
const robotWifiModule = require('./robot-wifi.js')

// El servidor WiFi y el robot conectado viven aquí, en el proceso principal,
// para que sobrevivan a la navegación entre selector.html / index.html / python.html.
// Solo desaparecen cuando se cierra la app del todo.
const servidorWifi = new robotWifiModule.ServidorWifiXbot()
servidorWifi.iniciar()

let robotConectado = null // { nombre, id, tipo: 'usb' | 'wifi' }

function createWindow() {
    const win = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false
        }
    })
    win.loadFile('selector.html')
}

app.whenReady().then(() => {
    createWindow()
})

app.on('window-all-closed', () => {
    servidorWifi.detener()
    if (process.platform !== 'darwin') {
        app.quit()
    }
})

// ---- IPC: la conexión con el robot vive aquí, no en cada página ----

ipcMain.handle('xbot:buscar-usb', async () => {
    const puertos = await robotSerial.listarPuertos()
    const resultado = []
    for (const p of puertos) {
        let nombre
        try {
            nombre = await robotSerial.obtenerNombre(p.path)
        } catch (err) {
            // No se pudo leer el nombre (puede no ser un Xbot, o estar ocupado)
            nombre = (p.manufacturer ? p.manufacturer + ' — ' : '') + p.path
        }
        resultado.push({ nombre: nombre, id: p.path })
    }
    return resultado
})

ipcMain.handle('xbot:buscar-wifi', async () => {
    return servidorWifi.listarRobots().map((r) => ({ nombre: r.nombre, id: r.mac }))
})

ipcMain.handle('xbot:conectar', async (event, robot) => {
    robotConectado = robot // { nombre, id, tipo }
})

ipcMain.handle('xbot:robot-conectado', async () => {
    return robotConectado
})

ipcMain.handle('xbot:enviar-codigo', async (event, codigo) => {
    if (!robotConectado) {
        throw new Error('No hay ningún robot conectado')
    }
    if (robotConectado.tipo === 'usb') {
        await robotSerial.subirArchivo(robotConectado.id, 'program.py', codigo)
    } else {
        await servidorWifi.enviarCodigo(robotConectado.id, 'program.py', codigo)
    }
})

ipcMain.handle('xbot:renombrar', async (event, nuevoNombre) => {
    if (!robotConectado) {
        throw new Error('No hay ningún robot conectado')
    }
    if (robotConectado.tipo === 'usb') {
        await robotSerial.renombrar(robotConectado.id, nuevoNombre)
    } else {
        await servidorWifi.renombrarRobot(robotConectado.id, nuevoNombre)
    }
    robotConectado.nombre = nuevoNombre
})

// redes: array de hasta 5 { ssid, password }, en orden de prioridad. Las que falten
// (o vengan vacías) se guardan como null, tal como espera el firmware del robot.
ipcMain.handle('xbot:cargar-wifi-config', async (event, redes) => {
    if (!robotConectado || robotConectado.tipo !== 'usb') {
        throw new Error('Conecta el robot por USB para poder cargar las redes WiFi')
    }

    const config = {}
    for (let i = 0; i < 5; i++) {
        const red = redes[i]
        if (red && red.ssid && red.ssid.trim() !== '') {
            config['ssid' + i] = red.ssid.trim()
            config['password' + i] = red.password || ''
        } else {
            config['ssid' + i] = null
            config['password' + i] = null
        }
    }

    const contenido = JSON.stringify(config, null, 2)
    await robotSerial.subirArchivo(robotConectado.id, 'config.json', contenido)
})

// ---- IPC: guardar/abrir archivos de proyecto en disco (diálogos nativos) ----
// Genérico: lo usan tanto el editor Blockly (proyectos .xbotblk) como el editor
// MicroPython (archivos .py), cada uno pasando su propio contenido/filtros.

ipcMain.handle('xbot:guardar-archivo', async (event, opciones) => {
    let rutaDestino = opciones.ruta

    if (!rutaDestino) {
        const ventana = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow()
        let resultado
        try {
            resultado = await dialog.showSaveDialog(ventana, {
                defaultPath: opciones.nombreSugerido || 'proyecto',
                filters: opciones.filtros || [{ name: 'Todos los archivos', extensions: ['*'] }]
            })
        } finally {
            if (ventana && !ventana.isDestroyed()) {
                ventana.focus()
                ventana.webContents.focus()
            }
        }

        if (resultado.canceled || !resultado.filePath) {
            return { cancelado: true }
        }
        rutaDestino = resultado.filePath
    }

    await fs.promises.writeFile(rutaDestino, opciones.contenido, 'utf-8')
    return { cancelado: false, ruta: rutaDestino }
})

ipcMain.handle('xbot:abrir-archivo', async (event, opciones) => {
    const ventana = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow()
    let resultado
    try {
        resultado = await dialog.showOpenDialog(ventana, {
            properties: ['openFile'],
            filters: (opciones && opciones.filtros) || [{ name: 'Todos los archivos', extensions: ['*'] }]
        })
    } finally {
        if (ventana && !ventana.isDestroyed()) {
            ventana.focus()
            ventana.webContents.focus()
        }
    }

    if (resultado.canceled || resultado.filePaths.length === 0) {
        return { cancelado: true }
    }

    const contenido = await fs.promises.readFile(resultado.filePaths[0], 'utf-8')
    return { cancelado: false, ruta: resultado.filePaths[0], contenido: contenido }
})

// xbot:leer-archivo — lee un archivo por su ruta absoluta, sin abrir el diálogo.
// Lo usa la lista de "Archivos recientes" para reabrir un proyecto con un clic.
ipcMain.handle('xbot:leer-archivo', async (event, ruta) => {
    const contenido = await fs.promises.readFile(ruta, 'utf-8')
    return { contenido }
})

// xbot:archivo-existe — comprueba si una ruta sigue existiendo, para marcar como
// "no encontrado" los recientes que se hayan movido o borrado del disco.
ipcMain.handle('xbot:archivo-existe', async (event, ruta) => {
    try {
        await fs.promises.access(ruta, fs.constants.F_OK)
        return true
    } catch (err) {
        return false
    }
})