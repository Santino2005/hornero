/** Un acorde que suena entre dos momentos, en segundos desde el comienzo de la toma. */
export type ChordSpan = { id: string; start: number; end: number; score: number };

/** Dónde está cada dedo (1 a 4). La cuerda lleva decimales; un dedo ausente no se vio. */
export type FingerSample = { t: number; tips: Partial<Record<1 | 2 | 3 | 4, { fret: number; string: number }>> };

/** Lo que se extrae de una interpretación, sea la de referencia o la propia. Nunca guarda audio ni video. */
export type Take = { duration: number; chords: ChordSpan[]; onsets: number[]; fingers?: FingerSample[] };

export type Moment = {
  /** Segundo del video de referencia al que volver. */
  at: number;
  kind: "acorde" | "tiempo" | "dedos";
  text: string;
};

/** Puntajes de 0 a 100. null = no hubo datos suficientes para juzgar, que no es lo mismo que 0. */
export type Comparison = {
  overall: number | null;
  chords: number | null;
  timing: number | null;
  fingers: number | null;
  /** Velocidad propia sobre la de referencia: 0,8 = 20 % más lento. */
  tempo: number | null;
  /** Ordenados por importancia, como máximo 8. */
  moments: Moment[];
};

export type Reference = { id: string; title: string; youtubeId?: string; createdAt: string; take: Take };
