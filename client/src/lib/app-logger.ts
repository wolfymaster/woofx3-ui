import { type AppLogger, consoleSink, createAppLogger } from "@/lib/logger";

/**
 * The console logger of a client process. An entry point with remote sinks
 * (error tracking) builds its own from them and this console sink.
 * Only entry points import it: they hand it to LoggerProvider and to the
 * objects they construct, and everything else receives it.
 */
export const appLogger: AppLogger = createAppLogger([consoleSink]);
