// Registers every provider. Import this (not ./index) when you want the full catalog. Paid providers are wrapped so
// that, without your own key, they run through log-craft Pro when LOGCRAFT_API_KEY is set.
import { register } from "."
import { withGateway } from "./gateway"
import { falProviders } from "./providers/fal"
import { localProviders } from "./providers/local"
import { openrouterProviders, openrouterStale, refreshOpenrouter, toProvider } from "./providers/openrouter"

register(...[...localProviders, ...openrouterProviders(), ...falProviders].map(withGateway))

/** Reloads OpenRouter's model list and prices (always with force, else only when the cache is a week old). */
export async function refreshCatalog(force = false): Promise<number | null> {
  if (!force && !openrouterStale()) return null
  const models = await refreshOpenrouter()
  register(...models.map(toProvider).map(withGateway))
  return models.length
}

export * from "."
export { gatewayBalance, gatewayReady } from "./gateway"
