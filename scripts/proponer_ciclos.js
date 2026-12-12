/*
 * Propone los ciclos de referencia (28 días) de los grupos de la minuta patrón ICBF desde 1 año, con las recetas
 * que tienen gramos para cada grupo. La estructura de cada día sale de la minuta patrón del grupo
 * (base.minuta_patron[etiqueta].filas: tiempo, porción y frecuencia) y los aportes se calculan con la misma
 * lógica de la página (docs/js/almacen.js).
 *
 *   node scripts/proponer_ciclos.js             # muestra el cubrimiento de cada ciclo propuesto
 *   node scripts/proponer_ciclos.js --escribir  # además guarda los ciclos en docs/data/base.json
 *   node scripts/proponer_ciclos.js --grupo 1-3a-sb --detalle   # un grupo, con el menú día por día
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const RUTA_BASE = path.join(ROOT, "docs", "data", "base.json");
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const escribir = process.argv.includes("--escribir");
const detalle = process.argv.includes("--detalle");
const soloGrupo = arg("--grupo");

const ctx = vm.createContext({ console, structuredClone, Intl, Math, JSON, Date });
vm.runInContext(fs.readFileSync(path.join(ROOT, "docs", "js", "almacen.js"), "utf8"), ctx, { filename: "almacen.js" });
vm.runInContext(`var norm = (s) => String(s || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase();`, ctx);
const base = JSON.parse(fs.readFileSync(RUTA_BASE, "utf8"));
ctx.__base = base;
vm.runInContext(`DB.set = async () => {}; DB.get = async () => null; Base.publicada = __base; Base.cambios = cambiosVacios(); Base.construir();`, ctx);
const Base = vm.runInContext("Base", ctx);
const Minuta = vm.runInContext("Minuta", ctx);
const D = Base.D;

const BEBES = new Set(["6-8", "9-11"]);
const txt = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const gramosPara = (r, g) => (r.ing || []).some((x) => x.g && x.g[g]);
const DIAS = 28;

// ---------------------------------------------------------------- porción de cada receta
function claveDe(id, r) {
  const n = txt(r.nombre + " " + (r.variacion || ""));
  if (/cacao/.test(n)) return /nocturno/.test(n) ? "leche_nocturno" : /desayuno/.test(n) ? "leche_desayuno" : "leche_refrigerio";
  if (txt(r.componente).startsWith("lacteo") && /avena|sorbete|colada/.test(n)) return /desayuno/.test(n) ? "leche_desayuno" : "leche_refrigerio";
  return Minuta.clave(r);
}
const SLOT = {
  leche_desayuno: "LÁCTEO", leche_refrigerio: "LÁCTEO", leche_cena: "LÁCTEO", leche_nocturno: "LÁCTEO", yogur_kumis: "LÁCTEO", queso_refrigerio: "LÁCTEO",
  huevo: "PROTEINA", queso_desayuno: "PROTEINA", carnes_magras: "PROTEINA",
  cereal_desayuno: "CEREAL O DERIVADO", galletas: "CEREAL O DERIVADO", pan: "CEREAL O DERIVADO", ponque: "CEREAL O DERIVADO",
  fruta: "FRUTA", verduras: "VERDURAS", cereal: "CEREAL O DERIVADO", tuberculos: "TÚBERCULOS O RAÍCES O PLÁTANOS",
  carne_roja: "CARNES", pollo_pescado: "CARNES", leguminosa: "LEGUMINOSAS",
};
const ORDEN_SLOT = ["LÁCTEO", "PROTEINA", "VERDURAS", "CEREAL O DERIVADO", "TÚBERCULOS O RAÍCES O PLÁTANOS", "CARNES", "LEGUMINOSAS", "FRUTA"];

// textura de bebé y preferencia por las variaciones para mayores
// muy de bebé (puré, macerado…) y picado o en trocitos (aceptable en niños pequeños, no en adolescentes y adultos)
const MUY_BEBE = /pur[eé]|macerad|machacad|finamente|compota|papilla/;
const PICADO = /picad|trocit|cubitos|desmenuz/;
const textura = (r) => {
  if (/desde 1 ano|filete|trozos/.test(txt(r.variacion || ""))) return 0;
  const n = txt(r.nombre + " " + (r.variacion || ""));
  return MUY_BEBE.test(n) ? 2 : PICADO.test(n) ? 1 : 0;
};
const azar = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 9973; return h / 9973; };
const esMayor = (id, r) => /desde 1 ano|filete|trozos|merienda|desayuno|refrigerio|cena|nocturno/.test(txt(r.variacion || "")) || +id.slice(1) >= 210;
const VISCERA = /higado|corazon|rinon|pajarilla|bofe/;
const PESCADO = /tilapia|pescado|mojarra|atun|trucha|bagre|sardina|merluza|salmon/;

// ---------------------------------------------------------------- frecuencias del anexo
function diasSemana(frec) {
  const f = txt(frec);
  if (!f || /todos los dias/.test(f)) return { total: 7 };
  const num = (re) => { const m = f.match(re); return m ? parseFloat(m[1].replace(",", ".")) : 0; };
  const visceras = num(/visceras rojas\s*([\d.,]+)/);
  const pollo = num(/([\d.,]+)\s*dias?\s*\/\s*semana\s*pollo/);
  const pescado = num(/([\d.,]+)\s*dias?\s*\/\s*semana\s*pescado/);
  const total = num(/^([\d.,]+)/);
  return { total, visceras, pollo, pescado };
}

/** Patrón de 28 días para un slot: qué porción va cada día. */
function patronSlot(tiempo, slot, filas, semilla) {
  const dias = new Array(DIAS).fill(null);
  const por = Object.fromEntries(filas.map((f) => [f.clave, diasSemana(f.frecuencia)]));
  const claves = filas.map((f) => f.clave);
  const pesos = []; // [clave, días por semana]
  if (slot === "LÁCTEO") {
    const leche = claves.find((c) => c.startsWith("leche_"));
    const fijos = claves.filter((c) => c === "queso_refrigerio").map((c) => [c, por[c].total]);
    const resto = 7 - fijos.reduce((s, [, n]) => s + n, 0);
    if (leche && claves.includes("yogur_kumis")) pesos.push([leche, Math.ceil(resto * 4 / 7)], ["yogur_kumis", resto - Math.ceil(resto * 4 / 7)]);
    else if (leche) pesos.push([leche, resto]);
    else if (claves.includes("yogur_kumis")) pesos.push(["yogur_kumis", resto]);
    pesos.push(...fijos);
  } else if (slot === "PROTEINA") {
    const w = { huevo: 4, queso_desayuno: 2, carnes_magras: 1 };
    const c = claves.filter((k) => w[k]);
    const tot = c.reduce((s, k) => s + w[k], 0);
    let asign = 0;
    c.forEach((k, i) => { const n = i === c.length - 1 ? 7 - asign : Math.round(w[k] * 7 / tot); pesos.push([k, n]); asign += n; });
  } else if (slot === "CEREAL O DERIVADO" && tiempo !== "ALMUERZO" && tiempo !== "CENA") {
    const orden = ["pan", "galletas", "cereal_desayuno", "ponque"].filter((k) => claves.includes(k));
    const base = Math.floor(7 / orden.length);
    orden.forEach((k, i) => pesos.push([k, base + (i < 7 - base * orden.length ? 1 : 0)]));
  } else if (slot === "CARNES") {
    // carne roja (con vísceras) y pollo o pescado: los días del anexo, completando 7
    const roja = por.carne_roja || { total: 0 }, pp = por.pollo_pescado || { total: 0 };
    let nRoja = Math.round((roja.total || 0) + (roja.visceras || 0));
    let nPP = Math.round((pp.pollo || 0) + (pp.pescado || 0)) || Math.round(pp.total || 0);
    while (nRoja + nPP > 7) nRoja > nPP ? nRoja-- : nPP--;
    while (nRoja + nPP < 7) nRoja <= nPP ? nRoja++ : nPP++;
    pesos.push(["carne_roja", nRoja], ["pollo_pescado", nPP]);
  } else if (slot === "LEGUMINOSAS") {
    pesos.push(["leguminosa", Math.round(por.leguminosa.total) || 1]);
  } else {
    const c = claves.find((k) => SLOT[k] === slot);
    pesos.push([c, Math.min(7, Math.round(por[c].total))]);
  }
  // reparto en la semana, desfasado por semana y por grupo
  for (let s = 0; s < 4; s++) {
    const semana = [];
    for (const [k, n] of pesos) for (let i = 0; i < n; i++) semana.push(k);
    while (semana.length < 7) semana.push(null);
    // intercalar para no amontonar la misma porción
    const inter = [];
    const grupos = pesos.map(([k]) => semana.filter((x) => x === k)).concat([semana.filter((x) => x === null)]);
    while (inter.length < 7) for (const g of grupos) if (g.length) inter.push(g.shift());
    const despl = (s * 3 + semilla) % 7;
    for (let d = 0; d < 7; d++) dias[s * 7 + d] = inter[(d + despl) % 7];
  }
  return dias;
}

