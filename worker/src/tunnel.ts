import { connect } from "cloudflare:sockets";
import { type Bindings, checkHost, matchesToken } from "./access";

export async function tunnel(request: Request, env: Bindings): Promise<Response> {
    if (!env.FERRY_TOKEN) return new Response("Tunnel disabled.", { status: 404 });
    if (!matchesToken(request.headers.get("Authorization"), "Bearer " + env.FERRY_TOKEN)) {
        return new Response("Unauthorized.", { status: 401 });
    }
    if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("WebSocket upgrade required.", { status: 426 });
    }

    const target = request.headers.get("X-Ferry-Target") ?? "";
    const match = /^(\[[0-9a-f:.]+\]|[a-z0-9.-]+):(\d{1,5})$/i.exec(target);
    if (!match || Number(match[2]) < 1 || Number(match[2]) > 65535) {
        return new Response("Invalid destination.", { status: 400 });
    }

    const denied = checkHost(match[1], env.FERRY_ALLOWED_HOSTS);
    if (denied) return denied;

    // Only acknowledge the upgrade after the destination has accepted the connection.
    let socket: Socket;
    try {
        socket = connect({ hostname: match[1], port: Number(match[2]) });
        await socket.opened;
    } catch {
        return new Response("Upstream connection failed.", { status: 502 });
    }

    const [client, server] = Object.values(new WebSocketPair());
    server.binaryType = "arraybuffer";
    server.accept();
    const writer = socket.writable.getWriter();
    let stopped = false;
    function stop(code: number) {
        if (stopped) return;
        stopped = true;
        if (server.readyState === WebSocket.OPEN) server.close(code);
        void socket.close().catch(() => {});
    }

    // WebSocket events cannot pause the sender. Bound queued writes to a slow destination.
    let pending = 0;
    server.addEventListener("close", () => stop(1000));
    server.addEventListener("error", () => stop(1011));
    server.addEventListener("message", ({ data }) => {
        if (stopped) return;
        if (!(data instanceof ArrayBuffer)) return stop(1003);
        pending += data.byteLength;
        if (pending > 8 * 1024 * 1024) return stop(1013);
        const chunk = new Uint8Array(data);
        const size = chunk.byteLength;
        void writer.write(chunk).then(() => { pending -= size; }, () => stop(1011));
    });

    const downstream = new WritableStream({
        async write(chunk) {
            while (!stopped && server.bufferedAmount > 1024 * 1024) await scheduler.wait(10);
            if (!stopped) server.send(chunk);
        },
    });
    void socket.readable.pipeTo(downstream).then(() => stop(1000), () => stop(1011));
    return new Response(null, { status: 101, webSocket: client });
}
