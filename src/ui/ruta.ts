// Cada sección tiene su dirección (#timer, #teoria, #practicar, #cancion/<id>): si recargas la página o la app se reinicia, vuelves a donde estabas.
import { abrirCancion } from './cancion.ts';
import { datos } from './lista.ts';

/** Se llama una vez al arrancar, con todo ya montado. Quita la dirección y vuelve a abrir la sección, así «atrás» sigue llevando a la lista. */
export function restaurarRuta(): void {
  const h = location.hash;
  if (!h || h === '#') return;
  const base = location.pathname + location.search;
  const abrirBoton = (id: string): boolean => { const b = document.getElementById(id); if (!(b instanceof HTMLElement)) return false; history.replaceState(null, '', base); b.click(); return true; };
  if (h === '#timer') abrirBoton('timer-btn');
  else if (h === '#teoria') abrirBoton('teoria-btn');
  else if (h === '#practicar') abrirBoton('practica-btn');
  else if (h.startsWith('#cancion/')) {
    let id = ''; try { id = decodeURIComponent(h.slice(9)); } catch { /* dirección rota */ }
    const c = datos().canciones.find(x => x.id === id);
    history.replaceState(null, '', base);
    if (c) abrirCancion(c);
  } else history.replaceState(null, '', base);
}
