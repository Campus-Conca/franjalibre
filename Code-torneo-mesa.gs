/**
 * FRANJA LIBRE 2027-1 · Torneo de mesa: ping pong y futbolito
 * ------------------------------------------------------------
 * Script ligado a su propia hoja de cálculo (no al libro de talleres).
 *
 * CÓMO INSTALARLO
 *  1. Crea una hoja nueva en Drive: «Franja Libre — Torneo de mesa 2027-1».
 *  2. Extensiones › Apps Script. Borra lo que haya y pega este archivo.
 *  3. Ejecuta una vez prepararTorneo() y acepta los permisos.
 *     Crea las pestañas Categorías, Inscripciones y Partidos.
 *  4. Implementar › Nueva implementación › Aplicación web.
 *       Ejecutar como: Yo.   Quién tiene acceso: Cualquier usuario.
 *  5. Copia la URL que termina en /exec y pégala en SCRIPT_URL de torneo.html.
 *
 * CÓMO SE USA
 *  - Pestaña «Categorías»: salones (un campeón por juego) y categorías libres
 *    (administrativos y maestros, equipos sin límite). Se editan ahí mismo.
 *  - Cuando cierren las inscripciones: menú Torneo › Sortear ping pong (o futbolito).
 *    El sorteo arma la llave de eliminación directa en la pestaña «Partidos».
 *  - Después de cada partido, el comité elige al ganador en la columna «Ganador».
 *    La siguiente ronda se llena sola y la página muestra el cuadro al día.
 *  - Para dar de baja una inscripción antes del sorteo, escribe «Baja» en su columna Estado.
 */

const JUEGOS = { 'Ping pong': 1, 'Futbolito': 2 };   // juego → jugadores por equipo
const H_CAT = 'Categorías', H_INS = 'Inscripciones', H_PAR = 'Partidos';
const PASE = '— pase directo —';
const COLS_INS = ['Fecha', 'Juego', 'Categoría', 'Equipo', 'Jugador 1', 'Jugador 2', 'WhatsApp', 'Estado'];
const COLS_PAR = ['Juego', 'Ronda', 'Partido', 'Lado A', 'Lado B', 'Ganador'];
const CATEGORIAS_INICIALES = [
  ['Prepa 2', 'Salón'], ['Prepa 4', 'Salón'], ['Prepa 6', 'Salón'],
  ['PAS 2', 'Salón'], ['PAS 4', 'Salón'], ['PAS 6', 'Salón'], ['PAS 8', 'Salón'],
  ['Agros · grupo 1', 'Salón'], ['Agros · grupo 2', 'Salón'], ['Agros · grupo 3', 'Salón'],
  ['Administrativos', 'Libre'], ['Maestros', 'Libre']
];

/** Crea las pestañas que falten. No borra nada si ya existen. */
function prepararTorneo() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(H_CAT)) {
    const h = ss.insertSheet(H_CAT);
    const filas = [['Categoría', 'Tipo (Salón o Libre)']].concat(CATEGORIAS_INICIALES);
    h.getRange(1, 1, filas.length, 2).setValues(filas);
    h.getRange(1, 1, 1, 2).setFontWeight('bold'); h.setFrozenRows(1); h.setColumnWidth(1, 200);
  }
  [[H_INS, COLS_INS], [H_PAR, COLS_PAR]].forEach(function (x) {
    if (ss.getSheetByName(x[0])) return;
    const h = ss.insertSheet(x[0]);
    h.getRange(1, 1, 1, x[1].length).setValues([x[1]]).setFontWeight('bold');
    h.setFrozenRows(1);
  });
  const sobra = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (sobra && ss.getSheets().length > 1 && sobra.getLastRow() === 0) ss.deleteSheet(sobra);
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Torneo')
    .addItem('Sortear ping pong', 'sortearPingPong')
    .addItem('Sortear futbolito', 'sortearFutbolito')
    .addSeparator()
    .addItem('Recalcular cuadros', 'recalcularTodo')
    .addToUi();
}

function sortearPingPong() { sortear_('Ping pong'); }
function sortearFutbolito() { sortear_('Futbolito'); }
function recalcularTodo() { Object.keys(JUEGOS).forEach(recalcular_); }

/** Al elegir un ganador en «Partidos», avanza la llave. */
function onEdit(e) {
  const h = e.range.getSheet();
  if (h.getName() !== H_PAR || e.range.getRow() < 2) return;
  const juego = String(h.getRange(e.range.getRow(), 1).getValue());
  if (JUEGOS[juego]) recalcular_(juego);
}

