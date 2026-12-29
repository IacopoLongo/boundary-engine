(function (exports) {
  "use strict";

  const ZERO = [0n, 1n];
  const ONE = [1n, 1n];
  const functions = new Set([
    "sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh",
    "exp", "log", "sqrt", "abs",
  ]);
  const coefficientLimit = 10n ** 127n;

  function fraction(numerator, denominator) {
    if (denominator === 0n) throw new RangeError("Division by a constant zero.");
    if (numerator === 0n) return ZERO;
    if (denominator < 0n) return fraction(-numerator, -denominator);
    let factor = numerator < 0n ? -numerator : numerator;
    let remainder = denominator;
    while (remainder !== 0n) [factor, remainder] = [remainder, factor % remainder];
    numerator /= factor;
    denominator /= factor;
    if (numerator >= coefficientLimit || numerator <= -coefficientLimit || denominator >= coefficientLimit) return null;
    return [numerator, denominator];
  }

  function literal(text) {
    const [significand, exponent = "0"] = text.toLowerCase().split("e");
    const [whole, decimals = ""] = significand.split(".");
    const digits = whole + decimals;
    const power = Number(exponent) - decimals.length;
    if (digits.length > 32 || Math.abs(Number(exponent)) > 100) {
      throw new RangeError("Use up to 32 decimal digits and exponents from −100 to 100.");
    }
    const value = BigInt(digits);
    return power >= 0
      ? fraction(value * 10n ** BigInt(power), 1n)
      : fraction(value, 10n ** BigInt(-power));
  }

  function affine(coefficients) {
    return coefficients.every(Boolean) ? coefficients : null;
  }

  function constant(value) {
    return value ? [value, ZERO, ZERO] : null;
  }

  function scalar(value) {
    return value && value[1][0] === 0n && value[2][0] === 0n ? value[0] : null;
  }

  function scale(value, factor) {
    if (!value || !factor) return null;
    const [a, b] = factor;
    return affine(value.map(([n, d]) => fraction(n * a, d * b)));
  }

  function combine(operation, left, right) {
    const r = scalar(right);
    if (operation === "/") {
      if (!r) return null;
      if (r[0] === 0n) throw new RangeError("Division by a constant zero.");
      return scale(left, [r[1], r[0]]);
    }
    if (!left || !right) return null;
    const l = scalar(left);
    if (operation === "*") return l ? scale(right, l) : scale(left, r);
    if (operation === "^") {
      if (!r || r[1] !== 1n) return null;
      if (r[0] === 1n) return left;
      if (!l || r[0] < -32n || r[0] > 32n) return null;
      const [n, d] = r[0] < 0n ? [l[1], l[0]] : l;
      const power = r[0] < 0n ? -r[0] : r[0];
      if (n === 0n && power === 0n) return null;
      return constant(fraction(n ** power, d ** power));
    }
    const sign = operation === "+" ? 1n : -1n;
    return affine(left.map(([n, d], index) => {
      const [a, b] = right[index];
      return fraction(n * b + sign * a * d, d * b);
    }));
  }

  const arithmetic = {
    number: text => constant(literal(text)),
    symbol(word) {
      if (word === "x1") return [ZERO, ONE, ZERO];
      if (word === "x2") return [ZERO, ZERO, ONE];
      if (word === "t" || word === "pi" || word === "e") return null;
      throw new SyntaxError(`Unexpected token "${word}".`);
    },
    call(word) {
      if (!functions.has(word)) throw new SyntaxError(`Unexpected token "${word}".`);
      return null;
    },
    group: value => value,
    unary: (op, value) => op === "-" ? scale(value, [-1n, 1n]) : value,
    binary: combine,
  };

  function parseFormula(source, output = arithmetic) {
    if (typeof source !== "string" || !source.trim() || source.length > 512) {
      throw new RangeError("Enter a formula of 1–512 characters.");
    }
    const pattern = /\s+|(?:\d+\.(?![*/^])\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?|[a-z][a-z0-9]*|\.[*/^]|[+*/^()-]/gy;
    let token;
    function next() {
      while (pattern.lastIndex < source.length) {
        const start = pattern.lastIndex;
        const match = pattern.exec(source);
        if (!match) throw new SyntaxError(`Unexpected character at column ${start + 1}.`);
        if (!/^\s/.test(match[0])) {
          token = match[0].replace(/^\.(?=[*/^])/, "");
          return;
        }
      }
      token = "";
    }

    function accept(expected) {
      if (token !== expected) return false;
      next();
      return true;
    }

    function expect(expected) {
      if (!accept(expected)) throw new SyntaxError(`Expected "${expected}".`);
    }

    function primary() {
      if (accept("(")) {
        const value = expression();
        expect(")");
        return output.group(value);
      }
      const word = token;
      if (!word) throw new SyntaxError("The expression ends early.");
      next();
      if (/^[.\d]/.test(word)) return output.number(word);
      if (/^[a-z]/.test(word) && accept("(")) {
        const argument = expression();
        expect(")");
        return output.call(word, argument);
      }
      return output.symbol(word);
    }

    function unary() {
      if (accept("+")) return output.unary("+", unary());
      if (accept("-")) return output.unary("-", unary());
      const value = primary();
      return accept("^") ? output.binary("^", value, unary()) : value;
    }

    function product() {
      let value = unary();
      while (token === "*" || token === "/") {
        const op = token;
        next();
        value = output.binary(op, value, unary());
      }
      return value;
    }

    function expression() {
      let value = product();
      while (token === "+" || token === "-") {
        const op = token;
        next();
        value = output.binary(op, value, product());
      }
      return value;
    }

    next();
    const value = expression();
    if (token) throw new SyntaxError(`Unexpected token "${token}". Use explicit multiplication.`);
    return value;
  }

  function validateSystem(input) {
    if (!input || typeof input.name !== "string" || !input.name.trim() || input.name.length > 80
        || /[\u0000-\u001f\u007f]/.test(input.name)) {
      throw new RangeError("Enter a system name of 1–80 characters on one line.");
    }
    const formulas = [input.dx1, input.dx2];
    const rows = formulas.map((source, i) => {
      try {
        return parseFormula(source);
      } catch (error) {
        throw new SyntaxError(`x${"₁₂"[i]}′: ${error.message}`);
      }
    });
    const entries = rows.every(row => row && row[0][0] === 0n)
      ? rows.flatMap(row => row.slice(1).map(([n, d]) => `${n}/${d}`))
      : null;
    return { name: input.name.trim(), dx1: input.dx1.trim(), dx2: input.dx2.trim(), entries };
  }

  Object.assign(exports, { parseFormula, validateSystem });
})(typeof module === "object" ? module.exports : (globalThis.SystemFormulas = {}));
