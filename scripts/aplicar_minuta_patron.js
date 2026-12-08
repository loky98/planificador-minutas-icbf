/*
 * Crea en docs/data/base.json los grupos de la minuta patrón ICBF (anexo A14.G36.PP) con gramos propios,
 * usando la MISMA lógica de la página (docs/js/almacen.js → Minuta). Antes hay que cargar el anexo con
 * scripts/minuta_patron.py --escribir.
 *
 *   node scripts/aplicar_minuta_patron.js            # muestra lo que haría y el cubrimiento de cada ciclo
 *   node scripts/aplicar_minuta_patron.js --escribir # además guarda docs/data/base.json
 *
 * 1) Agrega (si no existen) recetas base de lácteos y desayuno para mayores de 1 año, marcadas con su porción.
 * 2) Para cada grupo del anexo que no esté en la base: crea el grupo, calcula gramos en todas las recetas
 *    y su ciclo de referencia (copia de 9-11 meses con leche, yogur, kumis y queso según el anexo).
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const RUTA_BASE = path.join(ROOT, "docs", "data", "base.json");
const escribir = process.argv.includes("--escribir");

const ctx = vm.createContext({ console, structuredClone, Intl, Math, JSON, Date });
vm.runInContext(fs.readFileSync(path.join(ROOT, "docs", "js", "almacen.js"), "utf8"), ctx, { filename: "almacen.js" });
const base = JSON.parse(fs.readFileSync(RUTA_BASE, "utf8"));
if (!base.minuta_patron) { console.error("base.json no tiene minuta_patron: ejecute antes scripts/minuta_patron.py --escribir"); process.exit(1); }
ctx.__base = base;

const salida = vm.runInContext(`(async () => {
  DB.set = async () => {}; DB.get = async () => null;
  Base.publicada = __base; Base.cambios = cambiosVacios(); Base.construir();
  const D = () => Base.D;
  const log = [];

  // 1) recetas base
  const NUEVAS = [
    ["leche_desayuno", "Leche entera (desayuno)", "LÁCTEO", "", "G012", "Servir la leche entera pasteurizada tibia o fría."],
    ["leche_refrigerio", "Leche entera (refrigerio)", "LÁCTEO", "", "G012", "Servir la leche entera pasteurizada tibia o fría."],
    ["leche_cena", "Leche entera (cena)", "LÁCTEO", "", "G012", "Servir la leche entera pasteurizada tibia o fría."],
    ["leche_nocturno", "Leche entera (refrigerio nocturno)", "LÁCTEO", "", "G012", "Servir la leche entera pasteurizada tibia o fría."],
    ["yogur_kumis", "Yogur entero", "LÁCTEO", "", "G028", "Servir frío."],
    ["yogur_kumis", "Kumis entero", "LÁCTEO", "", "G002", "Servir frío."],
    ["queso_refrigerio", "Queso campesino (refrigerio)", "LÁCTEO", "", "G017", "Servir en trozos o tajado."],
    ["queso_desayuno", "Queso campesino (desayuno)", "PROTEINA", "PROTEÍNA DESAYUNO", "G017", "Servir en trozos o tajado."],
    ["carnes_magras", "Carne de res desmechada (desayuno)", "PROTEINA", "PROTEÍNA DESAYUNO", "F099", "Cocinar la carne en agua con sal hasta ablandar, desmechar y servir caliente."],
    ["ponque", "Ponqué sin cubierta", "CEREAL O DERIVADO", "CEREAL O DERIVADO DESAYUNO", "A077", "Servir en porción individual."],
  ];
  let n = 0;
  for (const id of Object.keys(D().recetas)) { const m = /^R(\\d+)$/.exec(id); if (m) n = Math.max(n, +m[1]); }
  const nuevas = [];
  for (const [clave, nombre, comp, tipo, cod, proc] of NUEVAS) {
    if (Object.values(D().recetas).some((r) => r.nombre === nombre)) continue;
    if (!D().alimentos[cod]) { log.push("Falta el alimento " + cod + " para " + nombre); continue; }
    const id = "R" + String(++n).padStart(3, "0");
    nuevas.push(["recetas", id, { nombre, componente: comp, tipo, proc, porcion: clave, ing: [{ codigo: cod, orden: 1, g: {} }] }]);
    log.push("Receta nueva " + id + " · " + nombre);
  }
  await Base.cambiarVarios(nuevas);

  // 2) grupos
  const resumen = [];
  for (const [et, mp] of Object.entries(D().minuta_patron)) {
    if (D().grupos.some((g) => g.etiqueta === et)) continue;
    const res = Minuta.crearGrupo(et);
    await Base.cambiarVarios(res.cambios);
    // cubrimiento del ciclo de referencia: promedio diario frente al aporte de la minuta patrón
    const c = D().ciclos[res.codigo];
    const tot = {};
    for (const it of c.items) {
      const r = it.receta && D().recetas[it.receta];
      const a = r && Base.aporteReceta(r, res.codigo);
      if (!a) continue;
      (tot[it.dia] ||= [0, 0, 0, 0]).forEach((_, i) => (tot[it.dia][i] += a[i]));
    }
    const dias = Object.values(tot), k = ["kcal", "prot", "grasa", "cho"];
    const prom = k.map((_, i) => dias.reduce((s, d) => s + d[i], 0) / dias.length);
    const sinG = [...new Set(c.items.filter((it) => it.receta && !Base.aporteReceta(D().recetas[it.receta], res.codigo)).map((it) => it.receta))];
    resumen.push({ codigo: res.codigo, grupo: mp.grupo_anexo, recetas: res.conGramos, pct: k.map((x, i) => Math.round(prom[i] / mp.aporte[x] * 100)), kcal: Math.round(prom[0]), meta: mp.aporte.kcal, sinGramosEnCiclo: sinG });
  }
  return { log, resumen, base: Base.baseCombinada(), cambios: Base.numCambios() };
})()`, ctx);

salida.then((s) => {
  s.log.forEach((l) => console.log(l));
  console.log("\ngrupo            recetas  kcal/meta      %kcal %prot %grasa %cho  sin gramos en el ciclo");
  for (const r of s.resumen) console.log(`${r.codigo.padEnd(16)} ${String(r.recetas).padStart(6)}  ${String(r.kcal).padStart(5)}/${String(r.meta).padEnd(7)}  ${r.pct.map((p) => String(p).padStart(5)).join(" ")}  ${r.sinGramosEnCiclo.join(", ")}`);
  if (escribir) {
    s.base.origen = "Maestro + minuta patrón ICBF A14.G36.PP";
    fs.writeFileSync(RUTA_BASE, JSON.stringify(s.base));
    console.log("\nGuardado", RUTA_BASE, s.base.grupos.length, "grupos,", Object.keys(s.base.recetas).length, "recetas");
  }
}).catch((e) => { console.error(e); process.exit(1); });
