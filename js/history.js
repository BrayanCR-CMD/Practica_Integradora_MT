/* =========================================================================
 * history.js
 * Historial de máquinas validadas almacenado en localStorage.
 * Expone window.TMHistory. Funciona en hosting estático (100% en el cliente).
 * ========================================================================= */
(function (global) {
  "use strict";

  var KEY = "tm_history_v1";
  var MAX = 40;

  function read() {
    try {
      var raw = global.localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function write(list) {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(list));
    } catch (e) { /* almacenamiento no disponible */ }
  }

  function list() { return read(); }

  function add(record) {
    var arr = read();
    // Evita duplicados de la misma formalización (se actualiza el registro).
    arr = arr.filter(function (r) { return r.formalization !== record.formalization; });
    record.id = record.id || (Date.now() + "-" + Math.random().toString(36).slice(2, 8));
    record.createdAt = Date.now();
    arr.unshift(record);
    if (arr.length > MAX) arr = arr.slice(0, MAX);
    write(arr);
    return record;
  }

  function remove(id) {
    write(read().filter(function (r) { return r.id !== id; }));
  }

  function clear() { write([]); }

  function get(id) {
    var arr = read();
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }

  global.TMHistory = {
    list: list,
    add: add,
    remove: remove,
    clear: clear,
    get: get
  };
})(window);
