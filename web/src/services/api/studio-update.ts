import { apiGet, apiPost } from "./request";

type UpdateStatus = { ready: boolean; current: string; latest: string; status: string };
const url = "/api/admin/studio-update";

export function fetchUpdateStatus(token: string) {
    return apiGet<UpdateStatus>(url, undefined, token);
}

export function requestUpdate(token: string, action: "check" | "upgrade") {
    return apiPost<boolean>(url + "?action=" + action, {}, token);
}
