"use strict";

const BoundaryEquations = (() => {
  const namespace = "http://www.w3.org/1998/Math/MathML";

  function math(tag, ...children) {
    const node = document.createElementNS(namespace, tag);
    node.append(...children);
    return node;
  }

  const row = (...nodes) => math("mrow", ...nodes);
  const op = text => math("mo", text);
  const num = text => math("mn", text);
  const identifier = name => math("mi", name);
  const parens = (expr, left = "(", right = ")") => row(op(left), expr, op(right));
  const prime = variable => math("msup", variable, op("′"));

  function symbol(name) {
    const subscripted = /^([xzc])([12])(prime)?$/.exec(name);
    if (subscripted) {
      const term = math("msub", identifier(subscripted[1]), num(subscripted[2]));
      return subscripted[3] ? prime(term) : term;
    }
    const names = { mu: "μ", omega: "ω", pi: "π", j: "J" };
    return identifier(Object.hasOwn(names, name) ? names[name] : name);
  }

  const notation = {
    number: num,
    symbol,
    group: parens,
    call(name, argument) {
      if (name === "sqrt") return math("msqrt", argument);
      if (name === "norm") return parens(argument, "‖", "‖");
      if (name === "abs") return parens(argument, "|", "|");
      const displayName = ["atan", "acos", "asin"].includes(name) ? "arc" + name.slice(1) : name;
      return row(symbol(displayName), op("\u2061"), parens(argument));
    },
    unary: (operator, term) => row(op(operator === "-" ? "−" : operator), term),
    binary(operator, left, right) {
      if (operator === "/") return math("mfrac", left, right);
      if (operator === "^") return math("msup", left, right);
      const sign = operator === "*"
        ? (right.localName === "mn" ? "·" : "\u2062")
        : (operator === "-" ? "−" : operator);
      return row(left, op(sign), right);
    },
  };

  function expression(source) {
    const normalized = source.replace(/[₁₂²−]/g, c => ({ "₁": "1", "₂": "2", "²": "^2", "−": "-" })[c])
      .replace(/′/g, "prime");
    try {
      return SystemFormulas.parseFormula(normalized, notation);
    } catch {
      return math("mtext", source || "?");
    }
  }

  function scalarDrift(formula, i) {
    return math("math", prime(symbol("x" + i)), op("="), expression(formula));
  }

  function definition(name, formula) {
    return math("math", expression(name), op("="), expression(formula));
  }

  function matrixEntries(entries, varying) {
    return entries.map((formula, i) => {
      const sortedIndex = `${Math.floor(i / 2) + 1}${i % 2 + 1}`;
      const entry = math("msub", identifier("L"), num(sortedIndex));
      const lhs = varying ? row(entry, parens(identifier("t"))) : entry;
      return math("math", lhs, op("="), expression(formula));
    });
  }

  function linear(entries, varying) {
    const x = () => identifier("𝐱");
    const matrixName = () => varying ? row(identifier("L"), parens(identifier("t"))) : identifier("L");
    const matrix = math("mtable", ...[entries.slice(0, 2), entries.slice(2)].map(values =>
      math("mtr", ...values.map(value => math("mtd", expression(value))))));
    return [
      math("math", prime(x()), op("="), matrixName(), x()),
      math("math", matrixName(), op("="), parens(matrix)),
    ];
  }

  function radial() {
    return math("math", prime(identifier("𝐱")), op("="),
      expression("(mu-(norm(x)^2-1)^2)*x+omega*j*x"));
  }

  return { scalarDrift, definition, linear, matrixEntries, radial };
})();
