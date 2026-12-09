/** Lo que devuelve crear() del metrónomo. Independiente del timer y del zoom. */
export interface ControlMetronomo {
  bpm(): number;
  /** Fija el tempo (30–240), lo guarda y devuelve el valor final. */
  fijar(b: number): number;
  huecos(): boolean;
  fijarHuecos(v: boolean): boolean;
  sonando(): boolean;
  iniciar(): boolean;
  parar(): void;
  alternar(): boolean;
}
