"use strict";
/*
 * Pestañas de la página de inicio: Recetas, Alimentos y precios, Grupos y metas, Compartir y respaldos.
 * Todo cambio se guarda como «mis cambios» encima de la base publicada (ver almacen.js).
 */
const REPO = "loky98/planificador-minutas-icbf";

const Catalogos = (() => {
  const PEST = ["planes", "recetas", "alimentos", "grupos", "compartir"];
  let actual = "planes";
  const D = () => Base.D;
  const corto = (n) => String(n).split(" (")[0];
  const insignia = (col, clave) => { const e = Base.estadoCambio(col, clave); return e ? `<span class="insignia i-${e}">${e}</span>` : ""; };
  const num = (v) => {
    if (v == null || String(v).trim() === "") return null;
    let t = String(v).trim().replace(/\s|\$/g, "");
    if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, ""); // 4.500,5 -> 4500,5
    const x = Number(t.replace(",", "."));
    return Number.isFinite(x) ? x : NaN;
  };
  const _fp = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
  const peso = (v) => (v == null ? "—" : _fp.format(v));
  const dlg = $("#dlg-cat");
  const cont = $("#cat-cont");

  async function refrescar() { await cargarCatalogo(); pintar(); }

  async function mostrar(p, arg) {
    if (!PEST.includes(p)) p = "planes";
    if (S.plan) { await mostrarInicio(); if (S.plan) return; }
    if (actual === "recetas" && p !== "recetas" && Rec.sucio && !(await confirmar("Cambios sin guardar", `La receta <b>${esc(Rec.ed.nombre || Rec.sel)}</b> tiene cambios sin guardar. ¿Descartarlos?`, "Descartar", true))) return;
    if (p !== "recetas") { Rec.sucio = false; }
    actual = p;
    $$("#pestanas a").forEach((a) => a.classList.toggle("activa", a.dataset.pest === p));
    $$("[data-pan]").forEach((el) => el.classList.toggle("oculto", el.dataset.pan !== p));
    history.replaceState(null, "", p === "planes" ? "#" : "#" + p);
    if (p === "recetas" && arg && D().recetas[arg]) seleccionarReceta(arg, true);
    pintar();
  }

  function pintar() {
    if (actual === "recetas") pintarRecetas();
    else if (actual === "alimentos") pintarAlimentos();
    else if (actual === "grupos") pintarGrupos();
    else if (actual === "compartir") pintarCompartir();
  }

  // enlaces internos (#recetas, #compartir, #recetas=R001…) desde cualquier parte de la página
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || a.closest("#pestanas")) return;
    const [p, arg] = a.getAttribute("href").slice(1).split("=");
    if (!PEST.includes(p)) return;
    e.preventDefault();
    $$("dialog[open]").forEach((d) => d.close());
    if (p === "planes") mostrarInicio(); else mostrar(p, arg && decodeURIComponent(arg));
  });

  function abrirDialogo(html) { cont.innerHTML = html; dlg.showModal(); }

  // ================================================================ RECETAS
  const Rec = { sel: null, ed: null, nueva: false, sucio: false, q: "", comp: "", filtro: "" };

  function usosAlimentos() {
    const u = {};
    for (const [id, r] of Object.entries(D().recetas)) for (const x of r.ing || []) (u[x.codigo] ||= []).includes(id) || u[x.codigo].push(id);
    return u;
  }
  function nuevoIdReceta() {
    let m = 0;
    for (const id of Object.keys(D().recetas).concat(Object.keys(Base.publicada.recetas))) { const x = /^R(\d+)$/.exec(id); if (x) m = Math.max(m, +x[1]); }
    return "R" + String(m + 1).padStart(3, "0");
  }
  function componentes() {
    const s = new Set(D().componentes);
    for (const r of Object.values(D().recetas)) if (r.componente) s.add(r.componente);
    return [...s];
  }

  function seleccionarReceta(id, forzar = false) {
    if (!forzar && Rec.sucio) return;
    const r = D().recetas[id];
    Rec.sel = id; Rec.ed = r ? clonar(r) : null; Rec.nueva = false; Rec.sucio = false;
  }

  async function cambiarReceta(id) {
    if (Rec.sucio && !(await confirmar("Cambios sin guardar", `¿Descartar los cambios de <b>${esc(Rec.ed.nombre || Rec.sel)}</b>?`, "Descartar", true))) return;
    seleccionarReceta(id, true);
    pintarRecetas();
  }

  function pintarRecetas() {
    const el = $("#pan-recetas");
    if (!el.dataset.listo) {
      el.classList.add("ancho");
      el.innerHTML = `<div class="cat-dos">
        <div class="cat-lista">
          <input type="search" id="rc-q" placeholder="Buscar por nombre, código o ingrediente…" autocomplete="off">
          <div class="fila-campos"><select id="rc-comp"></select><select id="rc-filtro"></select></div>
          <button class="primario" id="rc-nueva">+ Nueva receta</button>
          <div class="sutil" id="rc-cuenta"></div>
          <div id="rc-items" class="cat-items"></div>
        </div>
        <div class="cat-editor" id="rc-editor"></div>
      </div>
      <datalist id="rc-alimentos"></datalist><datalist id="rc-tipos"></datalist><datalist id="rc-familias"></datalist>`;
      $("#rc-q").addEventListener("input", (e) => { Rec.q = e.target.value; pintarListaRecetas(); });
      $("#rc-comp").addEventListener("change", (e) => { Rec.comp = e.target.value; pintarListaRecetas(); });
      $("#rc-filtro").addEventListener("change", (e) => { Rec.filtro = e.target.value; pintarListaRecetas(); });
      $("#rc-items").addEventListener("click", (e) => { const it = e.target.closest("[data-id]"); if (it) cambiarReceta(it.dataset.id); });
      $("#rc-nueva").addEventListener("click", () => nuevaReceta());
      $("#rc-editor").addEventListener("input", entradaEditor);
      $("#rc-editor").addEventListener("click", clicEditor);
      $("#rc-editor").addEventListener("keydown", (e) => { if (e.target.id === "rc-add" && e.key === "Enter") { e.preventDefault(); agregarIngrediente(); } });
      el.dataset.listo = "1";
    }
    $("#rc-comp").innerHTML = `<option value="">Todos los componentes</option>` + componentes().map((c) => `<option ${c === Rec.comp ? "selected" : ""}>${esc(c)}</option>`).join("");
    $("#rc-filtro").innerHTML = [["", "Todas las recetas"], ["cambios", "Con cambios míos"], ...D().grupos.map((g) => ["sin:" + g.codigo, "Sin gramos para " + g.nombre])]
      .map(([v, t]) => `<option value="${esc(v)}" ${v === Rec.filtro ? "selected" : ""}>${esc(t)}</option>`).join("");
    $("#rc-alimentos").innerHTML = Object.entries(D().alimentos).map(([c, a]) => `<option value="${esc(c)} — ${esc(a.nombre)}"></option>`).join("");
    $("#rc-familias").innerHTML = [...new Set(Object.values(D().recetas).map((r) => String(r.familia || "").trim()).filter(Boolean))].sort().map((t) => `<option value="${esc(t)}"></option>`).join("");
    $("#rc-tipos").innerHTML = [...new Set(Object.values(D().recetas).map((r) => r.tipo).filter(Boolean))].map((t) => `<option value="${esc(t)}"></option>`).join("");
    if (Rec.sel && !Rec.nueva && !D().recetas[Rec.sel]) { Rec.sel = null; Rec.ed = null; Rec.sucio = false; }
    if (Rec.sel && !Rec.sucio && !Rec.nueva) Rec.ed = clonar(D().recetas[Rec.sel]);
    pintarListaRecetas();
    pintarEditorReceta();
  }

  function pintarListaRecetas() {
    const q = norm(Rec.q.trim());
    const al = D().alimentos;
    const grupos = D().grupos;
    const lista = Object.entries(D().recetas).filter(([id, r]) => {
      if (Rec.comp && r.componente !== Rec.comp) return false;
      if (Rec.filtro === "cambios" && !Base.estadoCambio("recetas", id)) return false;
      if (Rec.filtro.startsWith("sin:")) { const g = Rec.filtro.slice(4); if ((r.ing || []).some((x) => x.g && x.g[g])) return false; }
      if (!q) return true;
      return norm(id + " " + r.nombre + " " + (r.familia || "") + " " + (r.variacion || "") + " " + r.tipo + " " + (r.ing || []).map((x) => x.codigo + " " + ((al[x.codigo] || {}).nombre || "")).join(" ")).includes(q);
    }).sort((a, b) => a[0].localeCompare(b[0], "es", { numeric: true }));
    // una línea por receta (con sus variaciones agrupadas): solo el nombre
    const todas = D().recetas;
    const visibles = new Set(lista.map(([id]) => id));
    const entradas = Familias.lista(todas).filter((e) => e.ids.some((id) => visibles.has(id)));
    const famSel = Rec.ed && String(Rec.ed.familia || "").trim() ? "f:" + norm(Rec.ed.familia.trim()) : null;
    const total = Familias.lista(todas).length;
    $("#rc-cuenta").textContent = `${entradas.length === total ? total : entradas.length + " de " + total} recetas · ${lista.length} con sus variaciones`;
    $("#rc-items").innerHTML = entradas.map((e) => {
      const sel = e.ids.includes(Rec.sel) || e.clave === famSel;
      const cambio = e.ids.map((id) => Base.estadoCambio("recetas", id)).find(Boolean);
      const destino = e.ids.includes(Rec.sel) ? Rec.sel : e.ids.find((id) => visibles.has(id));
      return `<div class="cat-item ${sel ? "sel" : ""}" data-id="${esc(destino)}" title="${esc(e.ids.join(", "))}"><span>${esc(e.nombre)}</span>
        ${e.ids.length > 1 ? `<span class="n-var" title="Variaciones">${e.ids.length}</span>` : ""}${cambio ? `<span class="punto-cambio" title="Tiene cambios míos sin publicar"></span>` : ""}</div>`;
    }).join("") || `<p class="sutil">Ninguna receta coincide.</p>`;
  }

  function pintarEditorReceta() {
    const el = $("#rc-editor");
    if (!Rec.ed) { el.innerHTML = `<div class="vacio">Elija una receta de la lista para ver y editar sus ingredientes, gramos y procedimiento,<br>o cree una nueva.</div>`; return; }
    const r = Rec.ed, id = Rec.sel, grupos = D().grupos, al = D().alimentos;
    const estado = Rec.nueva ? `<span class="insignia i-nuevo">nueva, sin guardar</span>` : insignia("recetas", id);
    const comps = componentes();
    if (r.componente && !comps.includes(r.componente)) comps.push(r.componente);
    const fam = String(r.familia || "").trim();
    const ids = fam ? Familias.lista(D().recetas).find((e) => e.clave === "f:" + norm(fam))?.ids.slice() || [] : [];
    if (!ids.includes(id)) ids.push(id);
    const chips = ids.map((k) => {
      const v = k === id ? r : D().recetas[k];
      return `<button class="var-chip ${k === id ? "sel" : ""}" data-acc="ir-var" data-id="${esc(k)}" title="${esc(v.nombre)}">
        <b>${esc(v.variacion || (ids.length > 1 ? v.nombre : "Única"))}</b><span>${esc(k)} · ${esc(Familias.edades(v, grupos))}</span>${insignia("recetas", k)}${k === id && Rec.nueva ? '<span class="insignia i-nuevo">sin guardar</span>' : ""}</button>`;
    }).join("");
    el.innerHTML = `<div class="cat-cab"><h2>${esc(fam || r.nombre || "Receta nueva")}</h2>${estado}<span class="espacio"></span>
        ${!Rec.nueva && Base.estadoCambio("recetas", id) === "editado" ? `<button class="mini" data-acc="publicada" title="Volver a como está en la base publicada">Deshacer mis cambios</button>` : ""}
        ${!Rec.nueva ? `<button class="mini" data-acc="duplicar" title="Copia independiente, fuera de esta receta">Duplicar</button><button class="mini peligro" data-acc="eliminar">Eliminar esta variación</button>` : ""}</div>
      <div class="variaciones"><span class="sutil">Variaciones:</span> ${chips}
        ${!Rec.nueva ? `<button class="mini" data-acc="nueva-var" title="Otra forma de la misma receta: otro corte, otro tiempo de comida (otro gramaje) u otra edad">+ Nueva variación</button>` : ""}</div>
      <div class="campos-rec">
        <label class="campo" title="Las variaciones con el mismo nombre de receta aparecen juntas en la lista">Receta (agrupa las variaciones) <input data-f="familia" list="rc-familias" value="${esc(r.familia || "")}" placeholder="Vacío = receta sin variaciones" maxlength="120"></label>
        <label class="campo" title="Qué la distingue de las otras variaciones: corte, tiempo de comida o edad">Variación <input data-f="variacion" value="${esc(r.variacion || "")}" placeholder="p. ej. En filete (desde 1 año)" maxlength="80"></label>
        <label class="campo" title="Es el nombre que sale en la minuta, la guía de preparaciones y la lista de compras">Nombre completo (sale en los formatos) <input data-f="nombre" value="${esc(r.nombre)}" maxlength="200"></label>
        <label class="campo">Componente <select data-f="componente">${comps.map((c) => `<option ${c === r.componente ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
        <label class="campo">Tipo (agrupa la Guía de preparaciones) <input data-f="tipo" list="rc-tipos" value="${esc(r.tipo || "")}"></label>
        <label class="campo" title="Porción del anexo de minuta patrón con la que se calculan los gramos de cada grupo">Porción (minuta patrón) <select data-f="porcion">
          <option value="">Automática${(() => { const c = Minuta.clave({ ...r, porcion: "" }); return c ? ": " + esc(Minuta.CLAVES[c] || c) : ": no se reconoce"; })()}</option>
          ${Object.entries(Minuta.CLAVES).map(([k, n]) => `<option value="${k}" ${r.porcion === k ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
      </div>
      <label class="campo">Procedimiento <textarea data-f="proc" rows="3">${esc(r.proc || "")}</textarea></label>
      <div class="cat-cab" style="margin:14px 0 6px"><h3 style="margin:0">Ingredientes y gramos <span class="sutil">(peso bruto en gramos por porción de cada grupo; vacío = el grupo no usa ese ingrediente)</span></h3>
        <span class="espacio"></span><button class="mini" data-acc="completar" title="Calcula los gramos de los grupos vacíos a partir de los de 9-11 (o 6-8) meses y las porciones del anexo de minuta patrón">Completar gramos con la minuta patrón</button></div>
      <div class="tabla-scroll"><table class="tabla ing-ed"><thead><tr><th></th><th>Código</th><th>Alimento</th><th>% comest.</th>
        ${grupos.map((g) => `<th title="${esc(g.etiqueta)}">${esc(g.nombre)}</th>`).join("")}<th></th></tr></thead><tbody>
        ${r.ing.map((x, i) => { const a = al[x.codigo]; return `<tr>
          <td class="nowrap"><button class="mini" data-acc="subir" data-i="${i}" ${i ? "" : "disabled"} title="Subir">↑</button><button class="mini" data-acc="bajar" data-i="${i}" ${i < r.ing.length - 1 ? "" : "disabled"} title="Bajar">↓</button></td>
          <td>${esc(x.codigo)}</td><td>${a ? esc(a.nombre) : `<span class="e-mal pill">no existe en Alimentos</span>`}</td><td>${a ? f1(a.pct) : ""}</td>
          ${grupos.map((g) => `<td><input class="num" type="text" inputmode="decimal" data-i="${i}" data-g="${esc(g.codigo)}" value="${x.g && x.g[g.codigo] != null ? x.g[g.codigo] : ""}"></td>`).join("")}
          <td><button class="mini peligro" data-acc="quitar" data-i="${i}" title="Quitar ingrediente">✕</button></td></tr>`; }).join("")}
        ${r.ing.length ? "" : `<tr><td colspan="${5 + grupos.length}" class="sutil">Sin ingredientes todavía.</td></tr>`}
      </tbody></table></div>
      <div class="fila-campos" style="margin-top:8px"><input id="rc-add" list="rc-alimentos" placeholder="Agregar ingrediente: escriba el nombre o el código del alimento y elija de la lista" style="flex:1" autocomplete="off"><button data-acc="agregar">Agregar</button></div>
      <h3>Aporte por porción</h3>
      <div id="rc-aporte"></div>
      <div class="acciones"><span id="rc-estado" class="sutil"></span><span class="espacio"></span>
        <button data-acc="descartar">${Rec.nueva ? "Cancelar" : "Descartar cambios"}</button><button class="primario" data-acc="guardar">Guardar receta</button></div>`;
    pintarAporte();
    marcarSucio(Rec.sucio);
  }

  function pintarAporte() {
    const nut = D().nutrientes;
    const filas = D().grupos.map((g) => {
      const a = Base.aporteReceta(Rec.ed, g.codigo);
      return `<tr><td>${esc(g.nombre)}</td>${a ? nut.map((_, i) => `<td>${f1(a[i])}</td>`).join("") + `<td>${a[nut.length] ? peso(a[nut.length]) : "—"}</td>` : `<td colspan="${nut.length + 1}" class="sutil">sin gramos para este grupo</td>`}</tr>`;
    });
    $("#rc-aporte").innerHTML = `<div class="tabla-scroll"><table class="tabla compacta"><thead><tr><th>Grupo</th>${nut.map(([, n]) => `<th>${esc(n)}</th>`).join("")}<th>Costo</th></tr></thead><tbody>${filas.join("")}</tbody></table></div>`;
  }

  function marcarSucio(v) {
    Rec.sucio = v;
    const e = $("#rc-estado");
    if (e) e.textContent = v ? "Hay cambios sin guardar" : "";
  }

  function entradaEditor(e) {
    const t = e.target;
    if (!Rec.ed) return;
    if (t.dataset.f === "porcion") { if (t.value) Rec.ed.porcion = t.value; else delete Rec.ed.porcion; marcarSucio(true); return; }
    if (t.dataset.f) { Rec.ed[t.dataset.f] = t.value; marcarSucio(true); return; }
    if (t.dataset.g) {
      const x = Rec.ed.ing[+t.dataset.i];
      const v = num(t.value);
      x.g ||= {};
      if (v == null || Number.isNaN(v) || v <= 0) delete x.g[t.dataset.g]; else x.g[t.dataset.g] = v;
      t.classList.toggle("invalido", Number.isNaN(v) || v < 0);
      marcarSucio(true);
      pintarAporte();
    }
  }

  function agregarIngrediente() {
    const inp = $("#rc-add");
    const v = inp.value.trim();
    if (!v) return;
    let cod = v.split(" — ")[0].trim();
    if (!D().alimentos[cod]) {
      const q = norm(v);
      const m = Object.entries(D().alimentos).filter(([, a]) => norm(a.nombre).includes(q));
      if (m.length === 1) cod = m[0][0];
      else { aviso(m.length ? `Hay ${m.length} alimentos que coinciden: elija uno de la lista.` : "No se encontró ese alimento. Créelo primero en Alimentos y precios.", true); return; }
    }
    Rec.ed.ing.push({ codigo: cod, orden: Rec.ed.ing.length + 1, g: {} });
    marcarSucio(true);
    pintarEditorReceta();
    const ins = $$(`#rc-editor input[data-i="${Rec.ed.ing.length - 1}"]`);
    if (ins[0]) ins[0].focus();
  }

  async function clicEditor(e) {
    const b = e.target.closest("[data-acc]");
    if (!b) return;
    const acc = b.dataset.acc, i = +b.dataset.i, r = Rec.ed;
    if (acc === "subir" || acc === "bajar") {
      const j = acc === "subir" ? i - 1 : i + 1;
      [r.ing[i], r.ing[j]] = [r.ing[j], r.ing[i]];
      marcarSucio(true); pintarEditorReceta();
    } else if (acc === "quitar") {
      r.ing.splice(i, 1); marcarSucio(true); pintarEditorReceta();
    } else if (acc === "agregar") agregarIngrediente();
    else if (acc === "completar") completarGramos();
    else if (acc === "ir-var") { if (b.dataset.id !== Rec.sel) cambiarReceta(b.dataset.id); }
    else if (acc === "nueva-var") nuevaVariacion();
    else if (acc === "descartar") {
      if (Rec.nueva) { Rec.sel = null; Rec.ed = null; Rec.nueva = false; Rec.sucio = false; }
      else seleccionarReceta(Rec.sel, true);
      pintarRecetas();
    } else if (acc === "guardar") guardarReceta();
    else if (acc === "duplicar") {
      if (Rec.sucio && !(await confirmar("Cambios sin guardar", "La copia se hará con los cambios sin guardar; la receta original queda como estaba. ¿Continuar?", "Duplicar"))) return;
      const copia = clonar(r);
      copia.nombre = (copia.nombre || "") + " (copia)";
      Rec.sel = nuevoIdReceta(); Rec.ed = copia; Rec.nueva = true; Rec.sucio = true;
      pintarRecetas();
    } else if (acc === "eliminar") eliminarReceta(Rec.sel);
    else if (acc === "publicada") {
      if (!(await confirmar("Deshacer mis cambios", `La receta <b>${esc(Rec.sel)}</b> volverá a como está en la base publicada.`, "Deshacer"))) return;
      await Base.cambiar("recetas", Rec.sel, Base.valorPublicado("recetas", Rec.sel));
      seleccionarReceta(Rec.sel, true);
      await refrescar();
    }
  }

  function completarGramos() {
    const r = Rec.ed, hechos = [], fallas = [];
    for (const g of D().grupos) {
      if (!Minuta.de(g.etiqueta) || r.ing.some((x) => x.g && x.g[g.codigo])) continue;
      const res = Minuta.gramos(r, g.etiqueta);
      if (res.error) { fallas.push(`${g.nombre}: ${res.error}`); continue; }
      r.ing.forEach((x, i) => { if (res.ing[i]) (x.g ||= {})[g.codigo] = res.ing[i]; });
      hechos.push(g.nombre);
    }
    if (hechos.length) { marcarSucio(true); pintarEditorReceta(); }
    const grupos = D().grupos.filter((g) => Minuta.de(g.etiqueta));
    const texto = hechos.length ? `Gramos calculados para ${hechos.length} grupo(s). Revíselos y pulse «Guardar receta».` : grupos.every((g) => r.ing.some((x) => x.g && x.g[g.codigo])) ? "Todos los grupos de la minuta patrón ya tienen gramos." : "No se calcularon gramos.";
    aviso(texto + (fallas.length ? " " + fallas.slice(0, 2).join(" · ") + (fallas.length > 2 ? ` (y ${fallas.length - 2} más)` : "") : ""), !hechos.length && fallas.length > 0);
  }

  /**
   * Nueva variación de la receta abierta: copia preparación e ingredientes, con los gramos solo de los grupos elegidos.
   * Si se pide, esos grupos dejan de usar la variación actual (y su ciclo de referencia pasa a la nueva).
   */
  function nuevaVariacion() {
    if (Rec.sucio) { aviso("Guarde o descarte primero los cambios de la receta abierta.", true); return; }
    const id = Rec.sel, r = D().recetas[id], grupos = D().grupos;
    const fam = String(r.familia || "").trim();
    const tiene = (g) => r.ing.some((x) => x.g && x.g[g]);
    const bebes = ["6-8", "9-11"];
    abrirDialogo(`<h2>Nueva variación de «${esc(fam || r.nombre)}»</h2>
      <p class="sutil">Se crea una receta nueva (con su propio código) con la misma preparación e ingredientes de <b>${esc(id)}</b>. Después puede cambiarle el procedimiento, el corte o los gramos.</p>
      <form id="f-var" class="form-grid">
        ${fam ? "" : `<label class="campo">Nombre de la receta que agrupa las variaciones <input name="familia" value="${esc(r.nombre)}" required maxlength="120"></label>
        <label class="campo">Qué distingue a la actual (${esc(id)}) <input name="var_actual" placeholder="p. ej. En trocitos (9-11 meses)" maxlength="80"></label>`}
        <label class="campo">Qué distingue a la nueva <input name="variacion" required placeholder="p. ej. En filete (desde 1 año) · Merienda" maxlength="80"></label>
        <label class="campo">Nombre completo de la nueva (sale en los formatos) <input name="nombre" required value="${esc(r.nombre)}" maxlength="200"></label>
      </form>
      <h3 style="margin:14px 0 4px">¿Para qué grupos es la nueva variación?</h3>
      <p class="sutil" style="margin:0 0 6px">Se copian los gramos de ${esc(id)} solo para los grupos marcados. Los grupos sin gramos en ${esc(id)} se pueden completar después con «Completar gramos con la minuta patrón».</p>
      <div class="fila-campos" style="margin-bottom:6px"><button class="mini" data-pre="bebes:6-8">6-8 meses</button><button class="mini" data-pre="bebes:9-11">9-11 meses</button><button class="mini" data-pre="mayores">Desde 1 año</button><button class="mini" data-pre="todos">Todos</button><button class="mini" data-pre="ninguno">Ninguno</button></div>
      <div class="var-grupos">${grupos.map((g) => `<label class="opcion"><input type="checkbox" name="g" value="${esc(g.codigo)}" ${tiene(g.codigo) && !bebes.includes(g.codigo) ? "checked" : ""}> ${esc(g.nombre)}${tiene(g.codigo) ? "" : ' <span class="sutil">(sin gramos)</span>'}</label>`).join("")}</div>
      <label class="opcion" style="margin-top:10px"><input type="checkbox" id="var-mover" checked> Quitar esos grupos de ${esc(id)} (la actual queda solo para los demás grupos) y usar la nueva en sus ciclos de referencia</label>
      <p class="sutil" style="margin:2px 0 0 24px">Desmárquelo si la nueva es para los mismos grupos con otro gramaje o tiempo de comida (p. ej. desayuno y merienda).</p>
      <div class="acciones"><span class="espacio"></span><button data-acc="cerrar">Cancelar</button><button class="primario" data-acc="crear">Crear variación</button></div>`);
    cont.onclick = async (e) => {
      const pre = e.target.closest("[data-pre]");
      if (pre) {
        const p = pre.dataset.pre;
        $$('#cat-cont input[name="g"]').forEach((c) => {
          c.checked = p === "todos" ? true : p === "ninguno" ? false : p === "mayores" ? !bebes.includes(c.value) : c.value === p.split(":")[1];
        });
        return;
      }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "cerrar") return dlg.close();
      const f = $("#f-var");
      if (!f.reportValidity()) return;
      const fd = new FormData(f);
      const elegidos = $$('#cat-cont input[name="g"]:checked').map((c) => c.value);
      if (!elegidos.length && !(await confirmar("Sin grupos", "La nueva variación no tendrá gramos para ningún grupo. ¿Crearla de todas formas?", "Crear"))) return;
      const mover = $("#var-mover").checked;
      const familia = fam || String(fd.get("familia")).trim();
      const nuevoId = nuevoIdReceta();
      const nueva = clonar(r);
      nueva.familia = familia;
      nueva.variacion = String(fd.get("variacion")).trim();
      nueva.nombre = String(fd.get("nombre")).trim();
      nueva.ing.forEach((x) => { x.g = Object.fromEntries(Object.entries(x.g || {}).filter(([g]) => elegidos.includes(g))); });
      const actual = clonar(r);
      actual.familia = familia;
      if (!fam && String(fd.get("var_actual") || "").trim()) actual.variacion = String(fd.get("var_actual")).trim();
      if (mover) actual.ing.forEach((x) => { for (const g of elegidos) if (x.g) delete x.g[g]; });
      const cambios = [["recetas", id, actual], ["recetas", nuevoId, nueva]];
      let nCiclos = 0;
      if (mover) for (const g of elegidos) {
        const c = D().ciclos[g];
        if (!c || !c.items.some((it) => it.receta === id)) continue;
        cambios.push(["ciclos", g, { ...c, items: c.items.map((it) => (it.receta === id ? { ...it, receta: nuevoId } : it)) }]);
        nCiclos++;
      }
      await Base.cambiarVarios(cambios);
      dlg.close();
      seleccionarReceta(nuevoId, true);
      aviso(`Variación ${nuevoId} creada${mover && elegidos.length ? ` y quitada de ${id} para ${elegidos.length} grupo(s)` : ""}${nCiclos ? `; ${nCiclos} ciclo(s) de referencia ahora la usan` : ""}.`);
      await refrescar();
    };
  }

  function nuevaReceta() {
    if (Rec.sucio) { aviso("Guarde o descarte primero los cambios de la receta abierta.", true); return; }
    Rec.sel = nuevoIdReceta();
    Rec.ed = { nombre: "", componente: Rec.comp || D().componentes[0], tipo: "", proc: "", ing: [] };
    Rec.nueva = true; Rec.sucio = true;
    pintarRecetas();
    const n = $('#rc-editor [data-f="nombre"]'); if (n) n.focus();
  }

  async function guardarReceta() {
    const r = clonar(Rec.ed);
    r.nombre = String(r.nombre || "").trim();
    if (!r.nombre) { aviso("La receta necesita un nombre.", true); return; }
    if ($$("#rc-editor input.invalido").length) { aviso("Hay gramos inválidos (marcados en rojo).", true); return; }
    r.ing = r.ing.map((x, k) => ({ codigo: x.codigo, orden: k + 1, g: Object.fromEntries(Object.entries(x.g || {}).filter(([, v]) => v > 0)) }));
    r.familia = String(r.familia || "").trim(); r.variacion = String(r.variacion || "").trim();
    if (!r.familia) {
      // sin familia: si la base publicada sí le daba una, queda "" (para que no la herede de nuevo); si no, sin el campo
      if ((Base.valorPublicado("recetas", Rec.sel) || {}).familia) r.variacion = "";
      else { delete r.familia; if (!r.variacion) delete r.variacion; }
    } else if (!r.variacion) delete r.variacion;
    if (Rec.nueva && D().recetas[Rec.sel]) Rec.sel = nuevoIdReceta();
    try {
      await Base.cambiar("recetas", Rec.sel, r);
      Rec.nueva = false; Rec.sucio = false;
      aviso(`Receta ${Rec.sel} guardada en mis cambios.`);
      await refrescar();
    } catch (e) { aviso(e.message, true); }
  }

  async function planesQueUsan(fn) {
    return (await DB.planes()).filter((p) => !p.eliminado && fn(p));
  }

  async function eliminarReceta(id) {
    const r = D().recetas[id];
    const ciclos = Object.entries(D().ciclos).filter(([, c]) => c.items.some((it) => it.receta === id)).map(([g]) => g);
    const planes = await planesQueUsan((p) => (p.items || []).some((it) => it.receta === id));
    const usos = [ciclos.length ? `el ciclo de referencia de ${ciclos.map(esc).join(", ")}` : "", planes.length ? `${planes.length} plan(es): ${planes.slice(0, 5).map((p) => "«" + esc(p.nombre) + "»").join(", ")}` : ""].filter(Boolean);
    if (!(await confirmar("Eliminar receta", `<p>¿Eliminar <b>${esc(id)} · ${esc(r.nombre)}</b>?</p>
      ${usos.length ? `<p class="pill e-warn">Se usa en ${usos.join(" y en ")}. Esos platos quedarán marcados como «no existe» hasta que los cambie.</p>` : ""}
      <p class="sutil">Puede deshacerlo desde Compartir y respaldos → Mis cambios.</p>`, "Eliminar", true))) return;
    await Base.cambiar("recetas", id, null);
    Rec.sel = null; Rec.ed = null; Rec.sucio = false;
    aviso(`Receta ${id} eliminada.`);
    await refrescar();
  }

  // ================================================================ ALIMENTOS
  const Al = { q: "", filtro: "", pag: 0, POR: 50 };

  function pintarAlimentos() {
    const el = $("#pan-alimentos");
    if (!el.dataset.listo) {
      el.classList.add("ancho");
      el.innerHTML = `<div class="cat-cab"><h2>Alimentos y precios</h2><span class="espacio"></span>
          <button id="al-csv">Descargar lista (CSV)</button><button id="al-importar">Importar precios (CSV)</button><button class="primario" id="al-nuevo">+ Nuevo alimento</button></div>
        <p class="sutil">Composición por 100 g de parte comestible (Tabla de Composición de Alimentos Colombianos). El costo de cada ingrediente = peso bruto × precio ÷ unidad de compra. Los cambios de unidad y precio se guardan al salir de la casilla.</p>
        <div class="fila-campos"><input type="search" id="al-q" placeholder="Buscar por nombre o código…" style="flex:1" autocomplete="off">
          <select id="al-filtro"><option value="">Todos los alimentos</option><option value="usados">Usados en recetas</option><option value="sinprecio">Usados en recetas y sin precio</option><option value="cambios">Con cambios míos</option></select></div>
        <div id="al-tabla"></div>`;
      $("#al-q").addEventListener("input", (e) => { Al.q = e.target.value; Al.pag = 0; pintarTablaAlimentos(); });
      $("#al-filtro").addEventListener("change", (e) => { Al.filtro = e.target.value; Al.pag = 0; pintarTablaAlimentos(); });
      $("#al-nuevo").addEventListener("click", () => editarAlimento(null));
      $("#al-csv").addEventListener("click", descargarCSVAlimentos);
      $("#al-importar").addEventListener("click", importarPrecios);
      $("#al-tabla").addEventListener("change", cambioEnLinea);
      $("#al-tabla").addEventListener("click", (e) => {
        const b = e.target.closest("[data-acc]");
        if (!b) return;
        if (b.dataset.acc === "editar") editarAlimento(b.dataset.cod);
        else if (b.dataset.acc === "pag") { Al.pag = +b.dataset.p; pintarTablaAlimentos(); }
      });
      el.dataset.listo = "1";
    }
    pintarTablaAlimentos();
  }

  function costo100(a) { return a.unidad && a.precio != null ? (100 * a.precio) / a.unidad : null; }

  function pintarTablaAlimentos() {
    const usos = usosAlimentos();
    const q = norm(Al.q.trim());
    const lista = Object.entries(D().alimentos).filter(([c, a]) => {
      if (Al.filtro === "usados" && !usos[c]) return false;
      if (Al.filtro === "sinprecio" && !(usos[c] && (a.precio == null || !a.unidad))) return false;
      if (Al.filtro === "cambios" && !Base.estadoCambio("alimentos", c)) return false;
      return !q || norm(c + " " + a.nombre).includes(q);
    }).sort((a, b) => a[0].localeCompare(b[0], "es", { numeric: true }));
    const paginas = Math.max(1, Math.ceil(lista.length / Al.POR));
    Al.pag = Math.min(Al.pag, paginas - 1);
    const vis = lista.slice(Al.pag * Al.POR, (Al.pag + 1) * Al.POR);
    const nav = paginas > 1 ? `<div class="paginas">${Array.from({ length: paginas }, (_, i) => `<button class="mini ${i === Al.pag ? "activa" : ""}" data-acc="pag" data-p="${i}">${i + 1}</button>`).join("")}</div>` : "";
    $("#al-tabla").innerHTML = `<p class="sutil">${lista.length} alimentos${Al.filtro ? "" : ` · ${Object.keys(usos).length} usados en recetas`}</p>
      <table class="tabla compacta"><thead><tr><th>Código</th><th>Alimento</th><th>% comest.</th><th>kcal</th><th>Prot.</th><th>Unidad de compra (g)</th><th>Precio de la unidad ($)</th><th>$ por 100 g</th><th>Recetas</th><th></th></tr></thead><tbody>
      ${vis.map(([c, a]) => `<tr data-fila="${esc(c)}"><td>${esc(c)}</td><td>${esc(a.nombre)} ${insignia("alimentos", c)}</td><td>${f1(a.pct)}</td><td>${f1(a.nut[0])}</td><td>${f1(a.nut[1])}</td>
        <td><input class="num" type="text" inputmode="decimal" data-cod="${esc(c)}" data-f="unidad" value="${a.unidad ?? ""}" placeholder="p. ej. 1000"></td>
        <td><input class="num" type="text" inputmode="decimal" data-cod="${esc(c)}" data-f="precio" value="${a.precio ?? ""}"></td>
        <td data-c100>${peso(costo100(a))}</td>
        <td title="${esc((usos[c] || []).join(", "))}">${usos[c] ? usos[c].length : ""}</td>
        <td><button class="mini" data-acc="editar" data-cod="${esc(c)}">Editar</button></td></tr>`).join("")}
      </tbody></table>${nav}`;
  }

  let colaLinea = Promise.resolve();
  async function cambioEnLinea(e) {
    const t = e.target;
    if (!t.dataset.cod) return;
    const c = t.dataset.cod, v = num(t.value);
    if (Number.isNaN(v) || (v != null && v < 0)) { t.classList.add("invalido"); aviso("Número inválido.", true); return; }
    t.classList.remove("invalido");
    let a;
    const paso = colaLinea.then(async () => {
      a = { ...D().alimentos[c], [t.dataset.f]: v };
      await Base.cambiar("alimentos", c, a);
      await cargarCatalogo();
    });
    colaLinea = paso.catch(() => {});
    try { await paso; } catch (er) { aviso(er.message, true); return; }
    const fila = t.closest("tr");
    fila.querySelector("[data-c100]").textContent = peso(costo100(a));
    const td = fila.children[1];
    td.innerHTML = `${esc(a.nombre)} ${insignia("alimentos", c)}`;
  }

  function editarAlimento(cod) {
    const a = cod ? D().alimentos[cod] : { nombre: "", pct: 100, nut: D().nutrientes.map(() => 0), unidad: null, precio: null };
    const usos = cod ? usosAlimentos()[cod] || [] : [];
    abrirDialogo(`<h2>${cod ? esc(cod) + " · " + esc(a.nombre) : "Nuevo alimento"} ${cod ? insignia("alimentos", cod) : ""}</h2>
      <form id="f-al" class="form-grid">
        <label class="campo">Código <input name="codigo" value="${esc(cod || "")}" ${cod ? "readonly" : "required"} maxlength="20" placeholder="Ej.: A9001"></label>
        <label class="campo" style="grid-column: span 2">Nombre <input name="nombre" value="${esc(a.nombre)}" required maxlength="200"></label>
        <label class="campo">% parte comestible <input name="pct" type="text" inputmode="decimal" value="${a.pct ?? 100}"></label>
        <label class="campo">Unidad de compra (g) <input name="unidad" type="text" inputmode="decimal" value="${a.unidad ?? ""}"></label>
        <label class="campo">Precio de la unidad ($) <input name="precio" type="text" inputmode="decimal" value="${a.precio ?? ""}"></label>
        <h3 style="grid-column: 1 / -1">Composición por 100 g de parte comestible</h3>
        ${D().nutrientes.map(([k, n], i) => `<label class="campo">${esc(n)} <input name="nut_${k}" type="text" inputmode="decimal" value="${a.nut[i] ?? ""}"></label>`).join("")}
      </form>
      ${usos.length ? `<p class="sutil">Usado en ${usos.length} receta(s): ${usos.slice(0, 12).map(esc).join(", ")}${usos.length > 12 ? "…" : ""}</p>` : ""}
      <div class="acciones">
        ${cod ? `<button class="peligro" data-acc="eliminar">Eliminar</button>` : ""}
        ${cod && Base.estadoCambio("alimentos", cod) === "editado" ? `<button data-acc="publicada">Deshacer mis cambios</button>` : ""}
        <span class="espacio"></span><button data-acc="cerrar">Cancelar</button><button class="primario" data-acc="guardar">Guardar</button></div>`);
    cont.onclick = async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const f = $("#f-al");
      if (b.dataset.acc === "cerrar") dlg.close();
      else if (b.dataset.acc === "publicada") { await Base.cambiar("alimentos", cod, Base.valorPublicado("alimentos", cod)); dlg.close(); await refrescar(); }
      else if (b.dataset.acc === "eliminar") {
        if (usos.length) { aviso(`No se puede eliminar: lo usan ${usos.length} receta(s) (${usos.slice(0, 5).join(", ")}). Quítelo primero de esas recetas.`, true); return; }
        if (!(await confirmar("Eliminar alimento", `¿Eliminar <b>${esc(cod)} · ${esc(a.nombre)}</b>?`, "Eliminar", true))) return;
        await Base.cambiar("alimentos", cod, null); dlg.close(); aviso("Alimento eliminado."); await refrescar();
      } else if (b.dataset.acc === "guardar") {
        if (!f.reportValidity()) return;
        const fd = new FormData(f);
        const c = String(fd.get("codigo")).trim();
        if (!cod && D().alimentos[c]) { aviso(`Ya existe un alimento con el código ${c}.`, true); return; }
        const nuevo = { nombre: String(fd.get("nombre")).trim(), pct: num(fd.get("pct")), nut: D().nutrientes.map(([k]) => num(fd.get("nut_" + k)) ?? 0), unidad: num(fd.get("unidad")), precio: num(fd.get("precio")) };
        if ([nuevo.pct, nuevo.unidad, nuevo.precio, ...nuevo.nut].some((x) => Number.isNaN(x))) { aviso("Hay números inválidos.", true); return; }
        if (nuevo.pct == null) nuevo.pct = 100;
        await Base.cambiar("alimentos", c, nuevo);
        dlg.close();
        aviso(`Alimento ${c} guardado.`);
        await refrescar();
      }
    };
  }

  function descargarCSVAlimentos() {
    const usos = usosAlimentos();
    const n2 = (v) => (v == null ? "" : String(v).replace(".", ","));
    const filas = [["codigo", "nombre", "pct_comestible", "unidad_compra_g", "precio_unidad", "recetas"].join(";")];
    for (const [c, a] of Object.entries(D().alimentos)) filas.push([c, '"' + String(a.nombre).replace(/"/g, '""') + '"', n2(a.pct), n2(a.unidad), n2(a.precio), usos[c] ? usos[c].length : 0].join(";"));
    descargarArchivo("﻿" + filas.join("\r\n"), `alimentos-precios-${fechaArchivo()}.csv`, "text/csv");
  }

  function importarPrecios() {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".csv,.txt,text/csv";
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return;
      const texto = (await f.text()).replace(/^﻿/, "");
      const lineas = texto.split(/\r?\n/).filter((l) => l.trim());
      const sep = lineas[0].includes(";") ? ";" : lineas[0].includes("\t") ? "\t" : ",";
      const cab = lineas[0].toLowerCase().split(sep).map((x) => x.replace(/"/g, "").trim());
      let iCod = cab.indexOf("codigo"), iPre = cab.findIndex((x) => x.startsWith("precio")), iUni = cab.findIndex((x) => x.startsWith("unidad"));
      let datos = lineas.slice(1);
      if (iCod < 0) { iCod = 0; iPre = 1; iUni = 2; datos = lineas; }
      const cambios = [], noEncontrados = [];
      for (const l of datos) {
        const p = l.split(sep).map((x) => x.replace(/^"|"$/g, "").trim());
        const c = p[iCod], a = D().alimentos[c];
        if (!c) continue;
        if (!a) { noEncontrados.push(c); continue; }
        const nuevo = { ...a };
        if (iPre >= 0 && p[iPre] !== undefined && p[iPre] !== "") { const v = num(p[iPre].replace(/\$|\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "")); if (!Number.isNaN(v)) nuevo.precio = v; }
        if (iUni >= 0 && p[iUni] !== undefined && p[iUni] !== "") { const v = num(p[iUni]); if (!Number.isNaN(v)) nuevo.unidad = v; }
        if (!iguales(nuevo, a)) cambios.push(["alimentos", c, nuevo]);
      }
      if (!cambios.length) { aviso(`No hubo precios nuevos.${noEncontrados.length ? " Códigos no encontrados: " + noEncontrados.slice(0, 8).join(", ") : ""}`, true); return; }
      if (!(await confirmar("Importar precios", `<p>Se actualizarán <b>${cambios.length}</b> alimentos.</p>${noEncontrados.length ? `<p class="sutil">${noEncontrados.length} códigos no existen y se ignoran: ${noEncontrados.slice(0, 10).map(esc).join(", ")}</p>` : ""}`, "Actualizar"))) return;
      await Base.cambiarVarios(cambios);
      aviso(`${cambios.length} precios actualizados.`);
      await refrescar();
    };
    inp.click();
  }

  // ================================================================ GRUPOS Y METAS
  function pintarGrupos() {
    const el = $("#pan-grupos");
    el.classList.add("ancho");
    const Dd = D();
    const nRec = (g) => Object.values(Dd.recetas).filter((r) => (r.ing || []).some((x) => x.g && x.g[g])).length;
    const grupoDe = (et) => Dd.grupos.find((g) => g.etiqueta === et);
    const nut = Dd.nutrientes;
    el.innerHTML = `<div class="cat-cab"><h2>Grupos con gramos propios</h2><span class="espacio"></span><button class="primario" data-acc="nuevo-grupo">+ Nuevo grupo con gramos propios</button></div>
      <p class="sutil">Cada grupo tiene su columna de gramos en las recetas y un ciclo de referencia. Los grupos de la minuta patrón ICBF (anexo A14.G36.PP, protección sin bienestarina) calculan sus gramos con las porciones del anexo. Los demás grupos ICBF se planean escalando los gramos de uno de estos (factor).</p>
      <table class="tabla compacta"><thead><tr><th>Código</th><th>Nombre</th><th>Metas que usa</th><th>Días</th><th>Recetas con gramos</th><th>Ciclo de referencia</th><th>Minuta patrón</th><th></th></tr></thead><tbody>
      ${Dd.grupos.map((g) => { const c = Dd.ciclos[g.codigo]; return `<tr><td>${esc(g.codigo)}</td><td>${esc(g.nombre)} ${insignia("grupos", g.codigo)}</td><td>${esc(g.etiqueta)}${Dd.recomendaciones.some((r) => r.etiqueta === g.etiqueta) ? "" : ' <span class="pill e-mal">sin metas</span>'}</td>
        <td>${g.dias}</td><td>${nRec(g.codigo)}</td><td>${c ? `${c.num_dias} días · ${c.items.length} platos` : "—"} ${insignia("ciclos", g.codigo)}</td>
        <td>${Minuta.de(g.etiqueta) ? `<button class="mini" data-acc="ver-minuta" data-k="${esc(g.etiqueta)}">Ver porciones</button>` : '<span class="sutil">no</span>'}</td>
        <td class="acciones-fila"><button class="mini" data-acc="editar-grupo" data-k="${esc(g.codigo)}">Editar</button><button class="mini peligro" data-acc="eliminar-grupo" data-k="${esc(g.codigo)}">Eliminar</button></td></tr>`; }).join("")}
      </tbody></table>

      ${pintarCuadroMinuta()}

      <div class="cat-cab" style="margin-top:28px"><h2>Metas diarias por grupo de edad (Recomendaciones)</h2><span class="espacio"></span><button data-acc="nueva-meta">+ Nueva</button></div>
      <p class="sutil">Meta = minuta patrón ICBF (lo que se evalúa en el planificador). RIEN y UL se muestran como referencia y alerta.</p>
      <div class="tabla-scroll"><table class="tabla compacta"><thead><tr><th>Grupo de edad</th><th>Gramos</th><th>Minuta patrón</th>${nut.map(([, n]) => `<th>${esc(corto(n))}</th>`).join("")}<th></th></tr></thead><tbody>
      ${Dd.recomendaciones.map((r) => { const g = grupoDe(r.etiqueta); return `<tr><td>${esc(r.etiqueta)} ${insignia("recomendaciones", r.etiqueta)}</td><td>${g ? esc(g.codigo) : '<span class="sutil">escalados</span>'}</td><td>${Minuta.de(r.etiqueta) ? `<button class="mini" data-acc="ver-minuta" data-k="${esc(r.etiqueta)}">Ver</button>` : ""}</td>
        ${nut.map(([k]) => `<td>${f1(r.min[k])}</td>`).join("")}
        <td class="acciones-fila"><button class="mini" data-acc="editar-meta" data-k="${esc(r.etiqueta)}">Editar</button><button class="mini peligro" data-acc="eliminar-meta" data-k="${esc(r.etiqueta)}">Eliminar</button></td></tr>`; }).join("")}
      </tbody></table></div>`;
    el.onclick = (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const k = b.dataset.k;
      ({ "nuevo-grupo": () => nuevoGrupo(), "editar-grupo": () => editarGrupo(k), "eliminar-grupo": () => eliminarGrupo(k),
        "nueva-meta": () => editarMeta(null), "editar-meta": () => editarMeta(k), "eliminar-meta": () => eliminarMeta(k), "ver-minuta": () => verMinuta(k),
        "cuadro-csv": () => descargarCuadroMinuta(), "cuadro-imprimir": () => imprimirCuadroMinuta() })[b.dataset.acc]?.();
    };
  }

  // ---------------------------------------------------------------- cuadro consolidado de la minuta patrón
  const TIEMPOS_MP = ["DESAYUNO", "REFRIGERIO AM", "ALMUERZO", "REFRIGERIO PM", "CENA", "REFRIGERIO NOCTURNO"];
  const APORTE_MP = [["kcal", "Calorías (kcal)"], ["prot", "Proteína (g)"], ["grasa", "Grasa (g)"], ["cho", "Carbohidratos (g)"]];

  /** Todos los grupos del anexo en columnas y cada porción (tiempo + clave) en filas. */
  function cuadroMinuta() {
    const mp = D().minuta_patron || {};
    const cols = Object.entries(mp).map(([et, m]) => {
      const celdas = {};
      for (const f of m.filas || []) celdas[f.tiempo + "|" + f.clave] = f;
      return { etiqueta: et, nombre: String(m.grupo_anexo || et).replace(/ y 11 meses/, ""), celdas, aporte: m.aporte || {} };
    });
    const filas = [];
    for (const t of TIEMPOS_MP) {
      const vistas = new Set();
      for (const c of cols) for (const f of mp[c.etiqueta].filas || []) {
        const k = t + "|" + f.clave;
        if (f.tiempo !== t || vistas.has(k)) continue;
        vistas.add(k);
        filas.push({ k, tiempo: t, clave: f.clave, nombre: Minuta.CLAVES[f.clave] || f.alimento });
      }
    }
    return { cols, filas };
  }

  const unidadMP = (f) => (/^\s*[\d.,]+\s*cc/i.test(f.bruto || "") ? "cc" : "g"); // fórmula: 18 g de polvo (110 cc servidos)
  const frecMP = (f) => (!f.frecuencia || /todos los d/i.test(f.frecuencia) ? "" : f.frecuencia);
  const frecCorta = (t) => t.replace(/d[ií]as?\s*\/\s*semana/gi, "d/sem").replace(/V[ií]sceras rojas/gi, "vísceras").replace(/\s*\+\s*/g, " + ");
  const textoCelda =(f) => (f ? `${f1(f.neto)} ${unidadMP(f)}${frecMP(f) ? " · " + frecMP(f) : ""}` : "");

  function tablaCuadroMinuta() {
    const { cols, filas } = cuadroMinuta();
    let tiempo = "";
    const cuerpo = filas.map((r) => {
      const sep = r.tiempo !== tiempo ? `<tr class="mp-tiempo"><th colspan="${cols.length + 1}">${esc(r.tiempo)}</th></tr>` : "";
      tiempo = r.tiempo;
      return sep + `<tr><th class="mp-por">${esc(r.nombre)}</th>${cols.map((c) => {
        const f = c.celdas[r.k];
        return f ? `<td title="${esc(f.alimento)} · bruto ${esc(f.bruto)} · servido ${esc(f.servido)}"><b>${f1(f.neto)}</b> <span class="sutil">${unidadMP(f)}</span>${frecMP(f) ? `<div class="mp-frec">${esc(frecCorta(frecMP(f)))}</div>` : ""}</td>` : `<td class="sutil">—</td>`;
      }).join("")}</tr>`;
    }).join("");
    const aporte = `<tr class="mp-tiempo"><th colspan="${cols.length + 1}">APORTE DE LA MINUTA PATRÓN (día)</th></tr>` +
      APORTE_MP.map(([k, n]) => `<tr><th class="mp-por">${esc(n)}</th>${cols.map((c) => `<td>${f1(c.aporte[k])}</td>`).join("")}</tr>`).join("");
    return `<table class="tabla compacta cuadro-mp"><thead><tr><th class="mp-por">Porción (peso neto)</th>${cols.map((c) => `<th>${esc(c.nombre)}</th>`).join("")}</tr></thead><tbody>${cuerpo}${aporte}</tbody></table>`;
  }

  function pintarCuadroMinuta() {
    if (!Object.keys(D().minuta_patron || {}).length) return "";
    return `<div class="cat-cab" style="margin-top:28px"><h2>Cuadro de la minuta patrón (todos los grupos)</h2><span class="espacio"></span>
        <button data-acc="cuadro-csv">Descargar para Excel</button><button data-acc="cuadro-imprimir">Imprimir o PDF</button></div>
      <p class="sutil">Anexo ICBF A14.G36.PP, protección sin bienestarina. Peso neto por porción de cada grupo de edad; la frecuencia aparece solo cuando no es todos los días. Pase el cursor por una celda para ver el alimento, el peso bruto y el servido.</p>
      <div class="tabla-scroll cuadro-mp-caja">${tablaCuadroMinuta()}</div>`;
  }

  function descargarCuadroMinuta() {
    const { cols, filas } = cuadroMinuta();
    const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const n2 = (v) => (v == null ? "" : String(Math.round(v * 10) / 10).replace(".", ","));
    const lineas = [["Tiempo", "Porción", ...cols.map((c) => c.nombre)].map(q).join(";")];
    for (const r of filas) lineas.push([q(r.tiempo), q(r.nombre), ...cols.map((c) => q(textoCelda(c.celdas[r.k])))].join(";"));
    lineas.push("");
    for (const [k, n] of APORTE_MP) lineas.push([q("APORTE"), q(n), ...cols.map((c) => n2(c.aporte[k]))].join(";"));
    descargarArchivo("﻿" + lineas.join("\r\n"), `minuta-patron-todos-los-grupos.csv`, "text/csv");
  }

  function imprimirCuadroMinuta() {
    const w = window.open("", "_blank");
    if (!w) { aviso("El navegador bloqueó la ventana de impresión. Permita ventanas emergentes para esta página.", true); return; }
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Minuta patrón ICBF · todos los grupos</title><style>
      @page { size: landscape; margin: 8mm; }
      body { font: 9px/1.25 system-ui, Segoe UI, Arial, sans-serif; color: #111; margin: 0; }
      h1 { font-size: 13px; margin: 0 0 2px; } p { margin: 0 0 6px; color: #555; }
      table { border-collapse: collapse; width: 100%; }
      th, td { border: 1px solid #bbb; padding: 2px 3px; text-align: center; vertical-align: top; }
      thead th { background: #e8edf5; }
      th.mp-por { text-align: left; white-space: nowrap; }
      tr.mp-tiempo th { background: #f3f4f6; text-align: left; }
      .sutil { color: #666; } .mp-frec { font-size: 8px; color: #555; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    </style></head><body><h1>Minuta patrón ICBF (anexo A14.G36.PP, protección sin bienestarina)</h1>
      <p>Peso neto por porción. La frecuencia aparece solo cuando no es todos los días.</p>${tablaCuadroMinuta()}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  function verMinuta(et) {
    const m = Minuta.de(et);
    const nut = D().nutrientes;
    abrirDialogo(`<h2>Minuta patrón · ${esc(m.grupo_anexo)}</h2>
      <p class="sutil">Anexo ICBF A14.G36.PP, protección sin bienestarina, ${m.tiempos || ""} tiempos. Pesos por porción. La columna «Porción» es la que usa el planificador para calcular los gramos de las recetas.</p>
      <div class="tabla-scroll" style="max-height:60vh"><table class="tabla compacta"><thead><tr><th>Tiempo</th><th>Alimento</th><th>Frecuencia</th><th>P. bruto</th><th>P. neto</th><th>P. servido</th><th>Porción</th></tr></thead><tbody>
      ${m.filas.map((x) => `<tr><td>${esc(x.tiempo)}</td><td>${esc(x.alimento)}</td><td>${esc(x.frecuencia)}</td><td>${esc(x.bruto)}</td><td>${f1(x.neto)}</td><td>${esc(x.servido)}</td><td class="sutil">${esc(Minuta.CLAVES[x.clave] || x.clave)}</td></tr>`).join("")}
      </tbody></table></div>
      ${m.aporte ? `<p><b>Aporte de la minuta patrón:</b> ${nut.map(([k, n]) => `${esc(corto(n))} ${f1(m.aporte[k])}`).join(" · ")}</p>` : ""}
      <div class="acciones"><span class="espacio"></span><button class="primario" data-acc="cerrar">Cerrar</button></div>`);
    cont.onclick = (e) => { if (e.target.closest('[data-acc="cerrar"]')) dlg.close(); };
  }

  const opcionesEtiqueta = (sel, soloLibres = false) => D().recomendaciones
    .filter((r) => !soloLibres || !D().grupos.some((g) => g.etiqueta === r.etiqueta))
    .map((r) => `<option value="${esc(r.etiqueta)}" ${r.etiqueta === sel ? "selected" : ""}>${esc(r.etiqueta)}${r.min.kcal ? ` (${f0(r.min.kcal)} kcal)` : ""}</option>`).join("");

  function editarGrupo(cod) {
    const g = D().grupos.find((x) => x.codigo === cod);
    abrirDialogo(`<h2>Grupo ${esc(cod)}</h2><form id="f-g">
      <label class="campo">Nombre (sale en los formatos) <input name="nombre" value="${esc(g.nombre)}" required maxlength="120"></label>
      <label class="campo">Metas que usa <select name="etiqueta">${opcionesEtiqueta(g.etiqueta)}</select></label>
      <label class="campo">Días del ciclo <input name="dias" type="number" min="1" max="42" value="${g.dias}" required></label>
      <label class="opcion"><input type="checkbox" name="activo" ${g.activo !== false ? "checked" : ""}> Activo</label></form>
      <div class="acciones">${Base.estadoCambio("grupos", cod) === "editado" ? `<button data-acc="publicada">Deshacer mis cambios</button>` : ""}<span class="espacio"></span><button data-acc="cerrar">Cancelar</button><button class="primario" data-acc="guardar">Guardar</button></div>`);
    cont.onclick = async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "cerrar") return dlg.close();
      if (b.dataset.acc === "publicada") { await Base.cambiar("grupos", cod, Base.valorPublicado("grupos", cod)); dlg.close(); return refrescar(); }
      const f = $("#f-g");
      if (!f.reportValidity()) return;
      const fd = new FormData(f);
      const et = fd.get("etiqueta");
      const otro = D().grupos.find((x) => x.etiqueta === et && x.codigo !== cod);
      if (otro) { aviso(`Esas metas ya las usa el grupo ${otro.codigo}.`, true); return; }
      await Base.cambiar("grupos", cod, { ...g, nombre: String(fd.get("nombre")).trim(), etiqueta: et, dias: Math.min(42, Math.max(1, +fd.get("dias"))), activo: !!fd.get("activo") });
      dlg.close(); aviso("Grupo guardado."); await refrescar();
    };
  }

  function nuevoGrupo() {
    const Dd = D();
    if (Dd.grupos.length >= 30) { aviso("La base admite como máximo 30 grupos con gramos propios.", true); return; }
    const libres = Dd.recomendaciones.filter((r) => !Dd.grupos.some((g) => g.etiqueta === r.etiqueta));
    if (!libres.length) { aviso("Todas las metas ya tienen grupo. Cree primero las metas del nuevo grupo.", true); return; }
    abrirDialogo(`<h2>Nuevo grupo con gramos propios</h2><form id="f-ng">
      <label class="campo">Grupo de edad (metas) <select name="etiqueta">${opcionesEtiqueta(libres[0].etiqueta, true)}</select></label>
      <div class="fila-campos"><label class="campo">Código <input name="codigo" required maxlength="18" style="width:12em"></label>
        <label class="campo" style="flex:1">Nombre (sale en los formatos) <input name="nombre" required maxlength="120"></label></div>
      <div class="fila-campos">Gramos iniciales = gramos de <select name="base">${Dd.grupos.map((g) => `<option value="${esc(g.codigo)}">${esc(g.nombre)}</option>`).join("")}</select>
        × <input name="factor" type="number" step="0.01" min="0.1" max="10" style="width:6em" required></div>
      <p class="sutil" id="ng-nota"></p>
      <label class="opcion" id="ng-minuta-op"><input type="checkbox" name="minuta" checked> Calcular los gramos con las porciones de la minuta patrón ICBF (recomendado; el factor no se usa)</label>
      <label class="opcion"><input type="checkbox" name="ciclo" checked> Copiar también el ciclo de referencia del grupo base</label>
      <p class="sutil">Luego puede ajustar los gramos receta por receta en la pestaña Recetas (aparece una columna nueva).</p></form>
      <div class="acciones"><span class="espacio"></span><button data-acc="cerrar">Cancelar</button><button class="primario" data-acc="crear">Crear grupo</button></div>`);
    const f = $("#f-ng");
    const kc = (et) => { const r = Dd.recomendaciones.find((x) => x.etiqueta === et); return r ? r.min.kcal : null; };
    let nomTocado = false;
    function actualizar(cambioEt) {
      const et = f.etiqueta.value;
      if (cambioEt) {
        f.codigo.value = codigoCorto(et, Dd.grupos.map((g) => g.codigo));
        if (!nomTocado) f.nombre.value = et;
        let mejor = Dd.grupos[0], dif = Infinity;
        for (const g of Dd.grupos) { const d = Math.abs((kc(g.etiqueta) || 0) - (kc(et) || 0)); if (d < dif) { dif = d; mejor = g; } }
        f.base.value = mejor.codigo;
      }
      const b = Dd.grupos.find((g) => g.codigo === f.base.value);
      const k1 = kc(et), k0 = kc(b.etiqueta);
      if (cambioEt || f.dataset.auto !== "no") f.factor.value = k1 && k0 ? (Math.round((k1 / k0) * 100) / 100).toFixed(2) : "1.00";
      const hayMinuta = !!Minuta.de(et);
      $("#ng-minuta-op").classList.toggle("oculto", !hayMinuta);
      f.minuta.checked = hayMinuta && f.minuta.checked;
      $("#ng-nota").textContent = k1 && k0 ? `Meta: ${f0(k1)} kcal frente a ${f0(k0)} kcal de ${b.nombre} → factor sugerido ${f2(k1 / k0)}.` : "";
    }
    f.addEventListener("change", (e) => { if (e.target.name === "factor") f.dataset.auto = "no"; if (e.target.name === "nombre") nomTocado = true; actualizar(e.target.name === "etiqueta"); });
    actualizar(true);
    cont.onclick = async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "cerrar") return dlg.close();
      if (!f.reportValidity()) return;
      const cod = f.codigo.value.trim(), base = f.base.value, factor = +f.factor.value;
      if (Dd.grupos.some((g) => g.codigo === cod)) { aviso("Ese código ya existe.", true); return; }
      const bg = Dd.grupos.find((g) => g.codigo === base);
      if (f.minuta.checked && Minuta.de(f.etiqueta.value)) {
        const res = Minuta.crearGrupo(f.etiqueta.value, { codigo: cod, nombre: f.nombre.value.trim(), base, ciclo: f.ciclo.checked });
        await Base.cambiarVarios(res.cambios);
        dlg.close();
        aviso(`Grupo ${cod} creado con la minuta patrón: gramos en ${res.conGramos} recetas.`);
        await refrescar();
        return;
      }
      const cambios = [["grupos", cod, { codigo: cod, nombre: f.nombre.value.trim(), etiqueta: f.etiqueta.value, dias: bg.dias, activo: true }]];
      let n = 0;
      for (const [id, r] of Object.entries(Dd.recetas)) {
        if (!(r.ing || []).some((x) => x.g && x.g[base])) continue;
        const r2 = clonar(r);
        for (const x of r2.ing) if (x.g && x.g[base]) x.g[cod] = Math.round(x.g[base] * factor * 10) / 10;
        cambios.push(["recetas", id, r2]); n++;
      }
      if (f.ciclo.checked && Dd.ciclos[base]) cambios.push(["ciclos", cod, clonar(Dd.ciclos[base])]);
      await Base.cambiarVarios(cambios);
      dlg.close();
      aviso(`Grupo ${cod} creado con gramos en ${n} recetas.`);
      await refrescar();
    };
  }

  async function eliminarGrupo(cod) {
    const Dd = D();
    const planes = await planesQueUsan((p) => p.grupo === cod);
    if (Dd.grupos.length <= 1) { aviso("Debe quedar al menos un grupo con gramos.", true); return; }
    const recs = Object.entries(Dd.recetas).filter(([, r]) => (r.ing || []).some((x) => x.g && x.g[cod]));
    if (!(await confirmar("Eliminar grupo", `<p>¿Eliminar el grupo <b>${esc(cod)}</b>, su ciclo de referencia y sus gramos en ${recs.length} recetas?</p>
      ${planes.length ? `<p class="pill e-warn">${planes.length} plan(es) usan este grupo (${planes.slice(0, 4).map((p) => "«" + esc(p.nombre) + "»").join(", ")}) y dejarán de abrir bien hasta cambiarles el grupo.</p>` : ""}
      <p class="sutil">Se puede deshacer desde Compartir y respaldos → Mis cambios.</p>`, "Eliminar", true))) return;
    const cambios = [["grupos", cod, null], ["ciclos", cod, null]];
    for (const [id, r] of recs) { const r2 = clonar(r); for (const x of r2.ing) if (x.g) delete x.g[cod]; cambios.push(["recetas", id, r2]); }
    await Base.cambiarVarios(cambios);
    aviso(`Grupo ${cod} eliminado.`);
    await refrescar();
  }

  function editarMeta(et) {
    const Dd = D();
    const r = et ? Dd.recomendaciones.find((x) => x.etiqueta === et) : { etiqueta: "", min: {}, rien: {}, ul: {} };
    const ul = new Set(Dd.ul_nut);
    abrirDialogo(`<h2>${et ? esc(et) : "Nuevas metas"} ${et ? insignia("recomendaciones", et) : ""}</h2><form id="f-m">
      <label class="campo">Grupo de edad <input name="etiqueta" value="${esc(r.etiqueta)}" ${et ? "readonly" : "required"} maxlength="150" placeholder="Ej.: 4 a 5 años protección sin bienestarina"></label>
      <table class="tabla compacta"><thead><tr><th>Nutriente</th><th>Meta (minuta patrón)</th><th>RIEN</th><th>Máximo (UL)</th></tr></thead><tbody>
      ${Dd.nutrientes.map(([k, n]) => `<tr><td>${esc(n)}</td><td><input class="num" name="min_${k}" type="text" inputmode="decimal" value="${r.min[k] ?? ""}"></td>
        <td><input class="num" name="rien_${k}" type="text" inputmode="decimal" value="${r.rien[k] ?? ""}"></td>
        <td>${ul.has(k) ? `<input class="num" name="ul_${k}" type="text" inputmode="decimal" value="${r.ul[k] ?? ""}">` : ""}</td></tr>`).join("")}
      </tbody></table></form>
      <div class="acciones">${et && Base.estadoCambio("recomendaciones", et) === "editado" ? `<button data-acc="publicada">Deshacer mis cambios</button>` : ""}<span class="espacio"></span><button data-acc="cerrar">Cancelar</button><button class="primario" data-acc="guardar">Guardar</button></div>`);
    cont.onclick = async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "cerrar") return dlg.close();
      if (b.dataset.acc === "publicada") { await Base.cambiar("recomendaciones", et, Base.valorPublicado("recomendaciones", et)); dlg.close(); return refrescar(); }
      const f = $("#f-m");
      if (!f.reportValidity()) return;
      const fd = new FormData(f);
      const etq = String(fd.get("etiqueta")).trim();
      if (!et && Dd.recomendaciones.some((x) => x.etiqueta === etq)) { aviso("Ya existen metas con ese nombre.", true); return; }
      const nuevo = { etiqueta: etq, min: {}, rien: {}, ul: {} };
      for (const [k] of Dd.nutrientes) { nuevo.min[k] = num(fd.get("min_" + k)); nuevo.rien[k] = num(fd.get("rien_" + k)); }
      for (const k of Dd.ul_nut) nuevo.ul[k] = num(fd.get("ul_" + k));
      if ([...Object.values(nuevo.min), ...Object.values(nuevo.rien), ...Object.values(nuevo.ul)].some((x) => Number.isNaN(x))) { aviso("Hay números inválidos.", true); return; }
      if (!nuevo.min.kcal) { aviso("Indique al menos la meta de calorías.", true); return; }
      await Base.cambiar("recomendaciones", etq, nuevo);
      dlg.close(); aviso("Metas guardadas."); await refrescar();
    };
  }

  async function eliminarMeta(et) {
    const g = D().grupos.find((x) => x.etiqueta === et);
    if (g) { aviso(`No se puede eliminar: el grupo ${g.codigo} usa estas metas.`, true); return; }
    const planes = await planesQueUsan((p) => p.etiqueta === et);
    if (!(await confirmar("Eliminar metas", `<p>¿Eliminar las metas de <b>${esc(et)}</b>?</p>${planes.length ? `<p class="pill e-warn">${planes.length} plan(es) usan este grupo de edad y quedarán sin metas.</p>` : ""}`, "Eliminar", true))) return;
    await Base.cambiar("recomendaciones", et, null);
    await refrescar();
  }

  // ================================================================ COMPARTIR Y RESPALDOS
  function describirCambio(col, k, v) {
    const pub = Base.valorPublicado(col, k);
    const x = v || pub || {};
    if (col === "alimentos") return `Alimento ${k} · ${x.nombre || ""}`;
    if (col === "recetas") return `Receta ${k} · ${x.nombre || ""}`;
    if (col === "grupos") return `Grupo ${k} · ${x.nombre || ""}`;
    if (col === "recomendaciones") return `Metas · ${k}`;
    if (col === "ciclos") return `Ciclo de referencia de ${k}`;
    return k;
  }

  async function pintarCompartir() {
    const el = $("#pan-compartir");
    const pub = Base.publicada;
    const n = Base.numCambios();
    const planes = await DB.planes();
    const papelera = planes.filter((p) => p.eliminado);
    const filas = [];
    for (const col of COLECCIONES) for (const [k, v] of Object.entries(Base.cambios[col])) filas.push({ col, k, v, e: Base.estadoCambio(col, k) });
    const fecha = (s) => new Date(s).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
    el.innerHTML = `
      <section class="tarjeta"><h2>Mis cambios a la base</h2>
        <p>Base publicada: <b>${esc(fecha(pub.version))}</b> <span class="sutil">(${esc(pub.origen || "")})</span>.
          ${n ? `Tiene <b>${n}</b> cambio${n === 1 ? "" : "s"} guardado${n === 1 ? "" : "s"} solo en este navegador.` : "No tiene cambios sin publicar."}</p>
        ${n ? `<details ${n <= 15 ? "open" : ""}><summary>Ver cambios</summary><table class="tabla compacta"><tbody>
          ${filas.map((f) => `<tr><td><span class="insignia i-${f.e}">${f.e}</span></td><td>${esc(describirCambio(f.col, f.k, f.v))}</td><td class="acciones-fila"><button class="mini" data-acc="deshacer" data-col="${f.col}" data-k="${esc(f.k)}">Deshacer</button></td></tr>`).join("")}
        </tbody></table></details>` : ""}
        <div class="fila-campos" style="margin-top:10px">
          <button data-acc="desc-cambios" ${n ? "" : "disabled"}>Descargar mis cambios</button>
          <button data-acc="importar">Importar archivo…</button>
          <button class="peligro" data-acc="descartar-todo" ${n ? "" : "disabled"}>Descartar todos mis cambios</button></div>
        <p class="sutil">«Descargar mis cambios» sirve para pasarle sus ediciones a otra persona del equipo sin publicarlas; ella las carga con «Importar archivo…».</p>
      </section>

      <section class="tarjeta"><h2>Publicar la base para todo el equipo</h2>
        <ol class="pasos">
          <li>Recargue esta página y revise que «Mis cambios» tenga lo que quiere publicar.</li>
          <li><button class="primario" data-acc="desc-base">Descargar base.json</button> <span class="sutil">(base publicada + mis cambios)</span></li>
          <li>Abra <a href="https://github.com/${REPO}/upload/main/docs/data" target="_blank" rel="noopener">github.com/${REPO} → docs/data → Upload files</a>, arrastre el archivo (debe llamarse exactamente <code>base.json</code>; si el navegador lo guardó como «base (1).json», cámbiele el nombre) y pulse <b>Commit changes</b>.</li>
          <li>En 1 o 2 minutos GitHub Pages publica la nueva versión. Cada persona la recibe al recargar la página; los cambios ya incluidos desaparecen solos de «Mis cambios».</li>
        </ol>
        <p class="sutil">Necesita permiso de escritura en el repositorio. Si dos personas publican, la segunda reemplaza a la primera: publique siempre desde una página recién recargada.</p>
      </section>

      <section class="tarjeta"><h2>Planes</h2>
        <p>${planes.length - papelera.length} planes guardados en este navegador.</p>
        <div class="fila-campos"><button data-acc="desc-planes" ${planes.length - papelera.length ? "" : "disabled"}>Descargar todos los planes</button><button data-acc="importar">Importar archivo…</button></div>
        <h3>Papelera (${papelera.length})</h3>
        ${papelera.length ? `<table class="tabla compacta"><tbody>${papelera.map((p) => `<tr><td>${esc(p.nombre)}</td><td class="sutil">eliminado ${esc(fecha(p.eliminado))}</td>
          <td class="acciones-fila"><button class="mini" data-acc="restaurar" data-k="${esc(p.id)}">Restaurar</button><button class="mini peligro" data-acc="borrar" data-k="${esc(p.id)}">Borrar para siempre</button></td></tr>`).join("")}</tbody></table>` : `<p class="sutil">Vacía.</p>`}
      </section>

      <section class="tarjeta"><h2>Respaldo completo</h2>
        <p>Un solo archivo con mis cambios y todos los planes (incluida la papelera). Descárguelo con frecuencia: si se borran los datos del navegador, se pierde lo que no esté publicado o respaldado.</p>
        <div class="fila-campos"><button class="primario" data-acc="desc-respaldo">Descargar respaldo</button><button data-acc="importar">Restaurar desde archivo…</button></div>
      </section>

      <section class="tarjeta"><h2>Excel</h2>
        <p>Descarga toda la base (con mis cambios) en el formato del antiguo maestro Excel, para consultarla o archivarla.</p>
        <div class="fila-campos"><button data-acc="desc-excel">Descargar maestro Excel</button><span id="cp-excel" class="sutil"></span></div>
      </section>`;
    el.onclick = clicCompartir;
  }

  async function clicCompartir(e) {
    const b = e.target.closest("[data-acc]");
    if (!b) return;
    const acc = b.dataset.acc, k = b.dataset.k;
    try {
      if (acc === "deshacer") { await Base.cambiar(b.dataset.col, k, Base.valorPublicado(b.dataset.col, k) ?? null); await refrescar(); }
      else if (acc === "descartar-todo") {
        if (!(await confirmar("Descartar todos mis cambios", `Se borrarán los ${Base.numCambios()} cambios guardados en este navegador y quedará la base publicada. No se puede deshacer (descargue antes sus cambios si los quiere conservar).`, "Descartar todo", true))) return;
        await Base.reemplazarCambios(cambiosVacios()); await refrescar();
      } else if (acc === "desc-cambios") descargarArchivo(JSON.stringify({ tipo: "cambios", base_version: Base.publicada.version, fecha: new Date().toISOString(), cambios: Base.cambios }), `mis-cambios-${fechaArchivo()}.json`);
      else if (acc === "desc-base") {
        const r = await fetch("data/base.json", { cache: "no-cache" });
        if (r.ok) { const v = (await r.json()).version; if (v !== Base.publicada.version) { aviso("Hay una base más reciente publicada. Recargue la página antes de descargar para no borrar los cambios de otra persona.", true); return; } }
        descargarArchivo(JSON.stringify(Base.baseCombinada()), "base.json");
      } else if (acc === "desc-planes") {
        const ps = (await DB.planes()).filter((p) => !p.eliminado);
        descargarArchivo(JSON.stringify({ tipo: "planes", fecha: new Date().toISOString(), planes: ps }, null, 1), `planes-${fechaArchivo()}.json`);
      } else if (acc === "desc-respaldo") {
        descargarArchivo(JSON.stringify({ tipo: "respaldo", fecha: new Date().toISOString(), base_version: Base.publicada.version, cambios: Base.cambios, planes: await DB.planes() }), `respaldo-planificador-${fechaArchivo()}.json`);
      } else if (acc === "importar") await importarArchivo();
      else if (acc === "restaurar") { await Planes.restaurar(k); aviso("Plan restaurado."); pintarCompartir(); }
      else if (acc === "borrar") {
        if (!(await confirmar("Borrar plan para siempre", "El plan se borrará de este navegador y no se podrá recuperar.", "Borrar", true))) return;
        await Planes.borrarDefinitivo(k); pintarCompartir();
      } else if (acc === "desc-excel") {
        const s = $("#cp-excel");
        b.disabled = true;
        Exportador.alProgreso = (t) => { s.innerHTML = `<span class="girando"></span>${esc(t)}`; };
        try { await Exportador.exportarMaestro(); s.textContent = "Descargado."; } catch (er) { s.textContent = er.message; } finally { b.disabled = false; Exportador.alProgreso = null; }
      }
    } catch (er) { aviso(er.message, true); }
  }

  function diferenciasConPublicada(base) {
    const pub = Base.publicada, c = cambiosVacios();
    for (const col of ["alimentos", "recetas", "ciclos"]) {
      const a = base[col] || {}, p = pub[col] || {};
      for (const k of Object.keys(a)) if (!iguales(a[k], p[k])) c[col][k] = a[k];
      for (const k of Object.keys(p)) if (!(k in a)) c[col][k] = null;
    }
    for (const [col, clave] of [["grupos", "codigo"], ["recomendaciones", "etiqueta"]]) {
      const a = base[col] || [], p = pub[col] || [];
      for (const x of a) { const y = p.find((z) => z[clave] === x[clave]); if (!iguales(x, y)) c[col][x[clave]] = x; }
      for (const y of p) if (!a.some((x) => x[clave] === y[clave])) c[col][y[clave]] = null;
    }
    return c;
  }

  async function importarArchivo() {
    const d = await leerArchivoJSON();
    if (!d) return;
    if (d.tipo === "cambios" || d.tipo === "respaldo") {
      const nuevos = d.cambios || {};
      const cuenta = COLECCIONES.reduce((s, c) => s + Object.keys(nuevos[c] || {}).length, 0);
      const np = (d.planes || []).length;
      const reemplazar = d.tipo === "respaldo";
      if (!(await confirmar(reemplazar ? "Restaurar respaldo" : "Importar cambios", `<p>El archivo tiene ${cuenta} cambios a la base${np ? ` y ${np} planes` : ""}.</p>
        <p>${reemplazar ? "Sus cambios actuales se <b>reemplazarán</b> por los del respaldo; los planes del respaldo se agregan o reemplazan a los que tengan el mismo identificador." : "Se agregarán a sus cambios (si hay un cambio al mismo elemento, gana el del archivo)."}</p>
        ${d.base_version && d.base_version !== Base.publicada.version ? `<p class="sutil">El archivo se hizo sobre otra versión de la base publicada (${esc(d.base_version)}).</p>` : ""}`, reemplazar ? "Restaurar" : "Importar"))) return;
      const c = reemplazar ? cambiosVacios() : clonar(Base.cambios);
      for (const col of COLECCIONES) Object.assign(c[col], nuevos[col] || {});
      await Base.reemplazarCambios(c);
      if (reemplazar) for (const p of d.planes || []) await DB.guardarPlan(p);
      aviso("Importado.");
    } else if (d.tipo === "planes" || (d.items && d.num_dias)) {
      const n = await Planes.importar(d.planes || [d]);
      aviso(n ? `${n} plan(es) importados.` : "Esos planes ya estaban.");
    } else if (d.formato && d.alimentos && d.recetas) {
      const c = diferenciasConPublicada(d);
      const cuenta = COLECCIONES.reduce((s, col) => s + Object.keys(c[col]).length, 0);
      if (!(await confirmar("Cargar una base completa", `<p>Es un archivo <code>base.json</code>. Frente a la base publicada tiene <b>${cuenta}</b> diferencias.</p><p>Se cargarán como «Mis cambios» (reemplazando los actuales). Para que el equipo la vea, publíquela en el repositorio.</p>`, "Cargar"))) return;
      await Base.reemplazarCambios(c);
      aviso(`${cuenta} diferencias cargadas como mis cambios.`);
    } else { aviso("No reconozco el archivo: debe ser un plan, planes, cambios, respaldo o base.json del planificador.", true); return; }
    await refrescar();
    if (actual === "planes") mostrarInicio();
  }

  // navegación por pestañas
  $("#pestanas").addEventListener("click", (e) => {
    const a = e.target.closest("[data-pest]");
    if (!a) return;
    e.preventDefault();
    if (a.dataset.pest === "planes") mostrarInicio(); else mostrar(a.dataset.pest);
  });
  window.addEventListener("hashchange", () => {
    const [p, arg] = location.hash.slice(1).split("=");
    if (p === "plan" || !PEST.includes(p || "planes")) return;
    if (!p || p === "planes") { if (actual !== "planes" || S.plan) mostrarInicio(); } else if (p !== actual || arg) mostrar(p, arg && decodeURIComponent(arg));
  });
  window.addEventListener("beforeunload", (e) => { if (Rec.sucio) { e.preventDefault(); e.returnValue = ""; } });

  return { mostrar, refrescar, get actual() { return actual; } };
})();
