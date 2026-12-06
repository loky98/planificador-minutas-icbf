"use strict";
/*
 * Datos de la aplicación, todo en el navegador:
 *   - Base publicada: data/base.json del repositorio (alimentos, recetas con gramos por grupo, grupos, metas, ciclos de referencia).
 *   - Mis cambios a la base: lo que esta persona editó encima de la base publicada (IndexedDB, clave "cambios").
 *     null = eliminado. Se pueden descargar e importar como archivo para compartirlos.
 *   - Planes: IndexedDB, almacén "planes".
 * api(url, opciones) imita las rutas del antiguo servidor local para que la interfaz del planificador no cambie.
 */

// ------------------------------------------------------------------ IndexedDB
const DB = (() => {
  let abierta = null;
  function abrir() {
    return (abierta ||= new Promise((ok, mal) => {
      const r = indexedDB.open("planificador-icbf", 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore("kv");
        r.result.createObjectStore("planes", { keyPath: "id" });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    }));
  }
  async function tx(store, modo, fn) {
    const db = await abrir();
    return new Promise((ok, mal) => {
      const t = db.transaction(store, modo);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => ok(req ? req.result : undefined);
      t.onerror = () => mal(t.error);
      t.onabort = () => mal(t.error || new Error("Operación cancelada"));
    });
  }
  return {
    get: (k) => tx("kv", "readonly", (s) => s.get(k)),
    set: (k, v) => tx("kv", "readwrite", (s) => s.put(v, k)),
    planes: () => tx("planes", "readonly", (s) => s.getAll()),
    plan: (id) => tx("planes", "readonly", (s) => s.get(id)),
    guardarPlan: (p) => tx("planes", "readwrite", (s) => s.put(p)),
    borrarPlan: (id) => tx("planes", "readwrite", (s) => s.delete(id)),
  };
})();

const clonar = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const COLECCIONES = ["alimentos", "recetas", "grupos", "recomendaciones", "ciclos"];
const cambiosVacios = () => Object.fromEntries(COLECCIONES.map((c) => [c, {}]));

// ------------------------------------------------------------------ base + cambios
const Base = {
  publicada: null, // data/base.json
  cambios: cambiosVacios(),
  D: null, // datos combinados (publicada + cambios)
  C: null, // catálogo para el planificador
  baseNueva: false,

  async cargar() {
    const r = await fetch("data/base.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("No se pudo leer data/base.json (" + r.status + ")");
    this.publicada = await r.json();
    const c = (await DB.get("cambios")) || cambiosVacios();
    for (const k of COLECCIONES) c[k] ||= {};
    this.cambios = c;
    const vista = await DB.get("version_base");
    this.baseNueva = !!vista && vista !== this.publicada.version;
    await DB.set("version_base", this.publicada.version);
    if (this.limpiarPublicados()) await DB.set("cambios", this.cambios);
    this.construir();
  },

  /** Quita de mis cambios lo que ya es igual en la base publicada (p. ej. después de publicarla). */
  limpiarPublicados() {
    let n = 0;
    for (const col of COLECCIONES) {
      for (const [k, v] of Object.entries(this.cambios[col])) {
        const pub = this.valorPublicado(col, k);
        if ((v === null && pub === undefined) || (v !== null && iguales(v, pub))) { delete this.cambios[col][k]; n++; }
      }
    }
    return n;
  },

  valorPublicado(col, clave) {
    const b = this.publicada;
    if (col === "grupos") return b.grupos.find((g) => g.codigo === clave);
    if (col === "recomendaciones") return b.recomendaciones.find((r) => r.etiqueta === clave);
    return b[col][clave];
  },

  construir() {
    const b = this.publicada, c = this.cambios;
    const mezclarObj = (pub, cam) => {
      const o = { ...pub };
      for (const [k, v] of Object.entries(cam)) { if (v === null) delete o[k]; else o[k] = v; }
      return o;
    };
    const mezclarLista = (pub, cam, clave) => {
      const out = [];
      for (const x of pub) {
        const k = x[clave];
        if (k in cam) { if (cam[k] !== null) out.push(cam[k]); } else out.push(x);
      }
      for (const [k, v] of Object.entries(cam)) if (v !== null && !pub.some((x) => x[clave] === k)) out.push(v);
      return out;
    };
    this.D = {
      nutrientes: b.nutrientes, ul_nut: b.ul_nut, tiempos: b.tiempos, componentes: b.componentes, libres: b.libres,
      alimentos: mezclarObj(b.alimentos, c.alimentos),
      recetas: mezclarObj(b.recetas, c.recetas),
      grupos: mezclarLista(b.grupos, c.grupos, "codigo"),
      recomendaciones: mezclarLista(b.recomendaciones, c.recomendaciones, "etiqueta"),
      ciclos: mezclarObj(b.ciclos, c.ciclos),
    };
    this.C = this.catalogo();
  },

  /** Guarda un cambio (valor null = eliminar). Si queda igual a la base publicada, deja de ser un cambio. */
  async cambiar(col, clave, valor) {
    const pub = this.valorPublicado(col, clave);
    if ((valor === null && pub === undefined) || (valor !== null && iguales(valor, pub))) delete this.cambios[col][clave];
    else this.cambios[col][clave] = clonar(valor);
    await DB.set("cambios", this.cambios);
    this.construir();
  },

  async cambiarVarios(lista) {
    for (const [col, clave, valor] of lista) {
      const pub = this.valorPublicado(col, clave);
      if ((valor === null && pub === undefined) || (valor !== null && iguales(valor, pub))) delete this.cambios[col][clave];
      else this.cambios[col][clave] = clonar(valor);
    }
    await DB.set("cambios", this.cambios);
    this.construir();
  },

  async reemplazarCambios(c) {
    for (const k of COLECCIONES) c[k] ||= {};
    this.cambios = c;
    this.limpiarPublicados();
    await DB.set("cambios", this.cambios);
    this.construir();
  },

  estadoCambio(col, clave) {
    if (!(clave in this.cambios[col])) return "";
    if (this.cambios[col][clave] === null) return "eliminado";
    return this.valorPublicado(col, clave) === undefined ? "nuevo" : "editado";
  },

  numCambios() { return COLECCIONES.reduce((n, c) => n + Object.keys(this.cambios[c]).length, 0); },

  /** Base publicada + mis cambios, lista para subir al repositorio como data/base.json. */
  baseCombinada() {
    const D = this.D;
    return {
      formato: 1, version: new Date().toISOString().slice(0, 19), origen: "Editado en el planificador",
      nutrientes: D.nutrientes, ul_nut: D.ul_nut, tiempos: D.tiempos, componentes: D.componentes,
      grupos: D.grupos, alimentos: D.alimentos, recetas: D.recetas, recomendaciones: D.recomendaciones, ciclos: D.ciclos, libres: D.libres,
    };
  },

  // ---------------------------------------------------------------- cálculos
  aporteReceta(r, grupo) {
    const nk = this.D.nutrientes.length;
    const t = new Array(nk + 1).fill(0);
    let usa = false;
    for (const x of r.ing || []) {
      const gr = x.g ? x.g[grupo] : 0;
      const a = this.D.alimentos[x.codigo];
      if (!gr || !a) continue;
      usa = true;
      const neto = gr * (a.pct != null ? a.pct : 100) / 100;
      for (let i = 0; i < nk; i++) t[i] += neto * (a.nut[i] || 0) / 100;
      if (a.unidad && a.precio != null) t[nk] += gr * a.precio / a.unidad;
    }
    return usa ? t : undefined;
  },

  filasTipicas(grupo) {
    const ci = this.D.ciclos[grupo];
    if (!ci) return [];
    const T = this.D.tiempos;
    const vistos = new Map();
    [...ci.items].sort((a, b) => (T.indexOf(a.tiempo) - T.indexOf(b.tiempo)) || (a.orden - b.orden)).forEach((f) => {
      const k = f.tiempo + "|" + f.componente;
      if (!vistos.has(k)) vistos.set(k, { tiempo: f.tiempo, componente: f.componente });
    });
    return [...vistos.values()];
  },

  metas(etiqueta) {
    const r = this.D.recomendaciones.find((x) => x.etiqueta === etiqueta);
    return r ? { min: r.min, rien: r.rien, ul: r.ul } : null;
  },

  catalogo() {
    const D = this.D;
    const grupos = D.grupos.map((g) => ({ ...g, metas: this.metas(g.etiqueta), filas: this.filasTipicas(g.codigo), tiene_ciclo: !!D.ciclos[g.codigo] }));
    const recetas = Object.entries(D.recetas).map(([id, r]) => {
      const aporte = {};
      for (const g of D.grupos) { const a = this.aporteReceta(r, g.codigo); if (a) aporte[g.codigo] = a; }
      return { id, nombre: r.nombre, componente: r.componente, tipo: r.tipo, aporte };
    }).sort((a, b) => a.id.localeCompare(b.id, "es", { numeric: true }));
    return {
      maestro: { archivo: "Base publicada", modificado: this.publicada.version, cambios: this.numCambios() },
      nutrientes: D.nutrientes.map(([k, nombre]) => ({ k, nombre })),
      macros: ["kcal", "prot", "grasa", "cho"],
      ul_nut: D.ul_nut, tiempos: D.tiempos, componentes: D.componentes,
      grupos,
      recomendaciones: D.recomendaciones.map((r) => ({ etiqueta: r.etiqueta, metas: { min: r.min, rien: r.rien, ul: r.ul }, grupo: (D.grupos.find((g) => g.etiqueta === r.etiqueta) || {}).codigo || null })),
      recetas,
      libres: D.libres,
    };
  },

  detalleReceta(id, grupo, factor = 1) {
    const r = this.D.recetas[id];
    if (!r) return null;
    return {
      id, nombre: r.nombre, componente: r.componente, tipo: r.tipo, procedimiento: r.proc || "",
      ingredientes: [...r.ing].sort((a, b) => a.orden - b.orden).map((x) => {
        const a = this.D.alimentos[x.codigo] || {};
        const bruto = ((x.g || {})[grupo] || 0) * factor;
        const neto = bruto * (a.pct != null ? a.pct : 100) / 100;
        return { codigo: x.codigo, ingrediente: a.nombre || "¿código?", bruto, neto, kcal: neto * ((a.nut || [0])[0] || 0) / 100 };
      }),
    };
  },

  /** Modelo con la forma de maestro.leer_maestro() para el generador en Python. */
  modeloPython() {
    const D = this.D;
    const keys = D.nutrientes.map((n) => n[0]);
    const recs = D.recomendaciones.map((r) => {
      const d = { grupo: r.etiqueta };
      for (const k of keys) { d["min_" + k] = r.min[k] ?? null; d["rien_" + k] = r.rien[k] ?? null; }
      for (const k of D.ul_nut) d["ul_" + k] = r.ul[k] ?? null;
      return d;
    });
    const recetas = [], ingredientes = [];
    for (const [id, r] of Object.entries(D.recetas)) {
      recetas.push({ id, nombre: r.nombre, componente: r.componente, tipo: r.tipo, proc: r.proc || "" });
      for (const x of r.ing || []) ingredientes.push({ id, orden: x.orden, codigo: x.codigo, g: x.g || {} });
    }
    const ciclo = [];
    for (const [g, c] of Object.entries(D.ciclos)) {
      if (!D.grupos.some((x) => x.codigo === g)) continue;
      for (const it of c.items) ciclo.push({ grupo: g, dia: it.dia, tiempo: it.tiempo, orden: it.orden || 0, componente: it.componente, id: it.receta || "", libre: it.receta ? "" : it.libre || "", nota: it.nota || "" });
    }
    return { grupos: D.grupos, alimentos: D.alimentos, recetas, ingredientes, ciclo, recs };
  },
};

// ------------------------------------------------------------------ utilidades compartidas
function slugTexto(t) {
  return String(t || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 40) || "plan";
}

/** Igual que codigo_corto() en py/exportar_web.py. */
function codigoCorto(etiqueta, usados = []) {
  const t = String(etiqueta).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const partes = [];
  const pre = t.includes("madres") ? [["madres", "madres-gl"]] : [["gestante", "gest"], ["lactante", "lact"]];
  for (const [p, c] of pre) if (t.includes(p)) partes.push(c);
  const mm = t.match(/(\d+)\s*(?:-|a)\s*(\d+)\s*(meses|anos)/);
  const m60 = t.match(/mayores de (\d+)/);
  if (mm) partes.push(`${mm[1]}-${mm[2]}${mm[3] === "meses" ? "m" : "a"}`);
  else if (m60) partes.push(`${m60[1]}+a`);
  for (const [clave, c] of [["sin bienestarina", "sb"], ["con bienestarina", "cb"], ["3 tiempos", "3t"], ["dimf", "dimf"], ["crn", "crn"]]) if (t.includes(clave)) partes.push(c);
  const base = partes.join("-") || slugTexto(etiqueta).slice(0, 12);
  let cod = base.slice(0, 18), n = 2;
  while (usados.includes(cod)) cod = `${base.slice(0, 15)}-${n++}`;
  return cod;
}

function descargarArchivo(datos, nombre, tipo = "application/json") {
  const blob = datos instanceof Blob ? datos : new Blob([typeof datos === "string" ? datos : datos], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function leerArchivoJSON(aceptar = ".json,application/json") {
  return new Promise((ok, mal) => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = aceptar;
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return ok(null);
      try { ok(JSON.parse(await f.text())); } catch (e) { mal(new Error("El archivo no es un JSON válido: " + e.message)); }
    };
    inp.click();
  });
}

const fechaArchivo = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

// ------------------------------------------------------------------ planes
const Planes = {
  async lista(incluirEliminados = false) {
    const ps = (await DB.planes()).filter((p) => incluirEliminados || !p.eliminado);
    return ps.map((p) => ({
      id: p.id, nombre: p.nombre, grupo: p.grupo, etiqueta: p.etiqueta || "", factor: p.factor || 1, nombre_grupo: p.nombre_grupo || "",
      num_dias: p.num_dias, platos: (p.items || []).filter((i) => i.receta || i.libre).length,
      creado: p.creado, modificado: p.modificado, eliminado: p.eliminado || null,
    })).sort((a, b) => (b.modificado || "").localeCompare(a.modificado || ""));
  },
  validar(p) {
    if (!p.nombre || !String(p.nombre).trim()) throw new Error("El plan necesita un nombre.");
    p.nombre = String(p.nombre).trim().slice(0, 150);
    p.num_dias = Math.round(+p.num_dias);
    if (!(p.num_dias >= 1 && p.num_dias <= 42)) throw new Error("La duración debe estar entre 1 y 42 días.");
    p.factor = +p.factor || 1;
    if (!(p.factor >= 0.1 && p.factor <= 10)) throw new Error("El factor de gramos debe estar entre 0,1 y 10.");
    if (!p.grupo) throw new Error("El plan necesita un grupo de edad.");
    for (const k of ["tiempos", "filas", "items"]) p[k] ||= [];
    p.contexto ||= {};
    return p;
  },
  async guardar(p, nuevo = false) {
    p = this.validar(clonar(p));
    const ahora = new Date().toISOString().slice(0, 19);
    if (nuevo || !p.id) { p.id = `${slugTexto(p.nombre)}-${Math.random().toString(16).slice(2, 8)}`; p.creado = ahora; }
    p.creado ||= ahora;
    p.modificado = ahora;
    p.version = 1;
    delete p.eliminado;
    await DB.guardarPlan(p);
    return p;
  },
  async eliminar(id) { const p = await DB.plan(id); if (p) { p.eliminado = new Date().toISOString().slice(0, 19); await DB.guardarPlan(p); } },
  async restaurar(id) { const p = await DB.plan(id); if (p) { delete p.eliminado; await DB.guardarPlan(p); } },
  async borrarDefinitivo(id) { await DB.borrarPlan(id); },
  async importar(lista) {
    const existentes = new Set((await DB.planes()).map((p) => p.id));
    let n = 0;
    for (const p0 of lista) {
      const p = this.validar(clonar(p0));
      if (!p.id || existentes.has(p.id)) {
        const previo = p.id ? await DB.plan(p.id) : null;
        if (previo && iguales({ ...previo, eliminado: undefined }, { ...p, eliminado: undefined })) continue;
        p.id = `${slugTexto(p.nombre)}-${Math.random().toString(16).slice(2, 8)}`;
        if (previo) p.nombre += " (importado)";
      }
      delete p.eliminado;
      await DB.guardarPlan(p);
      existentes.add(p.id);
      n++;
    }
    return n;
  },
};

/** "Guardar en la base": deja el plan como ciclo de referencia del grupo; si el grupo es escalado, lo crea con gramos propios. */
async function planALaBase(plan) {
  const D = Base.D;
  const base = D.grupos.find((g) => g.codigo === plan.grupo);
  if (!base) throw new Error(`El grupo de gramos '${plan.grupo}' no existe en la base.`);
  const etiqueta = plan.etiqueta || base.etiqueta;
  const factor = +plan.factor || 1;
  let grupo = base.codigo, creado = false;
  const cambios = [];
  if (etiqueta !== base.etiqueta || factor !== 1) {
    const existente = D.grupos.find((g) => g.etiqueta === etiqueta);
    if (existente) throw new Error(`La base ya tiene el grupo '${existente.codigo}' para «${etiqueta}». Cambie el grupo del plan a ese (clic en el nombre del grupo) y vuelva a intentarlo.`);
    if (D.grupos.length >= 30) throw new Error("La base admite como máximo 30 grupos con gramos propios.");
    grupo = codigoCorto(etiqueta, D.grupos.map((g) => g.codigo));
    creado = true;
    cambios.push(["grupos", grupo, { codigo: grupo, nombre: plan.nombre_grupo || etiqueta, etiqueta, dias: plan.num_dias, activo: true }]);
    for (const [id, r] of Object.entries(D.recetas)) {
      if (!r.ing.some((x) => x.g && x.g[base.codigo])) continue;
      const r2 = clonar(r);
      for (const x of r2.ing) if (x.g && x.g[base.codigo]) x.g[grupo] = Math.round(x.g[base.codigo] * factor * 10) / 10;
      cambios.push(["recetas", id, r2]);
    }
  } else {
    const g2 = { ...base, dias: plan.num_dias };
    cambios.push(["grupos", grupo, g2]);
  }
  const pos = new Map(plan.filas.map((f, i) => [f.tiempo + "|" + f.componente, i]));
  const vistos = {};
  const items = plan.items.filter((it) => (it.receta || it.libre) && it.dia >= 1 && it.dia <= plan.num_dias).map((it) => {
    const k = `${it.dia}|${it.tiempo}|${it.componente}`;
    vistos[k] = (vistos[k] || 0) + 1;
    return { dia: it.dia, tiempo: it.tiempo, orden: (pos.has(it.tiempo + "|" + it.componente) ? pos.get(it.tiempo + "|" + it.componente) : 90) * 10 + vistos[k], componente: it.componente, receta: it.receta || null, libre: it.receta ? "" : it.libre || "", nota: it.nota || "" };
  });
  const antes = D.ciclos[grupo] ? D.ciclos[grupo].items.length : 0;
  cambios.push(["ciclos", grupo, { num_dias: plan.num_dias, items }]);
  await Base.cambiarVarios(cambios);
  let planNuevo = null;
  if (creado) planNuevo = await Planes.guardar({ ...plan, grupo, etiqueta, factor: 1, nombre_grupo: plan.nombre_grupo || etiqueta });
  return { grupo, grupo_creado: creado, filas_antes: antes, filas_ahora: items.length, plan: planNuevo };
}

// ------------------------------------------------------------------ api local (mismas rutas que el servidor anterior)
async function api(url, opts = {}) {
  const metodo = opts.method || "GET";
  const [ruta, qs] = url.split("?");
  const q = new URLSearchParams(qs || "");
  const p = ruta.split("/").filter(Boolean).map(decodeURIComponent); // ["api", ...]
  const err404 = (t) => { throw new Error(t || "No encontrado"); };
  if (p[1] === "catalogo") return Base.C;
  if (p[1] === "recetas") return Base.detalleReceta(p[2], q.get("grupo") || "", +(q.get("factor") || 1)) || err404("No existe la receta");
  if (p[1] === "maestro" && p[2] === "ciclo") {
    const g = Base.D.grupos.find((x) => x.codigo === p[3]);
    const c = Base.D.ciclos[p[3]] || { num_dias: g ? g.dias : 28, items: [] };
    return { grupo: p[3], num_dias: Math.max(c.num_dias, ...c.items.map((i) => i.dia), 1), filas: Base.filasTipicas(p[3]), items: clonar(c.items) };
  }
  if (p[1] === "planes") {
    if (p.length === 2 && metodo === "GET") return Planes.lista();
    if (p.length === 2 && metodo === "POST") return Planes.guardar(opts.body, true);
    const id = p[2];
    if (p.length === 3 && metodo === "GET") { const x = await DB.plan(id); if (!x || x.eliminado) err404("No existe el plan"); return x; }
    if (p.length === 3 && metodo === "PUT") return Planes.guardar({ ...opts.body, id });
    if (p.length === 3 && metodo === "DELETE") { await Planes.eliminar(id); return { ok: true }; }
    if (p[3] === "exportar") {
      const x = await DB.plan(id);
      return Exportador.exportarPlan(x);
    }
    if (p[3] === "al-maestro") return planALaBase(await DB.plan(id));
  }
  throw new Error("Ruta desconocida: " + url);
}
