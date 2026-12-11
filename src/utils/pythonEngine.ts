import type { TerminalExecutionResult } from '../types/workspace';

// ---------------------------------------------------------------------------
// Python 3 Lexer, Parser & Tree-Walking Interpreter (Pure TypeScript)
// ---------------------------------------------------------------------------

type TokenType =
  | 'NUMBER'
  | 'STRING'
  | 'FSTRING'
  | 'IDENT'
  | 'KEYWORD'
  | 'OP'
  | 'NEWLINE'
  | 'INDENT'
  | 'DEDENT'
  | 'EOF';

interface Token {
  type: TokenType;
  value: string;
  line: number;
}

const KEYWORDS = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
]);

class PyError extends Error {
  pyType: string;
  line: number;

  constructor(pyType: string, message: string, line = 1) {
    super(message);
    this.pyType = pyType;
    this.line = line;
  }
}

class BreakSignal {
  readonly kind = 'break';
}
class ContinueSignal {
  readonly kind = 'continue';
}
class ReturnSignal {
  readonly kind = 'return';
  value: PyVal;
  constructor(value: PyVal) {
    this.value = value;
  }
}

interface PyTuple {
  __pyType: 'tuple';
  items: PyVal[];
}

interface PyDict {
  __pyType: 'dict';
  entries: Map<string, { key: PyVal; value: PyVal }>;
}

interface PySet {
  __pyType: 'set';
  entries: Map<string, PyVal>;
}

interface PyFunction {
  __pyType: 'function';
  name: string;
  params: { name: string; defaultExpr?: Expr }[];
  body: Stmt[];
  closure: Env;
  isLambda?: boolean;
  exprBody?: Expr;
}

interface PyBuiltin {
  __pyType: 'builtin';
  name: string;
  call: (args: PyVal[], kwargs: Record<string, PyVal>, line: number) => PyVal;
}

interface PyModule {
  __pyType: 'module';
  name: string;
  attrs: Record<string, PyVal>;
}

interface PyClass {
  __pyType: 'class';
  name: string;
  methods: Record<string, PyFunction>;
}

interface PyInstance {
  __pyType: 'instance';
  cls: PyClass;
  attrs: Record<string, PyVal>;
}

type PyVal =
  | null
  | boolean
  | number
  | string
  | PyVal[]
  | PyTuple
  | PyDict
  | PySet
  | PyFunction
  | PyBuiltin
  | PyModule
  | PyClass
  | PyInstance;

function makeTuple(items: PyVal[]): PyTuple {
  return { __pyType: 'tuple', items };
}

function isPyObj(v: PyVal): v is PyTuple | PyDict | PySet | PyFunction | PyBuiltin | PyModule | PyClass | PyInstance {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && '__pyType' in v;
}

function keyHash(v: PyVal): string {
  if (v === null) return 'N:';
  if (typeof v === 'boolean') return `B:${v ? 1 : 0}`;
  if (typeof v === 'number') return `D:${v}`;
  if (typeof v === 'string') return `S:${v}`;
  if (isPyObj(v) && v.__pyType === 'tuple') {
    return `T:[${v.items.map(keyHash).join(',')}]`;
  }
  return `O:${pyRepr(v)}`;
}

function makeDict(pairs: [PyVal, PyVal][] = []): PyDict {
  const entries = new Map<string, { key: PyVal; value: PyVal }>();
  for (const [k, v] of pairs) {
    entries.set(keyHash(k), { key: k, value: v });
  }
  return { __pyType: 'dict', entries };
}

function makeSet(items: PyVal[] = []): PySet {
  const entries = new Map<string, PyVal>();
  for (const item of items) {
    entries.set(keyHash(item), item);
  }
  return { __pyType: 'set', entries };
}

function isTruthy(v: PyVal): boolean {
  if (v === null || v === false) return false;
  if (v === true) return true;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isPyObj(v)) {
    if (v.__pyType === 'tuple') return v.items.length > 0;
    if (v.__pyType === 'dict') return v.entries.size > 0;
    if (v.__pyType === 'set') return v.entries.size > 0;
  }
  return true;
}

function pyEquals(a: PyVal, b: PyVal): boolean {
  if (a === b) return true;
  if (typeof a === 'boolean' && typeof b === 'number') return (a ? 1 : 0) === b;
  if (typeof a === 'number' && typeof b === 'boolean') return a === (b ? 1 : 0);
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => pyEquals(x, b[i]));
  }
  if (isPyObj(a) && isPyObj(b) && a.__pyType === b.__pyType) {
    if (a.__pyType === 'tuple' && b.__pyType === 'tuple') {
      return a.items.length === b.items.length && a.items.every((x, i) => pyEquals(x, b.items[i]));
    }
    if (a.__pyType === 'dict' && b.__pyType === 'dict') {
      if (a.entries.size !== b.entries.size) return false;
      for (const [k, entry] of a.entries) {
        const other = b.entries.get(k);
        if (!other || !pyEquals(entry.value, other.value)) return false;
      }
      return true;
    }
    if (a.__pyType === 'set' && b.__pyType === 'set') {
      if (a.entries.size !== b.entries.size) return false;
      for (const k of a.entries.keys()) {
        if (!b.entries.has(k)) return false;
      }
      return true;
    }
  }
  return false;
}

export function pyRepr(v: PyVal): string {
  if (v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') {
    if (Object.is(v, -0)) return '-0.0';
    return String(v);
  }
  if (typeof v === 'string') {
    return `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\t/g, '\\t')}'`;
  }
  if (Array.isArray(v)) {
    return `[${v.map(pyRepr).join(', ')}]`;
  }
  if (isPyObj(v)) {
    if (v.__pyType === 'tuple') {
      if (v.items.length === 1) return `(${pyRepr(v.items[0])},)`;
      return `(${v.items.map(pyRepr).join(', ')})`;
    }
    if (v.__pyType === 'dict') {
      const parts: string[] = [];
      for (const { key, value } of v.entries.values()) {
        parts.push(`${pyRepr(key)}: ${pyRepr(value)}`);
      }
      return `{${parts.join(', ')}}`;
    }
    if (v.__pyType === 'set') {
      if (v.entries.size === 0) return 'set()';
      return `{${Array.from(v.entries.values()).map(pyRepr).join(', ')}}`;
    }
    if (v.__pyType === 'function') return `<function ${v.name}>`;
    if (v.__pyType === 'builtin') return `<built-in function ${v.name}>`;
    if (v.__pyType === 'module') return `<module '${v.name}'>`;
    if (v.__pyType === 'class') return `<class '${v.name}'>`;
    if (v.__pyType === 'instance') return `<${v.cls.name} object>`;
  }
  return String(v);
}

export function pyStr(v: PyVal): string {
  if (typeof v === 'string') return v;
  return pyRepr(v);
}

function toIterable(v: PyVal, line: number): PyVal[] {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return Array.from(v);
  if (isPyObj(v)) {
    if (v.__pyType === 'tuple') return v.items;
    if (v.__pyType === 'dict') return Array.from(v.entries.values()).map((e) => e.key);
    if (v.__pyType === 'set') return Array.from(v.entries.values());
  }
  throw new PyError('TypeError', `'${pyTypeName(v)}' object is not iterable`, line);
}

function pyTypeName(v: PyVal): string {
  if (v === null) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (typeof v === 'string') return 'str';
  if (Array.isArray(v)) return 'list';
  if (isPyObj(v)) {
    if (v.__pyType === 'instance') return v.cls.name;
    return v.__pyType;
  }
  return 'object';
}

// ---------------------------------------------------------------------------
// Lexer
// ---------------------------------------------------------------------------

