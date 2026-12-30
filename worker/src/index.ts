/**
 *
 * User: wuliang142857
 * Date: 2021/09/30
 * Time: 15:10
 *
 */
import type { Bindings } from "./access";
import { version } from "../../package.json";
import template from "./index.html";
import { forward } from "./proxy";
import { tunnel } from "./tunnel";

const assets = `https://github.com/wuliang142857/ferry/releases/download/release/v${version}`;
const homepage = template.replaceAll("{{assets}}", assets).replaceAll("{{version}}", version);

async function handle(request: Request, env: Bindings) {
    const url = new URL(request.url);
    if (url.pathname === "/tunnel") return tunnel(request, env);
    if (url.pathname === "/" && (request.method === "GET" || request.method === "HEAD") &&
        [...url.searchParams.keys()].every(key => /^utm_[a-z0-9_]+$/i.test(key))) {
        return new Response(request.method === "HEAD" ? null : homepage, {
            headers: { "Content-Type": "text/html; charset=utf-8" },
        });
    }
    return forward(request, env);
}

export default {
    async fetch(request, env) {
        const response = await handle(request, env);
        console.info(`${request.method} ${response.status}`);
        return response;
    },
} satisfies ExportedHandler<Bindings>;
