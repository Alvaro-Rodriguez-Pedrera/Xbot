// recientes.js — Utilidades compartidas por selector.html, blockly.html y python.html:
//   · Lista de archivos recientes (con su modo: Blockly o MicroPython).
//   · Borradores de autoguardado, para no perder el trabajo si se cierra la app
//     o se cambia de modo sin guardar.
//   · Traspaso de datos entre páginas (por ejemplo, el código generado en Blockly
//     que se abre directamente en el editor MicroPython).
// Todo se guarda en localStorage: no toca el disco y sobrevive a cerrar la app.

(function () {
    var CLAVE_RECIENTES = 'xbot:recientes';
    var CLAVE_BORRADOR = 'xbot:borrador:';
    var CLAVE_TRASPASO = 'xbot:traspaso:';
    var MAX_RECIENTES = 10;

    // ------------------------------------------------------------------
    // Utilidades internas
    // ------------------------------------------------------------------

    function leerJSON(clave, porDefecto) {
        try {
            var texto = localStorage.getItem(clave);
            if (!texto) return porDefecto;
            var datos = JSON.parse(texto);
            return datos === null || datos === undefined ? porDefecto : datos;
        } catch (err) {
            return porDefecto;
        }
    }

    function escribirJSON(clave, valor) {
        try {
            localStorage.setItem(clave, JSON.stringify(valor));
        } catch (err) {
            // Sin espacio o localStorage deshabilitado: se ignora sin romper la app.
        }
    }

    function borrarClave(clave) {
        try {
            localStorage.removeItem(clave);
        } catch (err) { /* ignorar */ }
    }

    function nombreDesdeRuta(ruta) {
        if (!ruta) return '';
        var partes = String(ruta).split(/[\\/]/);
        return partes[partes.length - 1] || String(ruta);
    }

    function carpetaDesdeRuta(ruta) {
        if (!ruta) return '';
        var texto = String(ruta);
        var corte = Math.max(texto.lastIndexOf('\\'), texto.lastIndexOf('/'));
        return corte > 0 ? texto.slice(0, corte) : '';
    }

    function modoDesdeRuta(ruta) {
        var nombre = nombreDesdeRuta(ruta).toLowerCase();
        if (/\.xbotblk$/.test(nombre)) return 'blockly';
        if (/\.py$/.test(nombre)) return 'python';
        return 'python';
    }

    function etiquetaModo(modo) {
        return modo === 'blockly' ? 'Blockly' : 'MicroPython';
    }

    function iconoModo(modo) {
        return modo === 'blockly' ? '🧩' : '🐍';
    }

    function paginaDeModo(modo) {
        return modo === 'blockly' ? 'blockly.html' : 'python.html';
    }

    function haceCuanto(fechaMs) {
        if (!fechaMs) return '';
        var segundos = Math.max(0, Math.floor((Date.now() - fechaMs) / 1000));
        if (segundos < 60) return 'hace un momento';
        var minutos = Math.floor(segundos / 60);
        if (minutos < 60) return 'hace ' + minutos + ' min';
        var horas = Math.floor(minutos / 60);
        if (horas < 24) return 'hace ' + horas + ' h';
        var dias = Math.floor(horas / 24);
        if (dias === 1) return 'ayer';
        if (dias < 7) return 'hace ' + dias + ' días';
        var fecha = new Date(fechaMs);
        return fecha.toLocaleDateString();
    }

    window.nombreDesdeRutaXbot = nombreDesdeRuta;
    window.carpetaDesdeRutaXbot = carpetaDesdeRuta;

    // ------------------------------------------------------------------
    // Archivos recientes
    // ------------------------------------------------------------------

    window.xbotRecientes = {
        // listar(modo) — devuelve los recientes, del más nuevo al más viejo.
        // Si se indica un modo ('blockly' o 'python'), filtra por ese modo.
        listar: function (modo) {
            var lista = leerJSON(CLAVE_RECIENTES, []);
            if (!Array.isArray(lista)) lista = [];
            lista = lista.filter(function (item) {
                return item && typeof item.ruta === 'string' && item.ruta !== '';
            });
            if (modo) {
                lista = lista.filter(function (item) { return item.modo === modo; });
            }
            return lista.slice().sort(function (a, b) {
                return (b.fecha || 0) - (a.fecha || 0);
            });
        },

        // agregar(ruta, modo) — añade (o mueve al principio) un archivo reciente.
        agregar: function (ruta, modo) {
            if (!ruta) return;
            var modoFinal = modo || modoDesdeRuta(ruta);
            var lista = window.xbotRecientes.listar();
            var rutaLower = String(ruta).toLowerCase();
            lista = lista.filter(function (item) {
                return String(item.ruta).toLowerCase() !== rutaLower;
            });
            lista.unshift({
                ruta: String(ruta),
                nombre: nombreDesdeRuta(ruta),
                modo: modoFinal,
                fecha: Date.now()
            });
            escribirJSON(CLAVE_RECIENTES, lista.slice(0, MAX_RECIENTES));
        },

        // quitar(ruta) — elimina un archivo de la lista (por ejemplo, si ya no existe).
        quitar: function (ruta) {
            if (!ruta) return;
            var rutaLower = String(ruta).toLowerCase();
            var lista = window.xbotRecientes.listar().filter(function (item) {
                return String(item.ruta).toLowerCase() !== rutaLower;
            });
            escribirJSON(CLAVE_RECIENTES, lista);
        },

        // limpiar(modo) — vacía la lista (toda o solo la de un modo).
        limpiar: function (modo) {
            if (!modo) {
                borrarClave(CLAVE_RECIENTES);
                return;
            }
            var lista = window.xbotRecientes.listar().filter(function (item) {
                return item.modo !== modo;
            });
            escribirJSON(CLAVE_RECIENTES, lista);
        },

        etiquetaModo: etiquetaModo,
        iconoModo: iconoModo,
        paginaDeModo: paginaDeModo,
        haceCuanto: haceCuanto
    };

    // ------------------------------------------------------------------
    // Borradores de autoguardado
    // ------------------------------------------------------------------

    window.xbotBorrador = {
        // guardar(modo, { contenido, ruta }) — guarda el borrador de ese modo.
        guardar: function (modo, datos) {
            if (!modo || !datos) return;
            escribirJSON(CLAVE_BORRADOR + modo, {
                contenido: datos.contenido,
                ruta: datos.ruta || null,
                fecha: Date.now()
            });
        },

        // leer(modo) — devuelve { contenido, ruta, fecha } o null si no hay borrador.
        leer: function (modo) {
            var datos = leerJSON(CLAVE_BORRADOR + modo, null);
            if (!datos || typeof datos.contenido !== 'string') return null;
            return datos;
        },

        hay: function (modo) {
            return window.xbotBorrador.leer(modo) !== null;
        },

        borrar: function (modo) {
            borrarClave(CLAVE_BORRADOR + modo);
        },

        // tieneContenidoBlockly(datos) — true si un proyecto Blockly serializado tiene
        // algo más que el bloque de inicio vacío (bloques dentro, variables, etc.).
        tieneContenidoBlockly: function (datos) {
            if (!datos) return false;
            var claves = ['variables', 'listas', 'diccionarios', 'mensajes', 'misBlockes'];
            for (var i = 0; i < claves.length; i++) {
                if (Array.isArray(datos[claves[i]]) && datos[claves[i]].length > 0) return true;
            }
            var bloques = datos.workspace && datos.workspace.blocks && datos.workspace.blocks.blocks;
            if (!Array.isArray(bloques)) return false;
            if (bloques.length > 1) return true;
            return bloques.some(function (bloque) {
                return bloque && bloque.inputs && Object.keys(bloque.inputs).length > 0;
            });
        },

        // esUtil(modo, borrador) — true si el borrador merece mostrarse/restaurarse
        // (descarta borradores vacíos o ilegibles).
        esUtil: function (modo, borrador) {
            if (!borrador || typeof borrador.contenido !== 'string' || borrador.contenido.trim() === '') return false;
            if (modo !== 'blockly') return true;
            var datos = null;
            try {
                datos = JSON.parse(borrador.contenido);
            } catch (err) {
                return false;
            }
            return window.xbotBorrador.tieneContenidoBlockly(datos);
        }
    };

    // ------------------------------------------------------------------
    // Último archivo abierto de cada modo
    // ------------------------------------------------------------------

    var CLAVE_ULTIMO = 'xbot:ultimo:';

    window.xbotUltimoArchivo = {
        // recordar(modo, ruta) — guarda cuál fue el último archivo abierto/guardado.
        recordar: function (modo, ruta) {
            if (!modo || !ruta) return;
            escribirJSON(CLAVE_ULTIMO + modo, { ruta: String(ruta), fecha: Date.now() });
        },

        // leer(modo) — devuelve la ruta del último archivo, o null.
        leer: function (modo) {
            var datos = leerJSON(CLAVE_ULTIMO + modo, null);
            if (!datos || typeof datos.ruta !== 'string' || datos.ruta === '') return null;
            return datos.ruta;
        },

        olvidar: function (modo) {
            borrarClave(CLAVE_ULTIMO + modo);
        }
    };

    // ------------------------------------------------------------------
    // Traspaso de datos entre páginas
    // ------------------------------------------------------------------

    window.xbotTraspaso = {
        // enviar(paginaDestino, datos) — guarda los datos y navega a la página indicada.
        // La página de destino los recoge con xbotTraspaso.recibir().
        enviar: function (paginaDestino, datos) {
            escribirJSON(CLAVE_TRASPASO + paginaDestino, datos || {});
            window.location.href = paginaDestino;
        },

        // recibir(pagina) — devuelve los datos pendientes (y los borra), o null.
        recibir: function (pagina) {
            var datos = leerJSON(CLAVE_TRASPASO + pagina, null);
            borrarClave(CLAVE_TRASPASO + pagina);
            return datos;
        },

        hay: function (pagina) {
            return leerJSON(CLAVE_TRASPASO + pagina, null) !== null;
        },

        borrar: function (pagina) {
            borrarClave(CLAVE_TRASPASO + pagina);
        }
    };

    // ------------------------------------------------------------------
    // Modal con la lista de archivos recientes
    // ------------------------------------------------------------------

    function crearBoton(etiqueta, primario) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = etiqueta;
        btn.style.cssText = primario
            ? 'background:#1D9E75;color:white;border:none;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px;'
            : 'background:var(--xbot-boton-bg, #eee);color:var(--xbot-boton-texto, #222);border:1px solid var(--xbot-borde, transparent);padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px;';
        return btn;
    }

    // mostrarRecientesXbot({ modo, titulo, alElegir })
    //   modo     — 'blockly', 'python' o null para mostrar todos.
    //   alElegir — función(ruta) que se llama al pulsar un archivo.
    window.mostrarRecientesXbot = function (opciones) {
        opciones = opciones || {};
        var modo = opciones.modo || null;
        var alElegir = opciones.alElegir;
        var titulo = opciones.titulo || (modo ? 'Archivos recientes de ' + etiquetaModo(modo) : 'Archivos recientes');

        var focoAnterior = document.activeElement;

        var fondo = document.createElement('div');
        fondo.setAttribute('data-xbot-modal', 'true');
        fondo.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:9000;display:flex;align-items:center;justify-content:center;';

        var caja = document.createElement('div');
        caja.style.cssText = 'background:var(--xbot-bg-elevada, white);color:var(--xbot-texto, #222);border:1px solid var(--xbot-borde, transparent);border-radius:10px;padding:18px;width:520px;max-width:92vw;max-height:80vh;display:flex;flex-direction:column;box-shadow:0 8px 24px var(--xbot-sombra, rgba(0,0,0,0.3));font-family:sans-serif;';

        var cabecera = document.createElement('div');
        cabecera.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;';

        var h = document.createElement('div');
        h.textContent = titulo;
        h.style.cssText = 'font-size:15px;font-weight:600;';

        var btnCerrarArriba = document.createElement('button');
        btnCerrarArriba.type = 'button';
        btnCerrarArriba.textContent = '✕';
        btnCerrarArriba.style.cssText = 'background:none;border:none;color:var(--xbot-texto-tenue, #666);cursor:pointer;font-size:16px;';
        btnCerrarArriba.addEventListener('click', cerrar);

        cabecera.appendChild(h);
        cabecera.appendChild(btnCerrarArriba);

        var lista = document.createElement('div');
        lista.style.cssText = 'flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:6px;min-height:80px;';

        var pie = document.createElement('div');
        pie.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:14px;';

        var btnLimpiar = crearBoton('Limpiar lista', false);
        var btnCerrar = crearBoton('Cerrar', true);

        pie.appendChild(btnLimpiar);
        pie.appendChild(btnCerrar);

        caja.appendChild(cabecera);
        caja.appendChild(lista);
        caja.appendChild(pie);
        fondo.appendChild(caja);

        fondo.addEventListener('click', function (evento) {
            if (evento.target === fondo) cerrar();
        });

        function cerrar() {
            if (fondo.parentNode) fondo.parentNode.removeChild(fondo);
            if (focoAnterior && document.contains(focoAnterior) && typeof focoAnterior.focus === 'function') {
                try { focoAnterior.focus(); } catch (err) { /* ignorar */ }
            }
        }

        function pintar() {
            lista.innerHTML = '';
            var recientes = window.xbotRecientes.listar(modo);

            if (recientes.length === 0) {
                var vacio = document.createElement('div');
                vacio.textContent = 'Todavía no hay archivos recientes. Guarda o abre un proyecto y aparecerá aquí.';
                vacio.style.cssText = 'color:var(--xbot-texto-tenue, #666);font-size:13px;line-height:1.5;padding:18px 6px;text-align:center;';
                lista.appendChild(vacio);
                return;
            }

            recientes.forEach(function (item) {
                var fila = document.createElement('div');
                fila.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--xbot-borde, #ddd);border-radius:7px;background:var(--xbot-bg, white);cursor:pointer;';

                var icono = document.createElement('span');
                icono.textContent = iconoModo(item.modo);
                icono.style.cssText = 'font-size:18px;flex-shrink:0;';

                var info = document.createElement('div');
                info.style.cssText = 'flex:1;min-width:0;';

                var nombre = document.createElement('div');
                nombre.textContent = item.nombre || nombreDesdeRuta(item.ruta);
                nombre.style.cssText = 'font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';

                var detalle = document.createElement('div');
                detalle.textContent = (carpetaDesdeRuta(item.ruta) || item.ruta) + ' · ' + haceCuanto(item.fecha);
                detalle.style.cssText = 'font-size:11px;color:var(--xbot-texto-tenue, #666);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
                detalle.title = item.ruta;

                info.appendChild(nombre);
                info.appendChild(detalle);

                var etiqueta = document.createElement('span');
                etiqueta.textContent = etiquetaModo(item.modo);
                etiqueta.style.cssText = 'font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;padding:2px 6px;border-radius:3px;background:rgba(128,128,128,0.18);color:var(--xbot-texto-tenue, #666);flex-shrink:0;';

                var btnQuitar = document.createElement('button');
                btnQuitar.type = 'button';
                btnQuitar.textContent = '×';
                btnQuitar.title = 'Quitar de la lista';
                btnQuitar.style.cssText = 'background:none;border:none;color:var(--xbot-texto-tenue, #666);cursor:pointer;font-size:15px;flex-shrink:0;padding:0 2px;';

                fila.appendChild(icono);
                fila.appendChild(info);
                fila.appendChild(etiqueta);
                fila.appendChild(btnQuitar);

                var disponible = true;

                fila.addEventListener('click', function (evento) {
                    if (evento.target === btnQuitar || !disponible) return;
                    if (typeof alElegir === 'function') {
                        cerrar();
                        alElegir(item.ruta);
                    }
                });

                btnQuitar.addEventListener('click', function (evento) {
                    evento.stopPropagation();
                    window.xbotRecientes.quitar(item.ruta);
                    pintar();
                });

                // Si el archivo ya no existe (se movió o se borró), se marca y no se puede abrir.
                if (typeof window.archivoExisteXbot === 'function') {
                    window.archivoExisteXbot(item.ruta).then(function (existe) {
                        if (existe) return;
                        disponible = false;
                        fila.style.opacity = '0.55';
                        fila.style.cursor = 'default';
                        detalle.textContent = 'Archivo no encontrado — ' + item.ruta;
                        detalle.style.color = '#d9534f';
                        nombre.style.textDecoration = 'line-through';
                    }).catch(function () { /* sin comprobación disponible */ });
                }

                lista.appendChild(fila);
            });
        }

        btnLimpiar.addEventListener('click', function () {
            window.xbotRecientes.limpiar(modo);
            pintar();
        });

        btnCerrar.addEventListener('click', cerrar);

        document.body.appendChild(fondo);
        pintar();
        btnCerrar.focus();
    };
})();
