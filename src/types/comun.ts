/** Tipos compartidos. Sin lógica. */
export type Letra = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export type Alteracion = '' | '#' | 'b';
/** Tono válido: "C", "Eb", "F#m"… */
export type Tono = `${Letra}${Alteracion}${'' | 'm'}`;
export type TonoOpcional = Tono | '';
/** Semitonos 0–11 (0 = C). */
export type ClaseTono = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
/** 'AAAA-MM-DD' */
export type Fecha = `${number}-${number}-${number}`;
/** Marca de tiempo ISO 8601. */
export type FechaIso = string;
export type ClaveAlmacen = string;
