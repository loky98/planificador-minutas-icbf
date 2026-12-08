"use strict";
/* Planificador de minutas ICBF — interfaz (sin dependencias externas). */

// ------------------------------------------------------------------ utilidades
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const _f1 = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
const _f0 = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const f1 = (v) => (v == null ? "—" : _f1.format(v));
const f0 = (v) => (v == null ? "—" : _f0.format(v));
const f2 = (v) => new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(v);
const pct = (v) => (v == null ? "—" : _f0.format(v * 100) + " %");
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const rango = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
const SIN_REPETICION = new Set(["LÁCTEO", "AGUA", "GRASA"]); // componentes que pueden repetirse en la semana

const S = {
  cat: null, rec: {}, grupos: {}, NK: [], MACROS: new Set(),
  planes: [], plan: null, semana: 0, diaSel: 1,
  hist: [], fut: [], clip: null, timer: null, guardando: null, uid: 0,
};

let _avisoT = null;
function aviso(texto, error = false) {
  const el = $("#aviso");
  el.textContent = texto;
  el.className = "aviso" + (error ? " error" : "");
  clearTimeout(_avisoT);
  _avisoT = setTimeout(() => el.classList.add("oculto"), error ? 7000 : 3500);
}

function confirmar(titulo, html, textoSi = "Aceptar", peligro = false) {
  const dlg = $("#dlg-confirmar");
  $("#conf-titulo").textContent = titulo;
  $("#conf-texto").innerHTML = html;
  const si = $("#conf-si");
  si.textContent = textoSi;
  si.className = peligro ? "primario peligro" : "primario";
  dlg.returnValue = "";
  dlg.showModal();
  return new Promise((ok) => dlg.addEventListener("close", () => ok(dlg.returnValue === "si"), { once: true }));
}

// ------------------------------------------------------------------ cálculo
function aporteReceta(r, grupo, factor) {
  const a = r && r.aporte[grupo];
  if (!a) return undefined; // sin gramos para el grupo
  return factor && factor !== 1 ? a.map((v) => v * factor) : a;
}
function aporte(it, grupo, factor) {
  if (!it.receta) return null; // texto libre
  const r = S.rec[it.receta];
  if (!r) return undefined;
  return aporteReceta(r, grupo || S.plan.grupo, grupo ? factor : S.plan.factor);
}
const etiquetaPlan = (p = S.plan) => p.etiqueta || (S.grupos[p.grupo] ? S.grupos[p.grupo].etiqueta : "");
function nombreGrupo(p = S.plan) {
  const g = S.grupos[p.grupo];
  if (g && (!p.etiqueta || p.etiqueta === g.etiqueta) && (p.factor || 1) === 1) return g.nombre;
  return p.nombre_grupo || p.etiqueta || p.grupo;
}
const escalado = (p = S.plan) => (p.factor || 1) !== 1 || (S.grupos[p.grupo] && etiquetaPlan(p) !== S.grupos[p.grupo].etiqueta);

function totalesDia(d) {
  const t = new Array(S.NK.length + 1).fill(0);
  for (const it of S.plan.items) {
    if (it.dia !== d) continue;
    const a = aporte(it);
    if (a) a.forEach((v, i) => (t[i] += v));
  }
  return t;
}

function metas() { const r = S.recs[etiquetaPlan()]; return r ? r.metas : (S.grupos[S.plan.grupo] || {}).metas; }

function evaluar(vec) {
  const m = metas();
  return S.cat.nutrientes.map((n, i) => {
    const k = n.k, v = vec[i];
    const meta = m ? m.min[k] : null;
    const ul = m && m.ul[k] != null ? m.ul[k] : null;
    const p = meta ? v / meta : null;
    let e;
    if (p == null) e = "nada";
    else if (ul != null && v > ul) e = "mal";
    else if (S.MACROS.has(k)) e = p >= 0.9 && p <= 1.1 ? "ok" : p >= 0.8 && p <= 1.2 ? "warn" : "mal";
    else e = p >= 0.9 ? "ok" : p >= 0.7 ? "warn" : "mal";
    const [et, unidad] = n.nombre.replace(")", "").split(" (");
    return { k, et, unidad: unidad || "", v, meta, ul, p, e, superaUL: ul != null && v > ul };
  });
}

function estadoDe(ev, vacio) {
  if (vacio) return "nada";
  if (ev.some((x) => x.e === "mal")) return "mal";
  if (ev.some((x) => x.e === "warn")) return "warn";
  return "ok";
}

function infoDia(d) {
  const t = totalesDia(d);
  const ev = evaluar(t);
  const n = S.plan.items.filter((it) => it.dia === d && (it.receta || it.libre)).length;
  return { t, ev, n, e: estadoDe(ev, n === 0) };
}

function repetidas() {
  // recetas que se repiten dentro de una misma semana (salvo lácteos, agua y grasas)
  const porSem = {};
  for (const it of S.plan.items) {
    if (!it.receta || SIN_REPETICION.has(it.componente)) continue;
    const r = S.rec[it.receta];
    if (r && SIN_REPETICION.has(r.componente)) continue;
    const s = Math.floor((it.dia - 1) / 7);
    ((porSem[s] ||= {})[it.receta] ||= []).push(it);
  }
  const uids = new Set(), lista = [];
  for (const [s, recs] of Object.entries(porSem)) {
    for (const [rid, its] of Object.entries(recs)) {
      const dias = [...new Set(its.map((x) => x.dia))].sort((a, b) => a - b);
      if (dias.length > 1) {
        its.forEach((x) => uids.add(x._u));
        lista.push({ semana: +s + 1, rid, dias });
      }
    }
  }
  return { uids, lista };
}

// ------------------------------------------------------------------ estado del plan
const tiemposOrd = () => S.cat.tiempos.filter((t) => S.plan.tiempos.includes(t)).concat(S.plan.tiempos.filter((t) => !S.cat.tiempos.includes(t)));
const nSemanas = () => Math.max(1, Math.ceil(S.plan.num_dias / 7));
const itemsCelda = (d, t, c) => S.plan.items.filter((it) => it.dia === d && it.tiempo === t && it.componente === c);
const porUid = (u) => S.plan.items.find((it) => it._u === +u);
const conUid = (it) => ({ ...it, _u: ++S.uid });

function filasTipicas(tiempo) {
  for (const g of S.cat.grupos) {
    const f = g.filas.filter((x) => x.tiempo === tiempo);
    if (f.length) return f.map((x) => ({ ...x }));
  }
  return [{ tiempo, componente: "PROTEINA" }];
}

function normalizar(plan) {
  plan.tiempos ||= [];
  plan.filas ||= [];
  plan.items ||= [];
  plan.contexto ||= {};
  plan.factor = +plan.factor || 1;
  plan.etiqueta ||= S.grupos[plan.grupo] ? S.grupos[plan.grupo].etiqueta : "";
  plan.nombre_grupo ||= "";
  for (const it of plan.items) {
    if (!plan.tiempos.includes(it.tiempo)) plan.tiempos.push(it.tiempo);
    if (!plan.filas.some((f) => f.tiempo === it.tiempo && f.componente === it.componente)) plan.filas.push({ tiempo: it.tiempo, componente: it.componente });
    it._u = ++S.uid;
  }
  return plan;
}

function limpio(plan) { return JSON.parse(JSON.stringify(plan, (k, v) => (k === "_u" ? undefined : v))); }

function cambiar(fn, { render = true } = {}) {
  S.hist.push(JSON.stringify(limpio(S.plan)));
  if (S.hist.length > 80) S.hist.shift();
  S.fut = [];
  fn();
  programarGuardado();
  if (render) renderEditor();
}

function restaurar(json) {
  const p = normalizar(JSON.parse(json));
  S.plan = p;
  S.semana = S.semana === "todo" ? "todo" : Math.min(S.semana, nSemanas() - 1);
  S.diaSel = Math.min(S.diaSel, S.plan.num_dias);
  programarGuardado();
  renderEditor();
}
function deshacer() { if (!S.hist.length) return; S.fut.push(JSON.stringify(limpio(S.plan))); restaurar(S.hist.pop()); }
function rehacer() { if (!S.fut.length) return; S.hist.push(JSON.stringify(limpio(S.plan))); restaurar(S.fut.pop()); }

