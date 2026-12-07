// Diálogo propio: reemplaza confirm() del navegador. Vidrio, animación suave, Esc o tocar fuera = cancelar,
// foco atrapado dentro y devuelto al cerrar. Uso: if (await Dialogo.confirmar({ titulo, texto, ok, cancelar, peligro })) { ... }
(function (raiz) {
  'use strict';
  if (typeof document === 'undefined') return;
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };

  function confirmar(o) {
    o = o || {};
    return new Promise(resolve => {
      const previo = document.activeElement;
      const fondo = el('div', 'dlg-fondo'), caja = el('div', 'dlg' + (o.peligro ? ' peligro' : ''));
      caja.setAttribute('role', 'alertdialog'); caja.setAttribute('aria-modal', 'true'); caja.setAttribute('aria-labelledby', 'dlg-t');
      const t = el('h2', 'dlg-t', o.titulo || ''); t.id = 'dlg-t'; caja.append(t);
      if (o.texto) { const d = el('p', 'dlg-d', o.texto); d.id = 'dlg-d'; caja.setAttribute('aria-describedby', 'dlg-d'); caja.append(d); }
      const no = el('button', 'dlg-no', o.cancelar || 'Cancelar'), si = el('button', 'dlg-si' + (o.peligro ? ' peligro' : ''), o.ok || 'Aceptar');
      no.type = si.type = 'button';
      caja.append(el('div', 'dlg-botones')); caja.lastChild.append(no, si);
      fondo.append(caja); document.body.append(fondo);
      document.documentElement.classList.add('dlg-abierto');

      let cerrado = false;
      function cerrar(v) {
        if (cerrado) return; cerrado = true;
        document.removeEventListener('keydown', tecla, true);
        document.documentElement.classList.remove('dlg-abierto');
        fondo.classList.add('sale');
        setTimeout(() => fondo.remove(), 170);
        if (previo && previo.focus) { try { previo.focus({ preventScroll: true }); } catch (e) { /* nada */ } }
        resolve(v);
      }
      function tecla(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(false); }
        else if (e.key === 'Tab') {
          e.preventDefault(); const orden = [no, si], i = orden.indexOf(document.activeElement);
          orden[(i + (e.shiftKey ? -1 : 1) + orden.length) % orden.length].focus();
        }
      }
      document.addEventListener('keydown', tecla, true);
      no.onclick = () => cerrar(false); si.onclick = () => cerrar(true);
      fondo.addEventListener('pointerdown', e => { if (e.target === fondo) cerrar(false); });
      (o.peligro ? no : si).focus({ preventScroll: true });   // si es destructivo, el foco empieza en la opción segura
    });
  }
  raiz.Dialogo = { confirmar };
})(typeof window !== 'undefined' ? window : globalThis);
