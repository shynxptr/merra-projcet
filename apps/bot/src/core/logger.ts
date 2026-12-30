export interface ScopedLogger {
  info(message: string, meta?: unknown): void;
  warn(message: string, meta?: unknown): void;
  error(message: string, meta?: unknown): void;
  debug(message: string, meta?: unknown): void;
}

function formatTime(): string {
  return new Date().toISOString().slice(11, 19);
}

export function createLogger(scope: string): ScopedLogger {
  const prefix = `[${formatTime()}] [Merra:${scope}]`;
  return {
    info(message, meta) {
      if (meta !== undefined) console.log(`${prefix} ${message}`, meta);
      else console.log(`${prefix} ${message}`);
    },
    warn(message, meta) {
      if (meta !== undefined) console.warn(`${prefix} WARN: ${message}`, meta);
      else console.warn(`${prefix} WARN: ${message}`);
    },
    error(message, meta) {
      if (meta !== undefined) console.error(`${prefix} ERROR: ${message}`, meta);
      else console.error(`${prefix} ERROR: ${message}`);
    },
    debug(message, meta) {
      if (process.env.DEBUG === "true") {
        if (meta !== undefined) console.debug(`${prefix} DEBUG: ${message}`, meta);
        else console.debug(`${prefix} DEBUG: ${message}`);
      }
    },
  };
}
