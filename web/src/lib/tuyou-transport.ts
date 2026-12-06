// Only these operations use the site's first-party relay.
export function isTuyouBaseUrl(baseUrl: string) {
    return /^https:\/\/tuyou\.ai(?::443)?(?:\/(?:v1|v1beta))?\/?$/i.test(baseUrl.trim());
}

export function tuyouRelayUrl(url: string, enabled?: boolean) {
    if (!enabled || !URL.canParse(url)) return url;
    const target = new URL(url);
    if (target.origin !== "https://tuyou.ai" || target.username || target.password) return url;
    return `/api/tuyou${target.pathname}${target.search}`;
}
