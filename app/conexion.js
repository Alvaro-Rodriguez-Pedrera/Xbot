// conexion.js — Módulo compartido de conexión con el robot (WiFi / USB)
// Se usa tanto en el editor Blockly (index.html) como en el editor MicroPython (python.html)
//
// La conexión real (servidor WiFi, puerto serie, qué robot está activo) vive en el proceso
// principal de Electron (main.js), no aquí. Esta página solo habla con él por IPC, así que
// la conexión sobrevive a la navegación entre selector.html / index.html / python.html, y
// solo desaparece cuando se cierra la app del todo.

(function () {
    var ipcRenderer = require('electron').ipcRenderer;

    var modo = 'wifi';
    var panelAbierto = false;
    var robotConectado = null; // caché local: { nombre, id, tipo: 'usb' | 'wifi' }
    var listenersConexion = [];

    function notificarCambioConexion() {
        listenersConexion.forEach(function (cb) { cb(robotConectado); });
    }

    // pedirTextoConexion(mensaje) — delega en window.pedirTexto() (dialogos.js) cuando está
    // disponible, manteniendo el modal propio como respaldo.
    function pedirTextoConexion(mensaje, valorInicial) {
        if (typeof window.pedirTexto === 'function') {
            return window.pedirTexto(mensaje, valorInicial);
        }
        return new Promise(function (resolve) {
            var fondo = document.createElement('div');
            fondo.setAttribute('data-xbot-modal', 'true');
            fondo.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.4);z-index:5000;display:flex;align-items:center;justify-content:center;';

            var caja = document.createElement('div');
            caja.style.cssText = 'background:var(--xbot-bg-elevada, white);border-radius:10px;padding:20px;width:320px;box-shadow:0 8px 24px var(--xbot-sombra, rgba(0,0,0,0.3));font-family:sans-serif;';

            var texto = document.createElement('p');
            texto.textContent = mensaje;
            texto.style.cssText = 'margin:0 0 12px 0;font-size:14px;color:var(--xbot-texto, #222);';

            var input = document.createElement('input');
            input.type = 'text';
            input.value = valorInicial || '';
            input.style.cssText = 'width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid var(--xbot-input-borde, #ccc);border-radius:6px;font-size:14px;margin-bottom:14px;background:var(--xbot-input-bg, white);color:var(--xbot-texto, #222);';

            var botones = document.createElement('div');
            botones.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';

            var btnCancelar = document.createElement('button');
            btnCancelar.textContent = 'Cancelar';
            btnCancelar.style.cssText = 'background:var(--xbot-boton-bg, #eee);color:var(--xbot-boton-texto, #222);border:none;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px;';

            var btnAceptar = document.createElement('button');
            btnAceptar.textContent = 'Aceptar';
            btnAceptar.style.cssText = 'background:#1D9E75;color:white;border:none;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px;';

            function cerrar(valor) {
                document.body.removeChild(fondo);
                resolve(valor);
            }

            btnCancelar.addEventListener('click', function () { cerrar(null); });
            btnAceptar.addEventListener('click', function () { cerrar(input.value); });
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') cerrar(input.value);
                if (e.key === 'Escape') cerrar(null);
            });

            botones.appendChild(btnCancelar);
            botones.appendChild(btnAceptar);
            caja.appendChild(texto);
            caja.appendChild(input);
            caja.appendChild(botones);
            fondo.appendChild(caja);
            document.body.appendChild(fondo);
            input.focus();
            input.select();
        });
    }

    function crearEstilos() {
        var css = `
            .xbot-conectar-wrap { position: relative; display: inline-block; }
            .xbot-conectar-btn {
                background: var(--xbot-boton-bg, #0f3460); color: var(--xbot-boton-texto, white); border: none;
                padding: 8px 14px; border-radius: 6px; font-size: 13px;
                cursor: pointer; display: flex; align-items: center; gap: 6px;
            }
            .xbot-conectar-btn.conectado { background: #1D9E75; color: white; }
            .xbot-panel {
                position: absolute; top: calc(100% + 8px); right: 0;
                background: #16213e; color: white; border-radius: 10px;
                padding: 16px; width: 300px; box-shadow: 0 8px 24px rgba(0,0,0,0.3);
                z-index: 1000; display: none; flex-direction: column; gap: 12px;
            }
            .xbot-panel.abierto { display: flex; }
            .xbot-tabs { display: flex; gap: 8px; }
            .xbot-tab {
                flex: 1; text-align: center; padding: 8px; border-radius: 6px;
                border: 2px solid #444; background: transparent; color: white;
                cursor: pointer; font-size: 13px;
            }
            .xbot-tab.activo { border-color: #1D9E75; background: #1D9E75; }
            .xbot-buscar-btn {
                background: #1D9E75; color: white; border: none; padding: 8px;
                border-radius: 6px; cursor: pointer; font-size: 13px;
            }
            .xbot-buscar-btn:hover { background: #17856a; }
            .xbot-lista-robots { display: flex; flex-direction: column; gap: 6px; }
            .xbot-robot-item {
                display: flex; justify-content: space-between; align-items: center;
                background: #0f3460; padding: 8px 12px; border-radius: 6px; font-size: 13px;
            }
            .xbot-robot-conectar-btn {
                background: #1D9E75; color: white; border: none; padding: 4px 10px;
                border-radius: 5px; cursor: pointer; font-size: 12px;
            }
            .xbot-status { color: #aaa; font-size: 12px; text-align: center; }
        `;
        var style = document.createElement('style');
        style.textContent = css;
        document.head.appendChild(style);
    }

    function crearPanel() {
        var wrap = document.createElement('div');
        wrap.className = 'xbot-panel';
        wrap.id = 'xbot-panel-conexion';
        wrap.innerHTML =
            '<div class="xbot-tabs">' +
                '<button class="xbot-tab activo" id="xbot-tab-wifi">📶 WiFi</button>' +
                '<button class="xbot-tab" id="xbot-tab-usb">🔌 USB</button>' +
            '</div>' +
            '<button class="xbot-buscar-btn" id="xbot-btn-buscar">🔍 Buscar robots</button>' +
            '<button class="xbot-buscar-btn" id="xbot-btn-renombrar" style="background:#0f3460;">✏️ Renombrar robot</button>' +
            '<div class="xbot-lista-robots" id="xbot-lista-robots"></div>' +
            '<p class="xbot-status" id="xbot-status">Pulsa buscar para encontrar robots en la red</p>';
        return wrap;
    }

    function mostrarRobot(nombre, id, tipo) {
        var lista = document.getElementById('xbot-lista-robots');
        var item = document.createElement('div');
        item.className = 'xbot-robot-item';
        item.innerHTML = '<span>' + nombre + '</span>' +
            '<button class="xbot-robot-conectar-btn">Conectar</button>';
        item.querySelector('button').addEventListener('click', function () {
            conectarRobot(nombre, id, tipo);
        });
        lista.appendChild(item);
    }

    function buscar() {
        document.getElementById('xbot-status').textContent = 'Buscando...';
        document.getElementById('xbot-lista-robots').innerHTML = '';

        if (modo === 'wifi') {
            // Da tiempo a que algún robot que ya esté escuchando el broadcast se conecte
            setTimeout(function () {
                ipcRenderer.invoke('xbot:buscar-wifi').then(function (robots) {
                    if (robots.length === 0) {
                        document.getElementById('xbot-status').textContent = 'Ningún robot se ha conectado todavía. Comprueba que esté encendido y en la misma red WiFi.';
                        return;
                    }
                    robots.forEach(function (r) {
                        var nombre = r.nombre + ' (' + r.id.slice(-5) + ')';
                        mostrarRobot(nombre, r.id, 'wifi');
                    });
                    document.getElementById('xbot-status').textContent = robots.length + ' robot(s) encontrado(s)';
                });
            }, 2500);
        } else {
            document.getElementById('xbot-status').textContent = 'Identificando dispositivos...';
            ipcRenderer.invoke('xbot:buscar-usb').then(function (puertos) {
                if (puertos.length === 0) {
                    document.getElementById('xbot-status').textContent = 'No se ha encontrado ningún puerto. ¿Está el robot conectado por cable?';
                    return;
                }
                puertos.forEach(function (p) {
                    mostrarRobot(p.nombre, p.id, 'usb');
                });
                document.getElementById('xbot-status').textContent = puertos.length + ' puerto(s) encontrado(s)';
            }).catch(function (err) {
                document.getElementById('xbot-status').textContent = 'Error buscando puertos: ' + err.message;
            });
        }
    }

    function seleccionarModo(tipo) {
        modo = tipo;
        document.getElementById('xbot-tab-wifi').classList.toggle('activo', tipo === 'wifi');
        document.getElementById('xbot-tab-usb').classList.toggle('activo', tipo === 'usb');
        document.getElementById('xbot-lista-robots').innerHTML = '';
        document.getElementById('xbot-status').textContent = tipo === 'wifi'
            ? 'Pulsa buscar para encontrar robots en la red'
            : 'Pulsa buscar para detectar robots por USB';
    }

    async function conectarRobot(nombre, id, tipo) {
        var robot = { nombre: nombre, id: id, tipo: tipo };
        await ipcRenderer.invoke('xbot:conectar', robot);
        robotConectado = robot;
        actualizarBoton();
        cerrarPanel();
        notificarCambioConexion();
    }

    async function renombrarRobotActual() {
        var avisar = typeof window.mostrarAviso === 'function'
            ? window.mostrarAviso
            : function (msg) { alert(msg); return Promise.resolve(); };

        if (!robotConectado) {
            await avisar('Primero conéctate a un robot para poder renombrarlo.');
            return;
        }

        var nuevoNombre = await pedirTextoConexion('Nuevo nombre para el robot:', robotConectado.nombre);
        if (!nuevoNombre || nuevoNombre.trim() === '') return;
        nuevoNombre = nuevoNombre.trim();

        try {
            await ipcRenderer.invoke('xbot:renombrar', nuevoNombre);
            robotConectado.nombre = nuevoNombre;
            actualizarBoton();
            notificarCambioConexion();
            await avisar('Robot renombrado a "' + nuevoNombre + '"');
        } catch (err) {
            await avisar('Error al renombrar: ' + err.message);
        }
    }

    function actualizarBoton() {
        var btn = document.getElementById('xbot-btn-conectar-texto');
        var btnWrap = document.getElementById('xbot-btn-conectar');
        if (!btn || !btnWrap) return;
        if (robotConectado) {
            btn.textContent = robotConectado.nombre;
            btnWrap.classList.add('conectado');
        } else {
            btn.textContent = 'Conectar robot';
            btnWrap.classList.remove('conectado');
        }
    }

    function togglePanel() {
        panelAbierto = !panelAbierto;
        document.getElementById('xbot-panel-conexion').classList.toggle('abierto', panelAbierto);
    }

    function cerrarPanel() {
        panelAbierto = false;
        var panel = document.getElementById('xbot-panel-conexion');
        if (panel) panel.classList.remove('abierto');
    }

    // API pública: inicializa el botón + menú desplegable dentro del contenedor indicado
    window.initConexionXbot = function (contenedorId) {
        crearEstilos();

        var contenedor = document.getElementById(contenedorId);
        contenedor.style.display = 'flex';
        contenedor.style.alignItems = 'center';
        contenedor.style.gap = '8px';

        // Botón de modo claro/oscuro — se apoya en tema.js, que ya debe estar
        // cargado en la página (se incluye como primer <script> en <head>)
        if (window.initBotonTema) {
            window.initBotonTema(contenedorId);
        }

        var wrap = document.createElement('div');
        wrap.className = 'xbot-conectar-wrap';

        var btn = document.createElement('button');
        btn.className = 'xbot-conectar-btn';
        btn.id = 'xbot-btn-conectar';
        btn.innerHTML = '🤖 <span id="xbot-btn-conectar-texto">Conectar robot</span>';
        btn.addEventListener('click', function (e) {
            e.stopPropagation();
            togglePanel();
        });

        var panel = crearPanel();

        wrap.appendChild(btn);
        wrap.appendChild(panel);
        contenedor.appendChild(wrap);

        document.getElementById('xbot-tab-wifi').addEventListener('click', function () { seleccionarModo('wifi'); });
        document.getElementById('xbot-tab-usb').addEventListener('click', function () { seleccionarModo('usb'); });
        document.getElementById('xbot-btn-buscar').addEventListener('click', buscar);
        document.getElementById('xbot-btn-renombrar').addEventListener('click', renombrarRobotActual);

        document.addEventListener('click', function (e) {
            if (panelAbierto && !wrap.contains(e.target)) {
                cerrarPanel();
            }
        });

        // Recuperar el estado real de conexión del proceso principal — así, si venías de
        // otro editor con un robot ya conectado, el botón lo refleja sin tener que reconectar
        ipcRenderer.invoke('xbot:robot-conectado').then(function (robot) {
            if (robot) {
                robotConectado = robot;
                actualizarBoton();
            }
            notificarCambioConexion();
        });
    };

    window.getRobotConectado = function () {
        return robotConectado;
    };

    window.enviarCodigoAlRobot = function (codigo) {
        return ipcRenderer.invoke('xbot:enviar-codigo', codigo);
    };

    window.cargarConfigWifi = function (redes) {
        return ipcRenderer.invoke('xbot:cargar-wifi-config', redes);
    };

    // guardarArchivoXbot(contenido, nombreSugerido, filtros) — abre el diálogo nativo
    // "Guardar como..." y escribe el contenido en la ruta elegida. Devuelve
    // { cancelado: true } si el usuario cierra el diálogo sin elegir nada, o
    // { cancelado: false, ruta } si se guardó correctamente.
    window.guardarArchivoXbot = function (contenido, nombreSugerido, filtros, ruta) {
        return ipcRenderer.invoke('xbot:guardar-archivo', {
            contenido: contenido,
            nombreSugerido: nombreSugerido,
            filtros: filtros,
            ruta: ruta
        });
    };

    // abrirArchivoXbot(filtros) — abre el diálogo nativo "Abrir archivo..." y
    // devuelve { cancelado: true } o { cancelado: false, ruta, contenido }.
    window.abrirArchivoXbot = function (filtros) {
        return ipcRenderer.invoke('xbot:abrir-archivo', { filtros: filtros });
    };

    // leerArchivoXbot(ruta) — lee un archivo por su ruta absoluta sin diálogo.
    // Devuelve { contenido }. Se usa para reabrir archivos recientes.
    window.leerArchivoXbot = function (ruta) {
        return ipcRenderer.invoke('xbot:leer-archivo', ruta);
    };

    // archivoExisteXbot(ruta) — true/false según si el archivo sigue en disco.
    window.archivoExisteXbot = function (ruta) {
        return ipcRenderer.invoke('xbot:archivo-existe', ruta);
    };

    // (La apertura de ventanas nuevas se sustituyó por el sistema de pestañas; ver pestanas.html)    // onConexionCambiada(cb) — registra un callback que se llama cada vez que cambia el
    // robot conectado (nombre, tipo, o al conectar/desconectar), y una vez de inmediato
    // con el estado actual. Útil para paneles fuera del propio botón, como el de
    // selector.html que necesita saber si hay un robot USB conectado para activarse.
    window.onConexionCambiada = function (cb) {
        listenersConexion.push(cb);
        cb(robotConectado);
    };
})();