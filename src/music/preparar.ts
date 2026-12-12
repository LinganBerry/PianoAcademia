/**
 * "Preparar sin internet" (lógica, sin DOM): arma la lista de archivos y los baja con un límite en paralelo; después comprueba que de verdad
 * quedaron guardados. No toca el service worker: él ya guarda cada archivo que se pide; esto solo los pide todos y verifica.
 * Lo que no se pudo guardar se dice, no se oculta.
 */
export const FUENTE = '/vendor/atril-notas.woff2';   // la usa estilos.css; no aparece en el DOM, por eso se nombra aquí

/** Rutas locales sin repetir y sin "?algo". `pagina` y `audio` vienen de la propia página (no hay una lista copiada a mano). */
export function armarLista({ origen, pagina = [], audio = [] }: { origen: string; pagina?: readonly string[]; audio?: readonly string[] }): string[] {
  const vistas = new Set<string>();
  for (const u of [...pagina, ...audio, FUENTE, '/']) {
    try { const x = new URL(u, origen + '/'); if (x.origin === origen) vistas.add(x.pathname); } catch { /* url rara: se ignora */ }
  }
  return [...vistas];
}

export interface ResultadoPreparar { total: number; guardados: number; faltan: string[] }
export interface OpcionesPreparar {
  urls: readonly string[];
  pedir: (u: string) => Promise<{ ok: boolean } | null | undefined>;
  guardado: (u: string) => Promise<unknown>;
  alAvanzar?: (hechos: number, total: number) => void;
  paralelo?: number;
}

// Pide cada archivo (hasta `paralelo` a la vez) y después comprueba en la copia guardada que de verdad esté.
export async function ejecutar({ urls, pedir, guardado, alAvanzar = () => {}, paralelo = 4 }: OpcionesPreparar): Promise<ResultadoPreparar> {
  const malos = new Set<string>();
  let hechos = 0, i = 0;
  async function obrero(): Promise<void> {
    while (i < urls.length) {
      const u = urls[i++];
      if (u === undefined) break;
      try { const r = await pedir(u); if (!r || !r.ok) malos.add(u); } catch { malos.add(u); }
      alAvanzar(++hechos, urls.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(paralelo, urls.length) }, obrero));
  const faltan: string[] = [];
  for (const u of urls) {
    let esta = false;
    try { esta = !!(await guardado(u)); } catch { esta = false; }
    if (!esta || malos.has(u)) faltan.push(u);   // si no se pudo pedir, no se da por listo aunque haya una copia vieja
  }
  return { total: urls.length, guardados: urls.length - faltan.length, faltan };
}