const THREE_CHAR_OPS = new Set(['//=', '**=', '<<=', '>>=']);
const TWO_CHAR_OPS = new Set([
  '==', '!=', '<=', '>=', '//', '**', '+=', '-=', '*=', '/=', '%=', '->', '<<', '>>',
]);
const SINGLE_CHAR_OPS = new Set([
  '+', '-', '*', '/', '%', '=', '<', '>', '(', ')', '[', ']', '{', '}', ',', ':', '.', ';', '&', '|', '^', '~', '@',
]);

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const rawLines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const indentStack = [0];
  let bracketDepth = 0;

  let lineIdx = 0;
  while (lineIdx < rawLines.length) {
    const rawLine = rawLines[lineIdx];
    const lineNum = lineIdx + 1;

    // Skip blank / comment-only lines when outside brackets
    const trimmed = rawLine.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      lineIdx++;
      continue;
    }

    // Handle indentation when outside brackets
    let pos = 0;
    if (bracketDepth === 0) {
      let indent = 0;
      while (pos < rawLine.length && (rawLine[pos] === ' ' || rawLine[pos] === '\t')) {
        indent += rawLine[pos] === '\t' ? 4 : 1;
        pos++;
      }

      const currentIndent = indentStack[indentStack.length - 1];
      if (indent > currentIndent) {
        indentStack.push(indent);
        tokens.push({ type: 'INDENT', value: '', line: lineNum });
      } else if (indent < currentIndent) {
        while (indentStack.length > 1 && indentStack[indentStack.length - 1] > indent) {
          indentStack.pop();
          tokens.push({ type: 'DEDENT', value: '', line: lineNum });
        }
        if (indentStack[indentStack.length - 1] !== indent) {
          throw new PyError('IndentationError', 'unindent does not match any outer indentation level', lineNum);
        }
      }
    }

    while (pos < rawLine.length) {
      const ch = rawLine[pos];

      if (ch === ' ' || ch === '\t') {
        pos++;
        continue;
      }

      if (ch === '#') {
        break;
      }

      // Check string prefixes f/F/r/R
      const isPrefixedStr =
        (ch === 'f' || ch === 'F' || ch === 'r' || ch === 'R') &&
        pos + 1 < rawLine.length &&
        (rawLine[pos + 1] === '"' || rawLine[pos + 1] === "'");

      if (ch === '"' || ch === "'" || isPrefixedStr) {
        let prefix = '';
        if (isPrefixedStr) {
          prefix = ch.toLowerCase();
          pos++;
        }
        const quote = rawLine[pos];
        const isTriple = rawLine.slice(pos, pos + 3) === quote.repeat(3);
        pos += isTriple ? 3 : 1;

        let strVal = '';
        let closed = false;

        if (isTriple) {
          while (lineIdx < rawLines.length) {
            const cur = rawLines[lineIdx];
            while (pos < cur.length) {
              if (cur.slice(pos, pos + 3) === quote.repeat(3)) {
                pos += 3;
                closed = true;
                break;
              }
              if (cur[pos] === '\\' && prefix !== 'r' && pos + 1 < cur.length) {
                pos++;
                const esc = cur[pos];
                strVal += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc === 'r' ? '\r' : esc;
                pos++;
              } else {
                strVal += cur[pos++];
              }
            }
            if (closed) break;
            strVal += '\n';
            lineIdx++;
            pos = 0;
          }
        } else {
          while (pos < rawLine.length) {
            if (rawLine[pos] === quote) {
              pos++;
              closed = true;
              break;
            }
            if (rawLine[pos] === '\\' && prefix !== 'r' && pos + 1 < rawLine.length) {
              pos++;
              const esc = rawLine[pos];
              strVal += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc === 'r' ? '\r' : esc;
              pos++;
            } else {
              strVal += rawLine[pos++];
            }
          }
        }

        if (!closed) {
          throw new PyError('SyntaxError', 'unterminated string literal', lineNum);
        }

        tokens.push({
          type: prefix === 'f' ? 'FSTRING' : 'STRING',
          value: strVal,
          line: lineNum,
        });
        continue;
      }

      // Numbers
      if (/[0-9]/.test(ch) || (ch === '.' && pos + 1 < rawLine.length && /[0-9]/.test(rawLine[pos + 1]))) {
        let num = '';
        let hasDot = false;
        while (pos < rawLine.length && (/[0-9_]/.test(rawLine[pos]) || (rawLine[pos] === '.' && !hasDot))) {
          if (rawLine[pos] === '.') hasDot = true;
          if (rawLine[pos] !== '_') num += rawLine[pos];
          pos++;
        }
        if (pos < rawLine.length && (rawLine[pos] === 'e' || rawLine[pos] === 'E')) {
          num += rawLine[pos++];
          if (pos < rawLine.length && (rawLine[pos] === '+' || rawLine[pos] === '-')) {
            num += rawLine[pos++];
          }
          while (pos < rawLine.length && /[0-9]/.test(rawLine[pos])) {
            num += rawLine[pos++];
          }
        }
        tokens.push({ type: 'NUMBER', value: num, line: lineNum });
        continue;
      }

      // Identifiers & Keywords
      if (/[a-zA-Z_]/.test(ch)) {
        let ident = '';
        while (pos < rawLine.length && /[a-zA-Z0-9_]/.test(rawLine[pos])) {
          ident += rawLine[pos++];
        }
        tokens.push({
          type: KEYWORDS.has(ident) ? 'KEYWORD' : 'IDENT',
          value: ident,
          line: lineNum,
        });
        continue;
      }

      // Operators
      const three = rawLine.slice(pos, pos + 3);
      if (THREE_CHAR_OPS.has(three)) {
        tokens.push({ type: 'OP', value: three, line: lineNum });
        pos += 3;
        continue;
      }
      const two = rawLine.slice(pos, pos + 2);
      if (TWO_CHAR_OPS.has(two)) {
        tokens.push({ type: 'OP', value: two, line: lineNum });
        pos += 2;
        continue;
      }
      if (SINGLE_CHAR_OPS.has(ch)) {
        if (ch === '(' || ch === '[' || ch === '{') bracketDepth++;
        if (ch === ')' || ch === ']' || ch === '}') bracketDepth = Math.max(0, bracketDepth - 1);
        tokens.push({ type: 'OP', value: ch, line: lineNum });
        pos++;
        continue;
      }

      throw new PyError('SyntaxError', `invalid character '${ch}'`, lineNum);
    }

    if (bracketDepth === 0) {
      tokens.push({ type: 'NEWLINE', value: '\n', line: lineNum });
    }
    lineIdx++;
  }

  while (indentStack.length > 1) {
    indentStack.pop();
    tokens.push({ type: 'DEDENT', value: '', line: rawLines.length });
  }
  tokens.push({ type: 'EOF', value: '', line: rawLines.length });
  return tokens;
}

// ---------------------------------------------------------------------------
// AST Nodes
// ---------------------------------------------------------------------------

type Expr =
  | { kind: 'literal'; value: null | boolean | number | string; line: number }
  | { kind: 'fstring'; raw: string; line: number }
  | { kind: 'ident'; name: string; line: number }
  | { kind: 'list'; elements: Expr[]; line: number }
  | { kind: 'tuple'; elements: Expr[]; line: number }
  | { kind: 'dict'; entries: [Expr, Expr][]; line: number }
  | { kind: 'set'; elements: Expr[]; line: number }
  | { kind: 'listcomp'; expr: Expr; target: Target; iter: Expr; cond?: Expr; line: number }
  | { kind: 'unary'; op: string; expr: Expr; line: number }
  | { kind: 'binary'; op: string; left: Expr; right: Expr; line: number }
  | { kind: 'boolop'; op: 'and' | 'or'; left: Expr; right: Expr; line: number }
  | { kind: 'compare'; left: Expr; ops: string[]; rights: Expr[]; line: number }
  | { kind: 'ternary'; body: Expr; test: Expr; orelse: Expr; line: number }
  | { kind: 'call'; callee: Expr; args: { expr: Expr; kw?: string }[]; line: number }
  | { kind: 'attr'; obj: Expr; attr: string; line: number }
  | { kind: 'index'; obj: Expr; index: Expr; line: number }
  | { kind: 'slice'; obj: Expr; start?: Expr; stop?: Expr; step?: Expr; line: number }
  | { kind: 'lambda'; params: { name: string; defaultExpr?: Expr }[]; body: Expr; line: number };

type Target =
  | { kind: 'name'; name: string; line: number }
  | { kind: 'tuple'; items: Target[]; line: number }
  | { kind: 'attr'; obj: Expr; attr: string; line: number }
  | { kind: 'index'; obj: Expr; index: Expr; line: number };

