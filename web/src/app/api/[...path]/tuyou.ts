import { tuyouBaseUrl } from "@/lib/model-channel";

const imagePosts = new Set(["v1/images/generations", "v1/images/edits", "v1/responses", "v1/chat/completions"]);
const noStore = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function fail(status: number, message: string) {
    return Response.json({ error: { message } }, { status, headers: noStore });
}

export async function relayTuyou(request: Request, segments: string[]) {
    if (request.headers.get("sec-fetch-site") === "cross-site") return fail(403, "请从画布页面发起请求");
    const path = segments.join("/");
    const modelList = request.method === "GET" && (path === "v1/models" || path === "v1beta/models");
    const generate = request.method === "POST" && (imagePosts.has(path) || /^v1beta\/models\/[a-zA-Z0-9_.-]+:generateContent$/.test(path));
    if (!modelList && !generate) return fail(404, "画布未提供这个接口");
    const keyHeader = path.startsWith("v1beta/") ? "x-goog-api-key" : "authorization";
    const key = request.headers.get(keyHeader)?.trim();
    if (!key || (keyHeader === "authorization" && !/^Bearer \S+$/i.test(key))) return fail(401, "请填写兔邮 API Key");
    const upstream = new URL(path, tuyouBaseUrl + "/");
    const query = new URL(request.url).searchParams;
    if (path === "v1beta/models" && query.has("pageToken")) upstream.searchParams.set("pageToken", query.get("pageToken")!);
    const headers = new Headers({ [keyHeader]: key });
    if (generate) {
        const contentType = request.headers.get("content-type") || "";
        if (!/^(application\/json|multipart\/form-data)(;|$)/i.test(contentType)) return fail(415, "请求格式不受支持");
        headers.set("Content-Type", contentType);
    }
    try {
        const init: RequestInit & { duplex?: "half" } = {
            method: request.method, headers, redirect: "error", cache: "no-store",
            signal: AbortSignal.any([request.signal, AbortSignal.timeout(modelList ? 30_000 : 600_000)]),
        };
        if (generate) {
            init.body = request.body;
            init.duplex = "half";
        }
        const result = await fetch(upstream, init);
        const type = result.headers.get("content-type") || "";
        if (!/^(application\/json|text\/event-stream)(;|$)/i.test(type)) {
            await result.body?.cancel();
            return fail(result.ok ? 502 : result.status, `兔邮网关返回了非预期响应（${result.status}）`);
        }
        return new Response(result.body, { status: result.status, headers: { ...noStore, "Content-Type": type } });
    } catch {
        return fail(502, "画布连接兔邮网关失败，请稍后再试");
    }
}
