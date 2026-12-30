/**
 *
 * User: wuliang142857
 * Date: 2021/09/30
 * Time: 15:10
 *
 */
import type { Bindings } from "./access";
import { publicPage } from "./pages";
import { forward } from "./proxy";
import { tunnel } from "./tunnel";

async function handle(request: Request, env: Bindings) {
    const url = new URL(request.url);
    if (url.pathname === "/tunnel") return tunnel(request, env);
    if (request.method === "GET" || request.method === "HEAD") {
        const page = publicPage(url, request.method === "HEAD");
        if (page) return page;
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
