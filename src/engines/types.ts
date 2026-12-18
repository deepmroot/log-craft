export type Clip = { file: string; seconds: number; width: number; height: number; fps: number; engine: string }

export type EngineStep = { command: string; params: Record<string, unknown> }
