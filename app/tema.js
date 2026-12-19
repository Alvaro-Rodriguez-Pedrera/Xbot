// tema.js — Modo claro/oscuro compartido entre todas las páginas de Xbot
// (selector.html, index.html, python.html)
//
// IMPORTANTE: este script se incluye como el PRIMER <script> dentro de <head>,
// antes de cualquier hoja de estilos. Al ejecutarse de forma síncrona en ese punto,
// aplica el tema guardado antes de que el navegador pinte nada, evitando el
// parpadeo del tema equivocado al cargar la página (FOUC).

(function () {
    var CLAVE_TEMA = 'xbot-tema';
    var listenersTema = [];

    function temaGuardado() {
        try {
            return localStorage.getItem(CLAVE_TEMA) === 'oscuro' ? 'oscuro' : 'claro';
        } catch (e) {
            return 'claro';
        }
    }

    function aplicarTema(tema) {
        document.documentElement.setAttribute('data-tema', tema);
    }

    // Se aplica de inmediato, en cuanto se parsea este script (antes de <body>)
    aplicarTema(temaGuardado());

    window.obtenerTema = function () {
        return document.documentElement.getAttribute('data-tema') === 'oscuro' ? 'oscuro' : 'claro';
    };

    window.alternarTema = function () {
        var nuevo = window.obtenerTema() === 'oscuro' ? 'claro' : 'oscuro';
        aplicarTema(nuevo);
        try { localStorage.setItem(CLAVE_TEMA, nuevo); } catch (e) { /* almacenamiento no disponible */ }
        actualizarBotonesTema();
        listenersTema.forEach(function (cb) { cb(nuevo); });
    };

    // onTemaCambiado(cb) — registra un callback que se llama cada vez que cambia el
    // tema. Útil para páginas que necesitan re-pintar algo que no es CSS puro
    // (el workspace de Blockly, el tema de CodeMirror...).
    window.onTemaCambiado = function (cb) {
        listenersTema.push(cb);
    };

    function actualizarBotonesTema() {
        var tema = window.obtenerTema();
        var botones = document.querySelectorAll('.xbot-btn-tema');
        for (var i = 0; i < botones.length; i++) {
            botones[i].textContent = tema === 'oscuro' ? '☀️' : '🌙';
            botones[i].title = tema === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
        }
    }

    // initBotonTema(contenedorId) — crea el botón de alternar tema dentro del
    // contenedor indicado. Se puede llamar varias veces (una por página).
    window.initBotonTema = function (contenedorId) {
        function crear() {
            var contenedor = document.getElementById(contenedorId);
            if (!contenedor) return;
            var btn = document.createElement('button');
            btn.className = 'xbot-btn-tema';
            btn.type = 'button';
            btn.addEventListener('click', window.alternarTema);
            contenedor.appendChild(btn);
            actualizarBotonesTema();
        }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', crear);
        } else {
            crear();
        }
    };
})();