function programarGuardado() {
  $("#estado-guardado").textContent = "Cambios sin guardar…";
  clearTimeout(S.timer);
  S.timer = setTimeout(guardar, 700);
}

async function guardar() {
  clearTimeout(S.timer);
  S.timer = null;
  const plan = S.plan;
  const p = (S.guardando = api("/api/planes/" + plan.id, { method: "PUT", body: limpio(plan) }));
  try {
    const r = await p;
    if (S.plan === plan) plan.modificado = r.modificado;
    $("#estado-guardado").textContent = "Guardado " + new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
  } catch (e) {
    $("#estado-guardado").textContent = "⚠ No se guardó";
    aviso("No se pudo guardar: " + e.message, true);
    throw e;
  } finally {
    if (S.guardando === p) S.guardando = null;
  }
}

async function guardarYa() {
  if (S.timer) await guardar();
  else if (S.guardando) await S.guardando;
}

// ------------------------------------------------------------------ inicio
async function mostrarInicio() {
  if (S.plan) { try { await guardarYa(); } catch (_) { return; } }
  S.plan = null;
  document.title = "Planificador de minutas ICBF";
  history.replaceState(null, "", "#");
  $("#vista-editor").classList.add("oculto");
  $("#vista-inicio").classList.remove("oculto");
  if (typeof Catalogos !== "undefined") Catalogos.mostrar("planes");
  S.planes = await api("/api/planes");
  const el = $("#lista-planes");
  if (!S.planes.length) {
    el.innerHTML = `<div class="vacio">Todavía no hay planes guardados.<br><br><button class="primario" data-acc="nuevo">+ Crear el primer plan</button></div>`;
    return;
  }
  el.innerHTML = `<table class="tabla"><thead><tr><th>Plan</th><th>Grupo de edad</th><th>Días</th><th>Platos</th><th>Modificado</th><th></th></tr></thead><tbody>
    ${S.planes.map((p) => `<tr>
      <td><a data-acc="abrir" data-id="${esc(p.id)}">${esc(p.nombre)}</a></td>
      <td>${esc(nombreGrupo(p))}</td><td>${p.num_dias}</td><td>${p.platos}</td>
      <td>${p.modificado ? new Date(p.modificado).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }) : ""}</td>
      <td class="acciones-fila"><button data-acc="abrir" data-id="${esc(p.id)}">Abrir</button>
        <button data-acc="duplicar" data-id="${esc(p.id)}">Duplicar</button>
        <button data-acc="descargar" data-id="${esc(p.id)}" title="Descargar el plan como archivo para compartirlo">Descargar</button>
        <button class="peligro" data-acc="eliminar" data-id="${esc(p.id)}">Eliminar</button></td></tr>`).join("")}
  </tbody></table>`;
}

$("#lista-planes").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-acc]");
  if (!b) return;
  const id = b.dataset.id;
  try {
    if (b.dataset.acc === "nuevo") abrirNuevo();
    else if (b.dataset.acc === "abrir") abrirPlan(await api("/api/planes/" + id));
    else if (b.dataset.acc === "duplicar") {
      const p = await api("/api/planes/" + id);
      p.id = null;
      p.nombre = "Copia de " + p.nombre;
      p.origen = "Duplicado de «" + (S.planes.find((x) => x.id === id) || {}).nombre + "»";
      abrirPlan(await api("/api/planes", { method: "POST", body: p }));
    } else if (b.dataset.acc === "descargar") {
      const p = await api("/api/planes/" + id);
      descargarArchivo(JSON.stringify({ tipo: "planes", planes: [p] }, null, 1), `plan-${slugTexto(p.nombre)}.json`);
    } else if (b.dataset.acc === "eliminar") {
      const p = S.planes.find((x) => x.id === id);
      if (await confirmar("Eliminar plan", `¿Eliminar «${esc(p.nombre)}»? Se mueve a la papelera (pestaña Compartir y respaldos), de donde se puede recuperar.`, "Eliminar", true)) {
        await api("/api/planes/" + id, { method: "DELETE" });
        aviso("Plan movido a la papelera");
        mostrarInicio();
      }
    }
  } catch (err) { aviso(err.message, true); }
});
$("#btn-nuevo").addEventListener("click", () => abrirNuevo());

// ------------------------------------------------------------------ nuevo plan
const fNuevo = $("#form-nuevo");
const _cachePlanes = {};

function tablaMetas(etiqueta) {
  const r = S.recs[etiqueta];
  if (!r || !r.metas) return `<p class="sutil">El grupo no tiene metas en Grupos y metas.</p>`;
  const m = r.metas;
  return `<p class="sutil">${esc(etiqueta)}</p><table class="metas-tabla"><thead><tr><th>Nutriente</th><th>Minuta patrón</th><th>RIEN</th><th>Máx. (UL)</th></tr></thead><tbody>
    ${S.cat.nutrientes.map((n) => `<tr><td>${esc(n.nombre)}</td><td><b>${f1(m.min[n.k])}</b></td><td>${f1(m.rien[n.k])}</td><td>${m.ul[n.k] != null ? f1(m.ul[n.k]) : ""}</td></tr>`).join("")}
  </tbody></table><p class="sutil">La meta de cada día es la minuta patrón: 90–110 % en calorías y macronutrientes; micronutrientes desde 90 % y sin superar el UL.</p>`;
}

// ------------------------------------------------------------------ elegir grupo de edad (cualquier etiqueta de Recomendaciones)
const kcalMeta = (etiqueta) => { const r = S.recs[etiqueta]; return r && r.metas ? r.metas.min.kcal : null; };

function sugerirFactor(etiqueta, base) {
  const k1 = kcalMeta(etiqueta), k0 = S.grupos[base] ? kcalMeta(S.grupos[base].etiqueta) : null;
  return k0 && k1 ? Math.round((k1 / k0) * 100) / 100 : 1;
}

function baseCercana(etiqueta) {
  // grupo con gramos propios cuya minuta patrón de calorías es la más cercana
  const k1 = kcalMeta(etiqueta);
  let mejor = S.cat.grupos[0], dif = Infinity;
  for (const g of S.cat.grupos) {
    const k0 = kcalMeta(g.etiqueta);
    if (k0 && k1 && Math.abs(k1 - k0) < dif) { dif = Math.abs(k1 - k0); mejor = g; }
  }
  return mejor.codigo;
}

