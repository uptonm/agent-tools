import { afterEach } from "bun:test";

/**
 * Loaded before each test file. With `--isolate`, every file has a world of its
 * own, which ends without an event. What ran shortly before would be lost.
 */
afterEach(() => (globalThis as { saveWhatRan?: () => void }).saveWhatRan?.());