// ---------- página ----------

/** La página pide categorías, inscritos y cuadros. Nunca entrega teléfonos. */
function doGet() {
  const cats = leerCategorias_();
  const ins = leerInscripciones_();
  const inscritos = {}, cuadros = {};
  Object.keys(JUEGOS).forEach(function (j) { inscritos[j] = []; cuadros[j] = leerCuadro_(j); });
  ins.forEach(function (r) {
    inscritos[r.juego].push({ equipo: r.equipo, categoria: r.categoria, jugadores: r.jugadores });
    if (cats[r.categoria] && cats[r.categoria].tipo === 'Salón') cats[r.categoria].ocupado[r.juego] = true;
  });
  const lista = Object.keys(cats).map(function (k) { return { nombre: k, tipo: cats[k].tipo, ocupado: cats[k].ocupado }; });
  return salida_({ ok: true, categorias: lista, inscritos: inscritos, cuadros: cuadros });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return salida_({ ok: false, motivo: 'formato' }); }
  d = d || {};
  const juego = String(d.juego || '');
  const categoria = String(d.categoria || '').trim();
  const tel = String(d.telefono || '').replace(/\D/g, '').slice(-10);
  const n = JUEGOS[juego];
  const cats = leerCategorias_();
  if (!n) return salida_({ ok: false, motivo: 'juego' });
  if (!cats[categoria]) return salida_({ ok: false, motivo: 'categoria' });
  const jug = (Array.isArray(d.jugadores) ? d.jugadores : []).slice(0, n).map(function (x) { return limpiar_(x, 60); });
  if (jug.length !== n || jug.some(function (x) { return x.length < 5; }) || tel.length !== 10) return salida_({ ok: false, motivo: 'datos' });
  const libre = cats[categoria].tipo === 'Libre';
  const nombreEquipo = libre ? limpiar_(d.equipo, 40) : '';
  if (libre && nombreEquipo.length < 3) return salida_({ ok: false, motivo: 'datos' });
  const etiqueta = libre ? categoria + ' · ' + nombreEquipo : categoria;

  const candado = LockService.getScriptLock();
  try { candado.waitLock(20000); } catch (err) { return salida_({ ok: false, motivo: 'ocupado' }); }
  try {
    if (leerCuadro_(juego).length) return salida_({ ok: false, motivo: 'cerrado' });
    const previas = leerInscripciones_().filter(function (r) { return r.juego === juego; });
    const clave = normal_(etiqueta);
    if (previas.some(function (r) { return normal_(r.equipo) === clave; })) {
      return salida_({ ok: false, motivo: libre ? 'nombre' : 'salon' });
    }
    hoja_(H_INS).appendRow([new Date(), juego, categoria, etiqueta, jug[0], jug[1] || '', tel, '']);
    return salida_({ ok: true, equipo: etiqueta });
  } finally {
    candado.releaseLock();
  }
}

// ---------- sorteo y llave ----------

function sortear_(juego) {
  const ui = SpreadsheetApp.getUi();
  const equipos = leerInscripciones_().filter(function (r) { return r.juego === juego; }).map(function (r) { return r.equipo; });
  if (equipos.length < 2) { ui.alert('Hacen falta al menos dos inscripciones de ' + juego + ' para sortear.'); return; }
  const h = hoja_(H_PAR);
  const filas = h.getLastRow() > 1 ? h.getRange(2, 1, h.getLastRow() - 1, 6).getValues() : [];
  if (filas.some(function (f) { return f[0] === juego; })) {
    const r = ui.alert('Ya hay un sorteo de ' + juego + '. ¿Borrarlo y sortear de nuevo? Se pierden los resultados capturados.', ui.ButtonSet.YES_NO);
    if (r !== ui.Button.YES) return;
  }
  // Conserva los partidos del otro juego y reescribe los de este.
  const otros = filas.filter(function (f) { return f[0] !== juego; });

  for (let i = equipos.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); const t = equipos[i]; equipos[i] = equipos[k]; equipos[k] = t; }
  let tam = 2; while (tam < equipos.length) tam *= 2;
  const m = tam / 2, pases = tam - equipos.length;
  const conPase = {};
  for (let i = 0; i < pases; i++) conPase[Math.floor(i * m / pases)] = true;   // repartidos en la llave
  const nuevas = []; let e = 0;
  for (let p = 0; p < m; p++) {
    const a = equipos[e++];
    const b = conPase[p] ? PASE : equipos[e++];
    nuevas.push([juego, 1, p + 1, a, b, conPase[p] ? a : '']);
  }
  for (let r = 2, k = m / 2; k >= 1; r++, k /= 2) {
    for (let p = 0; p < k; p++) nuevas.push([juego, r, p + 1, '', '', '']);
  }
  const todas = otros.concat(nuevas);
  if (h.getLastRow() > 1) { h.getRange(2, 1, h.getLastRow() - 1, 6).clearContent().clearDataValidations(); }
  h.getRange(2, 1, todas.length, 6).setValues(todas);
  recalcular_(juego);
  ui.alert('Sorteo de ' + juego + ' listo: ' + equipos.length + ' inscripciones, ' + nuevas.length + ' partidos.');
}