function montarGrupo(cont, ini, alCambiar) {
  const conG = S.cat.recomendaciones.filter((r) => r.grupo);
  const sinG = S.cat.recomendaciones.filter((r) => !r.grupo);
  const opt = (r) => `<option value="${esc(r.etiqueta)}">${esc(r.grupo ? S.grupos[r.grupo].nombre + " — " + r.etiqueta : r.etiqueta)}${r.metas && r.metas.min.kcal ? ` (${f0(r.metas.min.kcal)} kcal)` : ""}</option>`;
  cont.innerHTML = `<label class="campo">Grupo de edad <span class="sutil">(los ${S.cat.recomendaciones.length} de Grupos y metas)</span>
      <select data-c="etiqueta"><optgroup label="Con gramos propios en la base">${conG.map(opt).join("")}</optgroup>
      <optgroup label="Otros grupos ICBF (gramos escalados de otro grupo)">${sinG.map(opt).join("")}</optgroup></select></label>
    <div data-c="escalado" class="escalado">
      <p>Este grupo no tiene gramos propios (no está en el anexo de minuta patrón ICBF que se cargó: con bienestarina, 3 tiempos, DIMF o CRN). Las cantidades salen de los gramos de otro grupo multiplicados por un factor.</p>
      <div class="fila-campos">Gramos de <select data-c="base">${S.cat.grupos.map((g) => `<option value="${esc(g.codigo)}">${esc(g.nombre)}</option>`).join("")}</select>
        × <input data-c="factor" type="number" step="0.01" min="0.1" max="10" style="width:6em">
        <button type="button" class="mini" data-c="sugerir">Usar sugerido</button></div>
      <p class="sutil" data-c="nota"></p>
      <label class="campo">Nombre del grupo en los formatos <input data-c="nombre"></label>
      <p class="sutil">Desde 1 año cambian componentes y texturas (p. ej. la fórmula de continuación por leche): revise las recetas. Para ajustar gramos receta por receta, use «Guardar en la base» en el plan: crea el grupo con su propia columna de gramos, que luego se ajusta en Recetas.</p>
    </div>`;
  const q = (c) => cont.querySelector(`[data-c="${c}"]`);
  const propio = () => { const r = S.recs[q("etiqueta").value]; return r && r.grupo; };
  function nota() {
    const et = q("etiqueta").value, b = q("base").value;
    const k1 = kcalMeta(et), k0 = S.grupos[b] ? kcalMeta(S.grupos[b].etiqueta) : null;
    q("nota").textContent = k0 && k1 ? `Minuta patrón: ${f0(k1)} kcal frente a ${f0(k0)} kcal de ${S.grupos[b].nombre} → factor sugerido ${f2(sugerirFactor(et, b))}.` : "";
  }
  function alElegir(reiniciar) {
    q("escalado").classList.toggle("oculto", !!propio());
    if (!propio() && reiniciar) {
      q("base").value = baseCercana(q("etiqueta").value);
      q("factor").value = sugerirFactor(q("etiqueta").value, q("base").value);
      q("nombre").value = q("etiqueta").value;
    }
    nota();
    if (alCambiar) alCambiar();
  }
  q("etiqueta").value = ini.etiqueta || (S.grupos[ini.grupo] ? S.grupos[ini.grupo].etiqueta : S.cat.recomendaciones[0].etiqueta);
  if (!q("etiqueta").value) q("etiqueta").selectedIndex = 0;
  if (!propio() && S.grupos[ini.grupo]) {
    q("base").value = ini.grupo;
    q("factor").value = ini.factor || 1;
    q("nombre").value = ini.nombre_grupo || q("etiqueta").value;
    alElegir(false);
  } else alElegir(true);
  q("etiqueta").addEventListener("change", () => alElegir(true));
  q("base").addEventListener("change", () => { q("factor").value = sugerirFactor(q("etiqueta").value, q("base").value); alElegir(false); });
  q("factor").addEventListener("input", () => alElegir(false));
  q("sugerir").addEventListener("click", () => { q("factor").value = sugerirFactor(q("etiqueta").value, q("base").value); alElegir(false); });
  return {
    leer() {
      const et = q("etiqueta").value;
      if (propio()) return { grupo: propio(), etiqueta: et, factor: 1, nombre_grupo: "" };
      return { grupo: q("base").value, etiqueta: et, factor: Math.min(10, Math.max(0.1, +q("factor").value || 1)), nombre_grupo: q("nombre").value.trim() || et };
    },
  };
}

// ------------------------------------------------------------------ nuevo plan (continuación)
let selNuevo = null;

async function estructuraOrigen() {
  const fd = new FormData(fNuevo);
  const origen = fd.get("origen");
  if (origen === "maestro" && fd.get("origen_grupo")) return api("/api/maestro/ciclo/" + encodeURIComponent(fd.get("origen_grupo")));
  if (origen === "plan" && fd.get("origen_plan")) {
    const id = fd.get("origen_plan");
    return (_cachePlanes[id] ||= await api("/api/planes/" + id));
  }
  const g = S.grupos[selNuevo.leer().grupo];
  const filas = g && g.filas.length ? g.filas : (S.cat.grupos.find((x) => x.filas.length) || { filas: [] }).filas;
  return { filas, items: [], num_dias: 1, tiempos: [...new Set(filas.map((f) => f.tiempo))] };
}

async function actualizarNuevo(cambioOrigen) {
  const fd = new FormData(fNuevo);
  const sel = selNuevo.leer();
  const g = S.grupos[sel.grupo];
  $("#nuevo-metas").innerHTML = tablaMetas(sel.etiqueta);
  const total = fd.get("unidad") === "semanas" ? +fd.get("duracion") * 7 : +fd.get("duracion");
  $("#nuevo-total-dias").textContent = total > 42 ? "máximo 42 días" : fd.get("unidad") === "semanas" ? `= ${total} días` : "";
  let nota = "";
  try {
    const src = await estructuraOrigen();
    if (cambioOrigen) {
      const ts = src.tiempos && src.tiempos.length ? src.tiempos : [...new Set(src.filas.map((f) => f.tiempo))];
      $$("#nuevo-tiempos input").forEach((c) => (c.checked = ts.includes(c.value)));
    }
    if (src.items.length) {
      nota = `El origen tiene ${src.num_dias} días con ${src.items.length} platos.`;
      if (total > src.num_dias) nota += ` Los días ${src.num_dias + 1} a ${total} se llenan repitiendo el ciclo desde el día 1.`;
      const og = fd.get("origen") === "maestro" ? fd.get("origen_grupo") : src.grupo;
      const gramos = `${esc(g.nombre)}${sel.factor !== 1 ? " × " + f2(sel.factor) : ""}`;
      if (og && (og !== sel.grupo || sel.factor !== 1)) nota += ` Los platos se calculan con los gramos de ${gramos}; los que no tengan gramos quedarán marcados en rojo.`;
    }
  } catch (e) { nota = e.message; }
  $("#nuevo-nota-origen").innerHTML = nota;
}

function alCambiarGrupoNuevo() {
  if (!selNuevo) return;
  const sel = selNuevo.leer();
  if (S.grupos[sel.grupo] && S.grupos[sel.grupo].tiene_ciclo) $("#nuevo-origen-grupo").value = sel.grupo;
  actualizarNuevo(true);
}

