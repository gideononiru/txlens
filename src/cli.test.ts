import { readFileSync } from "node:fs";
import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { run } from "./cli.js";

function merge() {
  const me = Keypair.random();
  const tx = new TransactionBuilder(new Account(me.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.accountMerge({ destination: Keypair.random().publicKey() }))
    .setTimeout(300)
    .build();
  return tx.toXDR();
}

async function cli(args: string[], stdin = "") {
  const lines: string[] = [];
  const code = await run(args, (l) => lines.push(l), async () => stdin);
  return { code, output: lines.join("\n") };
}

describe("cli", () => {
  it("reads the envelope from --file", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const path = join(mkdtempSync(join(tmpdir(), "txlens-")), "tx.xdr");
    writeFileSync(path, merge() + "\n");
    const { code, output } = await cli(["--file", path, "--testnet"]);
    expect(code).toBe(2);
    expect(output).toContain("Merges the account");
    expect((await cli(["--file", path + ".missing"])).code).toBe(1);
  });

  it("exits 2 for dangerous transactions", async () => {
    const { code, output } = await cli([merge(), "--testnet"]);
    expect(code).toBe(2);
    expect(output).toContain("Network:    Stellar testnet");
  });

  it("reads the envelope from stdin and can emit JSON", async () => {
    const { output } = await cli(["--testnet", "--json"], merge() + "\n");
    expect(JSON.parse(output).operations).toHaveLength(1);
  });

  it("exits 1 on invalid input", async () => {
    const { code, output } = await cli(["garbage"]);
    expect(code).toBe(1);
    expect(output).toMatch(/^error:/);
  });

  it.each(["--version", "-v"])("prints the package version for %s", async (flag) => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    expect(await cli([flag])).toEqual({ code: 0, output: pkg.version });
  });

  it.each(["--unknown", "--network"])("reports invalid arguments with usage for %s", async (flag) => {
    const { code, output } = await cli([flag]);
    expect(code).toBe(1);
    expect(output.split("\n")[0]).toContain(flag);
    expect(output).toMatch(/^error: [^\n]+\ntxlens/);
    expect(output).toContain("Usage:");
    expect(output).not.toContain("ERR_PARSE_ARGS");
  });

  it("prints help", async () => {
    expect((await cli(["--help"])).output).toContain("Usage:");
  });
});
