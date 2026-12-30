// -*- coding: utf-8 -*-
// vim: tabstop=4 expandtab shiftwidth=4 softtabstop=4 fileencoding=utf-8 ff=unix
// author: wuliang142857
// date 2022/5/18 12:23:21

import { downloadHeader } from "./access";

const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const allowedHeaders = [
    "authorization", "content-type", "x-csrf-token", "token", "session", "organization",
    "range", "if-range", downloadHeader.toLowerCase(),
];

export function preflight(request: Request): Response | undefined {
    const headers = request.headers;
    const method = headers.get("Access-Control-Request-Method");
    if (request.method !== "OPTIONS" || !headers.has("Origin") || !method) return;

    const requested = headers.get("Access-Control-Request-Headers");
    const denied = requested?.split(",").some(name => !allowedHeaders.includes(name.trim().toLowerCase()));
    if (!methods.includes(method) || denied) {
        return new Response("Cross-origin request denied.", { status: 403 });
    }

    return new Response(null, {
        status: 204,
        headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": methods.join(", "),
            "Access-Control-Allow-Headers": allowedHeaders.join(", "),
            "Access-Control-Max-Age": "172800",
        },
    });
}

export function withCors(response: Response): Response {
    const result = new Response(response.body, response);
    result.headers.set("Access-Control-Allow-Origin", "*");
    result.headers.set("Access-Control-Expose-Headers", "*");
    result.headers.delete("Access-Control-Allow-Credentials");
    return result;
}
