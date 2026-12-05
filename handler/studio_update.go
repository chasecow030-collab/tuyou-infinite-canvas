package handler

import (
	"errors"
	"net/http"
	"os"
	"strings"
)

const updateState = "/run/tuyou-update/state/"
const updateInbox = "/run/tuyou-update/inbox/"

func StudioUpdateStatus(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	read := func(name string) string {
		data, _ := os.ReadFile(updateState + name)
		return strings.TrimSpace(string(data))
	}
	_, err := os.Stat(updateState + "status")
	OK(w, map[string]any{
		"ready": err == nil, "current": os.Getenv("TUYOU_BUILD"),
		"latest": read("latest"), "status": read("status"),
	})
}

func StudioUpdateRequest(w http.ResponseWriter, r *http.Request) {
	action := r.URL.Query().Get("action")
	if action != "check" && action != "upgrade" {
		FailWithStatus(w, http.StatusBadRequest, "无效操作")
		return
	}
	if _, err := os.Stat(updateState + "status"); err != nil {
		FailWithStatus(w, http.StatusServiceUnavailable, "请先在旧机安装升级服务")
		return
	}
	f, err := os.OpenFile(updateInbox+action, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil && !errors.Is(err, os.ErrExist) {
		FailWithStatus(w, http.StatusServiceUnavailable, "升级服务不可用")
		return
	}
	if err == nil {
		_ = f.Close()
	}
	OK(w, true)
}
