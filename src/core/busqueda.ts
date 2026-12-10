/** Búsqueda sin tildes ni signos; tolera pequeños errores (distancia de edición). Lógica pura. */
export const norm = (s: string | null | undefined): string => (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const fichas = (s: string): string[] => norm(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

export function distancia(a: string, b: string): number {
  const fila: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previo = fila[0] ?? 0;
    fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const actual = fila[j] ?? 0;
      fila[j] = Math.min(actual + 1, (fila[j - 1] ?? 0) + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = actual;
    }
  }
  return fila[b.length] ?? 0;
}

/** null = no coincide; menor puntaje = mejor coincidencia. */
export function puntaje(c: { titulo: string; artista: string }, palabras: readonly string[]): number | null {
  const textos = fichas(c.titulo + ' ' + c.artista);
  let total = 0;
  for (const w of palabras) {
    const tolerancia = w.length <= 3 ? 0 : w.length <= 6 ? 1 : 2;
    let mejor = Infinity;
    for (const t of textos) {
      if (t.startsWith(w)) mejor = Math.min(mejor, 0);
      else if (t.includes(w)) mejor = Math.min(mejor, 1);
      else {
        const d = Math.min(distancia(w, t), distancia(w, t.slice(0, w.length)));
        if (d <= tolerancia) mejor = Math.min(mejor, 1 + d);
      }
    }
    if (mejor === Infinity) return null;
    total += mejor;
  }
  return total;
}
