export type Write = <T = unknown>(path: string, method: string, fields?: object) => Promise<T | undefined>
