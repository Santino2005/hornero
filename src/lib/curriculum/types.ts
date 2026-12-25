export type Video = { id: string; title: string; channel: string };

export type Drill = {
  name: string;
  how: string;
  /** Pulso inicial y pulso al que apuntar, si el ejercicio va con metrónomo. */
  bpm?: [start: number, goal: number];
};

/** Desafíos que el micrófono puede medir. */
export type Check =
  | { kind: "cambios"; chords: [string, string]; goal: number }
  | { kind: "pulso"; bpm: number; seconds: number };

export type WeekContent = {
  title: string;
  goal: string;
  videos: Video[];
  chords: string[];
  drills: [Drill, Drill, Drill];
  piece: Drill;
  challenge: string;
  check?: Check;
};

export type Unit = { id: number; title: string; outcome: string; weeks: WeekContent[] };

export type TaskKind = "calentar" | "ver" | "ejercicio" | "pieza" | "repaso" | "desafio" | "extra";

export type Task = {
  id: string;
  nodeId: string;
  kind: TaskKind;
  title: string;
  how: string;
  minutes: number;
  extra: boolean;
  bpm?: [number, number];
  chords: string[];
  videos: Video[];
  check?: Check;
};

export type PracticeNode = {
  id: string;
  week: number;
  day: number;
  unit: number;
  title: string;
  isChallenge: boolean;
  tasks: Task[];
};
