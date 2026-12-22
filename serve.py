"""Servidor local de WebReferences: sirve la web y da al editor guardar, eliminar y publicar.

Uso:  python serve.py   (o doble clic en editor.bat)
  POST /__save     -> guarda una ficha en data/referencias.json y sus imágenes en imagenes/<id>/
  POST /__delete   -> elimina una ficha y su carpeta
  GET  /__publish  -> cambios pendientes de subir
  POST /__publish  -> git commit + push de data/ e imagenes/
Solo escucha en 127.0.0.1: no es accesible desde otros equipos.
"""
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = 8766
ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data", "referencias.json")
IMAGES = os.path.join(ROOT, "imagenes")
PATHS = ["data", "imagenes"]           # lo único que publica el botón
ORIGINS = {f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"}
ID = re.compile(r"[a-z0-9][a-z0-9-]{0,79}")
FILE = re.compile(r"[a-z0-9][a-z0-9-]{0,79}\.(webp|jpg|png|gif)")
MAX_BODY = 200 * 1024 * 1024
LOCK = threading.Lock()


def git(*args):
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return r.returncode, (r.stdout + r.stderr).strip()


def load():
    with open(DATA, encoding="utf-8") as f:
        return json.load(f)


def store(data):
    tmp = DATA + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(tmp, DATA)


def save(body):
    ref, files = body["ref"], body.get("files", {})
    rid = ref["id"]
    if not ID.fullmatch(rid) or not all(FILE.fullmatch(n) for n in files):
        raise ValueError("Nombre de ficha o de archivo no válido.")
    prefix = f"imagenes/{rid}/"
    used = [ref["thumb"], *(m["src"] for m in ref["images"])]
    if not ref["images"] or not all(u.startswith(prefix) and FILE.fullmatch(u[len(prefix):]) for u in used):
        raise ValueError("La ficha no tiene imágenes válidas.")
    decoded = {n: base64.b64decode(b, validate=True) for n, b in files.items()}
    data = load()                      # si el JSON está dañado, falla aquí sin tocar nada
    folder = os.path.join(IMAGES, rid)
    os.makedirs(folder, exist_ok=True)
    for name, blob in decoded.items():
        with open(os.path.join(folder, name), "wb") as f:
            f.write(blob)
    keep = {u[len(prefix):] for u in used}
    missing = [n for n in keep if not os.path.isfile(os.path.join(folder, n))]
    if missing:
        raise ValueError("Faltan imágenes: " + ", ".join(missing))
    refs = data["referencias"]
    i = next((i for i, r in enumerate(refs) if r["id"] == rid), None)
    if i is None:
        refs.append(ref)
    else:
        refs[i] = ref
    store(data)
    for name in os.listdir(folder):    # imágenes quitadas de la ficha
        if name not in keep:
            os.remove(os.path.join(folder, name))


def delete(rid):
    if not ID.fullmatch(rid):
        raise ValueError("Ficha no válida.")
    data = load()
    data["referencias"] = [r for r in data["referencias"] if r["id"] != rid]
    store(data)
    shutil.rmtree(os.path.join(IMAGES, rid), ignore_errors=True)


def pending():
    """Resumen legible de lo que falta por subir."""
    code, old = git("show", "HEAD:data/referencias.json")
    try:
        old = {r["id"]: r for r in json.loads(old)["referencias"]} if code == 0 else {}
    except ValueError:
        old = {}
    new = {r["id"]: r for r in load()["referencias"]}
    name = lambda r: r.get("title") or "Sin título"
    out = [f"Nueva: {name(r)}" for i, r in new.items() if i not in old]
    out += [f"Editada: {name(r)}" for i, r in new.items() if i in old and old[i] != r]
    out += [f"Eliminada: {name(r)}" for i, r in old.items() if i not in new]
    return out


def size(*skip, top=ROOT):
    total = 0
    for folder, dirs, files in os.walk(top):
        if folder == top:
            dirs[:] = [d for d in dirs if d not in skip]
        for f in files:
            try:
                total += os.path.getsize(os.path.join(folder, f))
            except OSError:
                pass               # archivo temporal que git acaba de borrar
    return total


def space():
    """Bytes de la web y del historial de git; GitHub pone el límite de 1 GB a cada uno por separado."""
    return {"web": size(".git", ".claude", "__pycache__"), "history": size(top=os.path.join(ROOT, ".git"))}


def status():
    has_git = os.path.isdir(os.path.join(ROOT, ".git")) and git("remote", "get-url", "origin")[0] == 0
    if not has_git:
        return {"git": False, "changes": [], "unpushed": False, "space": space()}
    code, ahead = git("rev-list", "--count", "@{u}..HEAD")
    return {"git": True, "changes": pending(), "unpushed": code == 0 and ahead != "0", "space": space()}


def publish():
    paths = [p for p in PATHS if os.path.isdir(os.path.join(ROOT, p)) or git("ls-files", "--", p)[1]]
    changes = pending()
    steps = []
    if git("status", "--porcelain", "--", *paths)[1]:
        msg = changes[0] if len(changes) == 1 else f"Publicar {len(changes)} cambios"
        steps += [["add", "-A", "--", *paths], ["commit", "-m", msg, "--", *paths]]
    steps.append(["push", "origin", "HEAD"])
    for args in steps:
        code, out = git(*args)
        if code:
            raise RuntimeError(f"Falló git {args[0]}:\n{out}")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def reply(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/__publish":
            with LOCK:
                return self.reply(200, status())
        super().do_GET()

    def do_POST(self):
        size = int(self.headers.get("Content-Length") or 0)
        # Solo el propio editor (misma web local) puede escribir
        if self.headers.get("Origin") not in ORIGINS or self.headers.get("X-Editor") != "1" or size > MAX_BODY:
            self.close_connection = True
            return self.reply(403, {"error": "Petición no permitida o demasiado grande."})
        try:
            body = json.loads(self.rfile.read(size) or b"{}")
            with LOCK:
                if self.path == "/__save":
                    save(body)
                elif self.path == "/__delete":
                    delete(body["id"])
                elif self.path == "/__publish":
                    publish()
                else:
                    return self.reply(404, {"error": "No existe"})
            self.reply(200, {"ok": True})
        except Exception as e:
            self.reply(500, {"error": str(e) or type(e).__name__})


if __name__ == "__main__":
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        print(f"El puerto {PORT} ya está en uso: el servidor probablemente ya está abierto.")
        sys.exit(1)
    print(f"Web local:  http://localhost:{PORT}/\nEditor:     http://localhost:{PORT}/admin.html\nCtrl+C para cerrar.", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
