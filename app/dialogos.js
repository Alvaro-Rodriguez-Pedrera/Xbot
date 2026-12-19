// dialogos.js — Modales HTML propios que sustituyen a alert(), confirm() y prompt().
// En Electron sobre Windows, los diálogos nativos del navegador (alert/confirm/prompt)
// rompen con frecuencia el foco de teclado de la ventana hasta que se minimiza y restaura.
// Estos modales viven en el DOM y devuelven Promises sin tocar los diálogos nativos.

(function () {
    function crearFondoModal() {
        var fondo = document.createElement('div');
        fondo.setAttribute('data-xbot-modal', 'true');
        fondo.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:9000;display:flex;align-items:center;justify-content:center;';
        return fondo;
    }

    function crearCajaModal() {
        var caja = document.createElement('div');
        caja.style.cssText = 'background:var(--xbot-bg-elevada, white);color:var(--xbot-texto, #222);border:1px solid var(--xbot-borde, transparent);border-radius:10px;padding:20px;width:360px;max-width:90vw;box-shadow:0 8px 24px var(--xbot-sombra, rgba(0,0,0,0.3));font-family:sans-serif;';
        return caja;
    }

    function crearTextoModal(mensaje) {
        var texto = document.createElement('p');
        texto.textContent = mensaje;
        texto.style.cssText = 'margin:0 0 16px 0;font-size:14px;line-height:1.45;white-space:pre-line;color:var(--xbot-texto, #222);';
        return texto;
    }

    function crearBotonPrimario(etiqueta) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = etiqueta;
        btn.style.cssText = 'background:#1D9E75;color:white;border:none;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px;';
        return btn;
    }

    function crearBotonSecundario(etiqueta) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = etiqueta;
        btn.style.cssText = 'background:var(--xbot-boton-bg, #eee);color:var(--xbot-boton-texto, #222);border:1px solid var(--xbot-borde, transparent);padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px;';
        return btn;
    }

    function restaurarFoco(elemento) {
        if (elemento && elemento !== document.body && document.contains(elemento) && typeof elemento.focus === 'function') {
            try {
                elemento.focus();
            } catch (e) { /* ignorar si no es enfocable */ }
        }
    }

    window.mostrarAviso = function (mensaje) {
        return new Promise(function (resolve) {
            var focoAnterior = document.activeElement;
            var fondo = crearFondoModal();
            var caja = crearCajaModal();
            var texto = crearTextoModal(mensaje);

            var botones = document.createElement('div');
            botones.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';

            var btnAceptar = crearBotonPrimario('Aceptar');

            var cerrado = false;
            function cerrar() {
                if (cerrado) return;
                cerrado = true;
                window.removeEventListener('keydown', onKeyDown, true);
                if (fondo.parentNode) fondo.parentNode.removeChild(fondo);
                restaurarFoco(focoAnterior);
                resolve();
            }

            function onKeyDown(e) {
                if (e.key === 'Enter' || e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cerrar();
                }
            }

            btnAceptar.addEventListener('click', cerrar);
            fondo.addEventListener('click', function (e) {
                if (e.target === fondo) cerrar();
            });
            window.addEventListener('keydown', onKeyDown, true);

            botones.appendChild(btnAceptar);
            caja.appendChild(texto);
            caja.appendChild(botones);
            fondo.appendChild(caja);
            document.body.appendChild(fondo);
            btnAceptar.focus();
        });
    };

    window.pedirConfirmacion = function (mensaje) {
        return new Promise(function (resolve) {
            var focoAnterior = document.activeElement;
            var fondo = crearFondoModal();
            var caja = crearCajaModal();
            var texto = crearTextoModal(mensaje);

            var botones = document.createElement('div');
            botones.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';

            var btnCancelar = crearBotonSecundario('Cancelar');
            var btnAceptar = crearBotonPrimario('Aceptar');

            var cerrado = false;
            function cerrar(valor) {
                if (cerrado) return;
                cerrado = true;
                window.removeEventListener('keydown', onKeyDown, true);
                if (fondo.parentNode) fondo.parentNode.removeChild(fondo);
                restaurarFoco(focoAnterior);
                resolve(valor);
            }

            function onKeyDown(e) {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cerrar(false);
                } else if (e.key === 'Enter' && document.activeElement !== btnCancelar) {
                    e.preventDefault();
                    e.stopPropagation();
                    cerrar(true);
                }
            }

            btnCancelar.addEventListener('click', function () { cerrar(false); });
            btnAceptar.addEventListener('click', function () { cerrar(true); });
            fondo.addEventListener('click', function (e) {
                if (e.target === fondo) cerrar(false);
            });
            window.addEventListener('keydown', onKeyDown, true);

            botones.appendChild(btnCancelar);
            botones.appendChild(btnAceptar);
            caja.appendChild(texto);
            caja.appendChild(botones);
            fondo.appendChild(caja);
            document.body.appendChild(fondo);
            btnAceptar.focus();
        });
    };

    window.pedirTexto = function (mensaje, valorInicial) {
        return new Promise(function (resolve) {
            var focoAnterior = document.activeElement;
            var fondo = crearFondoModal();
            var caja = crearCajaModal();
            caja.style.width = '320px';

            var texto = crearTextoModal(mensaje);
            texto.style.marginBottom = '12px';

            var input = document.createElement('input');
            input.type = 'text';
            input.value = valorInicial || '';
            input.style.cssText = 'width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid var(--xbot-input-borde, #ccc);border-radius:6px;font-size:14px;margin-bottom:14px;background:var(--xbot-input-bg, white);color:var(--xbot-texto, #222);';

            var botones = document.createElement('div');
            botones.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';

            var btnCancelar = crearBotonSecundario('Cancelar');
            var btnAceptar = crearBotonPrimario('Aceptar');

            var cerrado = false;
            function cerrar(valor) {
                if (cerrado) return;
                cerrado = true;
                window.removeEventListener('keydown', onKeyDown, true);
                if (fondo.parentNode) fondo.parentNode.removeChild(fondo);
                restaurarFoco(focoAnterior);
                resolve(valor);
            }

            function onKeyDown(e) {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cerrar(null);
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    cerrar(input.value);
                }
            }

            btnCancelar.addEventListener('click', function () { cerrar(null); });
            btnAceptar.addEventListener('click', function () { cerrar(input.value); });
            fondo.addEventListener('click', function (e) {
                if (e.target === fondo) cerrar(null);
            });
            window.addEventListener('keydown', onKeyDown, true);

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
    };
})();
