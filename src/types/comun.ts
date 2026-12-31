/** Tipos compartidos. Sin lógica. */
export type Letra = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export type Alteracion = '' | '#' | 'b';
/** Tono válido: "C", "Eb", "F#m"… */
export type Tono = `${Letra}${Alteracion}${'' | 'm'}`;
export type TonoOpcional = Tono | '';
/** 'AAAA-MM-DD' */
export type Fecha = `${number}-${number}-${number}`;
/** Marca de tiempo ISO 8601. */
export type FechaIso = string;
