/* Genera los archivos Excel con el mismo código Python del proyecto, ejecutado en el navegador con Pyodide. */
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.27.2/full/";
importScripts(PYODIDE + "pyodide.js");

const MODULOS = ["maestro.py", "migrar_maestro.py", "generar_formatos.py", "exportar_web.py"];
const PLANTILLAS = [
  "Ciclo_de_Menus_9_a_11_meses_ICBF_Armonizado_Final.xlsx",
  "10. Documento formulación de minutas ICBF (2) 9-11 meses.xlsx",
  "_formato_guia_de_preparaciones_v1 6 A 11 MESES.xlsx",
];
let listo = null;

function progreso(id, texto) { postMessage({ id, progreso: texto }); }

async function preparar(id) {
  if (!listo) {
    listo = (async () => {
      progreso(id, "Cargando Python en el navegador (solo la primera vez; puede tardar 20 a 40 s)…");
      const py = await loadPyodide({ indexURL: PYODIDE });
      progreso(id, "Cargando la librería de Excel…");
      try {
        await py.loadPackage(["openpyxl"]);
      } catch (_) {
        await py.loadPackage(["micropip"]);
        await py.runPythonAsync("import micropip\nawait micropip.install('openpyxl==3.1.5')");
      }
      progreso(id, "Cargando las plantillas ICBF…");
      py.FS.mkdirTree("/proyecto/scripts");
      py.FS.mkdirTree("/proyecto/Documentacion inicial");
      for (const f of MODULOS) {
        const r = await fetch("../py/" + f, { cache: "no-cache" });
        if (!r.ok) throw new Error("No se pudo descargar py/" + f);
        py.FS.writeFile("/proyecto/scripts/" + f, await r.text());
      }
      for (const f of PLANTILLAS) {
        const r = await fetch("../plantillas/" + encodeURIComponent(f));
        if (!r.ok) throw new Error("No se pudo descargar la plantilla " + f);
        py.FS.writeFile("/proyecto/Documentacion inicial/" + f, new Uint8Array(await r.arrayBuffer()));
      }
      py.runPython("import sys\nsys.path.insert(0, '/proyecto/scripts')\nimport exportar_web");
      return py;
    })();
    listo.catch(() => { listo = null; });
  }
  return listo;
}

onmessage = async (e) => {
  const { id, tipo } = e.data;
  try {
    const py = await preparar(id);
    py.globals.set("modelo_json", JSON.stringify(e.data.modelo));
    if (tipo === "plan") {
      progreso(id, "Generando Ciclo de menús, Formulación de minutas y Guía de preparaciones…");
      py.globals.set("plan_json", JSON.stringify(e.data.plan));
      const res = JSON.parse(py.runPython("import json, shutil, exportar_web\nshutil.rmtree('/salida', ignore_errors=True)\njson.dumps(exportar_web.exportar_plan(modelo_json, plan_json, '/salida'))"));
      const bytes = py.FS.readFile(res.zip);
      res.nombre = res.zip.split("/").pop();
      postMessage({ id, ok: true, res, bytes }, [bytes.buffer]);
    } else if (tipo === "maestro") {
      progreso(id, "Escribiendo el maestro Excel…");
      const ruta = py.runPython("import shutil, exportar_web\nshutil.rmtree('/maestro', ignore_errors=True)\nexportar_web.exportar_maestro(modelo_json, '/maestro')");
      const bytes = py.FS.readFile(ruta);
      postMessage({ id, ok: true, res: { nombre: "Maestro_Plan_Alimentacion.xlsx" }, bytes }, [bytes.buffer]);
    }
  } catch (err) {
    postMessage({ id, ok: false, error: String(err && err.message ? err.message : err).split("\n").filter(Boolean).slice(-3).join(" ") });
  }
};