async function abrirNuevo() {
  fNuevo.reset();
  const grupos = S.cat.grupos;
  const conCiclo = grupos.filter((g) => g.tiene_ciclo);
  $("#nuevo-origen-grupo").innerHTML = conCiclo.map((g) => `<option value="${esc(g.codigo)}">${esc(g.nombre)}</option>`).join("");
  if (!conCiclo.length) fNuevo.origen.value = "vacio";
  if (!S.planes.length) S.planes = await api("/api/planes");
  $("#nuevo-origen-plan").innerHTML = S.planes.map((p) => `<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join("");
  $$('input[name=origen]', fNuevo).forEach((r) => (r.disabled = (r.value === "plan" && !S.planes.length) || (r.value === "maestro" && !conCiclo.length)));
  $("#nuevo-tiempos").innerHTML = S.cat.tiempos.map((t) => `<label class="opcion"><input type="checkbox" value="${esc(t)}"> ${esc(t)}</label>`).join("");
  selNuevo = null;
  selNuevo = montarGrupo($("#nuevo-grupo-cont"), { grupo: grupos[0].codigo }, alCambiarGrupoNuevo);
  alCambiarGrupoNuevo();
  $("#dlg-nuevo").showModal();
}

fNuevo.addEventListener("change", (e) => {
  if (e.target.dataset.c) return; // controles del grupo: los maneja montarGrupo
  const cambioOrigen = ["origen", "origen_grupo", "origen_plan"].includes(e.target.name);
  if (e.target.name === "origen_grupo") fNuevo.origen.value = "maestro";
  if (e.target.name === "origen_plan") fNuevo.origen.value = "plan";
  actualizarNuevo(cambioOrigen);
});
fNuevo.addEventListener("input", (e) => { if (e.target.name === "duracion") actualizarNuevo(false); });

$("#dlg-nuevo").addEventListener("close", async () => {
  if ($("#dlg-nuevo").returnValue !== "crear") return;
  const fd = new FormData(fNuevo);
  try {
    const num = Math.min(42, Math.max(1, fd.get("unidad") === "semanas" ? +fd.get("duracion") * 7 : +fd.get("duracion")));
    const tiempos = $$("#nuevo-tiempos input:checked").map((c) => c.value);
    if (!tiempos.length) throw new Error("Elija al menos un tiempo de comida.");
    const src = await estructuraOrigen();
    let filas = src.filas.filter((f) => tiempos.includes(f.tiempo)).map((f) => ({ tiempo: f.tiempo, componente: f.componente }));
    for (const t of tiempos) if (!filas.some((f) => f.tiempo === t)) filas = filas.concat(filasTipicas(t));
    const items = [];
    if (src.items.length) {
      for (let d = 1; d <= num; d++) {
        const ds = ((d - 1) % src.num_dias) + 1;
        for (const it of src.items) if (it.dia === ds && tiempos.includes(it.tiempo)) items.push({ dia: d, tiempo: it.tiempo, componente: it.componente, receta: it.receta || null, libre: it.libre || "", nota: it.nota || "" });
      }
    }
    const origen = { maestro: "Ciclo de referencia del grupo " + fd.get("origen_grupo"), plan: "Plan «" + ((S.planes.find((p) => p.id === fd.get("origen_plan")) || {}).nombre || "") + "»", vacio: "En blanco" }[fd.get("origen")];
    const plan = {
      nombre: fd.get("nombre").trim(), ...selNuevo.leer(), num_dias: num, tiempos, filas, items, origen,
      contexto: { programa: fd.get("programa"), unidad_servicio: fd.get("unidad_servicio"), grupo_etnico: fd.get("grupo_etnico"), nutricionista: fd.get("nutricionista") },
    };
    abrirPlan(await api("/api/planes", { method: "POST", body: plan }));
  } catch (e) { aviso(e.message, true); }
});

// ------------------------------------------------------------------ editor
function abrirPlan(plan) {
  S.plan = normalizar(plan);
  S.hist = []; S.fut = []; S.semana = 0; S.diaSel = 1;
  history.replaceState(null, "", "#plan=" + plan.id);
  $("#vista-inicio").classList.add("oculto");
  $("#vista-editor").classList.remove("oculto");
  $("#estado-guardado").textContent = "Guardado";
  renderEditor();
}

function renderEditor() {
  const p = S.plan;
  if (document.activeElement !== $("#plan-nombre")) $("#plan-nombre").value = p.nombre;
  $("#btn-grupo").textContent = nombreGrupo() + (escalado() ? ` (gramos ${S.grupos[p.grupo] ? S.grupos[p.grupo].nombre : p.grupo} × ${f2(p.factor)})` : "") + " ✎";
  $("#btn-grupo").title = "Metas: " + etiquetaPlan() + ". Clic para cambiar el grupo de edad.";
  $("#plan-dias").value = p.num_dias;
  $("#btn-deshacer").disabled = !S.hist.length;
  $("#btn-rehacer").disabled = !S.fut.length;
  document.title = p.nombre + " — Planificador";
  renderSemanas();
  if (S.semana === "todo") renderCiclo(); else renderRejilla();
  renderPanel();
}

function renderSemanas() {
  const peor = (dias) => {
    const es = dias.map((d) => infoDia(d).e);
    return es.includes("mal") ? "mal" : es.includes("warn") ? "warn" : es.every((e) => e === "nada") ? "nada" : "ok";
  };
  let h = "";
  for (let s = 0; s < nSemanas(); s++) {
    const e = peor(rango(s * 7 + 1, Math.min(s * 7 + 7, S.plan.num_dias)));
    h += `<button data-sem="${s}" class="${S.semana === s ? "activa" : ""}">Semana ${s + 1} <span class="pill e-${e}">●</span></button>`;
  }
  h += `<button data-sem="todo" class="${S.semana === "todo" ? "activa" : ""}">Ciclo completo</button><span class="espacio"></span>`;
  if (S.semana !== "todo") {
    h += `<button data-acc="copiar-semana" title="Copia todos los platos de esta semana">Copiar semana</button>
          <button data-acc="pegar-semana" ${S.clip && S.clip.tipo === "semana" ? "" : "disabled"} title="Reemplaza esta semana con la copiada">Pegar semana</button>`;
  }
  h += `<span class="sutil">Arrastre un plato para moverlo (Ctrl = copiar)</span>`;
  $("#semanas").innerHTML = h;
}

function chip(it, rep) {
  let cls = "chip", nombre, k;
  if (it.receta) {
    const r = S.rec[it.receta];
    const a = aporte(it);
    nombre = r ? r.nombre : `¿${it.receta}? (no existe en la base)`;
    if (!a) { cls += " sin-gramos"; k = r ? "sin gramos para este grupo" : "receta no encontrada"; }
    else k = f0(a[0]) + " kcal";
    if (rep.has(it._u)) { cls += " repetida"; k += " · repetida"; }
  } else { cls += " libre"; nombre = it.libre; k = "sin nutrientes"; }
  if (it.nota) k += " · 📝";
  return `<div class="${cls}" draggable="true" data-u="${it._u}" title="${esc(nombre)}${it.nota ? " — " + esc(it.nota) : ""}"><span class="n">${esc(nombre)}</span><span class="k">${esc(k)}</span></div>`;
}

function renderRejilla() {
  const s = S.semana;
  const dias = rango(s * 7 + 1, Math.min(s * 7 + 7, S.plan.num_dias));
  const rep = repetidas().uids;
  let h = `<table class="rejilla"><colgroup><col class="c-comp">${dias.map(() => "<col>").join("")}</colgroup><thead><tr><th>Tiempo / componente</th>`;
  for (const d of dias) {
    const inf = infoDia(d);
    const kc = inf.ev[0];
    h += `<th data-dia="${d}" class="${d === S.diaSel ? "sel" : ""}"><div class="cab-dia"><span class="num">Día ${d}</span>
      <span class="pill e-${inf.e}">${f0(inf.t[0])} kcal${kc.p != null && inf.n ? " · " + pct(kc.p) : ""}</span>
      <span class="herr"><button class="mini" data-acc="copiar-dia" data-dia="${d}">Copiar</button><button class="mini" data-acc="pegar-dia" data-dia="${d}" ${S.clip && S.clip.tipo === "dia" ? "" : "disabled"}>Pegar</button></span></div></th>`;
  }
  h += `</tr></thead><tbody>`;
  for (const t of tiemposOrd()) {
    h += `<tr class="fila-tiempo"><th colspan="${dias.length + 1}">${esc(t)} <button class="mini agregar-comp" data-acc="agregar-fila" data-tiempo="${esc(t)}">+ componente</button></th></tr>`;
    S.plan.filas.forEach((f, fi) => {
      if (f.tiempo !== t) return;
      h += `<tr><th class="comp">${esc(f.componente)} <button class="mini enlace quitar-fila" data-acc="quitar-fila" data-fi="${fi}" title="Quitar esta fila">×</button></th>`;
      for (const d of dias) {
        const its = itemsCelda(d, t, f.componente);
        h += `<td class="celda ${its.length ? "" : "vacia"} ${d === S.diaSel ? "sel-dia" : ""}" data-dia="${d}" data-fi="${fi}">${its.map((it) => chip(it, rep)).join("")}<button class="mas" data-acc="agregar" title="Agregar plato">+</button></td>`;
      }
      h += `</tr>`;
    });
  }
  h += `</tbody></table>`;
  if (!S.plan.tiempos.length) h = `<div class="vacio">El plan no tiene tiempos de comida. Agréguelos en «Datos del plan».</div>`;
  $("#rejilla").innerHTML = h;
}

function renderCiclo() {
  let h = `<div class="ciclo-dias">`;
  for (let d = 1; d <= S.plan.num_dias; d++) {
    const inf = infoDia(d);
    const p = (k) => inf.ev.find((x) => x.k === k);
    h += `<div class="tarjeta-dia e-${inf.e}" data-dia="${d}"><div class="titulo"><span>Día ${d}</span><span class="sutil">${inf.n} platos</span></div>
      <div class="kc">${f0(inf.t[0])} <span class="sutil">kcal</span></div>
      <div class="pills">${["kcal", "prot", "grasa", "cho"].map((k) => { const x = p(k); return `<span class="pill e-${inf.n ? x.e : "nada"}" title="${esc(x.et)}">${esc(x.et.slice(0, 4))} ${pct(x.p)}</span>`; }).join("")}
      ${inf.ev.filter((x) => x.superaUL).map((x) => `<span class="pill e-mal">${esc(x.et)} > UL</span>`).join("")}</div></div>`;
  }
  $("#rejilla").innerHTML = h + `</div>`;
}

function barras(ev) {
  return ev.map((x) => {
    const w = x.p == null ? 0 : Math.min(x.p, 1.5) / 1.5 * 100;
    const det = x.ul != null ? `Máx. (UL) ${f1(x.ul)}${x.superaUL ? " — ⚠ lo supera" : ""}` : "";
    return `<div class="barra-nut"><div class="et"><span>${esc(x.et)} <span class="sutil">${f1(x.v)} / ${f1(x.meta)} ${esc(x.unidad)}</span></span><b class="pill e-${x.e}">${pct(x.p)}</b></div>
      <div class="pista"><div class="relleno e-${x.e}" style="width:${w}%"></div><div class="marca90" style="left:60%"></div>${S.MACROS.has(x.k) ? `<div class="marca110" style="left:73.3%"></div>` : ""}</div>
      ${det ? `<div class="det">${det}</div>` : ""}</div>`;
  }).join("");
}

function alertas() {
  const out = [];
  const nombre = (rid) => (S.rec[rid] ? S.rec[rid].nombre : rid);
  const vacios = [];
  for (let d = 1; d <= S.plan.num_dias; d++) {
    const inf = infoDia(d);
    if (!inf.n) { vacios.push(d); continue; }
    const malos = inf.ev.filter((x) => x.e === "mal");
    if (malos.length) out.push({ cls: "mal", dia: d, t: `Día ${d}: ` + malos.map((x) => (x.superaUL ? `${x.et} supera el UL` : `${x.et} ${pct(x.p)}`)).join(", ") });
  }
  const sinG = S.plan.items.filter((it) => it.receta && !aporte(it));
  sinG.slice(0, 12).forEach((it) => out.push({ cls: "mal", dia: it.dia, t: `Día ${it.dia}: «${nombre(it.receta)}» ${S.rec[it.receta] ? "no tiene gramos para este grupo" : "no existe en la base"}` }));
  if (sinG.length > 12) out.push({ cls: "mal", t: `… y ${sinG.length - 12} platos más sin gramos para este grupo` });
  for (const r of repetidas().lista) out.push({ cls: "warn", dia: r.dias[0], t: `Semana ${r.semana}: «${nombre(r.rid)}» se repite (días ${r.dias.join(", ")})` });
  if (vacios.length) out.push({ cls: "warn", dia: vacios[0], t: `Días sin platos: ${vacios.join(", ")}` });
  return out;
}

function renderPanel() {
  const d = S.diaSel;
  const inf = infoDia(d);
  const n = S.plan.num_dias;
  const prom = new Array(S.NK.length + 1).fill(0);
  for (let i = 1; i <= n; i++) totalesDia(i).forEach((v, j) => (prom[j] += v / n));
  const evP = evaluar(prom);
  const al = alertas();
  $("#panel").innerHTML = `
    <h3>Día ${d} <span class="pill e-${inf.e}">${{ ok: "cumple", warn: "revisar", mal: "no cumple", nada: "sin platos" }[inf.e]}</span></h3>
    ${barras(inf.ev)}
    ${inf.t[S.NK.length] > 0 ? `<p class="sutil">Costo del día: $ ${f0(inf.t[S.NK.length])}</p>` : ""}
    <h3>Promedio del ciclo <span class="sutil">${n} días</span></h3>
    ${barras(evP)}
    ${prom[S.NK.length] > 0 ? `<p class="sutil">Costo promedio por día: $ ${f0(prom[S.NK.length])}</p>` : ""}
    <h3>Alertas <span class="sutil">${al.length}</span></h3>
    ${al.length ? `<ul class="alertas">${al.map((a) => `<li class="${a.cls}" ${a.dia ? `data-dia="${a.dia}"` : ""}>${esc(a.t)}</li>`).join("")}</ul>` : `<p class="sutil">Sin alertas.</p>`}
    <p class="leyenda">Metas: minuta patrón de «${esc(etiquetaPlan())}».${escalado() ? ` Gramos: los de ${esc(S.grupos[S.plan.grupo] ? S.grupos[S.plan.grupo].nombre : S.plan.grupo)} × ${f2(S.plan.factor)}.` : ""} Calorías y macronutrientes en verde entre 90 y 110 % (ámbar 80–120 %). Micronutrientes en verde desde 90 % y sin superar el UL. Las líneas grises marcan 90 % y 110 %.</p>`;
}

function irADia(d) {
  S.diaSel = d;
  if (S.semana === "todo" || Math.floor((d - 1) / 7) !== S.semana) S.semana = Math.floor((d - 1) / 7);
  renderEditor();
}

// ------------------------------------------------------------------ eventos del editor
$("#btn-volver").addEventListener("click", mostrarInicio);
$("#btn-deshacer").addEventListener("click", deshacer);
$("#btn-rehacer").addEventListener("click", rehacer);
$("#plan-nombre").addEventListener("change", (e) => {
  const v = e.target.value.trim();
  if (!v) { e.target.value = S.plan.nombre; return; }
  cambiar(() => (S.plan.nombre = v));
});
$("#btn-grupo").addEventListener("click", () => $("#btn-datos").click());
$("#plan-dias").addEventListener("change", async (e) => {
  const n = Math.min(42, Math.max(1, Math.round(+e.target.value || 1)));
  const fuera = S.plan.items.filter((it) => it.dia > n).length;
  if (fuera && !(await confirmar("Reducir días", `Se borrarán ${fuera} platos de los días ${n + 1} a ${S.plan.num_dias}.`, "Reducir", true))) { e.target.value = S.plan.num_dias; return; }
  cambiar(() => {
    S.plan.num_dias = n;
    S.plan.items = S.plan.items.filter((it) => it.dia <= n);
    if (S.diaSel > n) S.diaSel = n;
    if (S.semana !== "todo" && S.semana >= nSemanas()) S.semana = nSemanas() - 1;
  });
});

$("#semanas").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.sem !== undefined) {
    S.semana = b.dataset.sem === "todo" ? "todo" : +b.dataset.sem;
    if (S.semana !== "todo" && Math.floor((S.diaSel - 1) / 7) !== S.semana) S.diaSel = S.semana * 7 + 1;
    renderEditor();
  } else if (b.dataset.acc === "copiar-semana") {
    const d0 = S.semana * 7;
    S.clip = { tipo: "semana", items: S.plan.items.filter((it) => it.dia > d0 && it.dia <= d0 + 7).map((it) => ({ ...limpio(it), dia: it.dia - d0 })) };
    aviso(`Semana ${S.semana + 1} copiada (${S.clip.items.length} platos). Vaya a otra semana y pulse «Pegar semana».`);
    renderSemanas();
  } else if (b.dataset.acc === "pegar-semana" && S.clip) {
    const d0 = S.semana * 7;
    if (!(await confirmar("Pegar semana", `Se reemplazarán todos los platos de la semana ${S.semana + 1} por los copiados.`, "Pegar"))) return;
    cambiar(() => {
      S.plan.items = S.plan.items.filter((it) => !(it.dia > d0 && it.dia <= d0 + 7));
      for (const it of S.clip.items) if (d0 + it.dia <= S.plan.num_dias) agregarItem({ ...it, dia: d0 + it.dia });
    });
  }
});

function agregarItem(it) {
  if (!S.plan.tiempos.includes(it.tiempo)) S.plan.tiempos.push(it.tiempo);
  if (!S.plan.filas.some((f) => f.tiempo === it.tiempo && f.componente === it.componente)) S.plan.filas.push({ tiempo: it.tiempo, componente: it.componente });
  const n = conUid(it);
  S.plan.items.push(n);
  return n;
}

$("#rejilla").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-acc]");
  const chipEl = e.target.closest(".chip");
  if (chipEl) { abrirPlato(+chipEl.dataset.u); return; }
  if (b) {
    const acc = b.dataset.acc;
    if (acc === "agregar") {
      const td = b.closest("td");
      const f = S.plan.filas[+td.dataset.fi];
      S.diaSel = +td.dataset.dia;
      renderPanel();
      abrirSelector({ dia: +td.dataset.dia, tiempo: f.tiempo, componente: f.componente });
    } else if (acc === "copiar-dia") {
      const d = +b.dataset.dia;
      S.clip = { tipo: "dia", items: S.plan.items.filter((it) => it.dia === d).map(limpio) };
      aviso(`Día ${d} copiado (${S.clip.items.length} platos). Pulse «Pegar» en otro día.`);
      renderRejilla();
    } else if (acc === "pegar-dia" && S.clip) {
      const d = +b.dataset.dia;
      if (S.plan.items.some((it) => it.dia === d) && !(await confirmar("Pegar día", `Se reemplazarán los platos del día ${d} por los copiados.`, "Pegar"))) return;
      cambiar(() => {
        S.plan.items = S.plan.items.filter((it) => it.dia !== d);
        for (const it of S.clip.items) agregarItem({ ...it, dia: d });
        S.diaSel = d;
      });
    } else if (acc === "agregar-fila") {
      agregarFila(b.dataset.tiempo);
    } else if (acc === "quitar-fila") {
      const f = S.plan.filas[+b.dataset.fi];
      const n = S.plan.items.filter((it) => it.tiempo === f.tiempo && it.componente === f.componente).length;
      if (n && !(await confirmar("Quitar fila", `La fila ${esc(f.tiempo)} · ${esc(f.componente)} tiene ${n} platos en el ciclo. Se borrarán todos.`, "Quitar", true))) return;
      cambiar(() => {
        S.plan.items = S.plan.items.filter((it) => !(it.tiempo === f.tiempo && it.componente === f.componente));
        S.plan.filas.splice(+b.dataset.fi, 1);
      });
    }
    return;
  }
  const th = e.target.closest("th[data-dia], td.celda, .tarjeta-dia");
  if (th) irADia(+th.dataset.dia);
});

async function agregarFila(tiempo) {
  const usados = S.plan.filas.filter((f) => f.tiempo === tiempo).map((f) => f.componente);
  const opciones = S.cat.componentes.filter((c) => !usados.includes(c));
  const ok = await confirmar(`Agregar componente a ${tiempo}`, `<label class="campo">Componente <select id="nueva-fila">${opciones.map((c) => `<option>${esc(c)}</option>`).join("")}<option value="__otro">Otro…</option></select></label>
    <label class="campo">Si es otro, escríbalo <input id="nueva-fila-otro" placeholder="Ej.: BEBIDA"></label>`, "Agregar");
  if (!ok) return;
  let c = $("#nueva-fila").value;
  if (c === "__otro") c = $("#nueva-fila-otro").value.trim().toUpperCase();
  if (!c || usados.includes(c)) return;
  cambiar(() => {
    let pos = -1;
    S.plan.filas.forEach((f, i) => { if (f.tiempo === tiempo) pos = i; });
    S.plan.filas.splice(pos + 1, 0, { tiempo, componente: c });
  });
}

// arrastrar y soltar
$("#rejilla").addEventListener("dragstart", (e) => {
  const c = e.target.closest(".chip");
  if (!c) return;
  e.dataTransfer.setData("text/plain", c.dataset.u);
  e.dataTransfer.effectAllowed = "copyMove";
  c.classList.add("arrastrando");
});
$("#rejilla").addEventListener("dragend", (e) => { const c = e.target.closest(".chip"); if (c) c.classList.remove("arrastrando"); });
$("#rejilla").addEventListener("dragover", (e) => {
  const td = e.target.closest("td.celda");
  if (!td) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = e.ctrlKey ? "copy" : "move";
  $$("td.sobre").forEach((x) => x !== td && x.classList.remove("sobre"));
  td.classList.add("sobre");
});
$("#rejilla").addEventListener("dragleave", (e) => { const td = e.target.closest("td.celda"); if (td && !td.contains(e.relatedTarget)) td.classList.remove("sobre"); });
$("#rejilla").addEventListener("drop", (e) => {
  const td = e.target.closest("td.celda");
  if (!td) return;
  e.preventDefault();
  td.classList.remove("sobre");
  const it = porUid(e.dataTransfer.getData("text/plain"));
  if (!it) return;
  const f = S.plan.filas[+td.dataset.fi];
  const d = +td.dataset.dia;
  if (!e.ctrlKey && it.dia === d && it.tiempo === f.tiempo && it.componente === f.componente) return;
  cambiar(() => {
    if (e.ctrlKey) agregarItem({ ...limpio(it), dia: d, tiempo: f.tiempo, componente: f.componente });
    else {
      S.plan.items.splice(S.plan.items.indexOf(it), 1);
      Object.assign(it, { dia: d, tiempo: f.tiempo, componente: f.componente });
      S.plan.items.push(it);
    }
    S.diaSel = d;
  });
});

$("#panel").addEventListener("click", (e) => { const li = e.target.closest("li[data-dia]"); if (li) irADia(+li.dataset.dia); });

document.addEventListener("keydown", (e) => {
  if (!S.plan || document.querySelector("dialog[open]")) return;
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
  if (e.ctrlKey && e.key.toLowerCase() === "z") { e.preventDefault(); deshacer(); }
  if (e.ctrlKey && e.key.toLowerCase() === "y") { e.preventDefault(); rehacer(); }
});
window.addEventListener("beforeunload", (e) => { if (S.timer || S.guardando) { e.preventDefault(); e.returnValue = ""; } });

// ------------------------------------------------------------------ selector de recetas
let SEL = null;

function abrirSelector(ctx) {
  SEL = ctx;
  const comps = [...new Set(S.cat.componentes.concat(S.cat.recetas.map((r) => r.componente)).filter(Boolean))];
  $("#sel-comp").innerHTML = `<option value="">Todos los componentes</option>` + comps.map((c) => `<option>${esc(c)}</option>`).join("");
  $("#sel-comp").value = S.cat.recetas.some((r) => r.componente === ctx.componente) ? ctx.componente : "";
  $("#sel-titulo").textContent = (ctx.reemplazar ? "Cambiar receta" : "Agregar plato") + ` — Día ${ctx.dia} · ${ctx.tiempo} · ${ctx.componente}`;
  $("#sel-buscar").value = "";
  $("#sel-todas").checked = false;
  $("#sel-libre").value = "";
  $("#lista-libres").innerHTML = S.cat.libres.map((t) => `<option value="${esc(t)}">`).join("");
  pintarSelector();
  $("#dlg-selector").showModal();
  $("#sel-buscar").focus();
}

function pintarSelector() {
  const q = norm($("#sel-buscar").value).split(/\s+/).filter(Boolean);
  const comp = $("#sel-comp").value;
  const todas = $("#sel-todas").checked;
  const g = S.plan.grupo;
  const base = totalesDia(SEL.dia);
  if (SEL.reemplazar) { const a = aporte(porUid(SEL.reemplazar)); if (a) a.forEach((v, i) => (base[i] -= v)); }
  const metaK = metas() ? metas().min.kcal : null;
  $("#sel-contexto").textContent = `El día ${SEL.dia} lleva ${f0(base[0])} kcal${metaK ? ` (${pct(base[0] / metaK)} de la meta de ${f0(metaK)} kcal)` : ""}${SEL.reemplazar ? " sin el plato actual" : ""}. Al lado de cada receta se ve cómo quedaría el día.`;
  const coinciden = S.cat.recetas.filter((r) => (!comp || r.componente === comp) && q.every((w) => norm(r.nombre + " " + r.id).includes(w)));
  const fac = S.plan.factor;
  const con = coinciden.filter((r) => aporteReceta(r, g, fac)).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const sin = todas ? coinciden.filter((r) => !aporteReceta(r, g, fac)).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) : [];
  const fila = (r, ok) => {
    const a = aporteReceta(r, g, fac);
    let imp = "";
    if (a && metaK) {
      const p = (base[0] + a[0]) / metaK;
      const e = p >= 0.9 && p <= 1.1 ? "ok" : p >= 0.8 && p <= 1.2 ? "warn" : "mal";
      imp = `<span class="pill e-${e}">día → ${pct(p)}</span>`;
    }
    return `<div class="sel-item ${ok ? "" : "sin"}" data-rid="${esc(r.id)}"><div>${esc(r.nombre)} <span class="sutil">${esc(r.id)}</span></div><div class="comp">${esc(r.componente)}</div><div class="kc">${a ? f0(a[0]) + " kcal" : "—"}</div><div>${ok ? imp : '<span class="sutil">sin gramos</span>'}</div></div>`;
  };
  let h = con.map((r) => fila(r, true)).join("");
  if (sin.length) h += `<div class="sel-grupo-titulo">Sin gramos para ${esc(S.grupos[g] ? S.grupos[g].nombre : g)} (se definen en Recetas)</div>` + sin.map((r) => fila(r, false)).join("");
  if (!h) h = `<p class="sutil" style="padding:12px">No hay recetas que coincidan${comp ? " en " + esc(comp) + ". Pruebe con «Todos los componentes»" : ""}.</p>`;
  $("#sel-lista").innerHTML = h;
  const primero = $("#sel-lista .sel-item");
  if (primero) primero.classList.add("foco");
}

function elegir(cambios) {
  const ctx = SEL;
  $("#dlg-selector").close();
  cambiar(() => {
    if (ctx.reemplazar) Object.assign(porUid(ctx.reemplazar), cambios, { nota: "" }); // la nota era del plato anterior
    else agregarItem({ dia: ctx.dia, tiempo: ctx.tiempo, componente: ctx.componente, receta: null, libre: "", nota: "", ...cambios });
    S.diaSel = ctx.dia;
  });
}

$("#sel-buscar").addEventListener("input", pintarSelector);
$("#sel-comp").addEventListener("change", pintarSelector);
$("#sel-todas").addEventListener("change", pintarSelector);
$("#sel-buscar").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const f = $("#sel-lista .sel-item:not(.sin)");
  if (f) elegir({ receta: f.dataset.rid, libre: "" });
});
$("#sel-lista").addEventListener("click", (e) => { const f = e.target.closest(".sel-item"); if (f) elegir({ receta: f.dataset.rid, libre: "" }); });
$("#sel-libre-ok").addEventListener("click", () => { const t = $("#sel-libre").value.trim(); if (t) elegir({ receta: null, libre: t }); });
$("#sel-cerrar").addEventListener("click", () => $("#dlg-selector").close());

// ------------------------------------------------------------------ ficha de un plato
async function abrirPlato(u) {
  const it = porUid(u);
  if (!it) return;
  S.diaSel = it.dia;
  renderPanel();
  const r = it.receta ? S.rec[it.receta] : null;
  const a = aporte(it);
  const g = S.plan.grupo;
  const dias = rango(1, S.plan.num_dias).filter((d) => d !== it.dia);
  $("#plato-cont").innerHTML = `
    <h2>${esc(r ? r.nombre : it.receta ? "¿" + it.receta + "?" : it.libre)}</h2>
    <p class="sutil">Día ${it.dia} · ${esc(it.tiempo)} · ${esc(it.componente)}${r ? ` · receta ${esc(r.id)} (${esc(r.componente)})` : it.receta ? "" : " · texto libre, sin nutrientes"}</p>
    ${it.receta && !a ? `<p class="pill e-mal">Esta receta no tiene gramos para ${esc(S.grupos[g] ? S.grupos[g].nombre : g)}. Cámbiela o defina sus gramos en la pestaña Recetas.</p>` : ""}
    ${a ? `<p>${S.cat.nutrientes.map((n, i) => `<span class="pill e-nada" style="margin:2px">${esc(n.nombre.split(" (")[0])}: ${f1(a[i])}</span>`).join("")}</p>` : ""}
    <div id="plato-ing">${r ? '<p class="sutil"><span class="girando"></span>Cargando ingredientes…</p>' : ""}</div>
    <label class="campo">Nota <input id="plato-nota" value="${esc(it.nota || "")}" placeholder="Observación para este plato"></label>
    <details class="campo"><summary>Repetir este plato en otros días</summary>
      <div class="fila-campos"><button class="mini" data-acc="marcar" data-v="semana">Misma semana</button><button class="mini" data-acc="marcar" data-v="dia-semana">Mismo día de cada semana</button><button class="mini" data-acc="marcar" data-v="ninguno">Ninguno</button></div>
      <div class="dias-check">${dias.map((d) => `<label><input type="checkbox" value="${d}"> Día ${d}</label>`).join("")}</div>
      <label class="opcion"><input type="checkbox" id="plato-reemplazar" checked> Reemplazar lo que haya en esa casilla (${esc(it.tiempo)} · ${esc(it.componente)})</label>
      <button data-acc="repetir">Aplicar a los días marcados</button>
    </details>
    <div class="acciones">
      <button class="peligro" data-acc="quitar">Quitar del día</button>
      <span class="espacio"></span>
      <button data-acc="cambiar">Cambiar receta…</button>
      <button class="primario" data-acc="cerrar">Listo</button>
    </div>`;
  $("#dlg-plato").dataset.u = u;
  $("#dlg-plato").showModal();
  if (r) {
    try {
      const det = await api(`/api/recetas/${encodeURIComponent(r.id)}?grupo=${encodeURIComponent(g)}&factor=${S.plan.factor}`);
      $("#plato-ing").innerHTML = `<table class="ing-tabla"><thead><tr><th>Ingrediente</th><th>Código</th><th>Peso bruto (g)</th><th>Peso neto (g)</th><th>kcal</th></tr></thead><tbody>
        ${det.ingredientes.map((x) => `<tr><td>${esc(x.ingrediente)}</td><td>${esc(x.codigo)}</td><td>${f1(x.bruto)}</td><td>${f1(x.neto)}</td><td>${f1(x.kcal)}</td></tr>`).join("")}</tbody></table>
        ${det.procedimiento ? `<details><summary>Procedimiento</summary><div class="proc">${esc(det.procedimiento)}</div></details>` : ""}
        <p class="sutil">${escalado() ? `Gramos = gramos de ${esc(S.grupos[g] ? S.grupos[g].nombre : g)} × ${f2(S.plan.factor)}. ` : ""}Los gramos se cambian en <a href="#recetas=${encodeURIComponent(r.id)}">Recetas</a>.</p>`;
    } catch (e) { $("#plato-ing").innerHTML = `<p class="sutil">${esc(e.message)}</p>`; }
  }
}

$("#dlg-plato").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-acc]");
  if (!b) return;
  const dlg = $("#dlg-plato");
  const it = porUid(dlg.dataset.u);
  if (!it) { dlg.close(); return; }
  const acc = b.dataset.acc;
  if (acc === "cerrar") dlg.close();
  else if (acc === "quitar") { dlg.close(); cambiar(() => S.plan.items.splice(S.plan.items.indexOf(it), 1)); }
  else if (acc === "cambiar") { dlg.close(); abrirSelector({ dia: it.dia, tiempo: it.tiempo, componente: it.componente, reemplazar: it._u }); }
  else if (acc === "marcar") {
    const s = Math.floor((it.dia - 1) / 7), dsem = (it.dia - 1) % 7;
    $$(".dias-check input", dlg).forEach((c) => {
      const d = +c.value;
      c.checked = b.dataset.v === "semana" ? Math.floor((d - 1) / 7) === s : b.dataset.v === "dia-semana" ? (d - 1) % 7 === dsem : false;
    });
  } else if (acc === "repetir") {
    const dias = $$(".dias-check input:checked", dlg).map((c) => +c.value);
    if (!dias.length) return;
    const reemplazar = $("#plato-reemplazar").checked;
    dlg.close();
    cambiar(() => {
      for (const d of dias) {
        if (reemplazar) S.plan.items = S.plan.items.filter((x) => !(x.dia === d && x.tiempo === it.tiempo && x.componente === it.componente));
        agregarItem({ ...limpio(it), dia: d });
      }
    });
    aviso(`Plato copiado a ${dias.length} días`);
  }
});
$("#dlg-plato").addEventListener("change", (e) => {
  if (e.target.id !== "plato-nota") return;
  const it = porUid($("#dlg-plato").dataset.u);
  if (it) cambiar(() => (it.nota = e.target.value.trim()));
});

// ------------------------------------------------------------------ datos del plan
$("#btn-datos").addEventListener("click", () => {
  const f = $("#form-datos");
  $("#datos-tiempos").innerHTML = S.cat.tiempos.map((t) => `<label class="opcion"><input type="checkbox" value="${esc(t)}" ${S.plan.tiempos.includes(t) ? "checked" : ""}> ${esc(t)}</label>`).join("");
  for (const k of ["programa", "unidad_servicio", "grupo_etnico", "nutricionista"]) f[k].value = S.plan.contexto[k] || "";
  S.selDatos = montarGrupo($("#datos-grupo-cont"), S.plan, () => { $("#datos-metas").innerHTML = tablaMetas(S.selDatos ? S.selDatos.leer().etiqueta : etiquetaPlan()); });
  $("#datos-metas").innerHTML = tablaMetas(S.selDatos.leer().etiqueta);
  $("#dlg-datos").showModal();
});
$("#dlg-datos").addEventListener("close", async () => {
  if ($("#dlg-datos").returnValue !== "ok") return;
  const f = $("#form-datos");
  const tiempos = $$("#datos-tiempos input:checked").map((c) => c.value);
  const quitados = S.plan.tiempos.filter((t) => !tiempos.includes(t));
  const n = S.plan.items.filter((it) => quitados.includes(it.tiempo)).length;
  if (n && !(await confirmar("Quitar tiempos de comida", `Se borrarán ${n} platos de ${quitados.map(esc).join(", ")}.`, "Quitar", true))) return;
  const sel = S.selDatos.leer();
  const cambiaGramos = sel.grupo !== S.plan.grupo || sel.factor !== S.plan.factor;
  if (cambiaGramos || sel.etiqueta !== etiquetaPlan()) {
    const sin = S.plan.items.filter((it) => it.receta && !aporte(it, sel.grupo, sel.factor)).length;
    const ok = await confirmar("Cambiar grupo de edad", `<p>Metas: <b>${esc(sel.etiqueta)}</b>.</p>${cambiaGramos ? `<p>Gramos: los de <b>${esc(S.grupos[sel.grupo].nombre)}</b>${sel.factor !== 1 ? " × " + f2(sel.factor) : ""}.</p>` : ""}${sin ? `<p>${sin} platos no tienen gramos para ese grupo y quedarán marcados en rojo.</p>` : ""}<p>Revise también la textura de las preparaciones para la edad.</p>`, "Cambiar grupo");
    if (!ok) return;
  }
  cambiar(() => {
    Object.assign(S.plan, sel);
    for (const k of ["programa", "unidad_servicio", "grupo_etnico", "nutricionista"]) S.plan.contexto[k] = f[k].value.trim();
    S.plan.items = S.plan.items.filter((it) => tiempos.includes(it.tiempo));
    S.plan.filas = S.plan.filas.filter((x) => tiempos.includes(x.tiempo));
    for (const t of tiempos) if (!S.plan.filas.some((x) => x.tiempo === t)) S.plan.filas.push(...filasTipicas(t));
    S.plan.tiempos = tiempos;
  });
});

// ------------------------------------------------------------------ exportar y pasar al maestro
$("#btn-exportar").addEventListener("click", () => {
  const al = alertas().filter((a) => a.cls === "mal").length;
  $("#exp-cont").innerHTML = `<h2>Exportar formatos ICBF</h2>
    <p>Se descarga un archivo <code>.zip</code> con:</p>
    <ul class="lista-simple"><li>Ciclo de menús (F2.G36.PP)</li><li>Formulación de minutas con una hoja por día (F4.G6.PP)</li><li>Guía de preparaciones (F5.G36.PP)</li></ul>
    ${al ? `<p class="pill e-warn">Hay ${al} alertas sin resolver. Puede exportar igual.</p>` : ""}
    <p class="sutil">Los archivos se generan en este navegador con el mismo programa en Python del proyecto. La primera vez descarga Python (unos 15 MB) y tarda 20 a 40 segundos; después es más rápido. Las fórmulas se calculan al abrir los archivos en Excel.</p>
    <div id="exp-res"></div>
    <div class="acciones"><button data-acc="cerrar">Cerrar</button><button class="primario" data-acc="exportar">Generar y descargar</button></div>`;
  $("#dlg-exportar").showModal();
});
$("#dlg-exportar").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-acc]");
  if (!b) return;
  if (b.dataset.acc === "cerrar") { $("#dlg-exportar").close(); return; }
  if (b.dataset.acc !== "exportar") return;
  const res = $("#exp-res");
  b.disabled = true;
  const t0 = Date.now();
  const paso = (t) => { res.innerHTML = `<p><span class="girando"></span>${esc(t)}</p>`; };
  paso("Preparando…");
  Exportador.alProgreso = paso;
  try {
    await guardarYa();
    const r = await api(`/api/planes/${S.plan.id}/exportar`, { method: "POST" });
    res.innerHTML = `<h3>Listo (${f0((Date.now() - t0) / 1000)} s)</h3><p>Se descargó <b>${esc(r.zip)}</b> con:</p><ul class="lista-simple">${r.archivos.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
      ${r.avisos.length ? `<h3>Avisos</h3><ul class="lista-simple">${r.avisos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}`;
  } catch (er) {
    res.innerHTML = `<p class="pill e-mal">${esc(er.message)}</p><p class="sutil">Si el error habla de red o de descarga, revise la conexión a internet: el generador necesita descargar Python la primera vez.</p>`;
  } finally { b.disabled = false; Exportador.alProgreso = null; }
});

$("#btn-maestro").addEventListener("click", async () => {
  const base = S.grupos[S.plan.grupo];
  const intro = escalado()
    ? `<p>La base todavía no tiene el grupo <b>${esc(nombreGrupo())}</b>. Se creará con su propia columna de gramos en todas las recetas (gramos de ${esc(base ? base.nombre : S.plan.grupo)} × ${f2(S.plan.factor)}, redondeados a 0,1 g) y este plan (${S.plan.num_dias} días) quedará como su ciclo de referencia. Después podrá ajustar los gramos receta por receta en la pestaña Recetas, y este plan usará esa columna.</p>`
    : `<p>El ciclo de referencia del grupo <b>${esc(nombreGrupo())}</b> se reemplazará por este plan (${S.plan.num_dias} días). Es el que se ofrece como punto de partida al crear planes nuevos de este grupo.</p>`;
  const ok = await confirmar("Guardar el plan en la base", `${intro}<p class="sutil">El cambio queda en «Mis cambios» de este navegador. Para que lo vea el equipo, publique la base (pestaña Compartir y respaldos).</p>`, escalado() ? "Crear grupo y guardar" : "Reemplazar ciclo de referencia");
  if (!ok) return;
  try {
    await guardarYa();
    const r = await api(`/api/planes/${S.plan.id}/al-maestro`, { method: "POST" });
    aviso(`Base actualizada: ${r.grupo_creado ? "grupo nuevo " + r.grupo + " creado, " : ""}${r.filas_ahora} platos en el ciclo de referencia de ${r.grupo} (antes ${r.filas_antes}).`);
    await cargarCatalogo();
    if (r.plan) { const sem = S.semana, dia = S.diaSel; S.plan = normalizar(r.plan); S.semana = sem; S.diaSel = dia; history.replaceState(null, "", "#plan=" + r.plan.id); }
    renderEditor();
  } catch (er) { aviso(er.message, true); }
});

// ------------------------------------------------------------------ arranque
async function cargarCatalogo() {
  S.cat = await api("/api/catalogo");
  S.rec = Object.fromEntries(S.cat.recetas.map((r) => [r.id, r]));
  S.grupos = Object.fromEntries(S.cat.grupos.map((g) => [g.codigo, g]));
  S.recs = Object.fromEntries(S.cat.recomendaciones.map((r) => [r.etiqueta, r]));
  S.NK = S.cat.nutrientes.map((n) => n.k);
  S.MACROS = new Set(S.cat.macros);
  const fecha = new Date(S.cat.maestro.modificado).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
  const n = S.cat.maestro.cambios;
  $("#info-maestro").innerHTML = `Base publicada el ${esc(fecha)} · ${S.cat.recetas.length} recetas · ${S.cat.grupos.length} grupos${n ? ` · <a href="#compartir">${n} cambio${n === 1 ? " mío" : "s míos"} sin publicar</a>` : ""}`;
}

(async function iniciar() {
  try {
    await Base.cargar();
    await cargarCatalogo();
    if (Base.baseNueva) aviso("Se cargó una versión nueva de la base publicada.");
    const m = location.hash.match(/plan=([a-z0-9-]+)/);
    if (m) {
      try { abrirPlan(await api("/api/planes/" + m[1])); return; } catch (_) { /* plan inexistente */ }
    }
    const [pest, arg] = location.hash.replace("#", "").split("=");
    await mostrarInicio();
    if (pest && pest !== "planes" && typeof Catalogos !== "undefined") Catalogos.mostrar(pest, arg && decodeURIComponent(arg));
  } catch (e) {
    document.body.innerHTML = `<div class="vacio" style="margin:40px">No se pudo cargar la base de datos: ${esc(e.message)}</div>`;
  }
})();
