import { join } from "node:path";
import { engineZipUrl, isNewerRelease, parseEnginePin, parseOfferedVersion } from "./engine-payload";

// Moves bundled-engine.json to the engine release the maintenance API offers
// customers, so the woofx3 app ships what hosted engines run and never a
// release operators have not yet released to them. Prints the offered tag when
// the pin moved forward and nothing otherwise: an offered release older than
// the pin is left alone, so a pin raised by hand is never moved back.
//
//   MAINTENANCE_API_URL=https://... MAINTENANCE_API_KEY=... bun scripts/sync-engine-pin.ts

const PIN_FILE = join(import.meta.dir, "..", "bundled-engine.json");
const REQUEST_TIMEOUT_MS = 30 * 1000;
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;

function fail(message: string): never {
  console.error(`sync-engine-pin: ${message}`);
  process.exit(1);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    fail(`${name} is not set`);
  }
  return value;
}

const apiUrl = requireEnv("MAINTENANCE_API_URL").replace(/\/+$/, "");
const apiKey = requireEnv("MAINTENANCE_API_KEY");

const pin = parseEnginePin(await Bun.file(PIN_FILE).json());
if (!pin.ok) {
  fail(pin.error);
}

const offeredResponse = await fetch(`${apiUrl}/v1/releases/current`, {
  headers: { authorization: `Bearer ${apiKey}` },
  signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
});
if (!offeredResponse.ok) {
  fail(`GET /v1/releases/current answered HTTP ${offeredResponse.status}`);
}
const offered = parseOfferedVersion(await offeredResponse.json());
if (!offered.ok) {
  fail(offered.error);
}
if (!isNewerRelease(offered.value, pin.value.version)) {
  process.exit(0);
}

const next = { version: offered.value, sha256: "" };
const zipResponse = await fetch(engineZipUrl(next), { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
if (!zipResponse.ok) {
  fail(`${offered.value} has no Windows zip to bundle (HTTP ${zipResponse.status})`);
}
next.sha256 = new Bun.CryptoHasher("sha256").update(new Uint8Array(await zipResponse.arrayBuffer())).digest("hex");

await Bun.write(PIN_FILE, `${JSON.stringify(next, null, 2)}\n`);
console.log(next.version);
