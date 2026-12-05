#!/usr/bin/env python3
"""Install or run the host-side updater for the Tuyou canvas Compose project."""
import fcntl
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen

APP = Path("/root/tuyou-canvas-old-vps")
BASE = Path("/var/lib/tuyou-canvas-update")
STATE = BASE / "state"
INBOX = BASE / "inbox"
COMPOSE = APP / "compose.yaml"
DATA = APP / "data"
PENDING = BASE / "pending"
REPO = "chasecow030-collab/tuyou-infinite-canvas"
REGISTRY = "ghcr.io/" + REPO
RELEASES = "https://github.com/" + REPO + "/releases/download/"
TAG = re.compile(r"studio-r[1-9][0-9]*")
BIN = Path("/usr/local/lib/tuyou-canvas/updater.py")
UNITS = Path("/etc/systemd/system")

def run(*args, capture=False):
    return subprocess.run(args, cwd=APP, check=True, stdout=subprocess.PIPE if capture else None, text=True).stdout

def compose(*args, capture=False):
    return run("docker", "compose", "-p", "tuyou-canvas", *args, capture=capture)

def atomic(path, value):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as tmp:
        tmp.write(value)
        tmp.flush()
        os.fsync(tmp.fileno())
    os.replace(tmp.name, path)

def status(text):
    atomic(STATE / "status", text)
    print(text, flush=True)

def config():
    return json.loads(compose("config", "--format", "json", capture=True))["services"]["canvas"]

def validate():
    svc = config()
    if not (APP / ".env").is_file() or not DATA.is_dir() or DATA.is_symlink():
        raise ValueError("找不到现有 .env 或 data")
    if not any(m.get("type") == "bind" and m.get("source") == str(DATA) and m.get("target") == "/app/data" for m in svc["volumes"]):
        raise ValueError("当前画布数据挂载与预期不符")
    if not any(str(p.get("published")) == "8796" and p.get("host_ip") == "127.0.0.1" for p in svc.get("ports", [])):
        raise ValueError("未找到现有 8796 本地端口")
    return svc

def fetch_json(url):
    with urlopen(url, timeout=30) as response:
        return json.load(response)

def check():
    status("进行中 · 正在检查 GitHub 发布")
    release = fetch_json("https://api.github.com/repos/" + REPO + "/releases/latest")
    tag = release["tag_name"]
    if not TAG.fullmatch(tag) or release["draft"] or release["prerelease"]:
        raise ValueError("找不到兔邮正式版本")
    atomic(STATE / "latest", tag)
    status("已检查，最新版本为 " + tag)
    return tag

def prepare(tag):
    arch = {"x86_64": "amd64", "aarch64": "arm64"}[platform.machine()]
    prefix = RELEASES + tag + "/"
    manifest = fetch_json(prefix + arch + ".json")
    if manifest["version"] != tag or not re.fullmatch(r"sha256:[0-9a-f]{64}", manifest["id"]):
        raise ValueError("发布清单无效")
    image = REGISTRY + ":" + tag + "-" + arch
    def loaded():
        result = subprocess.run(["docker", "image", "inspect", "-f", "{{.Id}}", image], text=True, capture_output=True)
        return result.returncode == 0 and result.stdout.strip() == manifest["id"]
    if not loaded():
        subprocess.run(["docker", "pull", image], timeout=900, check=False)
    if not loaded():
        if not re.fullmatch(r"[0-9a-f]{64}", manifest["sha256"]):
            raise ValueError("镜像校验值无效")
        with tempfile.TemporaryDirectory(dir=BASE) as tmp:
            archive = Path(tmp) / "image.tgz"
            run("curl", "-fL", "--retry", "2", "--connect-timeout", "15", "--max-time", "1800", "-o", str(archive), prefix + arch + ".tar.gz")
            digest = hashlib.sha256()
            with archive.open("rb") as file:
                for chunk in iter(lambda: file.read(1024 * 1024), b""):
                    digest.update(chunk)
            if digest.hexdigest() != manifest["sha256"]:
                raise ValueError("镜像下载校验失败")
            run("docker", "load", "-i", str(archive))
    if not loaded():
        raise ValueError("镜像 ID 与发布清单不一致")
    return image

def new_compose(text, image, previous_image):
    # Edit only the known deployment template and keep existing Compose overrides.
    old = "    image: " + previous_image
    if text.splitlines().count(old) != 1:
        raise ValueError("compose.yaml 的 image 写法与当前运行配置不符")
    text = text.replace(old + "\n", "    image: " + image + "\n", 1)
    anchor = "      - ./data:/app/data\n"
    if text.count(anchor) != 1:
        raise ValueError("找不到现有 data 配置行")
    mounts = "      - " + str(STATE) + ":/run/tuyou-update/state:ro\n      - " + str(INBOX) + ":/run/tuyou-update/inbox\n"
    if mounts not in text:
        text = text.replace(anchor, anchor + mounts)
    return text

