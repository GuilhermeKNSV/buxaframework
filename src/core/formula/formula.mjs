/**
 * Formulas (ADR 0018, board 89 A). Pure. Never `eval`.
 * Text: numbers, + − × ÷ (also - * /), parentheses, min max floor ceil round abs, and references:
 *   {a:id} attribute value · {a:id.mod} its modifier · {r:id} resource current · {r:id.max} resource max
 *   {c:id} calculated value · {p:id} proficiency modifier · {lv} the level / custom progression
 *   {l:total} · {l:raw} the roll a follow-up dice group came after (board 119)
 *   {l:charges} · {l:spent} the item's charges left before this use, and the ones it takes (2026-12-24)
 *   = ends a step (owner 2026-12-13): what follows starts from its result ("{a:cha.mod} + {p:debuff} = / 2"), or
 *   uses it as {res} ("… = max({res}, 1)"). Steps are folded into one tree, so nothing else needs to know about them.
 * References are ids, so renaming an attribute never breaks a formula; the UI shows names.
 */
export const FORMULA_MAX = 400;
export const FUNCTIONS = Object.freeze(["min", "max", "floor", "ceil", "round", "abs"]);
const REF = /^\{(a|r|c|p|l|w):([A-Za-z0-9_-]{1,40})(?:\.(mod|max))?\}|^\{lv\}|^\{res\}/;
const OPS = { "+": "+", "-": "-", "−": "-", "*": "*", "×": "*", "/": "/", "÷": "/", "(": "(", ")": ")", ",": ",", "=": "=" };

