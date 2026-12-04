/* =========================================================================
 * turing.js
 * Motor de ejecución de una Máquina de Turing determinista de una cinta.
 * Expone window.TuringMachine.
 * ========================================================================= */
(function (global) {
  "use strict";

  /* ---- cinta ----------------------------------------------------------- */
  function Tape(blank) {
    this.blank = blank;
    this.cells = [];   // símbolos almacenados
    this.offset = 0;   // cells[0] corresponde al índice absoluto "offset"
  }

  Tape.prototype.get = function (i) {
    var j = i - this.offset;
    if (j < 0 || j >= this.cells.length) return this.blank;
    return this.cells[j];
  };

  Tape.prototype.set = function (i, sym) {
    var j = i - this.offset;
    if (j < 0) {
      var pad = [];
      for (var k = 0; k < -j; k++) pad.push(this.blank);
      this.cells = pad.concat(this.cells);
      this.offset = i;
      j = 0;
    } else if (j >= this.cells.length) {
      while (this.cells.length < j) this.cells.push(this.blank);
      this.cells.push(sym);
      j = this.cells.length - 1;
    }
    this.cells[j] = sym;
  };

  Tape.prototype.snapshot = function () {
    return { cells: this.cells.slice(), offset: this.offset };
  };

  /* ---- máquina --------------------------------------------------------- */
  function Machine(machine) {
    this.m = machine;
    this.blank = machine.blank;
    this.finals = machine.finals;
    this.map = Object.create(null);
    for (var i = 0; i < machine.transitions.length; i++) {
      var t = machine.transitions[i];
      this.map[t.from + "\u0000" + t.read] = t;
    }
  }

  Machine.prototype.transition = function (state, sym) {
    return this.map[state + "\u0000" + sym] || null;
  };

  /**
   * Ejecuta la máquina sobre una palabra de entrada.
   * Devuelve { input, invalidSymbols, status, steps, blank }.
   *   status: "accepted" | "halted" | "timeout" | "running"
   */
  Machine.prototype.run = function (word, opts) {
    opts = opts || {};
    var maxSteps = opts.maxSteps || 2000;
    var m = this.m;
    var blank = m.blank;
    var input = String(word == null ? "" : word);

    // Validación de la palabra contra Σ
    var bad = [];
    for (var i = 0; i < input.length; i++) {
      if (m.sigma.indexOf(input[i]) === -1 && bad.indexOf(input[i]) === -1) {
        bad.push(input[i]);
      }
    }

    // Inicializa la cinta con la palabra de entrada (cabezal en la 1ª casilla)
    var tape = new Tape(blank);
    if (input.length === 0) {
      tape.set(0, blank);
    } else {
      for (var p = 0; p < input.length; p++) tape.set(p, input[p]);
    }

    var state = m.q0;
    var head = 0;
    var steps = [];
    steps.push({ index: 0, state: state, head: head, tape: tape.snapshot(), applied: null });

    var status = "running";
    if (this.finals.indexOf(state) !== -1) status = "accepted";

    while (status === "running") {
      if (steps.length > maxSteps) { status = "timeout"; break; }

      var sym = tape.get(head);
      var t = this.transition(state, sym);
      if (!t) { status = "halted"; break; }

      tape.set(head, t.write);
      state = t.to;
      if (t.dir === "R") head += 1;
      else if (t.dir === "L") head -= 1;
      // "S": el cabezal permanece en la misma casilla

      steps.push({
        index: steps.length,
        state: state,
        head: head,
        tape: tape.snapshot(),
        applied: { read: sym, write: t.write, dir: t.dir, from: t.from, to: t.to }
      });

      if (this.finals.indexOf(state) !== -1) status = "accepted";
    }

    return {
      input: input,
      invalidSymbols: bad,
      status: status,
      steps: steps,
      blank: blank
    };
  };

  /* ---- utilidades de visualización ------------------------------------- */

  // Rango de índices a mostrar para un snapshot (márgenes alrededor del contenido).
  function tapeRange(snapshot, head) {
    var min = snapshot.offset;
    var max = snapshot.offset + snapshot.cells.length - 1;
    min = Math.min(min, head - 3);
    max = Math.max(max, head + 3);
    if (min > 0) min = 0;
    return { min: min, max: max };
  }

  function tapeSymbolAt(snapshot, i) {
    var j = i - snapshot.offset;
    if (j < 0 || j >= snapshot.cells.length) return null;
    return snapshot.cells[j];
  }

  // Cadena "visible" de la cinta (recortando blancos extremos).
  function tapeToString(snapshot, blank) {
    var first = -1, last = -1;
    for (var i = 0; i < snapshot.cells.length; i++) {
      if (snapshot.cells[i] !== blank && String(snapshot.cells[i]).trim() !== "") {
        if (first === -1) first = i;
        last = i;
      }
    }
    if (first === -1) return "";
    return snapshot.cells.slice(first, last + 1).join("");
  }

  global.TuringMachine = Machine;
  global.TMTapeUtil = {
    range: tapeRange,
    symbolAt: tapeSymbolAt,
    toString: tapeToString
  };
})(window);