// ---------------------------------------------------------------- recetas candidatas
function candidatas(g) {
  const out = {};
  for (const [id, r] of Object.entries(D.recetas)) {
    if (!gramosPara(r, g)) continue;
    const c = claveDe(id, r);
    if (!c || !SLOT[c]) continue;
    (out[c] ||= []).push(id);
  }
  return out;
}

function proponer(grupo, semilla) {
  const g = grupo.codigo;
  const mp = Minuta.de(grupo.etiqueta);
  const adulto = !/^(1-3|4-5|6-8)a/.test(g);
  const pool = candidatas(g);
  // máximos tolerables (UL): se lleva la cuenta de cada día para no pasarse (vitamina A, zinc, sodio…)
  const ulG = Base.metas(grupo.etiqueta).ul || {};
  const iUL = D.nutrientes.map((n, i) => [i, ulG[n[0]]]).filter(([, v]) => v);
  const apCache = {};
  const aporte = (id) => apCache[id] || (apCache[id] = Base.aporteReceta(D.recetas[id], g) || []);
  const totDia = Array.from({ length: DIAS }, () => new Array(D.nutrientes.length).fill(0));
  const usoTotal = {};
  const usoSemanaTodo = {}; // por semana, en cualquier tiempo
  const items = [];
  const avisos = [];
  const tiempos = D.tiempos.filter((t) => mp.filas.some((f) => f.tiempo === t));
  for (const t of tiempos) {
    const filas = mp.filas.filter((f) => f.tiempo === t && SLOT[f.clave]);
    const slots = ORDEN_SLOT.filter((s) => filas.some((f) => SLOT[f.clave] === s));
    slots.forEach((slot, si) => {
      const fs_ = filas.filter((f) => SLOT[f.clave] === slot);
      const patron = patronSlot(t, slot, fs_, semilla + si);
      const usoSemana = {};
      for (let d = 0; d < DIAS; d++) {
        let clave = patron[d];
        if (!clave) continue;
        if (d % 7 === 0) for (const k of Object.keys(usoSemana)) delete usoSemana[k];
        let lista = pool[clave] || [];
        let visceraObligada = false;
        if (slot === "CEREAL O DERIVADO" && t !== "ALMUERZO" && t !== "CENA") {
          // pan, galletas, ponqué y cereal del desayuno rotan juntos (cada receta ya tiene los gramos de su porción)
          lista = [...new Set(fs_.flatMap((f) => pool[f.clave] || []))];
        }
        if (clave === "carne_roja" || clave === "pollo_pescado") {
          const fr = diasSemana((fs_.find((f) => f.clave === clave) || {}).frecuencia);
          const semana = Math.floor(d / 7), enSemana = patron.slice(semana * 7, d).filter((x) => x === clave).length;
          const nom = (id) => txt(D.recetas[id].nombre + " " + D.recetas[id].ing.map((x) => (D.alimentos[x.codigo] || {}).nombre).join(" "));
          if (clave === "carne_roja") {
            const nVis = fr.visceras >= 1 ? Math.round(fr.visceras) : fr.visceras > 0 && semana === (semilla % 4) ? 1 : 0;
            const quiereVis = enSemana < nVis;
            const l2 = lista.filter((id) => VISCERA.test(nom(id)) === quiereVis);
            if (l2.length) lista = l2;
            visceraObligada = quiereVis && l2.length > 0;
          } else {
            const nPes = Math.round(fr.pescado || 1);
            const quierePes = enSemana < nPes;
            const l2 = lista.filter((id) => PESCADO.test(nom(id)) === quierePes);
            if (l2.length) lista = l2;
          }
        }
        // una variación marcada para un tiempo de comida (Desayuno, Merienda…) solo va en ese tiempo
        const paraTiempo = (id) => {
          const v = txt(D.recetas[id].variacion || "");
          if (/desayuno/.test(v)) return t === "DESAYUNO";
          if (/merienda|refrigerio(?! nocturno)/.test(v)) return t.startsWith("REFRIGERIO") && t !== "REFRIGERIO NOCTURNO";
          if (/nocturno/.test(v)) return t === "REFRIGERIO NOCTURNO";
          if (/cena/.test(v)) return t === "CENA";
          return true;
        };
        if (lista.some(paraTiempo)) lista = lista.filter(paraTiempo);
        if (!lista.length) { avisos.push(`${t}: no hay recetas de «${Minuta.CLAVES[clave] || clave}» con gramos`); continue; }
        // el mismo día, almuerzo y cena no repiten receta
        const delDia = new Set(items.filter((it) => it.dia === d + 1).map((it) => it.receta));
        const sem = Math.floor(d / 7);
        const puntaje = (id) => {
          const r = D.recetas[id];
          let p = azar(id + g) * 2;
          if (esMayor(id, r)) p += 6;
          const tx = textura(r);
          if (tx === 2) p -= adulto ? 12 : 6;
          if (tx === 1) p -= adulto ? 5 : 0.5;
          if (/variante \d/.test(txt(r.nombre))) p -= 1;
          if (/menores de 1|\d\s*meses/.test(txt(r.variacion || ""))) p -= 8; // variación de bebé: mejor su hermana para mayores
          p -= (usoSemana[id] || 0) * 20;
          p -= (usoSemanaTodo[sem + "|" + id] || 0) * 7;
          p -= (usoTotal[t + "|" + id] || 0) * 2.5;
          if (delDia.has(id)) p -= 30;
          // el día de vísceras lo pide el anexo: ahí no se castiga la vitamina A del hígado
          if (!visceraObligada) for (const [i, lim] of iUL) p -= Math.max(0, (totDia[d][i] + (aporte(id)[i] || 0)) / lim - 0.9) * 120;
          return p;
        };
        const id = [...lista].sort((a, b) => puntaje(b) - puntaje(a) || a.localeCompare(b))[0];
        usoSemana[id] = (usoSemana[id] || 0) + 1;
        usoTotal[t + "|" + id] = (usoTotal[t + "|" + id] || 0) + 1;
        usoSemanaTodo[sem + "|" + id] = (usoSemanaTodo[sem + "|" + id] || 0) + 1;
        aporte(id).forEach((v, i) => { if (i < D.nutrientes.length) totDia[d][i] += v || 0; });
        const tx = textura(D.recetas[id]);
        items.push({ dia: d + 1, tiempo: t, orden: si + 1, componente: slot, receta: id, libre: "", nota: tx === 2 || (adulto && tx === 1) ? "Revisar textura para la edad" : "" });
      }
    });
    if (t === "ALMUERZO" || t === "CENA") {
      for (let d = 1; d <= DIAS; d++) items.push({ dia: d, tiempo: t, orden: slots.length + 1, componente: "AGUA", receta: "", libre: "Agua, agua aromática, agua con limón, agua con infusión de frutas", nota: "" });
    }
  }
  return { items, avisos: [...new Set(avisos)] };
}

