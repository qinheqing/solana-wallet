import { describe, expect, it } from "vitest";

import { preloadWalletsFromEnv } from "./preload.js";
import { WalletStore } from "./state.js";

// Public BIP39 test vector (all-zero entropy) — never holds funds.
const MNEMONIC =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

describe("preloadWalletsFromEnv", () => {
  it("is a no-op without the env var", async () => {
    const store = new WalletStore();
    const r = await preloadWalletsFromEnv(store, {});
    expect(r).toEqual({ loaded: [], errors: [] });
    expect(store.list()).toEqual([]);
  });

  it("loads mnemonic wallets", async () => {
    const store = new WalletStore();
    const r = await preloadWalletsFromEnv(store, {
      SOLWALLET_PRELOAD_WALLETS: JSON.stringify([{ name: "w1", mnemonic: MNEMONIC }]),
    });
    expect(r.errors).toEqual([]);
    expect(r.loaded).toHaveLength(1);
    expect(store.require("w1").origin).toBe("mnemonic");
    expect(store.require("w1").keypair.publicKey.toBase58()).toBe(r.loaded[0].address);
  });

  it("reports bad entries without leaking secrets and keeps good ones", async () => {
    const store = new WalletStore();
    const r = await preloadWalletsFromEnv(store, {
      SOLWALLET_PRELOAD_WALLETS: JSON.stringify([
        { name: "bad", mnemonic: "not a valid phrase secretword" },
        { name: "good", mnemonic: MNEMONIC },
        { mnemonic: MNEMONIC },
      ]),
    });
    expect(r.loaded.map((w) => w.name)).toEqual(["good"]);
    expect(r.errors).toHaveLength(2);
    expect(r.errors.join("\n")).not.toContain("secretword");
    expect(r.errors.join("\n")).not.toContain("abandon");
  });

  it("rejects non-array / invalid JSON", async () => {
    const store = new WalletStore();
    const bad = await preloadWalletsFromEnv(store, { SOLWALLET_PRELOAD_WALLETS: "{oops" });
    expect(bad.errors).toEqual(["SOLWALLET_PRELOAD_WALLETS: invalid JSON"]);
    const obj = await preloadWalletsFromEnv(store, { SOLWALLET_PRELOAD_WALLETS: "{}" });
    expect(obj.errors[0]).toContain("expected a JSON array");
  });
});
