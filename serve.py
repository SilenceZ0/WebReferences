"""Servidor local de WebReferences: sirve la web y da al editor guardar, eliminar y publicar.

Uso:  python serve.py   (o doble clic en editor.bat)
  POST /__save     -> guarda una ficha en data/referencias.json y sus imágenes en imagenes/<id>/
  POST /__delete   -> elimina una ficha y su carpeta
  GET  /__publish  -> cambios pendientes de subir
  POST /__sobre-save, /__sobre-delete, /__sobre-order, /__sobre-category -> lo mismo para C0LLECTIONs, en sobres/
  POST /__tool-save, /__tool-delete, /__tool-order -> programas de T00Ls, en data/herramientas.json e iconos/
  POST /__publish  -> git commit + push de data/, imagenes/, iconos/ y sobres/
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
SOBRES = os.path.join(ROOT, "sobres")
SOBRES_DATA = os.path.join(SOBRES, "sobres.json")
ICONS = os.path.join(ROOT, "iconos")
TOOLS_DATA = os.path.join(ROOT, "data", "herramientas.json")
PATHS = ["data", "imagenes", "iconos", "sobres"]  # lo único que publica el botón
ORIGINS = {f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"}
ID = re.compile(r"[a-z0-9][a-z0-9-]{0,79}")
FILE = re.compile(r"[a-z0-9][a-z0-9-]{0,79}\.(webp|jpg|png|gif)")
SOBRE_FILE = re.compile(r"[a-z0-9][a-z0-9-]{0,79}\.(webp|jpg|png|gif|svg)")
ICON_FILE = re.compile(r"[a-z0-9][a-z0-9-]{0,79}\.(webp|png|svg)")
COLOR = re.compile(r"#[0-9a-f]{6}")
PAYS = {"gratis", "condiciones", "unico", "suscripcion"}
SYSTEMS = {"windows", "mac", "linux", "ipad", "android", "web"}
MAX_BODY = 200 * 1024 * 1024
LOCK = threading.Lock()


def git(*args):
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return r.returncode, (r.stdout + r.stderr).strip()


def load(path=DATA):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def store(data, path=DATA):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(tmp, path)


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


def load_sobres():
    return load(SOBRES_DATA) if os.path.isfile(SOBRES_DATA) else {"sobres": []}


def check_category(data, cid):
    if cid not in [c["id"] for c in data.get("categorias", [])]:
        raise ValueError("Elige una categoría para el sobre.")


def categorize_sobre(pid, cid):
    data = load_sobres()
    check_category(data, cid)
    pack = next((p for p in data["sobres"] if p["id"] == pid), None)
    if not pack:
        raise ValueError("Ese sobre ya no existe.")
    pack["categoria"] = cid
    store(data, SOBRES_DATA)


def save_sobre(body):
    pack, files = body["sobre"], body.get("files", {})
    pid, refs = pack["id"], pack["referencias"]
    if not ID.fullmatch(pid) or not all(SOBRE_FILE.fullmatch(n) for n in files):
        raise ValueError("Nombre de sobre o de archivo no válido.")
    prefix = f"sobres/{pid}/"
    used = [pack["sobre"], *(r["thumb"] for r in refs), *(m["src"] for r in refs for m in r["images"])]
    if pack.get("portada"):
        used.append(pack["portada"]["src"])
    if not refs or not all(r["images"] for r in refs) or not all(u.startswith(prefix) and SOBRE_FILE.fullmatch(u[len(prefix):]) for u in used):
        raise ValueError("El sobre no tiene imágenes válidas.")
    decoded = {n: base64.b64decode(b, validate=True) for n, b in files.items()}
    data = load_sobres()               # si el JSON está dañado, falla aquí sin tocar nada
    check_category(data, pack.get("categoria"))
    packs = data["sobres"]
    i = next((i for i, p in enumerate(packs) if p["id"] == pid), None)
    if body.get("nuevo") and i is not None:
        raise ValueError("Ya existe un sobre con ese identificador.")
    folder = os.path.join(SOBRES, pid)
    os.makedirs(folder, exist_ok=True)
    for name, blob in decoded.items():
        with open(os.path.join(folder, name), "wb") as f:
            f.write(blob)
    keep = {u[len(prefix):] for u in used}
    missing = [n for n in keep if not os.path.isfile(os.path.join(folder, n))]
    if missing:
        raise ValueError("Faltan imágenes: " + ", ".join(missing))
    if i is None:
        packs.append(pack)
    else:
        packs[i] = pack
    store(data, SOBRES_DATA)
    for name in os.listdir(folder):    # imágenes quitadas del sobre
        if name not in keep:
            os.remove(os.path.join(folder, name))


def delete_sobre(pid):
    if not ID.fullmatch(pid):
        raise ValueError("Sobre no válido.")
    data = load_sobres()
    if not any(p["id"] == pid for p in data["sobres"]):
        raise ValueError("Ese sobre ya no existe.")
    data["sobres"] = [p for p in data["sobres"] if p["id"] != pid]
    store(data, SOBRES_DATA)
    shutil.rmtree(os.path.join(SOBRES, pid), ignore_errors=True)


def order_sobres(ids):
    data = load_sobres()
    packs = {p["id"]: p for p in data["sobres"]}
    if len(ids) != len(packs) or set(ids) != set(packs):
        raise ValueError("La lista de sobres ha cambiado. Recarga la página.")
    data["sobres"] = [packs[i] for i in ids]
    store(data, SOBRES_DATA)


def check_tool(tool, data):
    """Devuelve el programa con sus campos en orden, o explica qué le falta."""
    phases, ids = {p["id"] for p in data["fases"]}, {t["id"] for t in data["herramientas"]}
    texts = lambda v: isinstance(v, list) and all(isinstance(x, str) and x.strip() for x in v)
    link = lambda u: isinstance(u, str) and re.match(r"https?://", u)
    for ok, error in [
        (ID.fullmatch(tool.get("id", "")), "Identificador no válido."),
        (tool.get("nombre") and tool.get("sigla"), "Falta el nombre o las siglas."),
        (COLOR.fullmatch(tool.get("color", "")), "Color no válido."),
        (tool.get("pago") and set(tool["pago"]) <= PAYS, "Elige una forma de pago."),
        (tool.get("nivel") in (1, 2, 3), "Elige un nivel."),
        (tool.get("sistemas") and set(tool["sistemas"]) <= SYSTEMS, "Elige al menos un sistema."),
        (link(tool.get("web")) and (not tool.get("aprende") or link(tool["aprende"])), "Los enlaces deben empezar por https://"),
        (tool.get("usos") and set(tool["usos"]) <= phases and texts(list(tool["usos"].values())), "Explica para qué se usa en al menos una fase."),
        (texts(tool.get("bien", [])) and texts(tool.get("mal", [])), "Hay un punto vacío."),
        (set(tool.get("alternativas", [])) <= ids - {tool.get("id")}, "Una de las alternativas ya no existe."),
        (not tool.get("icono") or ICON_FILE.fullmatch(tool["icono"]), "Icono no válido."),
    ]:
        if not ok:
            raise ValueError(error)
    empty = {"bien": [], "mal": [], "alternativas": [], "precio": "", "aprende": ""}
    keys = ["id", "nombre", "sigla", "icono", "color", "pago", "precio", "nivel", "sistemas", "web", "aprende", "usos", "bien", "mal", "alternativas"]
    return {k: tool.get(k, empty.get(k)) for k in keys if k != "icono" or tool.get("icono")}


def drop_icon(name, data):
    if name and ICON_FILE.fullmatch(name) and not any(t.get("icono") == name for t in data["herramientas"]):
        path = os.path.join(ICONS, name)
        if os.path.isfile(path):
            os.remove(path)


def save_tool(body):
    data = load(TOOLS_DATA)
    tool, tools = check_tool(body["programa"], data), data["herramientas"]
    i = next((i for i, t in enumerate(tools) if t["id"] == tool["id"]), None)
    if body.get("nuevo") and i is not None:
        raise ValueError("Ya existe un programa con ese identificador.")
    if not body.get("nuevo") and i is None:
        raise ValueError("Ese programa ya no existe. Recarga la página.")
    if tool.get("icono"):
        path = os.path.join(ICONS, tool["icono"])
        if body.get("imagen"):
            if os.path.exists(path):
                raise ValueError("Ya existe un icono con ese nombre.")
            blob = base64.b64decode(body["imagen"], validate=True)
            os.makedirs(ICONS, exist_ok=True)
            with open(path, "wb") as f:
                f.write(blob)
        elif not os.path.isfile(path):
            raise ValueError("Falta la imagen del icono.")
    before = tools[i].get("icono") if i is not None else None
    if i is None:
        tools.append(tool)
    else:
        tools[i] = tool
    store(data, TOOLS_DATA)
    drop_icon(before, data)


def delete_tool(tid):
    data = load(TOOLS_DATA)
    tool = next((t for t in data["herramientas"] if t["id"] == tid), None)
    if not tool:
        raise ValueError("Ese programa ya no existe.")
    data["herramientas"].remove(tool)
    for t in data["herramientas"]:     # nadie puede seguir recomendándolo
        t["alternativas"] = [a for a in t["alternativas"] if a != tid]
    store(data, TOOLS_DATA)
    drop_icon(tool.get("icono"), data)


def order_tools(ids):
    data = load(TOOLS_DATA)
    tools = {t["id"]: t for t in data["herramientas"]}
    if len(ids) != len(tools) or set(ids) != set(tools):
        raise ValueError("La lista de programas ha cambiado. Recarga la página.")
    data["herramientas"] = [tools[i] for i in ids]
    store(data, TOOLS_DATA)


def pending_list(path, key, label, order):
    """Cambios sin subir de una lista con id y nombre."""
    code, old = git("show", "HEAD:" + path)
    try:
        old = json.loads(old)[key] if code == 0 else []
    except ValueError:
        old = []
    file = os.path.join(ROOT, *path.split("/"))
    new = load(file)[key] if os.path.isfile(file) else []
    a, b = {p["id"]: p for p in old}, {p["id"]: p for p in new}
    out = [f"{label} nuevo: {p['nombre']}" for i, p in b.items() if i not in a]
    out += [f"{label} editado: {p['nombre']}" for i, p in b.items() if i in a and a[i] != p]
    out += [f"{label} eliminado: {p['nombre']}" for i, p in a.items() if i not in b]
    if [i for i in a if i in b] != [i for i in b if i in a]:
        out.append(order)
    return out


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
    return (out + pending_list("sobres/sobres.json", "sobres", "Sobre", "Orden de los sobres")
            + pending_list("data/herramientas.json", "herramientas", "Programa", "Orden de los programas"))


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
                elif self.path == "/__sobre-save":
                    save_sobre(body)
                elif self.path == "/__sobre-delete":
                    delete_sobre(body["id"])
                elif self.path == "/__sobre-order":
                    order_sobres(body["ids"])
                elif self.path == "/__sobre-category":
                    categorize_sobre(body["id"], body["categoria"])
                elif self.path == "/__tool-save":
                    save_tool(body)
                elif self.path == "/__tool-delete":
                    delete_tool(body["id"])
                elif self.path == "/__tool-order":
                    order_tools(body["ids"])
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
