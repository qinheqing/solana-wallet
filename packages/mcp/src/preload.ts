/**
 * Default wallets loaded at startup from the environment — for hosted test
 * setups (e.g. an MCP gateway) where a restart would otherwise lose every
 * in-memory wallet.
 *
 * SOLWALLET_PRELOAD_WALLETS is a JSON array, one entry per wallet:
 *   [{"name":"testnet-sender","mnemonic":"word1 word2 ..."}]
 *   [{"name":"ci","keyfileJson":"[17,168,...]"}]
 * Optional per entry: derivationPath, passphrase.
 *
 * TEST wallets only: the secret sits in the process environment in clear text.
 */
import { importFromMnemonic, parseKeypairJson } from "@sol-wallet/core";

import type { WalletStore } from "./state.js";

export const PRELOAD_ENV = "SOLWALLET_PRELOAD_WALLETS";

interface PreloadEntry {
  name?: string;
  mnemonic?: string;
  keyfileJson?: string;
  derivationPath?: string;
  passphrase?: string;
}

export interface PreloadResult {
  loaded: { name: string; address: string }[];
  errors: string[];
}

/** Loads wallets from env into the store. Never throws; failures are reported without secrets. */
export async function preloadWalletsFromEnv(
  store: WalletStore,
  env: NodeJS.ProcessEnv = process.env,
): Promise<PreloadResult> {
  const result: PreloadResult = { loaded: [], errors: [] };
  const raw = env[PRELOAD_ENV];
  if (!raw?.trim()) return result;

  let entries: PreloadEntry[];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("expected a JSON array");
    entries = parsed as PreloadEntry[];
  } catch (error) {
    // JSON.parse messages can quote input; keep only a generic reason.
    const reason = error instanceof SyntaxError ? "invalid JSON" : (error as Error).message;
    result.errors.push(`${PRELOAD_ENV}: ${reason}`);
    return result;
  }

  for (const [i, entry] of entries.entries()) {
    const label = typeof entry?.name === "string" ? entry.name : `#${i}`;
    try {
      if (!entry?.name || !/^[a-zA-Z0-9_-]+$/.test(entry.name)) {
        throw new Error("name is required ([a-zA-Z0-9_-]+)");
      }
      if (Boolean(entry.mnemonic) === Boolean(entry.keyfileJson)) {
        throw new Error("provide exactly one of mnemonic or keyfileJson");
      }
      if (entry.keyfileJson) {
        const keypair = parseKeypairJson(entry.keyfileJson);
        store.put({ name: entry.name, keypair, origin: "keyfile" }, { overwrite: true });
        result.loaded.push({ name: entry.name, address: keypair.publicKey.toBase58() });
        continue;
      }
      const imported = await importFromMnemonic(entry.mnemonic!, {
        path: entry.derivationPath,
        passphrase: entry.passphrase,
      });
      store.put(
        {
          name: entry.name,
          keypair: imported.keypair,
          origin: "mnemonic",
          mnemonic: entry.mnemonic!,
          derivationPath: imported.path,
        },
        { overwrite: true },
      );
      result.loaded.push({ name: entry.name, address: imported.address.toBase58() });
    } catch (error) {
      result.errors.push(`${label}: ${scrub((error as Error).message ?? String(error), entry)}`);
    }
  }
  return result;
}

/** Remove any secret fragment that an underlying error message might echo. */
function scrub(message: string, entry: PreloadEntry | undefined): string {
  let out = message;
  for (const secret of [entry?.mnemonic, entry?.keyfileJson, entry?.passphrase]) {
    if (secret) out = out.split(secret).join("[redacted]");
  }
  return out;
}
