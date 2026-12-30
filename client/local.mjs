// Run both ends locally using an ephemeral credential. Never touch the deployed Worker.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { unstable_startWorker } from "wrangler";

const testing = process.argv[2] === "test";
const token = randomBytes(32).toString("hex");
const worker = await unstable_startWorker({
    config: testing ? "worker/test/wrangler.toml" : "wrangler.toml",
    bindings: { FERRY_TOKEN: { type: "secret_text", value: token } },
    dev: { server: { hostname: "127.0.0.1", port: 0 }, watch: false, inspector: false, persist: false, logLevel: "error" },
});

try {
    const url = await worker.url;
    const command = testing ? "go" : "./build/client/ferry";
    const args = testing
        ? ["test", "-count=1", "-timeout=45s", "./..."]
        : ["-worker", url.origin, "-port", process.env.FERRY_PORT ?? "18080"];
    const child = spawn(command, args, {
        cwd: testing ? "client" : ".",
        env: { ...process.env, FERRY_TOKEN: token, FERRY_TEST_WORKER: url.host },
        stdio: "inherit",
    });
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => child.kill(signal));
    const [code] = await once(child, "exit");
    process.exitCode = code ?? 0;
} finally {
    await worker.dispose();
}