def healthy():
    for _ in range(45):
        try:
            with urlopen("http://127.0.0.1:8796/api/health", timeout=3) as response:
                if response.read(16).strip() == b"ok":
                    with urlopen("http://127.0.0.1:8796/", timeout=5) as home:
                        if home.status == 200:
                            return True
        except OSError:
            pass
        time.sleep(2)
    return False

def start():
    compose("up", "-d", "--no-build", "--no-deps", "--pull", "never", "canvas")
    if not healthy():
        raise RuntimeError("画布健康检查失败")

def recover():
    backup = Path(PENDING.read_text())
    status("进行中 · 正在恢复上一版本")
    if (backup / "ready").exists():
        compose("stop", "canvas")
        # A second recovery may follow a power failure during either rename.
        if (backup / "data").is_dir():
            if DATA.exists():
                DATA.rename(backup / "failed-data")
            (backup / "data").rename(DATA)
    atomic(COMPOSE, (backup / "compose.yaml").read_text())
    start()
    PENDING.unlink()
    status("已恢复升级前的画布")

def upgrade(tag):
    if not TAG.fullmatch(tag):
        raise ValueError("请先检查更新")
    svc = validate()
    status("进行中 · 正在获取 " + tag)
    image = prepare(tag)
    cid = compose("ps", "-q", "canvas", capture=True).strip()
    if not cid:
        raise RuntimeError("现有画布未运行")
    previous_id = run("docker", "inspect", "-f", "{{.Image}}", cid, capture=True).strip()
    desired_id = run("docker", "image", "inspect", "-f", "{{.Id}}", image, capture=True).strip()
    original = COMPOSE.read_text()
    candidate = new_compose(original, image, svc["image"])
    if original == candidate and previous_id == desired_id and healthy():
        status("当前已是 " + tag)
        return
    if run("docker", "image", "inspect", "-f", "{{.Id}}", svc["image"], capture=True).strip() != previous_id:
        raise ValueError("当前镜像与 Compose 不一致，无法可靠回退")
    if shutil.disk_usage(APP).free < int(run("du", "-sb", str(DATA), capture=True).split()[0]) + 128 * 1024**2:
        raise RuntimeError("空间不足以备份画布数据")
    backup_root = APP / ".tuyou-backups"
    backup_root.mkdir(mode=0o700, exist_ok=True)
    backup = Path(tempfile.mkdtemp(dir=backup_root))
    atomic(backup / "compose.yaml", original)
    atomic(PENDING, str(backup))
    try:
        status("进行中 · 正在备份画布并切换版本")
        compose("stop", "canvas")
        run("cp", "-a", "--reflink=auto", str(DATA), str(backup / "data"))
        (backup / "ready").touch()
        atomic(COMPOSE, candidate)
        if validate()["image"] != image:
            raise ValueError("其他 Compose 配置覆盖了新镜像")
        start()
        PENDING.unlink()
    except BaseException:
        recover()
        raise
    status("升级成功，正在运行 " + tag)

def install():
    validate()
    BIN.parent.mkdir(parents=True, exist_ok=True)
    if Path(__file__).resolve() != BIN:
        shutil.copyfile(__file__, BIN)
    (UNITS / "tuyou-canvas-update.service").write_text(
        "[Unit]\nDescription=Tuyou canvas update\nAfter=docker.service\n[Service]\nType=oneshot\nTimeoutStartSec=infinity\nExecStart=/usr/bin/python3 " + str(BIN) + " dispatch\n")
    (UNITS / "tuyou-canvas-update.path").write_text(
        "[Unit]\nDescription=Watch Tuyou canvas update requests\nAfter=docker.service\n[Path]\nPathExists=" + str(INBOX / "check") + "\nPathExists=" + str(INBOX / "upgrade") + "\nPathExists=" + str(PENDING) + "\n[Install]\nWantedBy=multi-user.target\n")
    run("systemctl", "daemon-reload")
    run("systemctl", "enable", "--now", "tuyou-canvas-update.path")
    upgrade(check())

def main():
    if os.geteuid() != 0:
        raise SystemExit("请使用 root")
    os.umask(0o077)
    for folder in (BASE, STATE, INBOX):
        folder.mkdir(mode=0o700, exist_ok=True)
    with (BASE / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if PENDING.exists():
            recover()
        if sys.argv[1:] == ["install"]:
            install()
        elif sys.argv[1:] == ["dispatch"]:
            if (INBOX / "upgrade").is_file():
                (INBOX / "upgrade").unlink()
                upgrade((STATE / "latest").read_text().strip())
            if (INBOX / "check").is_file():
                (INBOX / "check").unlink()
                check()
        else:
            raise ValueError("操作应为 install 或 dispatch")

if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        status("操作失败 · " + str(error))
        sys.exit(1)
