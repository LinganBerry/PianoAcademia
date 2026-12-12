/** Diálogo propio que reemplaza confirm(): Esc o tocar fuera = cancelar, foco atrapado dentro y devuelto al cerrar. */
export interface OpcionesDialogo { titulo?: string; texto?: string; ok?: string; cancelar?: string; peligro?: boolean }

const nodo = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, txt?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt != null) n.textContent = txt;
  return n;
};

export function confirmar(o: OpcionesDialogo = {}): Promise<boolean> {
  return new Promise(resolve => {
    const previo = document.activeElement as HTMLElement | null;
    const fondo = nodo('div', 'dlg-fondo'), caja = nodo('div', 'dlg' + (o.peligro ? ' peligro' : ''));
    caja.setAttribute('role', 'alertdialog'); caja.setAttribute('aria-modal', 'true'); caja.setAttribute('aria-labelledby', 'dlg-t');
    const t = nodo('h2', 'dlg-t', o.titulo ?? ''); t.id = 'dlg-t'; caja.append(t);
    if (o.texto) { const d = nodo('p', 'dlg-d', o.texto); d.id = 'dlg-d'; caja.setAttribute('aria-describedby', 'dlg-d'); caja.append(d); }
    const no = nodo('button', 'dlg-no', o.cancelar ?? 'Cancelar'), si = nodo('button', 'dlg-si' + (o.peligro ? ' peligro' : ''), o.ok ?? 'Aceptar');
    no.type = si.type = 'button';
    const botones = nodo('div', 'dlg-botones'); botones.append(no, si); caja.append(botones);
    fondo.append(caja); document.body.append(fondo);
    document.documentElement.classList.add('dlg-abierto');

    let cerrado = false;
    function cerrar(v: boolean): void {
      if (cerrado) return;
      cerrado = true;
      document.removeEventListener('keydown', tecla, true);
      document.documentElement.classList.remove('dlg-abierto');
      fondo.classList.add('sale');
      setTimeout(() => fondo.remove(), 170);
      try { previo?.focus({ preventScroll: true }); } catch { /* nada */ }
      resolve(v);
    }
    function tecla(e: KeyboardEvent): void {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(false); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        const orden = [no, si], i = orden.indexOf(document.activeElement as HTMLButtonElement);
        orden[(i + (e.shiftKey ? -1 : 1) + orden.length) % orden.length]?.focus();
      }
    }
    document.addEventListener('keydown', tecla, true);
    no.onclick = () => cerrar(false); si.onclick = () => cerrar(true);
    fondo.addEventListener('pointerdown', e => { if (e.target === fondo) cerrar(false); });
    (o.peligro ? no : si).focus({ preventScroll: true });   // si es destructivo, el foco empieza en la opción segura
  });
}