// ---------------------------------------------------------------- cubrimiento
function cubrimiento(grupo, items) {
  const metas = Base.metas(grupo.etiqueta).min;
  const nut = D.nutrientes.map((n) => n[0]);
  const dias = Array.from({ length: DIAS }, () => new Array(nut.length).fill(0));
  for (const it of items) {
    if (!it.receta) continue;
    const a = Base.aporteReceta(D.recetas[it.receta], grupo.codigo);
    if (a) a.slice(0, nut.length).forEach((v, i) => (dias[it.dia - 1][i] += v));
  }
  const prom = nut.map((_, i) => dias.reduce((s, d) => s + d[i], 0) / DIAS);
  const pct = (i) => (metas[nut[i]] ? prom[i] / metas[nut[i]] : null);
  const kc = dias.map((d) => d[0] / metas.kcal);
  const ul = Base.metas(grupo.etiqueta).ul || {};
  const sobreUL = dias.filter((d) => nut.some((k, i) => ul[k] && d[i] > ul[k])).length;
  if (process.env.UL_DET) console.log(grupo.codigo, nut.filter((k) => ul[k]).map((k) => k + ":" + dias.filter((d) => d[nut.indexOf(k)] > ul[k]).length).join(" "));
  return { prom, pct: nut.map((_, i) => pct(i)), kcMin: Math.min(...kc), kcMax: Math.max(...kc), nut, sobreUL };
}