/** Llena cada ronda con los ganadores de la anterior y pone la lista de ganadores posibles. */
function recalcular_(juego) {
  const h = hoja_(H_PAR);
  if (h.getLastRow() < 2) return;
  const datos = h.getRange(2, 1, h.getLastRow() - 1, 6).getValues();
  const idx = {};
  datos.forEach(function (f, i) { if (f[0] === juego) idx[f[1] + '-' + f[2]] = i; });
  let r = 1;
  while (idx[r + '-1'] !== undefined) {
    for (let p = 1; idx[r + '-' + p] !== undefined; p++) {
      const f = datos[idx[r + '-' + p]];
      if (r > 1) {
        f[3] = datos[idx[(r - 1) + '-' + (2 * p - 1)]][5] || '';
        f[4] = datos[idx[(r - 1) + '-' + (2 * p)]][5] || '';
      }
      if (f[4] === PASE) f[5] = f[3];
      else if (f[5] && f[5] !== f[3] && f[5] !== f[4]) f[5] = '';
      if (!f[3] || !f[4]) f[5] = f[4] === PASE ? f[3] : '';
    }
    r++;
  }
  h.getRange(2, 1, datos.length, 6).setValues(datos);
  datos.forEach(function (f, i) {
    if (f[0] !== juego) return;
    const celda = h.getRange(i + 2, 6);
    if (f[3] && f[4] && f[4] !== PASE) {
      celda.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList([f[3], f[4]], true).setAllowInvalid(false).build());
    } else {
      celda.clearDataValidations();
    }
  });
}

// ---------- lectura ----------

function leerCategorias_() {
  const h = hoja_(H_CAT), cats = {};
  if (h.getLastRow() < 2) return cats;
  h.getRange(2, 1, h.getLastRow() - 1, 2).getValues().forEach(function (f) {
    const k = String(f[0]).trim();
    if (!k) return;
    cats[k] = { tipo: /libre/i.test(String(f[1])) ? 'Libre' : 'Salón', ocupado: {} };
  });
  return cats;
}

function leerInscripciones_() {
  const h = hoja_(H_INS);
  if (h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, 8).getValues()
    .filter(function (f) { return JUEGOS[f[1]] && f[3] && !/baja/i.test(String(f[7])); })
    .map(function (f) {
      return { juego: f[1], categoria: String(f[2]), equipo: String(f[3]), jugadores: [f[4], f[5]].filter(String).map(String) };
    });
}

/** Rondas de un juego: [[{a, b, g}, …], …]. Vacío si aún no hay sorteo. */
function leerCuadro_(juego) {
  const h = hoja_(H_PAR);
  if (h.getLastRow() < 2) return [];
  const rondas = [];
  h.getRange(2, 1, h.getLastRow() - 1, 6).getValues().forEach(function (f) {
    if (f[0] !== juego) return;
    const r = Number(f[1]) - 1, p = Number(f[2]) - 1;
    (rondas[r] = rondas[r] || [])[p] = { a: String(f[3]), b: String(f[4]), g: String(f[5]) };
  });
  return rondas;
}

// ---------- utilidades ----------

function hoja_(nombre) {
  const h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nombre);
  if (!h) throw new Error('Falta la pestaña «' + nombre + '». Ejecuta prepararTorneo().');
  return h;
}

function limpiar_(v, max) {
  let s = String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s;   // que un nombre no se convierta en fórmula
  return s;
}

function normal_(t) { return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

function salida_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
