(function (exports) {
  "use strict";

  const STATUS = Object.freeze({
    certified: "Certified",
    excluded: "No compact invariance",
    unsupported: "Unsupported input",
    uncertain: "Insufficient evidence",
    failed: "Numerical failure",
    invalid: "Invalid input",
  });

  function decimal(value) {
    const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(value).trim());
    if (!match) throw new RangeError("Enter finite decimal numbers.");
    const [, sign, whole, fraction = "", exponent = "0"] = match;
    const digits = whole + fraction;
    if (!digits || digits.length > 32 || Math.abs(Number(exponent)) > 100) {
      throw new RangeError("Use up to 32 decimal digits and exponents from −100 to 100.");
    }
    const integer = BigInt((sign === "-" ? "-" : "") + digits);
    return { integer, power: Number(exponent) - fraction.length };
  }

  function addDecimal(a, b, sign = 1n) {
    const power = Math.min(a.power, b.power);
    return {
      integer: a.integer * 10n ** BigInt(a.power - power)
        + sign * b.integer * 10n ** BigInt(b.power - power),
      power,
    };
  }

  function multiplyDecimal(a, b) {
    return { integer: a.integer * b.integer, power: a.power + b.power };
  }

  function decimalNumber(value) {
    return Number(value.integer + "e" + value.power);
  }

  function compareDecimals(a, b) {
    const difference = addDecimal(decimal(a), decimal(b), -1n).integer;
    return Number(difference > 0n) - Number(difference < 0n);
  }

  function linearEntries(entries) {
    const terms = entries.map(entry => {
      const ratio = /^(-?\d{1,127})\/([1-9]\d{0,126})$/.exec(String(entry));
      if (!ratio) return { numerator: decimal(entry), denominator: 1n };
      return { numerator: { integer: BigInt(ratio[1]), power: 0 }, denominator: BigInt(ratio[2]) };
    });
    const divisor = terms.reduce((product, term) => product * term.denominator, 1n);
    const scaled = terms.map(({ numerator, denominator }) => ({
      integer: numerator.integer * (divisor / denominator), power: numerator.power,
    }));
    return { scaled, divisor };
  }

  function scaledNumber(value, divisor) {
    if (divisor === 1n || value.integer === 0n) return decimalNumber(value);
    const negative = value.integer < 0n;
    const numerator = String(negative ? -value.integer : value.integer);
    const denominator = String(divisor);
    const mantissa = digits => Number(digits[0] + "." + digits.slice(1, 17));
    const sign = negative ? -1 : 1;
    const exponent = value.power + numerator.length - denominator.length;
    return Number(sign * mantissa(numerator) / mantissa(denominator) + "e" + exponent);
  }

  function exampleMatrix(t) {
    return [
      -20 + 10 * Math.atan(0.1 * t),
      (1 + Math.atan(t)) * Math.cos(0.1 * t),
      (1 - Math.atan(t)) * Math.sin(t),
      -15 + 5 * Math.cos(0.5 * t),
    ];
  }

  function linearCertificate(model, entries) {
    if (model === "example") {
      // Both rows are bounded above by -gamma in the infinity logarithmic norm.
      return {
        status: "certified",
        gamma: 19 - 11 * Math.PI / 2,
        gain: Math.SQRT2,
        transient: 0,
        explanation: "Uniform row dominance on all real times gives μ∞(L(t)) ≤ −(19 − 11π/2). The bound also holds for every time translate.",
      };
    }
    if (model !== "constant") {
      return { status: "unsupported", explanation: "Choose a constant matrix or the published time-dependent coefficient." };
    }
    if (!Array.isArray(entries) || entries.length !== 4) {
      return { status: "invalid", explanation: "Enter four matrix entries." };
    }
    const { scaled: [a, b, c, d], divisor } = linearEntries(entries);
    const trace = addDecimal(a, d);
    const det = addDecimal(multiplyDecimal(a, d), multiplyDecimal(b, c), -1n);
    if (trace.integer >= 0n || det.integer <= 0n) {
      return {
        status: "excluded",
        explanation: "The exact trace and determinant give an eigenvalue with nonnegative real part. With ρ > 0, the full control ball makes reachable widths unbounded in a left-eigendirection as the elapsed time grows. This excludes both a nonempty compact forward-invariant set and a nonempty compact invariant family.",
      };
    }
    const matrix = [a, b, c, d].map(value => scaledNumber(value, divisor));
    const halfTrace = scaledNumber(trace, divisor) / 2;
    const discriminant = addDecimal(multiplyDecimal(trace, trace), { integer: 4n * det.integer, power: det.power }, -1n);
    const split = Math.sqrt(Math.max(0, scaledNumber(discriminant, divisor ** 2n))) / 2;
    const determinant = scaledNumber(det, divisor ** 2n);
    const gamma = split > 0 ? determinant / (split - halfTrace) : -halfTrace;
    const diagonalOffset = scaledNumber(addDecimal(a, d, -1n), divisor) / 2;
    const transient = Math.hypot(diagonalOffset, matrix[1], matrix[2], diagonalOffset);
    const normBound = Math.max(Math.abs(matrix[0]) + Math.abs(matrix[1]), Math.abs(matrix[2]) + Math.abs(matrix[3]));
    if (!(gamma > 0 && Number.isFinite(gamma) && Number.isFinite(transient))) {
      return { status: "uncertain", explanation: "The exact trace and determinant prove stability. The decay rate lies outside the range of this numerical implementation." };
    }
    return {
      status: "certified", gamma, transient, gain: 1, normBound, matrix,
      explanation: "The exact trace is negative and determinant positive, so the matrix is Hurwitz. The real parts of its eigenvalues give the decay rate. The tail bound allows for transient growth.",
    };
  }

  function rightProduct([a, b, c, d], [e, f, g, h]) {
    return [a * e + b * g, a * f + b * h, c * e + d * g, c * f + d * h];
  }

  function transitionStep(state, left, middle, right, step) {
    const offset = (slope, factor) => state.map((v, i) => v + factor * slope[i]);
    const k1 = rightProduct(state, left);
    const k2 = rightProduct(offset(k1, step / 2), middle);
    const k3 = rightProduct(offset(k2, step / 2), middle);
    const k4 = rightProduct(offset(k3, step), right);
    return state.map((v, i) => v + step / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  }

  function sampleSupportPoints(coefficient, time, history, steps, directions) {
    if (!Number.isInteger(steps) || steps < 2 || steps % 2 !== 0) {
      throw new RangeError("Simpson quadrature requires an even step count.");
    }
    const step = history / steps;
    let transition = [1, 0, 0, 1];
    let left = coefficient(time);
    // The control ball and its linear images are centrally symmetric.
    const paired = directions % 2 === 0;
    const count = paired ? directions / 2 : directions;
    const normals = Array.from({ length: count }, (_, i) => {
      const angle = 2 * Math.PI * i / directions;
      return [Math.cos(angle), Math.sin(angle)];
    });
    const points = normals.map(() => [0, 0]);
    for (let j = 0; j <= steps; j++) {
      const [a, b, c, d] = transition;
      const weight = j === 0 || j === steps ? 1 : j % 2 === 0 ? 2 : 4;
      for (let i = 0; i < count; i++) {
        const [nx, ny] = normals[i];
        const px = a * nx + c * ny;
        const py = b * nx + d * ny;
        const length = Math.hypot(px, py);
        if (length === 0) continue;
        points[i][0] += weight * (a * (px / length) + b * (py / length));
        points[i][1] += weight * (c * (px / length) + d * (py / length));
      }
      if (j === steps) break;
      const middle = coefficient(time - (j + 0.5) * step);
      const right = coefficient(time - (j + 1) * step);
      transition = transitionStep(transition, left, middle, right, step);
      left = right;
    }
    const scaled = points.map(([x, y]) => [x * step / 3, y * step / 3]);
    return paired ? scaled.concat(scaled.map(([x, y]) => [-x, -y])) : scaled;
  }

  function maxDifference(a, b) {
    return Math.max(...a.map(([x, y], i) => Math.hypot(x - b[i][0], y - b[i][1])));
  }

  function tailBound(certificate, rho, history) {
    const { gamma, gain, transient } = certificate;
    const factor = 1 + transient * (history + 1 / gamma);
    return Math.exp(Math.log(rho) + Math.log(gain) + Math.log(factor) - Math.log(gamma) - gamma * history);
  }

  function solveLinear(options) {
    const { model, entries, rho, time, history } = options;
    if (!Number.isFinite(rho) || rho <= 0) {
      return { status: "invalid", explanation: "Enter a finite, positive noise radius." };
    }
    let certificate;
    try {
      certificate = linearCertificate(model, entries);
    } catch (error) {
      return { status: "invalid", explanation: error.message };
    }
    if (certificate.status !== "certified") return certificate;
    if (!Number.isFinite(history) || history <= 0 || history > 1000
        || (model === "example" && (!Number.isFinite(time) || Math.abs(time) > 1e6))) {
      return { status: "invalid", explanation: "Use a history in (0, 1000] and an observation time within ±1,000,000." };
    }
    const coefficient = model === "example" ? exampleMatrix : () => certificate.matrix;
    const stepLimit = model === "example" ? 0.0025 : 0.06 / certificate.normBound;
    const start = model === "example" ? time : 0;
    const directions = 150;
    const budget = 32768;
    let steps = 2 * Math.max(4, Math.ceil(history / (2 * stepLimit)));
    const failure = (reason) => ({
      status: "failed",
      explanation: certificate.explanation + " " + reason,
    });
    if (steps * 2 > budget) {
      return failure("The requested history and coefficient scale exceed the integration budget. Try a shorter history.");
    }
    let coarse = sampleSupportPoints(coefficient, start, history, steps, directions);
    while (steps * 2 <= budget) {
      steps *= 2;
      const fine = sampleSupportPoints(coefficient, start, history, steps, directions);
      const delta = maxDifference(fine, coarse);
      const size = Math.max(...fine.map(([x, y]) => Math.hypot(x, y)));
      if (!(Number.isFinite(delta) && Number.isFinite(size) && size > 0)) {
        return failure("The support-point integration produced a nonfinite or degenerate result.");
      }
      if (delta <= 2e-6 * size) {
        const points = fine.map(([x, y]) => [rho * x, rho * y]);
        const radius = rho * size;
        if (!(radius >= 1e-120 && radius <= 1e120)) {
          return failure("The computed spatial scale lies outside the plotting range.");
        }
        return {
          status: "certified", explanation: certificate.explanation, certificate,
          points, history, steps, directions, step: history / steps, delta: rho * delta,
          relativeDelta: delta / size, tail: tailBound(certificate, rho, history), radius,
        };
      }
      coarse = fine;
    }
    return failure("The step-halving comparison did not converge within the integration budget. Try a shorter history.");
  }

  function scaleDecimal(value, factor) {
    return { integer: factor * value.integer, power: value.power };
  }

  function extremumMagnitudeComparison(discriminant, rho, branch = 1n) {
    // At an extremum z = r² = (3 ± √D)/5 and g(r) = 4r³(z − 1).
    // 3125(g² − ρ²) = A ± B√D, with the following exact decimal A and B.
    const square = multiplyDecimal(discriminant, discriminant);
    const a = addDecimal(
      scaleDecimal(addDecimal(decimal(108), addDecimal(scaleDecimal(discriminant, -45n), scaleDecimal(square, 5n))), 16n),
      scaleDecimal(multiplyDecimal(rho, rho), 3125n),
      -1n,
    );
    const b = scaleDecimal(addDecimal(square, scaleDecimal(discriminant, 5n), -1n), branch * 16n);
    const sign = ({ integer }) => Number(integer > 0n) - Number(integer < 0n);
    if (b.integer === 0n || discriminant.integer === 0n) return sign(a);
    if (a.integer === 0n || sign(a) === sign(b)) return sign(b);
    const difference = addDecimal(multiplyDecimal(a, a), multiplyDecimal(multiplyDecimal(b, b), discriminant), -1n);
    return sign(a) * sign(difference);
  }

  function radialDrift(r, mu) {
    const offset = (r - 1) * (r + 1);
    return r * (mu - offset * offset);
  }

  function radialRoot(lo, hi, mu, level, direction = -1n) {
    function compare(radius) {
      const r = decimal(radius);
      const offset = addDecimal(multiplyDecimal(r, r), decimal(1), -1n);
      const g = multiplyDecimal(r, addDecimal(mu, multiplyDecimal(offset, offset), -1n));
      return direction * addDecimal(g, level, -1n).integer;
    }

    const left = compare(lo);
    const right = compare(hi);
    if (left > 0n || right < 0n) return null;
    if (left === 0n) return lo;
    if (right === 0n) return hi;
    for (let i = 0; i < 120; i++) {
      const mid = lo + (hi - lo) / 2;
      if (mid === lo || mid === hi) break;
      const sign = compare(mid);
      if (sign === 0n) return mid;
      if (sign < 0n) lo = mid;
      else hi = mid;
      if (hi - lo <= 5e-14 * Math.max(Math.abs(hi), Math.abs(lo))) break;
    }
    return lo + (hi - lo) / 2;
  }

  function reversedAnnulus(mu, rho, omega, discriminant, split, peak, peakComparison) {
    const gap = addDecimal(decimal(1), mu, -1n);
    if (mu.integer <= 0n || gap.integer <= 0n) return { repeller: null, reverse: { status: "unavailable" } };
    const sqrtMu = Math.sqrt(decimalNumber(mu));
    const radiusSquared = decimalNumber(gap) / (1 + sqrtMu);
    const repeller = {
      radius: Math.sqrt(radiusSquared), exponent: 4 * radiusSquared * sqrtMu,
      kind: omega.integer === 0n ? "equilibria" : "cycle",
    };
    const trough = Math.sqrt(decimalNumber(gap) / (3 + split));
    const troughComparison = extremumMagnitudeComparison(discriminant, rho, -1n);
    const weakest = Math.min(troughComparison, peakComparison);
    if (weakest <= 0) {
      const status = weakest < 0 ? "noise" : "degenerate";
      const barrier = troughComparison === peakComparison ? "both" : troughComparison === weakest ? "inner" : "outer";
      return { repeller, reverse: { status, barrier } };
    }

    const inner = radialRoot(trough, peak, mu, scaleDecimal(rho, -1n), 1n);
    const outer = radialRoot(trough, peak, mu, rho, 1n);
    if (inner === null || outer === null || inner >= outer) return { repeller, reverse: { status: "uncertain" } };
    return { repeller, reverse: { status: "certified", inner, outer, angularVelocity: -decimalNumber(omega) } };
  }

  function reversedBoundaryOrbit(annulus, boundary, time, initialAngle = 0) {
    const angle = initialAngle + annulus.angularVelocity * time;
    const orientation = boundary === "inner" ? -1 : 1;
    const radial = [Math.cos(angle), Math.sin(angle)];
    return {
      point: radial.map(component => annulus[boundary] * component),
      normal: radial.map(component => orientation * component),
    };
  }

  function solveRadial(options) {
    let mu, rho, omega;
    try {
      mu = decimal(options.mu);
      rho = decimal(options.rho);
      omega = decimal(options.omega);
    } catch (error) {
      return { status: "invalid", explanation: error.message };
    }
    if (rho.integer <= 0n) {
      return { status: "invalid", explanation: "Enter a positive noise radius." };
    }
    const muValue = decimalNumber(mu);
    const rhoValue = decimalNumber(rho);
    const omegaValue = decimalNumber(omega);
    if (Math.abs(muValue) > 1e6 || rhoValue < 1e-10 || rhoValue > 1e6 || Math.abs(omegaValue) > 1e6) {
      return { status: "unsupported", explanation: "Use |μ| and |ω| ≤ 1,000,000 and a noise radius from 10⁻¹⁰ to 1,000,000." };
    }
    const discriminant = addDecimal(decimal(4), scaleDecimal(mu, 5n));
    const split = Math.sqrt(Math.max(0, decimalNumber(discriminant)));
    const peak = discriminant.integer > 0n ? Math.sqrt((3 + split) / 5) : null;
    const high = 2 + Math.sqrt(1 + Math.sqrt(Math.max(0, muValue) + rhoValue + 1));
    const comparison = peak === null ? null : extremumMagnitudeComparison(discriminant, rho);
    const annular = mu.integer > 0n && comparison >= 0;
    const tangent = annular && comparison === 0;
    const negativeLevel = scaleDecimal(rho, -1n);
    let inner = null;
    if (annular) inner = tangent ? peak : radialRoot(peak, high, mu, rho);

    let outer;
    if (peak === null) {
      outer = radialRoot(0, high, mu, negativeLevel);
    } else if (mu.integer < 0n && comparison > 0) {
      const trough = Math.sqrt((3 - split) / 5);
      outer = radialRoot(0, trough, mu, negativeLevel);
    } else if (mu.integer < 0n && comparison === 0) {
      outer = peak;
    } else {
      outer = radialRoot(peak, high, mu, negativeLevel);
    }
    if (outer === null || (annular && inner === null)) {
      return {
        status: "uncertain",
        explanation: "The barrier test succeeded, but a root near a radial extremum could not be bracketed at plotting precision.",
      };
    }
    const positivePeak = peak !== null && mu.integer > 0n
      ? 4 * peak ** 3 * muValue / (split + 2)
      : 0;
    return {
      status: "certified", mu: muValue, rho: rhoValue, omega: omegaValue,
      deterministicOuter: mu.integer >= 0n ? Math.sqrt(1 + Math.sqrt(muValue)) : null,
      inner, outer, radius: outer, tangent, positivePeak,
      ...reversedAnnulus(mu, rho, omega, discriminant, split, peak, comparison),
    };
  }

  Object.assign(exports, {
    STATUS, compareDecimals, exampleMatrix, linearCertificate, sampleSupportPoints, maxDifference, solveLinear,
    radialDrift, solveRadial, reversedBoundaryOrbit,
  });
})(typeof module === "object" ? module.exports : (globalThis.BoundaryEngine = {}));