// ---------------------------------------------------------------- principal
const grupos = D.grupos.filter((g) => !BEBES.has(g.codigo) && Minuta.de(g.etiqueta) && (!soloGrupo || g.codigo === soloGrupo));
const p = (v) => (v == null ? "  —" : String(Math.round(v * 100)).padStart(3) + "%");
console.log("Grupo".padEnd(16), "kcal  prot  grasa cho   vitA  Ca    Fe    Zn  | kcal día min-max | platos");
grupos.forEach((grupo, i) => {
  const { items, avisos } = proponer(grupo, i);
  const c = cubrimiento(grupo, items);
  console.log(grupo.codigo.padEnd(16), c.pct.slice(0, 8).map(p).join("  "), " |", p(c.kcMin), "-", p(c.kcMax), "      |", items.filter((x) => x.receta).length, "| días sobre UL:", c.sobreUL);
  for (const a of avisos) console.log("   ⚠", a);
  if (detalle) {
    for (let d = 1; d <= 7; d++) {
      console.log(`  Día ${d}`);
      for (const it of items.filter((x) => x.dia === d && x.receta)) console.log(`    ${it.tiempo.padEnd(20)} ${it.componente.padEnd(18)} ${it.receta} ${D.recetas[it.receta].nombre}${it.nota ? "  [" + it.nota + "]" : ""}`);
    }
  }
  base.ciclos[grupo.codigo] = { ...(base.ciclos[grupo.codigo] || {}), num_dias: DIAS, items };
});

if (escribir) {
  // ninguna referencia rota ni plato sin gramos
  const malos = [];
  for (const [g, c] of Object.entries(base.ciclos)) for (const it of c.items) {
    if (!it.receta) continue;
    const r = base.recetas[it.receta];
    if (!r) malos.push(`${g}: ${it.receta} no existe`);
    else if (!gramosPara(r, g)) malos.push(`${g}: ${it.receta} sin gramos`);
  }
  if (malos.length) { console.error("No se guardó:", [...new Set(malos)].slice(0, 20)); process.exit(1); }
  base.version = new Date().toISOString().slice(0, 19);
  fs.writeFileSync(RUTA_BASE, JSON.stringify(base));
  console.log("Guardado docs/data/base.json");
}
