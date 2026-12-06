"use strict";
/* Puente con el worker de Python (exportador-worker.js). */
const Exportador = (() => {
  let worker = null, n = 0;
  const pendientes = {};
  let alProgreso = null;
  function w() {
    if (!worker) {
      worker = new Worker("js/exportador-worker.js");
      worker.onmessage = (e) => {
        const { id, progreso, ok, res, bytes, error } = e.data;
        if (progreso) { if (alProgreso) alProgreso(progreso); return; }
        const p = pendientes[id];
        delete pendientes[id];
        if (!p) return;
        if (ok) p.ok({ ...res, bytes }); else p.mal(new Error(error));
      };
      worker.onerror = (e) => {
        for (const k of Object.keys(pendientes)) { pendientes[k].mal(new Error("Falló el generador: " + (e.message || "error desconocido"))); delete pendientes[k]; }
        worker = null;
      };
    }
    return worker;
  }
  function llamar(datos) {
    return new Promise((ok, mal) => {
      const id = ++n;
      pendientes[id] = { ok, mal };
      w().postMessage({ id, ...datos });
    });
  }
  const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return {
    set alProgreso(f) { alProgreso = f; },
    async exportarPlan(plan) {
      const r = await llamar({ tipo: "plan", modelo: Base.modeloPython(), plan });
      descargarArchivo(new Blob([r.bytes], { type: "application/zip" }), r.nombre);
      return { archivos: r.archivos, avisos: r.avisos, zip: r.nombre, validacion: { hecha: false } };
    },
    async exportarMaestro() {
      const r = await llamar({ tipo: "maestro", modelo: Base.modeloPython() });
      descargarArchivo(new Blob([r.bytes], { type: XLSX }), `Maestro_Plan_Alimentacion_${fechaArchivo()}.xlsx`);
    },
  };
})();