/** Tokens of a formula. → { ok, tokens } | { ok: false, at, message } */
export function tokenize(text) {
  const s = String(text ?? "");
  if (s.length > FORMULA_MAX) return { ok: false, at: FORMULA_MAX, message: `at most ${FORMULA_MAX} characters` };
  const tokens = [];
  const parens = []; // per open "(": true when it holds min/max arguments
  for (let i = 0; i < s.length;) {
    const ch = s[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    const num = /^\d+(?:[.,]\d+)?/.exec(s.slice(i));
    // A comma right after digits is a decimal only when a digit follows and we are not inside min/max arguments.
    if (num && !(num[0].includes(",") && parens.at(-1) === true)) { tokens.push({ type: "num", value: Number(num[0].replace(",", ".")), at: i }); i += num[0].length; continue; }
    if (/\d/.test(ch)) { const n = /^\d+/.exec(s.slice(i))[0]; tokens.push({ type: "num", value: Number(n), at: i }); i += n.length; continue; }
    const ref = REF.exec(s.slice(i));
    if (ref) {
      const bare = { "{lv}": "lv", "{res}": "res" }[ref[0]];
      tokens.push(bare ? { type: "ref", kind: bare, id: "", field: null, at: i } : { type: "ref", kind: ref[1], id: ref[2], field: ref[3] ?? null, at: i });
      i += ref[0].length;
      continue;
    }
    if (OPS[ch]) {
      if (ch === "(") { const prev = tokens.at(-1); parens.push(prev?.type === "fn" && (prev.value === "min" || prev.value === "max")); }
      if (ch === ")") parens.pop();
      tokens.push({ type: "op", value: OPS[ch], at: i }); i += 1; continue; }
    const word = /^[a-z]+/i.exec(s.slice(i));
    if (word && FUNCTIONS.includes(word[0].toLowerCase())) { tokens.push({ type: "fn", value: word[0].toLowerCase(), at: i }); i += word[0].length; continue; }
    return { ok: false, at: i, message: word ? `"${word[0]}" is not a known name` : `"${ch}" is not allowed here` };
  }
  return { ok: true, tokens };
}

/** Parse to a tree. → { ok, ast } | { ok: false, at, message } (an empty formula is { ok: true, ast: null }). */
export function parseFormula(text) {
  const t = tokenize(text);
  if (!t.ok) return t;
  const toks = t.tokens;
  if (!toks.length) return { ok: true, ast: null };
  let i = 0;
  const peek = () => toks[i];
  const fail = (message, tok = peek()) => { throw Object.assign(new Error(message), { at: tok?.at ?? String(text).length }); };
  const isOp = (v) => peek()?.type === "op" && peek().value === v;
  let result = null; // the step before the last "="
  function expr(seed = null) {
    let left = term(seed);
    while (isOp("+") || isOp("-")) { const op = toks[i++].value; left = { type: "bin", op, left, right: term() }; }
    return left;
  }
  function term(seed = null) {
    let left = seed ?? unary();
    while (isOp("*") || isOp("/")) { const op = toks[i++].value; left = { type: "bin", op, left, right: unary() }; }
    return left;
  }
  function unary() {
    if (isOp("-")) { i += 1; return { type: "neg", arg: unary() }; }
    if (isOp("+")) { i += 1; return unary(); }
    return primary();
  }
  function primary() {
    const tok = peek();
    if (!tok) fail("the formula ends too early");
    if (tok.type === "num") { i += 1; return { type: "num", value: tok.value }; }
    if (tok.type === "ref" && tok.kind === "res") { if (!result) fail("Result only works after ="); i += 1; return result; }
    if (tok.type === "ref") { i += 1; return { type: "ref", kind: tok.kind, id: tok.id, field: tok.field }; }
    if (tok.type === "fn") {
      i += 1;
      if (!isOp("(")) fail(`${tok.value} needs ( )`);
      i += 1;
      const args = [expr()];
      while (isOp(",")) { i += 1; args.push(expr()); }
      if (!isOp(")")) fail("a ) is missing");
      i += 1;
      if (["min", "max"].includes(tok.value) ? args.length < 2 : args.length !== 1) fail(`${tok.value} takes ${["min", "max"].includes(tok.value) ? "two or more values" : "one value"}`, tok);
      return { type: "fn", name: tok.value, args };
    }
    if (isOp("(")) {
      i += 1;
      const inner = expr();
      if (!isOp(")")) fail("a ) is missing");
      i += 1;
      return inner;
    }
    return fail(tok.value === ")" ? "a ( is missing" : `"${tok.value}" is in the wrong place`);
  }
  try {
    let ast = expr();
    while (isOp("=")) {
      i += 1;
      if (!peek()) fail("nothing comes after =");
      result = ast;
      // "= / 2" carries on from the result; anything else is a new step that may use {res}.
      ast = peek().type === "op" && ["+", "-", "*", "/"].includes(peek().value) ? expr(ast) : expr();
    }
    if (i < toks.length) fail(toks[i].value === ")" ? "a ( is missing" : "two values with no sign between them");
    return { ok: true, ast };
  } catch (e) {
    return { ok: false, at: e.at ?? 0, message: e.message };
  }
}

const refKey = (r) => (r.kind === "lv" ? "lv" : `${r.kind}:${r.id}${r.field ? `.${r.field}` : ""}`);
export { refKey };
/** What an {l:…} reference is called. */
export const lastName = (id) => ({ raw: "last dice", margin: "won by", charges: "charges left", spent: "charges spent" })[id] ?? "last total";

/** Every reference a tree uses. → [{ kind, id, field }] */
export function refsOf(ast, out = []) {
  if (!ast) return out;
  if (ast.type === "ref") out.push({ kind: ast.kind, id: ast.id, field: ast.field });
  else if (ast.type === "bin") { refsOf(ast.left, out); refsOf(ast.right, out); }
  else if (ast.type === "neg") refsOf(ast.arg, out);
  else if (ast.type === "fn") for (const a of ast.args) refsOf(a, out);
  return out;
}

/** The number of a tree. resolve(ref) → number (anything not finite counts as 0). Division by 0 gives 0. */
export function evaluate(ast, resolve) {
  if (!ast) return 0;
  switch (ast.type) {
    case "num": return ast.value;
    case "ref": { const v = resolve(ast); return Number.isFinite(v) ? v : 0; }
    case "neg": return -evaluate(ast.arg, resolve);
    case "bin": {
      const a = evaluate(ast.left, resolve);
      const b = evaluate(ast.right, resolve);
      if (ast.op === "+") return a + b;
      if (ast.op === "-") return a - b;
      if (ast.op === "*") return a * b;
      return b === 0 ? 0 : a / b;
    }
    case "fn": {
      const v = ast.args.map((x) => evaluate(x, resolve));
      if (ast.name === "min") return Math.min(...v);
      if (ast.name === "max") return Math.max(...v);
      return Math[ast.name](v[0]);
    }
    default: return 0;
  }
}

const PREC = { "+": 1, "-": 1, "*": 2, "/": 2 };
const SHOW = { "+": "+", "-": "−", "*": "×", "/": "÷" };
const num = (v) => String(Math.round(v * 100) / 100);

/**
 * The formula written for people. nameOf(ref) → label. With `values`, each name is followed by its number:
 * "FOR 12 + (Ki Efetivo 8 ÷ 2)".
 */
export function describe(ast, nameOf, values = null) {
  const go = (n, parentPrec = 0, right = false) => {
    if (!n) return "";
    if (n.type === "num") return num(n.value);
    if (n.type === "ref") { const name = nameOf(n); return values ? `${name} ${num(values(n))}` : name; }
    if (n.type === "neg") return `−${go(n.arg, 3)}`;
    if (n.type === "fn") return `${n.name}(${n.args.map((a) => go(a)).join(", ")})`;
    const p = PREC[n.op];
    const s = `${go(n.left, p)} ${SHOW[n.op]} ${go(n.right, p, true)}`;
    return p < parentPrec || (right && p === parentPrec) ? `(${s})` : s;
  };
  return go(ast);
}

/**
 * Checks a formula against what exists. known(ref) → true when the name exists. → null | message in words.
 */
export function formulaProblem(text, known = () => true, nameOf = (r) => refKey(r)) {
  const p = parseFormula(text);
  if (!p.ok) return p.message;
  const bad = refsOf(p.ast).find((r) => !known(r));
  return bad ? `${nameOf(bad)} no longer exists` : null;
}

/**
 * Calculated values (named formulas that may use each other). list: [{ id, formula }], base(ref) → number for every
 * other reference. → { values: { id: number }, problems: { id: message } } (a value that uses itself, even through
 * others, is 0 with a problem).
 */
export function evaluateCalculated(list, base) {
  const byId = new Map(list.map((c) => [c.id, c]));
  // Maps, not plain objects: ids such as "constructor" or "__proto__" must not hit Object.prototype.
  const values = new Map();
  const problems = new Map();
  const visiting = new Set();
  const parsed = new Map(list.map((c) => [c.id, parseFormula(c.formula)]));
  const valueOf = (id) => {
    if (values.has(id)) return values.get(id);
    if (!byId.has(id)) return 0;
    if (visiting.has(id)) { problems.set(id, "uses itself"); return 0; }
    const p = parsed.get(id);
    if (!p.ok) { problems.set(id, p.message); values.set(id, 0); return 0; }
    visiting.add(id);
    const v = evaluate(p.ast, (r) => (r.kind === "c" ? valueOf(r.id) : base(r)));
    visiting.delete(id);
    if (!values.has(id)) values.set(id, Number.isFinite(v) ? v : 0);
    return values.get(id);
  };
  for (const c of list) valueOf(c.id);
  for (const [id, message] of problems) if (message === "uses itself") values.set(id, 0);
  return { values: Object.fromEntries(values), problems: Object.fromEntries(problems) };
}

/** Does calculated value `id` use itself (directly or through others)? list: [{ id, formula }] */
export function usesItself(list, id) {
  const byId = new Map(list.map((c) => [c.id, c]));
  const seen = new Set();
  const walk = (cur) => {
    const c = byId.get(cur);
    if (!c) return false;
    const p = parseFormula(c.formula);
    if (!p.ok) return false;
    for (const r of refsOf(p.ast)) {
      if (r.kind !== "c") continue;
      if (r.id === id) return true;
      if (!seen.has(r.id)) { seen.add(r.id); if (walk(r.id)) return true; }
    }
    return false;
  };
  return walk(id);
}
