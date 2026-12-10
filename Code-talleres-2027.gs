/**
 * FRANJA LIBRE 2027-1 · Registro a talleres permanentes
 * ------------------------------------------------------------
 * Proyecto independiente de Apps Script: abre el libro por su ID.
 * Libro: «Franja Libre — Registros 2027-1».
 *
 * Pestaña «Talleres»  → Taller | Cupo | Enlace del grupo de WhatsApp | Inscritos
 * Pestaña «Registros» → Fecha | Taller | Nombre | Rol | Teléfono
 *
 * Los enlaces de WhatsApp y los cupos se editan en la pestaña «Talleres»,
 * sin tocar este código ni volver a implementar.
 * Cupo vacío = sin límite. Cupo 0 = taller cerrado.
 */

const ID_LIBRO = '1LhjsGok4aoAaszvd7L_23UD2-QtMfMXUJbEdCLLxKmQ';
const HOJA_TALLERES = 'Talleres';
const HOJA_REGISTROS = 'Registros';
const CUPO_INICIAL = 20;

// Las claves deben ser idénticas a las del bloque de datos de la página.
const TALLERES_INICIALES = [
  'Volleyball · Martes',
  'Yoga · Martes',
  'Uso de IA · Martes',
  'Balonmano · Martes',
  'Karate · Martes',
  'Basketball · Jueves',
  'Box · Jueves',
  'Teatro · Jueves',
  'Pintura · Jueves'
];

const ROLES = ['Estudiante de bachillerato', 'Estudiante de licenciatura', 'Docente', 'Personal administrativo'];

/** Solo si faltan las pestañas: las crea. No borra nada si ya existen. */
function prepararHoja() {
  const ss = libro_();
  let t = ss.getSheetByName(HOJA_TALLERES);
  if (!t) {
    t = ss.insertSheet(HOJA_TALLERES);
    const filas = [['Taller', 'Cupo', 'Enlace del grupo de WhatsApp', 'Inscritos']]
      .concat(TALLERES_INICIALES.map(function (n) { return [n, CUPO_INICIAL, '', 0]; }));
    t.getRange(1, 1, filas.length, 4).setValues(filas);
    t.getRange(1, 1, 1, 4).setFontWeight('bold');
    t.setFrozenRows(1);
    t.setColumnWidth(1, 200); t.setColumnWidth(3, 380);
  }
  let r = ss.getSheetByName(HOJA_REGISTROS);
  if (!r) {
    r = ss.insertSheet(HOJA_REGISTROS);
    r.getRange(1, 1, 1, 5).setValues([['Fecha', 'Taller', 'Nombre', 'Rol', 'Teléfono']]).setFontWeight('bold');
    r.setFrozenRows(1);
  }
}

/** La página pide los cupos al cargar. No entrega enlaces ni datos de personas. */
function doGet() {
  const cat = leerTalleres_();
  const cuenta = contar_();
  const restantes = {};
  Object.keys(cat).forEach(function (k) {
    if (cat[k].cupo !== null) restantes[k] = Math.max(0, cat[k].cupo - (cuenta[k] || 0));
  });
  return salida_({ ok: true, restantes: restantes });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return salida_({ ok: false, motivo: 'formato' }); }
  if (d && d.accion === 'enlaces') return salida_(enlacesDe_(d.telefono));
  return salida_(registrar_(d || {}));
}

function registrar_(d) {
  const taller = String(d.taller || '').trim();
  const nombre = limpiar_(d.nombre, 80);
  const rol = String(d.rol || '');
  const tel = telefono_(d.telefono);
  const cat = leerTalleres_();

  if (!cat[taller]) return { ok: false, motivo: 'taller' };
  if (nombre.length < 5 || ROLES.indexOf(rol) === -1 || tel.length !== 10) return { ok: false, motivo: 'datos' };

  const candado = LockService.getScriptLock();
  try { candado.waitLock(20000); } catch (err) { return { ok: false, motivo: 'ocupado' }; }
  try {
    const hoja = libro_().getSheetByName(HOJA_REGISTROS);
    const filas = hoja.getLastRow() > 1 ? hoja.getRange(2, 2, hoja.getLastRow() - 1, 4).getValues() : [];
    let inscritos = 0, repetido = false;
    filas.forEach(function (f) {
      if (String(f[0]).trim() !== taller) return;
      inscritos++;
      if (telefono_(f[3]) === tel) repetido = true;
    });
    const info = cat[taller];
    const resta = function (n) { return info.cupo === null ? null : Math.max(0, info.cupo - n); };

    // Mismo teléfono en el mismo taller: no se duplica, solo se devuelve el enlace.
    if (repetido) return { ok: true, repetido: true, enlace: info.enlace, restantes: resta(inscritos) };
    if (info.cupo !== null && inscritos >= info.cupo) return { ok: false, motivo: 'lleno', restantes: 0 };

    hoja.appendRow([new Date(), taller, nombre, rol, tel]);
    libro_().getSheetByName(HOJA_TALLERES).getRange(info.fila, 4).setValue(inscritos + 1);
    return { ok: true, enlace: info.enlace, restantes: resta(inscritos + 1) };
  } finally {
    candado.releaseLock();
  }
}

/** Enlaces de los talleres en los que ese teléfono ya está inscrito (para grupos que se abrieron después). */
function enlacesDe_(telefono) {
  const tel = telefono_(telefono);
  if (tel.length !== 10) return { ok: false, motivo: 'datos' };
  const cat = leerTalleres_();
  const hoja = libro_().getSheetByName(HOJA_REGISTROS);
  const filas = hoja.getLastRow() > 1 ? hoja.getRange(2, 2, hoja.getLastRow() - 1, 4).getValues() : [];
  const enlaces = {};
  filas.forEach(function (f) {
    const k = String(f[0]).trim();
    if (telefono_(f[3]) === tel && cat[k] && cat[k].enlace) enlaces[k] = cat[k].enlace;
  });
  return { ok: true, enlaces: enlaces };
}

// ---------- utilidades ----------

function libro_() { return SpreadsheetApp.openById(ID_LIBRO); }

function leerTalleres_() {
  const hoja = libro_().getSheetByName(HOJA_TALLERES);
  const cat = {};
  if (!hoja || hoja.getLastRow() < 2) return cat;
  hoja.getRange(2, 1, hoja.getLastRow() - 1, 3).getValues().forEach(function (f, i) {
    const clave = String(f[0]).trim();
    if (!clave) return;
    const cupo = (f[1] === '' || f[1] === null || isNaN(Number(f[1]))) ? null : Number(f[1]);
    const enlace = String(f[2] || '').trim();
    cat[clave] = { fila: i + 2, cupo: cupo, enlace: /^https:\/\/(chat\.whatsapp\.com|wa\.me)\//.test(enlace) ? enlace : '' };
  });
  return cat;
}

function contar_() {
  const hoja = libro_().getSheetByName(HOJA_REGISTROS);
  const cuenta = {};
  if (!hoja || hoja.getLastRow() < 2) return cuenta;
  hoja.getRange(2, 2, hoja.getLastRow() - 1, 1).getValues().forEach(function (f) {
    const k = String(f[0]).trim();
    if (k) cuenta[k] = (cuenta[k] || 0) + 1;
  });
  return cuenta;
}

function telefono_(v) { return String(v === null || v === undefined ? '' : v).replace(/\D/g, '').slice(-10); }

function limpiar_(v, max) {
  let s = String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s;   // que un nombre no se convierta en fórmula
  return s;
}

function salida_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
