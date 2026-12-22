// Подменяет @minecraft/server на заглушку из tests/stubs.
import { pathToFileURL } from "node:url";

const stubs = new URL("./stubs/", import.meta.url);

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@minecraft/server") {
    return { url: new URL("server.mjs", stubs).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