type Stmt =
  | { kind: 'expr'; expr: Expr; line: number }
  | { kind: 'assign'; targets: Target[]; value: Expr; line: number }
  | { kind: 'augassign'; target: Target; op: string; value: Expr; line: number }
  | { kind: 'if'; branches: { test: Expr; body: Stmt[] }[]; orelse: Stmt[]; line: number }
  | { kind: 'while'; test: Expr; body: Stmt[]; line: number }
  | { kind: 'for'; target: Target; iter: Expr; body: Stmt[]; line: number }
  | { kind: 'def'; name: string; params: { name: string; defaultExpr?: Expr }[]; body: Stmt[]; line: number }
  | { kind: 'class'; name: string; body: Stmt[]; line: number }
  | { kind: 'return'; value?: Expr; line: number }
  | { kind: 'break'; line: number }
  | { kind: 'continue'; line: number }
  | { kind: 'pass'; line: number }
  | { kind: 'import'; module: string; alias?: string; line: number }
  | { kind: 'from_import'; module: string; names: { name: string; alias?: string }[]; line: number }
  | { kind: 'try'; body: Stmt[]; handler?: { errType?: string; alias?: string; body: Stmt[] }; finallyBody?: Stmt[]; line: number }
  | { kind: 'raise'; message?: Expr; line: number }
  | { kind: 'assert'; test: Expr; msg?: Expr; line: number }
  | { kind: 'global'; names: string[]; line: number }
  | { kind: 'del'; target: Target; line: number };

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private advance(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return tok;
  }

  private match(type: TokenType, value?: string): boolean {
    const tok = this.peek();
    if (tok.type !== type) return false;
    if (value !== undefined && tok.value !== value) return false;
    this.advance();
    return true;
  }

  private expect(type: TokenType, value?: string): Token {
    const tok = this.peek();
    if (tok.type !== type || (value !== undefined && tok.value !== value)) {
      throw new PyError(
        'SyntaxError',
        `expected ${value ?? type} but got '${tok.value || tok.type}'`,
        tok.line,
      );
    }
    return this.advance();
  }

  parseProgram(): Stmt[] {
    const stmts: Stmt[] = [];
    while (this.peek().type !== 'EOF') {
      while (this.match('NEWLINE')) {
        // skip
      }
      if (this.peek().type === 'EOF') break;
      stmts.push(this.parseStmt());
    }
    return stmts;
  }

  private parseSuite(): Stmt[] {
    this.expect('OP', ':');
    if (this.match('NEWLINE')) {
      this.expect('INDENT');
      const stmts: Stmt[] = [];
      while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') {
        while (this.match('NEWLINE')) {
          // skip
        }
        if (this.peek().type === 'DEDENT' || this.peek().type === 'EOF') break;
        stmts.push(this.parseStmt());
      }
      this.match('DEDENT');
      return stmts;
    }
    // Single-line suite e.g. `if x: return x`
    const stmt = this.parseSimpleStmt();
    this.match('NEWLINE');
    return [stmt];
  }

  private parseStmt(): Stmt {
    const tok = this.peek();
    if (tok.type === 'KEYWORD') {
      switch (tok.value) {
        case 'if':
          return this.parseIf();
        case 'while':
          return this.parseWhile();
        case 'for':
          return this.parseFor();
        case 'def':
          return this.parseDef();
        case 'class':
          return this.parseClass();
        case 'try':
          return this.parseTry();
      }
    }
    const stmt = this.parseSimpleStmt();
    while (this.match('OP', ';')) {
      if (this.peek().type === 'NEWLINE' || this.peek().type === 'EOF') break;
    }
    this.match('NEWLINE');
    return stmt;
  }

  private parseSimpleStmt(): Stmt {
    const tok = this.peek();
    if (tok.type === 'KEYWORD') {
      if (tok.value === 'pass') {
        this.advance();
        return { kind: 'pass', line: tok.line };
      }
      if (tok.value === 'break') {
        this.advance();
        return { kind: 'break', line: tok.line };
      }
      if (tok.value === 'continue') {
        this.advance();
        return { kind: 'continue', line: tok.line };
      }
      if (tok.value === 'return') {
        this.advance();
        if (this.peek().type === 'NEWLINE' || this.peek().type === 'EOF' || this.peek().value === ';') {
          return { kind: 'return', line: tok.line };
        }
        return { kind: 'return', value: this.parseTupleOrExpr(), line: tok.line };
      }
      if (tok.value === 'import') {
        this.advance();
        const mod = this.expect('IDENT').value;
        let alias: string | undefined;
        if (this.match('KEYWORD', 'as')) {
          alias = this.expect('IDENT').value;
        }
        return { kind: 'import', module: mod, alias, line: tok.line };
      }
      if (tok.value === 'from') {
        this.advance();
        const mod = this.expect('IDENT').value;
        this.expect('KEYWORD', 'import');
        const names: { name: string; alias?: string }[] = [];
        do {
          const name = this.expect('IDENT').value;
          let alias: string | undefined;
          if (this.match('KEYWORD', 'as')) alias = this.expect('IDENT').value;
          names.push({ name, alias });
        } while (this.match('OP', ','));
        return { kind: 'from_import', module: mod, names, line: tok.line };
      }
      if (tok.value === 'raise') {
        this.advance();
        const message =
          this.peek().type === 'NEWLINE' || this.peek().type === 'EOF'
            ? undefined
            : this.parseExpr();
        return { kind: 'raise', message, line: tok.line };
      }
      if (tok.value === 'assert') {
        this.advance();
        const test = this.parseExpr();
        const msg = this.match('OP', ',') ? this.parseExpr() : undefined;
        return { kind: 'assert', test, msg, line: tok.line };
      }
      if (tok.value === 'global') {
        this.advance();
        const names = [this.expect('IDENT').value];
        while (this.match('OP', ',')) {
          names.push(this.expect('IDENT').value);
        }
        return { kind: 'global', names, line: tok.line };
      }
      if (tok.value === 'del') {
        this.advance();
        const expr = this.parseExpr();
        return { kind: 'del', target: this.exprToTarget(expr), line: tok.line };
      }
    }

    const first = this.parseTupleOrExpr();
    const next = this.peek();

    // Augmented assignment
    const augOps = ['+=', '-=', '*=', '/=', '//=', '%=', '**='];
    if (next.type === 'OP' && augOps.includes(next.value)) {
      this.advance();
      const val = this.parseTupleOrExpr();
      return {
        kind: 'augassign',
        target: this.exprToTarget(first),
        op: next.value.slice(0, -1),
        value: val,
        line: tok.line,
      };
    }

    // Standard / chained assignment
    if (this.match('OP', '=')) {
      const targets: Target[] = [this.exprToTarget(first)];
      let rhs = this.parseTupleOrExpr();
      while (this.match('OP', '=')) {
        targets.push(this.exprToTarget(rhs));
        rhs = this.parseTupleOrExpr();
      }
      return { kind: 'assign', targets, value: rhs, line: tok.line };
    }

    return { kind: 'expr', expr: first, line: tok.line };
  }

  private parseIf(): Stmt {
    const line = this.expect('KEYWORD', 'if').line;
    const branches: { test: Expr; body: Stmt[] }[] = [];
    const test = this.parseExpr();
    const body = this.parseSuite();
    branches.push({ test, body });

    while (this.match('KEYWORD', 'elif')) {
      const elifTest = this.parseExpr();
      const elifBody = this.parseSuite();
      branches.push({ test: elifTest, body: elifBody });
    }

    let orelse: Stmt[] = [];
    if (this.match('KEYWORD', 'else')) {
      orelse = this.parseSuite();
    }
    return { kind: 'if', branches, orelse, line };
  }

  private parseWhile(): Stmt {
    const line = this.expect('KEYWORD', 'while').line;
    const test = this.parseExpr();
    const body = this.parseSuite();
    return { kind: 'while', test, body, line };
  }

  private parseFor(): Stmt {
    const line = this.expect('KEYWORD', 'for').line;
    const targetExpr = this.parseForTarget();
    this.expect('KEYWORD', 'in');
    const iter = this.parseTupleOrExpr();
    const body = this.parseSuite();
    return { kind: 'for', target: this.exprToTarget(targetExpr), iter, body, line };
  }

  private parseForTarget(): Expr {
    const first = this.parsePrimary();
    if (this.peek().type === 'OP' && this.peek().value === ',') {
      const items = [first];
      while (this.match('OP', ',')) {
        if (this.peek().type === 'KEYWORD' && this.peek().value === 'in') break;
        items.push(this.parsePrimary());
      }
      return { kind: 'tuple', elements: items, line: first.line };
    }
    return first;
  }

  private parseDef(): Stmt {
    const line = this.expect('KEYWORD', 'def').line;
    const name = this.expect('IDENT').value;
    this.expect('OP', '(');
    const params: { name: string; defaultExpr?: Expr }[] = [];
    if (!this.match('OP', ')')) {
      do {
        if (this.peek().type === 'OP' && this.peek().value === ')') break;
        const pName = this.expect('IDENT').value;
        // Skip optional type annotation `: int`
        if (this.match('OP', ':')) {
          this.parseExpr();
        }
        let defaultExpr: Expr | undefined;
        if (this.match('OP', '=')) {
          defaultExpr = this.parseExpr();
        }
        params.push({ name: pName, defaultExpr });
      } while (this.match('OP', ','));
      this.expect('OP', ')');
    }
    // Skip optional return type annotation `-> bool`
    if (this.match('OP', '->')) {
      this.parseExpr();
    }
    const body = this.parseSuite();
    return { kind: 'def', name, params, body, line };
  }

  private parseClass(): Stmt {
    const line = this.expect('KEYWORD', 'class').line;
    const name = this.expect('IDENT').value;
    if (this.match('OP', '(')) {
      while (!this.match('OP', ')') && this.peek().type !== 'EOF') {
        this.advance();
      }
    }
    const body = this.parseSuite();
    return { kind: 'class', name, body, line };
  }

  private parseTry(): Stmt {
    const line = this.expect('KEYWORD', 'try').line;
    const body = this.parseSuite();
    let handler: { errType?: string; alias?: string; body: Stmt[] } | undefined;
    if (this.match('KEYWORD', 'except')) {
      let errType: string | undefined;
      let alias: string | undefined;
      if (this.peek().type === 'IDENT') {
        errType = this.advance().value;
        if (this.match('KEYWORD', 'as')) {
          alias = this.expect('IDENT').value;
        }
      }
      const hBody = this.parseSuite();
      handler = { errType, alias, body: hBody };
    }
    let finallyBody: Stmt[] | undefined;
    if (this.match('KEYWORD', 'finally')) {
      finallyBody = this.parseSuite();
    }
    return { kind: 'try', body, handler, finallyBody, line };
  }

  private parseTupleOrExpr(): Expr {
    const first = this.parseExpr();
    if (this.peek().type === 'OP' && this.peek().value === ',') {
      const elements = [first];
      while (this.match('OP', ',')) {
        if (
          this.peek().type === 'NEWLINE' ||
          this.peek().type === 'EOF' ||
          this.peek().value === '=' ||
          this.peek().value === ')' ||
          this.peek().value === ':'
        ) {
          break;
        }
        elements.push(this.parseExpr());
      }
      return { kind: 'tuple', elements, line: first.line };
    }
    return first;
  }

  parseExpr(): Expr {
    if (this.peek().type === 'KEYWORD' && this.peek().value === 'lambda') {
      const line = this.advance().line;
      const params: { name: string; defaultExpr?: Expr }[] = [];
      if (this.peek().value !== ':') {
        do {
          const pName = this.expect('IDENT').value;
          const defaultExpr = this.match('OP', '=') ? this.parseExpr() : undefined;
          params.push({ name: pName, defaultExpr });
        } while (this.match('OP', ','));
      }
      this.expect('OP', ':');
      const body = this.parseExpr();
      return { kind: 'lambda', params, body, line };
    }

    const expr = this.parseOr();
    if (this.match('KEYWORD', 'if')) {
      const test = this.parseOr();
      this.expect('KEYWORD', 'else');
      const orelse = this.parseExpr();
      return { kind: 'ternary', body: expr, test, orelse, line: expr.line };
    }
    return expr;
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.match('KEYWORD', 'or')) {
      const right = this.parseAnd();
      left = { kind: 'boolop', op: 'or', left, right, line: left.line };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseNot();
    while (this.match('KEYWORD', 'and')) {
      const right = this.parseNot();
      left = { kind: 'boolop', op: 'and', left, right, line: left.line };
    }
    return left;
  }

  private parseNot(): Expr {
    if (this.peek().type === 'KEYWORD' && this.peek().value === 'not') {
      const line = this.advance().line;
      return { kind: 'unary', op: 'not', expr: this.parseNot(), line };
    }
    return this.parseCompare();
  }

  private parseCompare(): Expr {
    const left = this.parseBitOr();
    const ops: string[] = [];
    const rights: Expr[] = [];

    while (true) {
      const tok = this.peek();
      if (tok.type === 'OP' && ['==', '!=', '<', '<=', '>', '>='].includes(tok.value)) {
        ops.push(this.advance().value);
        rights.push(this.parseBitOr());
      } else if (tok.type === 'KEYWORD' && tok.value === 'in') {
        this.advance();
        ops.push('in');
        rights.push(this.parseBitOr());
      } else if (
        tok.type === 'KEYWORD' &&
        tok.value === 'not' &&
        this.peek(1).type === 'KEYWORD' &&
        this.peek(1).value === 'in'
      ) {
        this.advance();
        this.advance();
        ops.push('not in');
        rights.push(this.parseBitOr());
      } else if (tok.type === 'KEYWORD' && tok.value === 'is') {
        this.advance();
        if (this.match('KEYWORD', 'not')) {
          ops.push('is not');
        } else {
          ops.push('is');
        }
        rights.push(this.parseBitOr());
      } else {
        break;
      }
    }

    if (ops.length === 0) return left;
    return { kind: 'compare', left, ops, rights, line: left.line };
  }

  private parseBitOr(): Expr {
    let left = this.parseBitXor();
    while (this.match('OP', '|')) {
      left = { kind: 'binary', op: '|', left, right: this.parseBitXor(), line: left.line };
    }
    return left;
  }

  private parseBitXor(): Expr {
    let left = this.parseBitAnd();
    while (this.match('OP', '^')) {
      left = { kind: 'binary', op: '^', left, right: this.parseBitAnd(), line: left.line };
    }
    return left;
  }

  private parseBitAnd(): Expr {
    let left = this.parseShift();
    while (this.match('OP', '&')) {
      left = { kind: 'binary', op: '&', left, right: this.parseShift(), line: left.line };
    }
    return left;
  }

  private parseShift(): Expr {
    let left = this.parseAdd();
    while (this.peek().type === 'OP' && (this.peek().value === '<<' || this.peek().value === '>>')) {
      const op = this.advance().value;
      left = { kind: 'binary', op, left, right: this.parseAdd(), line: left.line };
    }
    return left;
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    while (this.peek().type === 'OP' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.advance().value;
      left = { kind: 'binary', op, left, right: this.parseMul(), line: left.line };
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parseUnary();
    while (
      this.peek().type === 'OP' &&
      ['*', '/', '//', '%'].includes(this.peek().value)
    ) {
      const op = this.advance().value;
      left = { kind: 'binary', op, left, right: this.parseUnary(), line: left.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    const tok = this.peek();
    if (tok.type === 'OP' && (tok.value === '-' || tok.value === '+' || tok.value === '~')) {
      this.advance();
      return { kind: 'unary', op: tok.value, expr: this.parseUnary(), line: tok.line };
    }
    return this.parsePower();
  }

  private parsePower(): Expr {
    const left = this.parsePostfix();
    if (this.match('OP', '**')) {
      return { kind: 'binary', op: '**', left, right: this.parseUnary(), line: left.line };
    }
    return left;
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();

    while (true) {
      if (this.match('OP', '(')) {
        const args: { expr: Expr; kw?: string }[] = [];
        if (!this.match('OP', ')')) {
          do {
            if (this.peek().type === 'OP' && this.peek().value === ')') break;
            if (
              this.peek().type === 'IDENT' &&
              this.peek(1).type === 'OP' &&
              this.peek(1).value === '='
            ) {
              const kw = this.advance().value;
              this.advance();
              args.push({ kw, expr: this.parseExpr() });
            } else {
              const argExpr = this.parseExpr();
              // Generator expression as sole call argument e.g. sum(x*x for x in range(5))
              if (this.match('KEYWORD', 'for')) {
                const targetExpr = this.parseForTarget();
                this.expect('KEYWORD', 'in');
                const iter = this.parseOr();
                const cond = this.match('KEYWORD', 'if') ? this.parseExpr() : undefined;
                args.push({
                  expr: {
                    kind: 'listcomp',
                    expr: argExpr,
                    target: this.exprToTarget(targetExpr),
                    iter,
                    cond,
                    line: argExpr.line,
                  },
                });
              } else {
                args.push({ expr: argExpr });
              }
            }
          } while (this.match('OP', ','));
          this.expect('OP', ')');
        }
        expr = { kind: 'call', callee: expr, args, line: expr.line };
      } else if (this.match('OP', '.')) {
        const attr = this.expect('IDENT').value;
        expr = { kind: 'attr', obj: expr, attr, line: expr.line };
      } else if (this.match('OP', '[')) {
        let start: Expr | undefined;
        let stop: Expr | undefined;
        let step: Expr | undefined;
        let isSlice = false;

        if (this.peek().value !== ':') {
          start = this.parseExpr();
        }
        if (this.match('OP', ':')) {
          isSlice = true;
          if (this.peek().value !== ':' && this.peek().value !== ']') {
            stop = this.parseExpr();
          }
          if (this.match('OP', ':')) {
            if (this.peek().value !== ']') {
              step = this.parseExpr();
            }
          }
        }
        this.expect('OP', ']');
        if (isSlice) {
          expr = { kind: 'slice', obj: expr, start, stop, step, line: expr.line };
        } else {
          expr = { kind: 'index', obj: expr, index: start!, line: expr.line };
        }
      } else {
        break;
      }
    }

    return expr;
  }

  private parsePrimary(): Expr {
    const tok = this.peek();

    if (tok.type === 'NUMBER') {
      this.advance();
      return { kind: 'literal', value: Number(tok.value), line: tok.line };
    }
    if (tok.type === 'STRING') {
      this.advance();
      return { kind: 'literal', value: tok.value, line: tok.line };
    }
    if (tok.type === 'FSTRING') {
      this.advance();
      return { kind: 'fstring', raw: tok.value, line: tok.line };
    }
    if (tok.type === 'KEYWORD') {
      if (tok.value === 'True') {
        this.advance();
        return { kind: 'literal', value: true, line: tok.line };
      }
      if (tok.value === 'False') {
        this.advance();
        return { kind: 'literal', value: false, line: tok.line };
      }
      if (tok.value === 'None') {
        this.advance();
        return { kind: 'literal', value: null, line: tok.line };
      }
    }
    if (tok.type === 'IDENT') {
      this.advance();
      return { kind: 'ident', name: tok.value, line: tok.line };
    }

    // Parenthesized expression or tuple
    if (this.match('OP', '(')) {
      if (this.match('OP', ')')) {
        return { kind: 'tuple', elements: [], line: tok.line };
      }
      const first = this.parseExpr();
      if (this.match('KEYWORD', 'for')) {
        const targetExpr = this.parseForTarget();
        this.expect('KEYWORD', 'in');
        const iter = this.parseOr();
        const cond = this.match('KEYWORD', 'if') ? this.parseExpr() : undefined;
        this.expect('OP', ')');
        return {
          kind: 'listcomp',
          expr: first,
          target: this.exprToTarget(targetExpr),
          iter,
          cond,
          line: tok.line,
        };
      }
      if (this.match('OP', ',')) {
        const elements = [first];
        while (this.peek().value !== ')' && this.peek().type !== 'EOF') {
          elements.push(this.parseExpr());
          if (!this.match('OP', ',')) break;
        }
        this.expect('OP', ')');
        return { kind: 'tuple', elements, line: tok.line };
      }
      this.expect('OP', ')');
      return first;
    }

    // List literal or list comprehension
    if (this.match('OP', '[')) {
      if (this.match('OP', ']')) {
        return { kind: 'list', elements: [], line: tok.line };
      }
      const first = this.parseExpr();
      if (this.match('KEYWORD', 'for')) {
        const targetExpr = this.parseForTarget();
        this.expect('KEYWORD', 'in');
        const iter = this.parseOr();
        const cond = this.match('KEYWORD', 'if') ? this.parseExpr() : undefined;
        this.expect('OP', ']');
        return {
          kind: 'listcomp',
          expr: first,
          target: this.exprToTarget(targetExpr),
          iter,
          cond,
          line: tok.line,
        };
      }
      const elements = [first];
      while (this.match('OP', ',')) {
        if (this.peek().value === ']') break;
        elements.push(this.parseExpr());
      }
      this.expect('OP', ']');
      return { kind: 'list', elements, line: tok.line };
    }

    // Dict or Set literal
    if (this.match('OP', '{')) {
      if (this.match('OP', '}')) {
        return { kind: 'dict', entries: [], line: tok.line };
      }
      const firstKey = this.parseExpr();
      if (this.match('OP', ':')) {
        const firstVal = this.parseExpr();
        const entries: [Expr, Expr][] = [[firstKey, firstVal]];
        while (this.match('OP', ',')) {
          if (this.peek().value === '}') break;
          const k = this.parseExpr();
          this.expect('OP', ':');
          const v = this.parseExpr();
          entries.push([k, v]);
        }
        this.expect('OP', '}');
        return { kind: 'dict', entries, line: tok.line };
      }
      const elements = [firstKey];
      while (this.match('OP', ',')) {
        if (this.peek().value === '}') break;
        elements.push(this.parseExpr());
      }
      this.expect('OP', '}');
      return { kind: 'set', elements, line: tok.line };
    }

    throw new PyError('SyntaxError', `unexpected token '${tok.value || tok.type}'`, tok.line);
  }

  private exprToTarget(expr: Expr): Target {
    if (expr.kind === 'ident') return { kind: 'name', name: expr.name, line: expr.line };
    if (expr.kind === 'tuple' || expr.kind === 'list') {
      return {
        kind: 'tuple',
        items: expr.elements.map((el) => this.exprToTarget(el)),
        line: expr.line,
      };
    }
    if (expr.kind === 'attr') return { kind: 'attr', obj: expr.obj, attr: expr.attr, line: expr.line };
    if (expr.kind === 'index') return { kind: 'index', obj: expr.obj, index: expr.index, line: expr.line };
    throw new PyError('SyntaxError', 'cannot assign to expression', expr.line);
  }
}

// ---------------------------------------------------------------------------
// Evaluator & Standard Library
// ---------------------------------------------------------------------------

class Env {
  values = new Map<string, PyVal>();
  globals = new Set<string>();
  parent?: Env;

  constructor(parent?: Env) {
    this.parent = parent;
  }

  get(name: string, line: number): PyVal {
    if (this.values.has(name)) return this.values.get(name)!;
    if (this.parent) return this.parent.get(name, line);
    throw new PyError('NameError', `name '${name}' is not defined`, line);
  }

  set(name: string, val: PyVal): void {
    if (this.globals.has(name) && this.parent) {
      let root: Env = this;
      while (root.parent) root = root.parent;
      root.values.set(name, val);
      return;
    }
    this.values.set(name, val);
  }
}

class Interpreter {
  private stdout: string[] = [];
  private stdinLines: string[];
  private stdinIndex = 0;
  private steps = 0;
  private readonly maxSteps = 180000;
  private rootEnv: Env;
  private rngSeed = Date.now() % 2147483647;

  constructor(stdin: string) {
    this.stdinLines = stdin ? stdin.replace(/\r\n/g, '\n').split('\n') : [];
    this.rootEnv = new Env();
    this.registerBuiltins();
  }

  private tick(line: number) {
    this.steps++;
    if (this.steps > this.maxSteps) {
      throw new PyError(
        'RuntimeError',
        'Execution timed out (exceeded 180,000 steps — check for infinite loops)',
        line,
      );
    }
  }

  private nextRandom(): number {
    this.rngSeed = (this.rngSeed * 16807) % 2147483647;
    return (this.rngSeed - 1) / 2147483646;
  }

  private createBuiltin(
    name: string,
    call: (args: PyVal[], kwargs: Record<string, PyVal>, line: number) => PyVal,
  ): PyBuiltin {
    return { __pyType: 'builtin', name, call };
  }

  private registerBuiltins() {
    const b = (
      name: string,
      fn: (args: PyVal[], kwargs: Record<string, PyVal>, line: number) => PyVal,
    ) => this.rootEnv.set(name, this.createBuiltin(name, fn));

    b('print', (args, kwargs) => {
      const sep = kwargs.sep !== undefined ? pyStr(kwargs.sep) : ' ';
      const end = kwargs.end !== undefined ? pyStr(kwargs.end) : '\n';
      this.stdout.push(args.map(pyStr).join(sep) + end);
      return null;
    });

    b('input', (args) => {
      if (args.length > 0) {
        this.stdout.push(pyStr(args[0]));
      }
      const line = this.stdinIndex < this.stdinLines.length ? this.stdinLines[this.stdinIndex++] : '';
      return line;
    });

    b('range', (args, _kw, line) => {
      let start = 0;
      let stop = 0;
      let step = 1;
      if (args.length === 1) {
        stop = Number(args[0]);
      } else if (args.length === 2) {
        start = Number(args[0]);
        stop = Number(args[1]);
      } else if (args.length === 3) {
        start = Number(args[0]);
        stop = Number(args[1]);
        step = Number(args[2]);
      } else {
        throw new PyError('TypeError', 'range expected 1 to 3 arguments', line);
      }
      if (step === 0) throw new PyError('ValueError', 'range() arg 3 must not be zero', line);
      const out: number[] = [];
      if (step > 0) {
        for (let i = start; i < stop; i += step) {
          if (out.length > 50000) throw new PyError('MemoryError', 'range too large', line);
          out.push(i);
        }
      } else {
        for (let i = start; i > stop; i += step) {
          if (out.length > 50000) throw new PyError('MemoryError', 'range too large', line);
          out.push(i);
        }
      }
      return out;
    });

    b('len', (args, _kw, line) => {
      const v = args[0];
      if (typeof v === 'string' || Array.isArray(v)) return v.length;
      if (isPyObj(v)) {
        if (v.__pyType === 'tuple') return v.items.length;
        if (v.__pyType === 'dict') return v.entries.size;
        if (v.__pyType === 'set') return v.entries.size;
      }
      throw new PyError('TypeError', `object of type '${pyTypeName(v)}' has no len()`, line);
    });

    b('int', (args, _kw, line) => {
      if (args.length === 0) return 0;
      const base = args.length >= 2 ? Number(args[1]) : 10;
      if (typeof args[0] === 'string') {
        const parsed = parseInt(args[0].trim(), base);
        if (Number.isNaN(parsed)) {
          throw new PyError('ValueError', `invalid literal for int() with base ${base}: '${args[0]}'`, line);
        }
        return parsed;
      }
      if (typeof args[0] === 'boolean') return args[0] ? 1 : 0;
      if (typeof args[0] === 'number') return Math.trunc(args[0]);
      throw new PyError('TypeError', `int() argument cannot be '${pyTypeName(args[0])}'`, line);
    });

    b('float', (args, _kw, line) => {
      if (args.length === 0) return 0.0;
      const n = Number(args[0]);
      if (Number.isNaN(n)) {
        throw new PyError('ValueError', `could not convert string to float: '${args[0]}'`, line);
      }
      return n;
    });

    b('str', (args) => (args.length === 0 ? '' : pyStr(args[0])));
    b('repr', (args) => pyRepr(args[0] ?? null));
    b('bool', (args) => (args.length === 0 ? false : isTruthy(args[0])));
    b('list', (args, _kw, line) => (args.length === 0 ? [] : [...toIterable(args[0], line)]));
    b('tuple', (args, _kw, line) => makeTuple(args.length === 0 ? [] : [...toIterable(args[0], line)]));
    b('set', (args, _kw, line) => makeSet(args.length === 0 ? [] : toIterable(args[0], line)));
    b('dict', (args, kwargs, line) => {
      const pairs: [PyVal, PyVal][] = [];
      if (args.length === 1) {
        const arg = args[0];
        if (isPyObj(arg) && arg.__pyType === 'dict') {
          for (const e of arg.entries.values()) pairs.push([e.key, e.value]);
        } else {
          for (const item of toIterable(arg, line)) {
            const seq = toIterable(item, line);
            pairs.push([seq[0], seq[1]]);
          }
        }
      }
      for (const [k, v] of Object.entries(kwargs)) pairs.push([k, v]);
      return makeDict(pairs);
    });

    b('abs', (args) => Math.abs(Number(args[0])));
    b('round', (args) => {
      const n = Number(args[0]);
      if (args.length === 1) return Math.round(n);
      const factor = Math.pow(10, Number(args[1]));
      return Math.round(n * factor) / factor;
    });
    b('pow', (args) => {
      const base = Number(args[0]);
      const exp = Number(args[1]);
      if (args.length === 3) return Math.pow(base, exp) % Number(args[2]);
      return Math.pow(base, exp);
    });
    b('divmod', (args) => {
      const a = Number(args[0]);
      const bVal = Number(args[1]);
      return makeTuple([Math.floor(a / bVal), ((a % bVal) + bVal) % bVal]);
    });

    b('sum', (args, _kw, line) => {
      const items = toIterable(args[0], line);
      let acc = args.length >= 2 ? Number(args[1]) : 0;
      for (const item of items) acc += Number(item);
      return acc;
    });

    b('min', (args, _kw, line) => {
      const items = args.length === 1 ? toIterable(args[0], line) : args;
      if (items.length === 0) throw new PyError('ValueError', 'min() arg is an empty sequence', line);
      return items.reduce((best, cur) => (this.compareValues(cur, best, '<', line) ? cur : best));
    });

    b('max', (args, _kw, line) => {
      const items = args.length === 1 ? toIterable(args[0], line) : args;
      if (items.length === 0) throw new PyError('ValueError', 'max() arg is an empty sequence', line);
      return items.reduce((best, cur) => (this.compareValues(cur, best, '>', line) ? cur : best));
    });

    b('sorted', (args, kwargs, line) => {
      const items = [...toIterable(args[0], line)];
      const rev = kwargs.reverse ? isTruthy(kwargs.reverse) : false;
      const keyFn = kwargs.key;
      items.sort((a, bVal) => {
        const ka = keyFn ? this.callValue(keyFn, [a], {}, line) : a;
        const kb = keyFn ? this.callValue(keyFn, [bVal], {}, line) : bVal;
        if (pyEquals(ka, kb)) return 0;
        const less = this.compareValues(ka, kb, '<', line);
        return rev ? (less ? 1 : -1) : less ? -1 : 1;
      });
      return items;
    });

    b('reversed', (args, _kw, line) => [...toIterable(args[0], line)].reverse());

    b('enumerate', (args, _kw, line) => {
      const items = toIterable(args[0], line);
      const start = args.length >= 2 ? Number(args[1]) : 0;
      return items.map((item, idx) => makeTuple([start + idx, item]));
    });

    b('zip', (args, _kw, line) => {
      const lists = args.map((a) => toIterable(a, line));
      if (lists.length === 0) return [];
      const minLen = Math.min(...lists.map((l) => l.length));
      const out: PyTuple[] = [];
      for (let i = 0; i < minLen; i++) {
        out.push(makeTuple(lists.map((l) => l[i])));
      }
      return out;
    });

    b('map', (args, _kw, line) => {
      const fn = args[0];
      const items = toIterable(args[1], line);
      return items.map((item) => this.callValue(fn, [item], {}, line));
    });

    b('filter', (args, _kw, line) => {
      const fn = args[0];
      const items = toIterable(args[1], line);
      return items.filter((item) =>
        fn === null ? isTruthy(item) : isTruthy(this.callValue(fn, [item], {}, line)),
      );
    });

    b('all', (args, _kw, line) => toIterable(args[0], line).every(isTruthy));
    b('any', (args, _kw, line) => toIterable(args[0], line).some(isTruthy));
    b('chr', (args) => String.fromCharCode(Number(args[0])));
    b('ord', (args) => String(args[0]).charCodeAt(0));
    b('bin', (args) => '0b' + Math.trunc(Number(args[0])).toString(2));
    b('hex', (args) => '0x' + Math.trunc(Number(args[0])).toString(16));
    b('oct', (args) => '0o' + Math.trunc(Number(args[0])).toString(8));
    b('type', (args) => `<class '${pyTypeName(args[0])}'>`);
    b('isinstance', (args) => {
      const actual = pyTypeName(args[0]);
      const target = args[1];
      if (isPyObj(target) && target.__pyType === 'builtin') {
        return actual === target.name;
      }
      if (isPyObj(target) && target.__pyType === 'class') {
        return actual === target.name;
      }
      return false;
    });
  }

  private loadModule(name: string, line: number): PyModule {
    if (name === 'math') {
      const gcd = (a: number, bVal: number): number => {
        a = Math.abs(Math.trunc(a));
        bVal = Math.abs(Math.trunc(bVal));
        while (bVal !== 0) {
          const t = bVal;
          bVal = a % bVal;
          a = t;
        }
        return a;
      };
      return {
        __pyType: 'module',
        name: 'math',
        attrs: {
          pi: Math.PI,
          e: Math.E,
          tau: Math.PI * 2,
          inf: Infinity,
          sqrt: this.createBuiltin('math.sqrt', (a) => Math.sqrt(Number(a[0]))),
          isqrt: this.createBuiltin('math.isqrt', (a, _kw, l) => {
            const n = Math.trunc(Number(a[0]));
            if (n < 0) throw new PyError('ValueError', 'isqrt() argument must be nonnegative', l);
            return Math.floor(Math.sqrt(n));
          }),
          floor: this.createBuiltin('math.floor', (a) => Math.floor(Number(a[0]))),
          ceil: this.createBuiltin('math.ceil', (a) => Math.ceil(Number(a[0]))),
          fabs: this.createBuiltin('math.fabs', (a) => Math.abs(Number(a[0]))),
          pow: this.createBuiltin('math.pow', (a) => Math.pow(Number(a[0]), Number(a[1]))),
          log: this.createBuiltin('math.log', (a) =>
            a.length >= 2 ? Math.log(Number(a[0])) / Math.log(Number(a[1])) : Math.log(Number(a[0])),
          ),
          log2: this.createBuiltin('math.log2', (a) => Math.log2(Number(a[0]))),
          log10: this.createBuiltin('math.log10', (a) => Math.log10(Number(a[0]))),
          exp: this.createBuiltin('math.exp', (a) => Math.exp(Number(a[0]))),
          sin: this.createBuiltin('math.sin', (a) => Math.sin(Number(a[0]))),
          cos: this.createBuiltin('math.cos', (a) => Math.cos(Number(a[0]))),
          tan: this.createBuiltin('math.tan', (a) => Math.tan(Number(a[0]))),
          radians: this.createBuiltin('math.radians', (a) => (Number(a[0]) * Math.PI) / 180),
          degrees: this.createBuiltin('math.degrees', (a) => (Number(a[0]) * 180) / Math.PI),
          gcd: this.createBuiltin('math.gcd', (a) => gcd(Number(a[0]), Number(a[1]))),
          lcm: this.createBuiltin('math.lcm', (a) => {
            const x = Math.abs(Math.trunc(Number(a[0])));
            const y = Math.abs(Math.trunc(Number(a[1])));
            return x === 0 || y === 0 ? 0 : (x / gcd(x, y)) * y;
          }),
          factorial: this.createBuiltin('math.factorial', (a, _kw, l) => {
            const n = Math.trunc(Number(a[0]));
            if (n < 0) throw new PyError('ValueError', 'factorial() not defined for negative values', l);
            let res = 1;
            for (let i = 2; i <= n; i++) res *= i;
            return res;
          }),
        },
      };
    }

    if (name === 'random') {
      return {
        __pyType: 'module',
        name: 'random',
        attrs: {
          seed: this.createBuiltin('random.seed', (a) => {
            this.rngSeed = Math.abs(Math.trunc(Number(a[0] ?? 1))) % 2147483647 || 1;
            return null;
          }),
          random: this.createBuiltin('random.random', () => this.nextRandom()),
          randint: this.createBuiltin('random.randint', (a) => {
            const lo = Math.trunc(Number(a[0]));
            const hi = Math.trunc(Number(a[1]));
            return lo + Math.floor(this.nextRandom() * (hi - lo + 1));
          }),
          uniform: this.createBuiltin('random.uniform', (a) => {
            const lo = Number(a[0]);
            const hi = Number(a[1]);
            return lo + this.nextRandom() * (hi - lo);
          }),
          choice: this.createBuiltin('random.choice', (a, _kw, l) => {
            const seq = toIterable(a[0], l);
            if (seq.length === 0) throw new PyError('IndexError', 'Cannot choose from an empty sequence', l);
            return seq[Math.floor(this.nextRandom() * seq.length)];
          }),
          shuffle: this.createBuiltin('random.shuffle', (a) => {
            const arr = a[0] as PyVal[];
            if (Array.isArray(arr)) {
              for (let i = arr.length - 1; i > 0; i--) {
                const j = Math.floor(this.nextRandom() * (i + 1));
                [arr[i], arr[j]] = [arr[j], arr[i]];
              }
            }
            return null;
          }),
        },
      };
    }

    throw new PyError('ModuleNotFoundError', `No module named '${name}'`, line);
  }

  run(stmts: Stmt[]): string {
    this.execBlock(stmts, this.rootEnv);
    return this.stdout.join('');
  }

  private execBlock(stmts: Stmt[], env: Env): BreakSignal | ContinueSignal | ReturnSignal | void {
    for (const stmt of stmts) {
      const sig = this.execStmt(stmt, env);
      if (sig) return sig;
    }
  }

  private assignTarget(target: Target, val: PyVal, env: Env) {
    if (target.kind === 'name') {
      env.set(target.name, val);
      return;
    }
    if (target.kind === 'tuple') {
      const items = toIterable(val, target.line);
      if (items.length !== target.items.length) {
        throw new PyError(
          'ValueError',
          `not enough or too many values to unpack (expected ${target.items.length}, got ${items.length})`,
          target.line,
        );
      }
      target.items.forEach((sub, idx) => this.assignTarget(sub, items[idx], env));
      return;
    }
    if (target.kind === 'attr') {
      const obj = this.evalExpr(target.obj, env);
      if (isPyObj(obj) && obj.__pyType === 'instance') {
        obj.attrs[target.attr] = val;
        return;
      }
      throw new PyError('AttributeError', `cannot set attribute '${target.attr}'`, target.line);
    }
    if (target.kind === 'index') {
      const obj = this.evalExpr(target.obj, env);
      const idx = this.evalExpr(target.index, env);
      if (Array.isArray(obj)) {
        let i = Math.trunc(Number(idx));
        if (i < 0) i += obj.length;
        if (i < 0 || i >= obj.length) {
          throw new PyError('IndexError', 'list assignment index out of range', target.line);
        }
        obj[i] = val;
        return;
      }
      if (isPyObj(obj) && obj.__pyType === 'dict') {
        obj.entries.set(keyHash(idx), { key: idx, value: val });
        return;
      }
      throw new PyError('TypeError', `'${pyTypeName(obj)}' object does not support item assignment`, target.line);
    }
  }

  private execStmt(stmt: Stmt, env: Env): BreakSignal | ContinueSignal | ReturnSignal | void {
    this.tick(stmt.line);

    switch (stmt.kind) {
      case 'pass':
        return;
      case 'break':
        return new BreakSignal();
      case 'continue':
        return new ContinueSignal();
      case 'return':
        return new ReturnSignal(stmt.value ? this.evalExpr(stmt.value, env) : null);
      case 'expr':
        this.evalExpr(stmt.expr, env);
        return;
      case 'assign': {
        const val = this.evalExpr(stmt.value, env);
        for (const t of stmt.targets) {
          this.assignTarget(t, val, env);
        }
        return;
      }
      case 'augassign': {
        const current = this.readTarget(stmt.target, env);
        const rhs = this.evalExpr(stmt.value, env);
        const updated = this.evalBinaryOp(stmt.op, current, rhs, stmt.line);
        this.assignTarget(stmt.target, updated, env);
        return;
      }
      case 'if': {
        for (const br of stmt.branches) {
          if (isTruthy(this.evalExpr(br.test, env))) {
            return this.execBlock(br.body, env);
          }
        }
        if (stmt.orelse.length > 0) {
          return this.execBlock(stmt.orelse, env);
        }
        return;
      }
      case 'while': {
        while (isTruthy(this.evalExpr(stmt.test, env))) {
          this.tick(stmt.line);
          const sig = this.execBlock(stmt.body, env);
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ContinueSignal) continue;
          if (sig instanceof ReturnSignal) return sig;
        }
        return;
      }
      case 'for': {
        const items = toIterable(this.evalExpr(stmt.iter, env), stmt.line);
        for (const item of items) {
          this.tick(stmt.line);
          this.assignTarget(stmt.target, item, env);
          const sig = this.execBlock(stmt.body, env);
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ContinueSignal) continue;
          if (sig instanceof ReturnSignal) return sig;
        }
        return;
      }
      case 'def': {
        const fn: PyFunction = {
          __pyType: 'function',
          name: stmt.name,
          params: stmt.params,
          body: stmt.body,
          closure: env,
        };
        env.set(stmt.name, fn);
        return;
      }
      case 'class': {
        const classEnv = new Env(env);
        this.execBlock(stmt.body, classEnv);
        const methods: Record<string, PyFunction> = {};
        for (const [k, v] of classEnv.values) {
          if (isPyObj(v) && v.__pyType === 'function') {
            methods[k] = v;
          }
        }
        env.set(stmt.name, { __pyType: 'class', name: stmt.name, methods });
        return;
      }
      case 'import': {
        const mod = this.loadModule(stmt.module, stmt.line);
        env.set(stmt.alias ?? stmt.module, mod);
        return;
      }
      case 'from_import': {
        const mod = this.loadModule(stmt.module, stmt.line);
        for (const item of stmt.names) {
          if (!(item.name in mod.attrs)) {
            throw new PyError(
              'ImportError',
              `cannot import name '${item.name}' from '${stmt.module}'`,
              stmt.line,
            );
          }
          env.set(item.alias ?? item.name, mod.attrs[item.name]);
        }
        return;
      }
      case 'try': {
        let sig: BreakSignal | ContinueSignal | ReturnSignal | void;
        try {
          sig = this.execBlock(stmt.body, env);
        } catch (err) {
          if (stmt.handler && err instanceof PyError) {
            if (!stmt.handler.errType || stmt.handler.errType === 'Exception' || stmt.handler.errType === err.pyType) {
              if (stmt.handler.alias) {
                env.set(stmt.handler.alias, err.message);
              }
              sig = this.execBlock(stmt.handler.body, env);
            } else {
              throw err;
            }
          } else {
            throw err;
          }
        } finally {
          if (stmt.finallyBody) {
            this.execBlock(stmt.finallyBody, env);
          }
        }
        return sig;
      }
      case 'raise': {
        const msg = stmt.message ? pyStr(this.evalExpr(stmt.message, env)) : 'Exception raised';
        throw new PyError('RuntimeError', msg, stmt.line);
      }
      case 'assert': {
        if (!isTruthy(this.evalExpr(stmt.test, env))) {
          const msg = stmt.msg ? pyStr(this.evalExpr(stmt.msg, env)) : 'Assertion failed';
          throw new PyError('AssertionError', msg, stmt.line);
        }
        return;
      }
      case 'global': {
        for (const name of stmt.names) env.globals.add(name);
        return;
      }
      case 'del': {
        if (stmt.target.kind === 'name') {
          env.values.delete(stmt.target.name);
        } else if (stmt.target.kind === 'index') {
          const obj = this.evalExpr(stmt.target.obj, env);
          const idx = this.evalExpr(stmt.target.index, env);
          if (Array.isArray(obj)) {
            let i = Math.trunc(Number(idx));
            if (i < 0) i += obj.length;
            obj.splice(i, 1);
          } else if (isPyObj(obj) && obj.__pyType === 'dict') {
            obj.entries.delete(keyHash(idx));
          }
        }
        return;
      }
    }
  }

  private readTarget(target: Target, env: Env): PyVal {
    if (target.kind === 'name') return env.get(target.name, target.line);
    if (target.kind === 'attr') {
      return this.evalExpr({ kind: 'attr', obj: target.obj, attr: target.attr, line: target.line }, env);
    }
    if (target.kind === 'index') {
      return this.evalExpr({ kind: 'index', obj: target.obj, index: target.index, line: target.line }, env);
    }
    throw new PyError('SyntaxError', 'invalid target', target.line);
  }

  private evalExpr(expr: Expr, env: Env): PyVal {
    this.tick(expr.line);

    switch (expr.kind) {
      case 'literal':
        return expr.value;
      case 'ident':
        return env.get(expr.name, expr.line);
      case 'fstring':
        return this.evalFString(expr.raw, env, expr.line);
      case 'list':
        return expr.elements.map((e) => this.evalExpr(e, env));
      case 'tuple':
        return makeTuple(expr.elements.map((e) => this.evalExpr(e, env)));
      case 'dict':
        return makeDict(expr.entries.map(([k, v]) => [this.evalExpr(k, env), this.evalExpr(v, env)]));
      case 'set':
        return makeSet(expr.elements.map((e) => this.evalExpr(e, env)));
      case 'listcomp': {
        const iter = toIterable(this.evalExpr(expr.iter, env), expr.line);
        const compEnv = new Env(env);
        const out: PyVal[] = [];
        for (const item of iter) {
          this.tick(expr.line);
          this.assignTarget(expr.target, item, compEnv);
          if (!expr.cond || isTruthy(this.evalExpr(expr.cond, compEnv))) {
            out.push(this.evalExpr(expr.expr, compEnv));
          }
        }
        return out;
      }
      case 'unary': {
        const v = this.evalExpr(expr.expr, env);
        if (expr.op === 'not') return !isTruthy(v);
        if (expr.op === '-') return -Number(v);
        if (expr.op === '+') return +Number(v);
        if (expr.op === '~') return ~Math.trunc(Number(v));
        return v;
      }
      case 'binary': {
        const l = this.evalExpr(expr.left, env);
        const r = this.evalExpr(expr.right, env);
        return this.evalBinaryOp(expr.op, l, r, expr.line);
      }
      case 'boolop': {
        const l = this.evalExpr(expr.left, env);
        if (expr.op === 'and') return isTruthy(l) ? this.evalExpr(expr.right, env) : l;
        return isTruthy(l) ? l : this.evalExpr(expr.right, env);
      }
      case 'compare': {
        let cur = this.evalExpr(expr.left, env);
        for (let i = 0; i < expr.ops.length; i++) {
          const next = this.evalExpr(expr.rights[i], env);
          if (!this.compareValues(cur, next, expr.ops[i], expr.line)) return false;
          cur = next;
        }
        return true;
      }
      case 'ternary':
        return isTruthy(this.evalExpr(expr.test, env))
          ? this.evalExpr(expr.body, env)
          : this.evalExpr(expr.orelse, env);
      case 'lambda':
        return {
          __pyType: 'function',
          name: '<lambda>',
          params: expr.params,
          body: [],
          closure: env,
          isLambda: true,
          exprBody: expr.body,
        };
      case 'call': {
        const callee = this.evalExpr(expr.callee, env);
        const posArgs: PyVal[] = [];
        const kwargs: Record<string, PyVal> = {};
        for (const arg of expr.args) {
          const val = this.evalExpr(arg.expr, env);
          if (arg.kw) kwargs[arg.kw] = val;
          else posArgs.push(val);
        }
        return this.callValue(callee, posArgs, kwargs, expr.line);
      }
      case 'attr': {
        const obj = this.evalExpr(expr.obj, env);
        return this.getAttr(obj, expr.attr, expr.line);
      }
      case 'index': {
        const obj = this.evalExpr(expr.obj, env);
        const idx = this.evalExpr(expr.index, env);
        if (typeof obj === 'string' || Array.isArray(obj)) {
          let i = Math.trunc(Number(idx));
          if (i < 0) i += obj.length;
          if (i < 0 || i >= obj.length) {
            throw new PyError('IndexError', 'sequence index out of range', expr.line);
          }
          return obj[i];
        }
        if (isPyObj(obj) && obj.__pyType === 'tuple') {
          let i = Math.trunc(Number(idx));
          if (i < 0) i += obj.items.length;
          if (i < 0 || i >= obj.items.length) {
            throw new PyError('IndexError', 'tuple index out of range', expr.line);
          }
          return obj.items[i];
        }
        if (isPyObj(obj) && obj.__pyType === 'dict') {
          const hit = obj.entries.get(keyHash(idx));
          if (!hit) throw new PyError('KeyError', pyRepr(idx), expr.line);
          return hit.value;
        }
        throw new PyError('TypeError', `'${pyTypeName(obj)}' object is not subscriptable`, expr.line);
      }
      case 'slice': {
        const obj = this.evalExpr(expr.obj, env);
        const startVal = expr.start ? this.evalExpr(expr.start, env) : null;
        const stopVal = expr.stop ? this.evalExpr(expr.stop, env) : null;
        const stepVal = expr.step ? this.evalExpr(expr.step, env) : 1;
        const step = stepVal === null ? 1 : Math.trunc(Number(stepVal));
        if (step === 0) throw new PyError('ValueError', 'slice step cannot be zero', expr.line);

        const seq =
          typeof obj === 'string'
            ? Array.from(obj)
            : Array.isArray(obj)
            ? obj
            : isPyObj(obj) && obj.__pyType === 'tuple'
            ? obj.items
            : null;
        if (!seq) {
          throw new PyError('TypeError', `'${pyTypeName(obj)}' object is not sliceable`, expr.line);
        }

        const len = seq.length;
        const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
        let start = startVal === null ? (step > 0 ? 0 : len - 1) : Math.trunc(Number(startVal));
        let stop = stopVal === null ? (step > 0 ? len : -len - 1) : Math.trunc(Number(stopVal));
        if (start < 0) start += len;
        if (stop < 0 && stopVal !== null) stop += len;

        const out: PyVal[] = [];
        if (step > 0) {
          start = clamp(start, 0, len);
          stop = clamp(stop, 0, len);
          for (let i = start; i < stop; i += step) out.push(seq[i]);
        } else {
          start = clamp(start, -1, len - 1);
          stop = stopVal === null ? -1 : clamp(stop, -1, len - 1);
          for (let i = start; i > stop; i += step) out.push(seq[i]);
        }

        if (typeof obj === 'string') return out.join('');
        if (isPyObj(obj) && obj.__pyType === 'tuple') return makeTuple(out);
        return out;
      }
    }
  }

  private evalFString(raw: string, env: Env, line: number): string {
    let out = '';
    let i = 0;
    while (i < raw.length) {
      if (raw[i] === '{' && raw[i + 1] === '{') {
        out += '{';
        i += 2;
        continue;
      }
      if (raw[i] === '}' && raw[i + 1] === '}') {
        out += '}';
        i += 2;
        continue;
      }
      if (raw[i] === '{') {
        let depth = 1;
        let j = i + 1;
        while (j < raw.length && depth > 0) {
          if (raw[j] === '{') depth++;
          else if (raw[j] === '}') depth--;
          j++;
        }
        if (depth !== 0) {
          throw new PyError('SyntaxError', "f-string: expecting '}'", line);
        }
        const inner = raw.slice(i + 1, j - 1);
        // Split optional format specifier `expr:.2f`
        let exprStr = inner;
        let fmtSpec = '';
        let colonIdx = -1;
        let pDepth = 0;
        for (let k = 0; k < inner.length; k++) {
          const c = inner[k];
          if (c === '(' || c === '[' || c === '{') pDepth++;
          else if (c === ')' || c === ']' || c === '}') pDepth--;
          else if (c === ':' && pDepth === 0) {
            colonIdx = k;
            break;
          }
        }
        if (colonIdx !== -1) {
          exprStr = inner.slice(0, colonIdx);
          fmtSpec = inner.slice(colonIdx + 1).trim();
        }
        const tokens = tokenize(exprStr);
        const parser = new Parser(tokens);
        const val = this.evalExpr(parser.parseExpr(), env);
        out += this.formatValue(val, fmtSpec);
        i = j;
      } else {
        out += raw[i++];
      }
    }
    return out;
  }

  private formatValue(val: PyVal, spec: string): string {
    if (!spec) return pyStr(val);
    const fixedMatch = spec.match(/^\.(\d+)f$/);
    if (fixedMatch && typeof val === 'number') {
      return val.toFixed(Number(fixedMatch[1]));
    }
    const widthMatch = spec.match(/^([<>^])?(\d+)$/);
    if (widthMatch) {
      const align = widthMatch[1] || (typeof val === 'number' ? '>' : '<');
      const width = Number(widthMatch[2]);
      const s = pyStr(val);
      if (s.length >= width) return s;
      const pad = width - s.length;
      if (align === '>') return ' '.repeat(pad) + s;
      if (align === '<') return s + ' '.repeat(pad);
      const left = Math.floor(pad / 2);
      return ' '.repeat(left) + s + ' '.repeat(pad - left);
    }
    if (spec === ',' && typeof val === 'number') {
      return val.toLocaleString('en-US');
    }
    return pyStr(val);
  }

  private evalBinaryOp(op: string, l: PyVal, r: PyVal, line: number): PyVal {
    if (op === '+') {
      if (typeof l === 'string' && typeof r === 'string') return l + r;
      if (Array.isArray(l) && Array.isArray(r)) return [...l, ...r];
      if (isPyObj(l) && isPyObj(r) && l.__pyType === 'tuple' && r.__pyType === 'tuple') {
        return makeTuple([...l.items, ...r.items]);
      }
      if ((typeof l === 'number' || typeof l === 'boolean') && (typeof r === 'number' || typeof r === 'boolean')) {
        return Number(l) + Number(r);
      }
      throw new PyError(
        'TypeError',
        `unsupported operand type(s) for +: '${pyTypeName(l)}' and '${pyTypeName(r)}'`,
        line,
      );
    }

    if (op === '*') {
      if (typeof l === 'string' && typeof r === 'number') return l.repeat(Math.max(0, Math.trunc(r)));
      if (typeof l === 'number' && typeof r === 'string') return r.repeat(Math.max(0, Math.trunc(l)));
      if (Array.isArray(l) && typeof r === 'number') {
        const res: PyVal[] = [];
        for (let i = 0; i < Math.max(0, Math.trunc(r)); i++) res.push(...l);
        return res;
      }
      return Number(l) * Number(r);
    }

    const a = Number(l);
    const bVal = Number(r);
    switch (op) {
      case '-':
        return a - bVal;
      case '/':
        if (bVal === 0) throw new PyError('ZeroDivisionError', 'division by zero', line);
        return a / bVal;
      case '//':
        if (bVal === 0) throw new PyError('ZeroDivisionError', 'integer division or modulo by zero', line);
        return Math.floor(a / bVal);
      case '%':
        if (bVal === 0) throw new PyError('ZeroDivisionError', 'integer modulo by zero', line);
        return ((a % bVal) + bVal) % bVal;
      case '**':
        return Math.pow(a, bVal);
      case '&':
        return Math.trunc(a) & Math.trunc(bVal);
      case '|':
        return Math.trunc(a) | Math.trunc(bVal);
      case '^':
        return Math.trunc(a) ^ Math.trunc(bVal);
      case '<<':
        return Math.trunc(a) << Math.trunc(bVal);
      case '>>':
        return Math.trunc(a) >> Math.trunc(bVal);
      default:
        throw new PyError('SyntaxError', `unsupported operator '${op}'`, line);
    }
  }

  private compareValues(a: PyVal, bVal: PyVal, op: string, line: number): boolean {
    switch (op) {
      case '==':
        return pyEquals(a, bVal);
      case '!=':
        return !pyEquals(a, bVal);
      case 'is':
        return a === bVal;
      case 'is not':
        return a !== bVal;
      case 'in':
      case 'not in': {
        let found = false;
        if (typeof bVal === 'string') {
          found = bVal.includes(pyStr(a));
        } else if (isPyObj(bVal) && bVal.__pyType === 'dict') {
          found = bVal.entries.has(keyHash(a));
        } else if (isPyObj(bVal) && bVal.__pyType === 'set') {
          found = bVal.entries.has(keyHash(a));
        } else {
          found = toIterable(bVal, line).some((item) => pyEquals(item, a));
        }
        return op === 'in' ? found : !found;
      }
      case '<':
        return typeof a === 'string' && typeof bVal === 'string' ? a < bVal : Number(a) < Number(bVal);
      case '<=':
        return typeof a === 'string' && typeof bVal === 'string' ? a <= bVal : Number(a) <= Number(bVal);
      case '>':
        return typeof a === 'string' && typeof bVal === 'string' ? a > bVal : Number(a) > Number(bVal);
      case '>=':
        return typeof a === 'string' && typeof bVal === 'string' ? a >= bVal : Number(a) >= Number(bVal);
      default:
        return false;
    }
  }

  private callValue(callee: PyVal, args: PyVal[], kwargs: Record<string, PyVal>, line: number): PyVal {
    if (isPyObj(callee)) {
      if (callee.__pyType === 'builtin') {
        return callee.call(args, kwargs, line);
      }
      if (callee.__pyType === 'function') {
        const fnEnv = new Env(callee.closure);
        callee.params.forEach((param, idx) => {
          if (idx < args.length) {
            fnEnv.set(param.name, args[idx]);
          } else if (param.name in kwargs) {
            fnEnv.set(param.name, kwargs[param.name]);
          } else if (param.defaultExpr) {
            fnEnv.set(param.name, this.evalExpr(param.defaultExpr, callee.closure));
          } else {
            throw new PyError(
              'TypeError',
              `${callee.name}() missing required positional argument: '${param.name}'`,
              line,
            );
          }
        });
        if (callee.isLambda && callee.exprBody) {
          return this.evalExpr(callee.exprBody, fnEnv);
        }
        const sig = this.execBlock(callee.body, fnEnv);
        return sig instanceof ReturnSignal ? sig.value : null;
      }
      if (callee.__pyType === 'class') {
        const instance: PyInstance = {
          __pyType: 'instance',
          cls: callee,
          attrs: {},
        };
        if (callee.methods.__init__) {
          this.callValue(callee.methods.__init__, [instance, ...args], kwargs, line);
        }
        return instance;
      }
    }
    throw new PyError('TypeError', `'${pyTypeName(callee)}' object is not callable`, line);
  }

  private getAttr(obj: PyVal, attr: string, line: number): PyVal {
    if (typeof obj === 'string') {
      return this.getStringMethod(obj, attr, line);
    }
    if (Array.isArray(obj)) {
      return this.getListMethod(obj, attr, line);
    }
    if (isPyObj(obj)) {
      if (obj.__pyType === 'module') {
        if (attr in obj.attrs) return obj.attrs[attr];
        throw new PyError('AttributeError', `module '${obj.name}' has no attribute '${attr}'`, line);
      }
      if (obj.__pyType === 'dict') {
        return this.getDictMethod(obj, attr, line);
      }
      if (obj.__pyType === 'set') {
        return this.getSetMethod(obj, attr, line);
      }
      if (obj.__pyType === 'instance') {
        if (attr in obj.attrs) return obj.attrs[attr];
        if (attr in obj.cls.methods) {
          const method = obj.cls.methods[attr];
          return this.createBuiltin(`${obj.cls.name}.${attr}`, (args, kwargs, l) =>
            this.callValue(method, [obj, ...args], kwargs, l),
          );
        }
        throw new PyError('AttributeError', `'${obj.cls.name}' object has no attribute '${attr}'`, line);
      }
    }
    throw new PyError('AttributeError', `'${pyTypeName(obj)}' object has no attribute '${attr}'`, line);
  }

  private getStringMethod(s: string, attr: string, line: number): PyBuiltin {
    switch (attr) {
      case 'lower':
        return this.createBuiltin('str.lower', () => s.toLowerCase());
      case 'upper':
        return this.createBuiltin('str.upper', () => s.toUpperCase());
      case 'title':
        return this.createBuiltin('str.title', () =>
          s.replace(/\w\S*/g, (t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()),
        );
      case 'capitalize':
        return this.createBuiltin('str.capitalize', () =>
          s.length ? s[0].toUpperCase() + s.slice(1).toLowerCase() : '',
        );
      case 'strip':
        return this.createBuiltin('str.strip', () => s.trim());
      case 'lstrip':
        return this.createBuiltin('str.lstrip', () => s.trimStart());
      case 'rstrip':
        return this.createBuiltin('str.rstrip', () => s.trimEnd());
      case 'split':
        return this.createBuiltin('str.split', (a) =>
          a.length === 0 ? s.trim().split(/\s+/).filter(Boolean) : s.split(pyStr(a[0])),
        );
      case 'join':
        return this.createBuiltin('str.join', (a, _kw, l) =>
          toIterable(a[0], l).map(pyStr).join(s),
        );
      case 'replace':
        return this.createBuiltin('str.replace', (a) =>
          s.split(pyStr(a[0])).join(pyStr(a[1])),
        );
      case 'find':
        return this.createBuiltin('str.find', (a) => s.indexOf(pyStr(a[0])));
      case 'count':
        return this.createBuiltin('str.count', (a) => {
          const sub = pyStr(a[0]);
          if (!sub) return s.length + 1;
          return s.split(sub).length - 1;
        });
      case 'startswith':
        return this.createBuiltin('str.startswith', (a) => s.startsWith(pyStr(a[0])));
      case 'endswith':
        return this.createBuiltin('str.endswith', (a) => s.endsWith(pyStr(a[0])));
      case 'isdigit':
        return this.createBuiltin('str.isdigit', () => /^\d+$/.test(s));
      case 'isalpha':
        return this.createBuiltin('str.isalpha', () => /^[a-zA-Z]+$/.test(s));
      case 'isalnum':
        return this.createBuiltin('str.isalnum', () => /^[a-zA-Z0-9]+$/.test(s));
      default:
        throw new PyError('AttributeError', `'str' object has no attribute '${attr}'`, line);
    }
  }

  private getListMethod(arr: PyVal[], attr: string, line: number): PyBuiltin {
    switch (attr) {
      case 'append':
        return this.createBuiltin('list.append', (a) => {
          arr.push(a[0]);
          return null;
        });
      case 'extend':
        return this.createBuiltin('list.extend', (a, _kw, l) => {
          arr.push(...toIterable(a[0], l));
          return null;
        });
      case 'insert':
        return this.createBuiltin('list.insert', (a) => {
          arr.splice(Math.trunc(Number(a[0])), 0, a[1]);
          return null;
        });
      case 'pop':
        return this.createBuiltin('list.pop', (a, _kw, l) => {
          if (arr.length === 0) throw new PyError('IndexError', 'pop from empty list', l);
          if (a.length === 0) return arr.pop()!;
          let i = Math.trunc(Number(a[0]));
          if (i < 0) i += arr.length;
          return arr.splice(i, 1)[0];
        });
      case 'remove':
        return this.createBuiltin('list.remove', (a, _kw, l) => {
          const idx = arr.findIndex((x) => pyEquals(x, a[0]));
          if (idx === -1) throw new PyError('ValueError', 'list.remove(x): x not in list', l);
          arr.splice(idx, 1);
          return null;
        });
      case 'clear':
        return this.createBuiltin('list.clear', () => {
          arr.length = 0;
          return null;
        });
      case 'index':
        return this.createBuiltin('list.index', (a, _kw, l) => {
          const idx = arr.findIndex((x) => pyEquals(x, a[0]));
          if (idx === -1) throw new PyError('ValueError', `${pyRepr(a[0])} is not in list`, l);
          return idx;
        });
      case 'count':
        return this.createBuiltin('list.count', (a) => arr.filter((x) => pyEquals(x, a[0])).length);
      case 'reverse':
        return this.createBuiltin('list.reverse', () => {
          arr.reverse();
          return null;
        });
      case 'copy':
        return this.createBuiltin('list.copy', () => [...arr]);
      case 'sort':
        return this.createBuiltin('list.sort', (_a, kwargs, l) => {
          const rev = kwargs.reverse ? isTruthy(kwargs.reverse) : false;
          arr.sort((x, y) => {
            if (pyEquals(x, y)) return 0;
            const less = this.compareValues(x, y, '<', l);
            return rev ? (less ? 1 : -1) : less ? -1 : 1;
          });
          return null;
        });
      default:
        throw new PyError('AttributeError', `'list' object has no attribute '${attr}'`, line);
    }
  }

  private getDictMethod(dict: PyDict, attr: string, line: number): PyBuiltin {
    switch (attr) {
      case 'get':
        return this.createBuiltin('dict.get', (a) => {
          const hit = dict.entries.get(keyHash(a[0]));
          return hit ? hit.value : a.length >= 2 ? a[1] : null;
        });
      case 'keys':
        return this.createBuiltin('dict.keys', () =>
          Array.from(dict.entries.values()).map((e) => e.key),
        );
      case 'values':
        return this.createBuiltin('dict.values', () =>
          Array.from(dict.entries.values()).map((e) => e.value),
        );
      case 'items':
        return this.createBuiltin('dict.items', () =>
          Array.from(dict.entries.values()).map((e) => makeTuple([e.key, e.value])),
        );
      case 'pop':
        return this.createBuiltin('dict.pop', (a, _kw, l) => {
          const k = keyHash(a[0]);
          const hit = dict.entries.get(k);
          if (!hit) {
            if (a.length >= 2) return a[1];
            throw new PyError('KeyError', pyRepr(a[0]), l);
          }
          dict.entries.delete(k);
          return hit.value;
        });
      case 'update':
        return this.createBuiltin('dict.update', (a) => {
          const other = a[0];
          if (isPyObj(other) && other.__pyType === 'dict') {
            for (const [k, v] of other.entries) dict.entries.set(k, v);
          }
          return null;
        });
      case 'clear':
        return this.createBuiltin('dict.clear', () => {
          dict.entries.clear();
          return null;
        });
      default:
        throw new PyError('AttributeError', `'dict' object has no attribute '${attr}'`, line);
    }
  }

  private getSetMethod(s: PySet, attr: string, line: number): PyBuiltin {
    switch (attr) {
      case 'add':
        return this.createBuiltin('set.add', (a) => {
          s.entries.set(keyHash(a[0]), a[0]);
          return null;
        });
      case 'discard':
        return this.createBuiltin('set.discard', (a) => {
          s.entries.delete(keyHash(a[0]));
          return null;
        });
      case 'remove':
        return this.createBuiltin('set.remove', (a, _kw, l) => {
          const k = keyHash(a[0]);
          if (!s.entries.has(k)) throw new PyError('KeyError', pyRepr(a[0]), l);
          s.entries.delete(k);
          return null;
        });
      case 'union':
        return this.createBuiltin('set.union', (a, _kw, l) =>
          makeSet([...s.entries.values(), ...toIterable(a[0], l)]),
        );
      case 'intersection':
        return this.createBuiltin('set.intersection', (a, _kw, l) => {
          const otherKeys = new Set(toIterable(a[0], l).map(keyHash));
          return makeSet(
            Array.from(s.entries.entries())
              .filter(([k]) => otherKeys.has(k))
              .map(([, v]) => v),
          );
        });
      case 'clear':
        return this.createBuiltin('set.clear', () => {
          s.entries.clear();
          return null;
        });
      default:
        throw new PyError('AttributeError', `'set' object has no attribute '${attr}'`, line);
    }
  }
}

export function runLocalPython(code: string, stdin = ''): TerminalExecutionResult {
  const start = performance.now();
  const lines = code.replace(/\r\n/g, '\n').split('\n');

  try {
    const tokens = tokenize(code);
    const parser = new Parser(tokens);
    const ast = parser.parseProgram();
    const interpreter = new Interpreter(stdin);
    const stdout = interpreter.run(ast);
    const durationMs = Math.max(1, Math.round(performance.now() - start));

    return {
      stdout,
      stderr: '',
      exitCode: 0,
      durationMs,
      engine: 'local-python',
      ranAt: new Date().toISOString(),
    };
  } catch (err) {
    const durationMs = Math.max(1, Math.round(performance.now() - start));
    if (err instanceof PyError) {
      const codeLine = lines[Math.max(0, err.line - 1)] ?? '';
      const formatted = [
        'Traceback (most recent call last):',
        `  File "main.py", line ${err.line}, in <module>`,
        codeLine ? `    ${codeLine.trim()}` : '',
        `${err.pyType}: ${err.message}`,
      ]
        .filter(Boolean)
        .join('\n');
      return {
        stdout: '',
        stderr: formatted,
        exitCode: 1,
        durationMs,
        engine: 'local-python',
        ranAt: new Date().toISOString(),
      };
    }

    return {
      stdout: '',
      stderr: `RuntimeError: ${err instanceof Error ? err.message : String(err)}`,
      exitCode: 1,
      durationMs,
      engine: 'local-python',
      ranAt: new Date().toISOString(),
    };
  }
}
