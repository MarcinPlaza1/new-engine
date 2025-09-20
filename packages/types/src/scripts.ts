export interface ScriptContext {
  deltaTime: number;
  time: number;
}

export interface ScriptHostEntity {
  id: string;
  rotateY: (angle: number) => void;
}

export type VisualScript = (context: ScriptContext, entity: ScriptHostEntity) => void;
