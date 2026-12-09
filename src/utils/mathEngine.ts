/**
 * Pure, injection-safe recursive-descent mathematical expression evaluator
 * and equation solver. Never uses eval() or new Function().
 */

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
};

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  sqrt: (x) => {
    if (x < 0) throw new Error('Square root of negative number');
    return Math.sqrt(x);
  },
  abs: (x) => Math.abs(x),
  ln: (x) => Math.log(x),
  log: (x, base) => (base !== undefined ? Math.log(x) / Math.log(base) : Math.log10(x)),
  log2: (x) => Math.log2(x),
  exp: (x) => Math.exp(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x),
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
  pow: (a, b) => Math.pow(a, b),
  mean: (...xs) => xs.reduce((a, b) => a + b, 0) / xs.length,
  sum: (...xs) => xs.reduce((a, b) => a + b, 0),
};

function tokenizeMath(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = input.replace(/\*\*/g, '^').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < s.length && /[0-9.eE]/.test(s[i])) {
        if ((s[i] === 'e' || s[i] === 'E') && (s[i + 1] === '+' || s[i + 1] === '-')) {
          numStr += s[i] + s[i + 1];
          i += 2;
          continue;
        }
        numStr += s[i++];
      }
      const value = Number(numStr);
      if (Number.isNaN(value)) throw new Error(`Invalid number: ${numStr}`);
      tokens.push({ type: 'number', value });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        ident += s[i++];
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }
    if ('+-*/%^!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression`);
  }

  return tokens;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) {
    throw new Error('Factorial requires an integer between 0 and 170');
  }
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export function evaluateMathExpression(expression: string): number {
  const tokens = tokenizeMath(expression);
  if (tokens.length === 0) throw new Error('Empty mathematical expression');
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && ((peek() as { value: string }).value === '+' || (peek() as { value: string }).value === '-')) {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && ['*', '/', '%'].includes((peek() as { value: string }).value)) {
      const op = (consume() as { value: string }).value;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        left %= right;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && ((peek() as { value: string }).value === '+' || (peek() as { value: string }).value === '-')) {
      const op = (consume() as { value: string }).value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePostfix();
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === 'op' && (peek() as { value: string }).value === '!') {
      consume();
      val = factorial(val);
    }
    return val;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'ident') {
      consume();
      if (peek()?.type === 'lparen') {
        const fn = FUNCTIONS[tok.value];
        if (!fn) throw new Error(`Unknown math function: ${tok.value}`);
        consume(); // '('
        const args: number[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek()?.type !== 'rparen') throw new Error(`Missing closing parenthesis for ${tok.value}()`);
        consume(); // ')'
        return fn(...args);
      }
      if (tok.value in CONSTANTS) {
        return CONSTANTS[tok.value];
      }
      throw new Error(`Unknown symbol: ${tok.value}`);
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseExpression();
      if (peek()?.type !== 'rparen') throw new Error('Mismatched parentheses');
      consume();
      return val;
    }

    throw new Error('Invalid mathematical syntax');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing tokens in expression');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Result is not a finite number');
  }
  return Number(result.toPrecision(12));
}

export interface QuadraticSolution {
  discriminant: number;
  roots: string[];
  vertex: { x: number; y: number };
}

export function solveQuadratic(a: number, b: number, c: number): QuadraticSolution {
  if (a === 0) throw new Error('Coefficient a cannot be 0 for a quadratic equation');
  const d = b * b - 4 * a * c;
  const vx = Number((-b / (2 * a)).toFixed(6));
  const vy = Number((a * vx * vx + b * vx + c).toFixed(6));

  if (d > 0) {
    const r1 = Number(((-b + Math.sqrt(d)) / (2 * a)).toFixed(6));
    const r2 = Number(((-b - Math.sqrt(d)) / (2 * a)).toFixed(6));
    return { discriminant: d, roots: [`x₁ = ${r1}`, `x₂ = ${r2}`], vertex: { x: vx, y: vy } };
  }
  if (d === 0) {
    const r = Number((-b / (2 * a)).toFixed(6));
    return { discriminant: 0, roots: [`x = ${r} (repeated root)`], vertex: { x: vx, y: vy } };
  }
  const real = Number((-b / (2 * a)).toFixed(6));
  const imag = Number((Math.sqrt(-d) / (2 * a)).toFixed(6));
  return {
    discriminant: d,
    roots: [`x₁ = ${real} + ${imag}i`, `x₂ = ${real} - ${imag}i`],
    vertex: { x: vx, y: vy },
  };
}

export interface PromptMathResult {
  expression: string;
  formattedAnswer: string;
  numericValue?: number;
}

/**
 * Attempts to detect and solve explicit mathematical expressions or quadratic equations
 * from a user prompt using the local deterministic solver.
 */
export function solveMathFromPrompt(prompt: string): PromptMathResult | null {
  // Check for quadratic pattern: e.g. "2x^2 - 5x + 2 = 0" or "x^2 + 3x - 4 = 0"
  const quadMatch = prompt
    .replace(/\s+/g, '')
    .match(/([+-]?\d*\.?\d*)x\^2([+-]\d*\.?\d*)x([+-]\d+\.?\d*)=0/i);
  if (quadMatch) {
    const parseCoeff = (raw: string): number => {
      if (raw === '' || raw === '+') return 1;
      if (raw === '-') return -1;
      return Number(raw);
    };
    const a = parseCoeff(quadMatch[1]);
    const b = parseCoeff(quadMatch[2]);
    const c = Number(quadMatch[3]);
    if (Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && a !== 0) {
      const sol = solveQuadratic(a, b, c);
      return {
        expression: `${a}x² + (${b})x + (${c}) = 0`,
        formattedAnswer: `Discriminant Δ = ${sol.discriminant}; Roots: ${sol.roots.join(', ')}; Vertex: (${sol.vertex.x}, ${sol.vertex.y})`,
      };
    }
  }

  // Extract standalone arithmetic/scientific expression candidate
  const cleaned = prompt
    .replace(/^(solve|calculate|compute|evaluate|what is|find)\s+/i, '')
    .replace(/[?=]+$/g, '')
    .trim();

  if (/^[0-9a-zA-Z+\-*/%^!.,()\s×÷−]+$/.test(cleaned) && /[0-9]/.test(cleaned) && /[+\-*/%^!(]/.test(cleaned)) {
    try {
      const value = evaluateMathExpression(cleaned);
      return {
        expression: cleaned,
        formattedAnswer: String(value),
        numericValue: value,
      };
    } catch {
      return null;
    }
  }

  return null;
}
