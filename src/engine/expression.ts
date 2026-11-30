import { NoteContext, noteHasLink, noteHasTag, noteInFolder } from './context';

export interface DurationValue {
  readonly __type: 'duration';
  readonly ms: number;
}

function isDuration(val: unknown): val is DurationValue {
  return typeof val === 'object' && val !== null && (val as DurationValue).__type === 'duration';
}

export function parseDuration(input: string): DurationValue {
  const trimmed = input.trim();
  const regex = /^([+-]?\d+(?:\.\d+)?)\s*(y|year|years|M|month|months|w|week|weeks|d|day|days|h|hour|hours|m|min|minute|minutes|s|sec|second|seconds|ms)$/i;
  const match = trimmed.match(regex);
  if (!match) {
    throw new Error(`Invalid duration: "${input}"`);
  }
  const amount = parseFloat(match[1]);
  const rawUnit = match[2];
  const unitLower = rawUnit.toLowerCase();

  let factor = 1;
  if (rawUnit === 'M' || unitLower === 'month' || unitLower === 'months') {
    factor = 30 * 24 * 60 * 60 * 1000;
  } else if (unitLower === 'y' || unitLower === 'year' || unitLower === 'years') {
    factor = 365 * 24 * 60 * 60 * 1000;
  } else if (unitLower === 'w' || unitLower === 'week' || unitLower === 'weeks') {
    factor = 7 * 24 * 60 * 60 * 1000;
  } else if (unitLower === 'd' || unitLower === 'day' || unitLower === 'days') {
    factor = 24 * 60 * 60 * 1000;
  } else if (unitLower === 'h' || unitLower === 'hour' || unitLower === 'hours') {
    factor = 60 * 60 * 1000;
  } else if (unitLower === 'm' || unitLower === 'min' || unitLower === 'minute' || unitLower === 'minutes') {
    factor = 60 * 1000;
  } else if (unitLower === 's' || unitLower === 'sec' || unitLower === 'second' || unitLower === 'seconds') {
    factor = 1000;
  } else {
    factor = 1;
  }

  return { __type: 'duration', ms: amount * factor };
}

export function parseDateValue(input: unknown): Date | null {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Date-only YYYY-MM-DD parsed as local midnight so today() comparisons behave intuitively
  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const d = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 0, 0, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

type TokenType =
  | 'number'
  | 'string'
  | 'regex'
  | 'boolean'
  | 'null'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'lbracket'
  | 'rbracket'
  | 'dot'
  | 'comma'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
  flags?: string;
  pos: number;
}

const IDENT_START = /[\p{L}_$]/u;
const IDENT_PART = /[\p{L}\p{N}_$]/u;

function canStartRegex(prev: Token | undefined): boolean {
  if (!prev) return true;
  return (
    prev.type === 'op' ||
    prev.type === 'lparen' ||
    prev.type === 'lbracket' ||
    prev.type === 'comma'
  );
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    const pos = i;

    // Regex literal when '/' is in value position
    if (ch === '/' && canStartRegex(tokens[tokens.length - 1])) {
      i++;
      let pattern = '';
      let inClass = false;
      let closed = false;
      while (i < input.length) {
        const c = input[i];
        if (c === '\\' && i + 1 < input.length) {
          pattern += c + input[i + 1];
          i += 2;
          continue;
        }
        if (c === '[') inClass = true;
        if (c === ']') inClass = false;
        if (c === '/' && !inClass) {
          closed = true;
          i++;
          break;
        }
        pattern += c;
        i++;
      }
      if (!closed) {
        throw new Error(`Unterminated regex literal at position ${pos}`);
      }
      let flags = '';
      while (i < input.length && /[a-z]/i.test(input[i])) {
        flags += input[i];
        i++;
      }
      tokens.push({ type: 'regex', value: pattern, flags, pos });
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      let closed = false;
      while (i < input.length) {
        const c = input[i];
        if (c === '\\' && i + 1 < input.length) {
          const next = input[i + 1];
          if (next === 'n') str += '\n';
          else if (next === 't') str += '\t';
          else if (next === 'r') str += '\r';
          else str += next;
          i += 2;
          continue;
        }
        if (c === quote) {
          closed = true;
          i++;
          break;
        }
        str += c;
        i++;
      }
      if (!closed) {
        throw new Error(`Unterminated string literal at position ${pos}`);
      }
      tokens.push({ type: 'string', value: str, pos });
      continue;
    }

    // Number literal
    if (/\d/.test(ch) || (ch === '.' && i + 1 < input.length && /\d/.test(input[i + 1]))) {
      let num = '';
      let hasDot = false;
      while (i < input.length) {
        const c = input[i];
        if (/\d/.test(c)) {
          num += c;
          i++;
        } else if (c === '.' && !hasDot) {
          hasDot = true;
          num += c;
          i++;
        } else {
          break;
        }
      }
      tokens.push({ type: 'number', value: num, pos });
      continue;
    }

    // Two-character operators
    const two = input.slice(i, i + 2);
    if (['==', '!=', '>=', '<=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'op', value: two, pos });
      i += 2;
      continue;
    }

    // Single-character punctuation & operators
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch, pos });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch, pos });
      i++;
      continue;
    }
    if (ch === '[') {
      tokens.push({ type: 'lbracket', value: ch, pos });
      i++;
      continue;
    }
    if (ch === ']') {
      tokens.push({ type: 'rbracket', value: ch, pos });
      i++;
      continue;
    }
    if (ch === '.') {
      tokens.push({ type: 'dot', value: ch, pos });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch, pos });
      i++;
      continue;
    }
    if (['!', '>', '<', '+', '-', '*', '/'].includes(ch)) {
      tokens.push({ type: 'op', value: ch, pos });
      i++;
      continue;
    }

    // Identifiers and keywords
    if (IDENT_START.test(ch)) {
      let ident = '';
      while (i < input.length && IDENT_PART.test(input[i])) {
        ident += input[i];
        i++;
      }
      if (ident === 'true' || ident === 'false') {
        tokens.push({ type: 'boolean', value: ident, pos });
      } else if (ident === 'null') {
        tokens.push({ type: 'null', value: ident, pos });
      } else {
        tokens.push({ type: 'ident', value: ident, pos });
      }
      continue;
    }

    throw new Error(`Unexpected character "${ch}" at position ${pos}`);
  }

  tokens.push({ type: 'eof', value: '', pos: input.length });
  return tokens;
}

type AstNode =
  | { type: 'literal'; value: unknown }
  | { type: 'ident'; name: string }
  | { type: 'unary'; op: string; arg: AstNode }
  | { type: 'binary'; op: string; left: AstNode; right: AstNode }
  | { type: 'member'; object: AstNode; property: string }
  | { type: 'index'; object: AstNode; index: AstNode }
  | { type: 'call'; callee: AstNode; args: AstNode[] };

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private expect(type: TokenType, msg: string): Token {
    const tok = this.peek();
    if (tok.type !== type) {
      throw new Error(`${msg} (found "${tok.value || tok.type}" at position ${tok.pos})`);
    }
    return this.consume();
  }

  parse(): AstNode {
    const expr = this.parseOr();
    if (this.peek().type !== 'eof') {
      const tok = this.peek();
      throw new Error(`Unexpected token "${tok.value}" at position ${tok.pos}`);
    }
    return expr;
  }

  private parseOr(): AstNode {
    let left = this.parseAnd();
    while (this.peek().type === 'op' && this.peek().value === '||') {
      this.consume();
      const right = this.parseAnd();
      left = { type: 'binary', op: '||', left, right };
    }
    return left;
  }

  private parseAnd(): AstNode {
    let left = this.parseEquality();
    while (this.peek().type === 'op' && this.peek().value === '&&') {
      this.consume();
      const right = this.parseEquality();
      left = { type: 'binary', op: '&&', left, right };
    }
    return left;
  }

  private parseEquality(): AstNode {
    let left = this.parseComparison();
    while (this.peek().type === 'op' && (this.peek().value === '==' || this.peek().value === '!=')) {
      const op = this.consume().value;
      const right = this.parseComparison();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseComparison(): AstNode {
    let left = this.parseAdditive();
    while (
      this.peek().type === 'op' &&
      ['>', '>=', '<', '<='].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseAdditive();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseAdditive(): AstNode {
    let left = this.parseMultiplicative();
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.consume().value;
      const right = this.parseMultiplicative();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseMultiplicative(): AstNode {
    let left = this.parseUnary();
    while (this.peek().type === 'op' && (this.peek().value === '*' || this.peek().value === '/')) {
      const op = this.consume().value;
      const right = this.parseUnary();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseUnary(): AstNode {
    if (this.peek().type === 'op' && (this.peek().value === '!' || this.peek().value === '-')) {
      const op = this.consume().value;
      const arg = this.parseUnary();
      return { type: 'unary', op, arg };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): AstNode {
    let node = this.parsePrimary();
    while (true) {
      if (this.peek().type === 'dot') {
        this.consume();
        const prop = this.expect('ident', 'Expected property name after "."');
        node = { type: 'member', object: node, property: prop.value };
      } else if (this.peek().type === 'lbracket') {
        this.consume();
        const idx = this.parseOr();
        this.expect('rbracket', 'Expected "]"');
        node = { type: 'index', object: node, index: idx };
      } else if (this.peek().type === 'lparen') {
        this.consume();
        const args: AstNode[] = [];
        if (this.peek().type !== 'rparen') {
          args.push(this.parseOr());
          while (this.peek().type === 'comma') {
            this.consume();
            args.push(this.parseOr());
          }
        }
        this.expect('rparen', 'Expected ")" after arguments');
        node = { type: 'call', callee: node, args };
      } else {
        break;
      }
    }
    return node;
  }

  private parsePrimary(): AstNode {
    const tok = this.peek();
    if (tok.type === 'number') {
      this.consume();
      return { type: 'literal', value: Number(tok.value) };
    }
    if (tok.type === 'string') {
      this.consume();
      return { type: 'literal', value: tok.value };
    }
    if (tok.type === 'boolean') {
      this.consume();
      return { type: 'literal', value: tok.value === 'true' };
    }
    if (tok.type === 'null') {
      this.consume();
      return { type: 'literal', value: null };
    }
    if (tok.type === 'regex') {
      this.consume();
      return { type: 'literal', value: new RegExp(tok.value, tok.flags) };
    }
    if (tok.type === 'ident') {
      this.consume();
      return { type: 'ident', name: tok.value };
    }
    if (tok.type === 'lparen') {
      this.consume();
      const expr = this.parseOr();
      this.expect('rparen', 'Expected ")"');
      return expr;
    }
    throw new Error(`Unexpected token "${tok.value || tok.type}" at position ${tok.pos}`);
  }
}

const FILE_NAMESPACE = Symbol('file-namespace');
const NOTE_NAMESPACE = Symbol('note-namespace');

interface FileObjectProxy {
  readonly [FILE_NAMESPACE]: true;
  readonly ctx: NoteContext;
}

interface NoteObjectProxy {
  readonly [NOTE_NAMESPACE]: true;
  readonly ctx: NoteContext;
}

function isFileProxy(val: unknown): val is FileObjectProxy {
  return typeof val === 'object' && val !== null && FILE_NAMESPACE in val;
}

function isNoteProxy(val: unknown): val is NoteObjectProxy {
  return typeof val === 'object' && val !== null && NOTE_NAMESPACE in val;
}

function getPropertyCaseInsensitive(props: Record<string, unknown>, name: string): unknown {
  if (name in props) return props[name];
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(props)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function getFileMember(ctx: NoteContext, prop: string): unknown {
  switch (prop) {
    case 'name':
      return ctx.file.name;
    case 'basename':
      return ctx.file.basename;
    case 'path':
      return ctx.file.path;
    case 'folder':
      return ctx.file.folder;
    case 'ext':
      return ctx.file.ext;
    case 'size':
      return ctx.file.size;
    case 'ctime':
      return new Date(ctx.file.ctime);
    case 'mtime':
      return new Date(ctx.file.mtime);
    case 'tags':
      return ctx.file.tags;
    case 'links':
      return ctx.file.links;
    case 'embeds':
      return ctx.file.embeds;
    case 'properties':
      return ctx.properties;
    default:
      return undefined;
  }
}

function formatDate(d: Date, fmt: string): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return fmt
    .replace(/YYYY/g, String(d.getFullYear()))
    .replace(/MM/g, pad(d.getMonth() + 1))
    .replace(/DD/g, pad(d.getDate()))
    .replace(/HH/g, pad(d.getHours()))
    .replace(/mm/g, pad(d.getMinutes()))
    .replace(/ss/g, pad(d.getSeconds()));
}

function areEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if ((left === null || left === undefined) && (right === null || right === undefined)) {
    return true;
  }
  if (left instanceof Date || right instanceof Date) {
    const ld = parseDateValue(left);
    const rd = parseDateValue(right);
    if (ld && rd) return ld.getTime() === rd.getTime();
    return false;
  }
  if (typeof left === 'number' && typeof right === 'string' && right.trim() !== '') {
    return left === Number(right);
  }
  if (typeof right === 'number' && typeof left === 'string' && left.trim() !== '') {
    return Number(left) === right;
  }
  return false;
}

function compareValues(left: unknown, right: unknown): number | null {
  if (left instanceof Date || right instanceof Date) {
    const ld = parseDateValue(left);
    const rd = parseDateValue(right);
    if (!ld || !rd) return null;
    return ld.getTime() - rd.getTime();
  }
  if (isDuration(left) && isDuration(right)) {
    return left.ms - right.ms;
  }
  if (typeof left === 'number' && typeof right === 'number') {
    return left - right;
  }
  if (typeof left === 'string' && typeof right === 'string') {
    return left.localeCompare(right);
  }
  const ln = Number(left);
  const rn = Number(right);
  if (!Number.isNaN(ln) && !Number.isNaN(rn) && left !== null && right !== null && left !== '' && right !== '') {
    return ln - rn;
  }
  return null;
}

function evalMember(obj: unknown, prop: string): unknown {
  if (obj === null || obj === undefined) return undefined;

  if (isFileProxy(obj)) {
    return getFileMember(obj.ctx, prop);
  }
  if (isNoteProxy(obj)) {
    return getPropertyCaseInsensitive(obj.ctx.properties, prop);
  }
  if (isDuration(obj)) {
    switch (prop) {
      case 'milliseconds':
        return obj.ms;
      case 'seconds':
        return obj.ms / 1000;
      case 'minutes':
        return obj.ms / (60 * 1000);
      case 'hours':
        return obj.ms / (60 * 60 * 1000);
      case 'days':
        return obj.ms / (24 * 60 * 60 * 1000);
      default:
        return undefined;
    }
  }
  if (obj instanceof Date) {
    switch (prop) {
      case 'year':
        return obj.getFullYear();
      case 'month':
        return obj.getMonth() + 1;
      case 'day':
        return obj.getDate();
      case 'hour':
        return obj.getHours();
      case 'minute':
        return obj.getMinutes();
      case 'second':
        return obj.getSeconds();
      default:
        return undefined;
    }
  }
  if (typeof obj === 'string' || Array.isArray(obj)) {
    if (prop === 'length') return obj.length;
  }
  if (typeof obj === 'object') {
    return getPropertyCaseInsensitive(obj as Record<string, unknown>, prop);
  }
  return undefined;
}

function evalMethodCall(obj: unknown, method: string, args: unknown[]): unknown {
  if (isFileProxy(obj)) {
    switch (method) {
      case 'hasTag':
        return args.some((a) => typeof a === 'string' && noteHasTag(obj.ctx.file.tags, a));
      case 'inFolder':
        return typeof args[0] === 'string' && noteInFolder(obj.ctx.file.folder, args[0]);
      case 'hasLink':
        return typeof args[0] === 'string' && noteHasLink(obj.ctx.file.links, args[0]);
      default:
        throw new Error(`Unknown file method: file.${method}()`);
    }
  }

  if (obj instanceof RegExp) {
    if (method === 'matches') {
      return typeof args[0] === 'string' && obj.test(args[0]);
    }
    throw new Error(`Unknown RegExp method: ${method}()`);
  }

  if (obj instanceof Date) {
    if (method === 'format') {
      return formatDate(obj, String(args[0] ?? 'YYYY-MM-DD'));
    }
    throw new Error(`Unknown Date method: ${method}()`);
  }

  if (typeof obj === 'number') {
    switch (method) {
      case 'round': {
        const digits = typeof args[0] === 'number' ? args[0] : 0;
        const factor = Math.pow(10, digits);
        return Math.round(obj * factor) / factor;
      }
      case 'floor':
        return Math.floor(obj);
      case 'ceil':
        return Math.ceil(obj);
      case 'abs':
        return Math.abs(obj);
      case 'toFixed':
        return obj.toFixed(typeof args[0] === 'number' ? args[0] : 0);
      case 'toString':
        return String(obj);
      default:
        throw new Error(`Unknown Number method: ${method}()`);
    }
  }

  if (typeof obj === 'string') {
    switch (method) {
      case 'contains':
        return obj.toLowerCase().includes(String(args[0] ?? '').toLowerCase());
      case 'containsAll':
        return args.every((a) => obj.toLowerCase().includes(String(a ?? '').toLowerCase()));
      case 'containsAny':
        return args.some((a) => obj.toLowerCase().includes(String(a ?? '').toLowerCase()));
      case 'startsWith':
        return obj.toLowerCase().startsWith(String(args[0] ?? '').toLowerCase());
      case 'endsWith':
        return obj.toLowerCase().endsWith(String(args[0] ?? '').toLowerCase());
      case 'lower':
        return obj.toLowerCase();
      case 'upper':
        return obj.toUpperCase();
      case 'trim':
        return obj.trim();
      case 'isEmpty':
        return obj.trim().length === 0;
      case 'matches': {
        const arg = args[0];
        if (arg instanceof RegExp) return arg.test(obj);
        return new RegExp(String(arg ?? '')).test(obj);
      }
      default:
        throw new Error(`Unknown String method: ${method}()`);
    }
  }

  if (Array.isArray(obj)) {
    const containsOne = (target: unknown) =>
      obj.some((item) => {
        if (typeof item === 'string' && typeof target === 'string') {
          return item.toLowerCase() === target.toLowerCase();
        }
        return areEqual(item, target);
      });
    switch (method) {
      case 'contains':
        return containsOne(args[0]);
      case 'containsAll':
        return args.every((a) => containsOne(a));
      case 'containsAny':
        return args.some((a) => containsOne(a));
      case 'isEmpty':
        return obj.length === 0;
      case 'join':
        return obj.join(String(args[0] ?? ','));
      default:
        throw new Error(`Unknown List method: ${method}()`);
    }
  }

  if (obj === null || obj === undefined) {
    if (method === 'isEmpty') return true;
    return false;
  }

  throw new Error(`Cannot call method "${method}" on value of type ${typeof obj}`);
}

function evalGlobalFunction(name: string, args: unknown[], now: Date): unknown {
  switch (name) {
    case 'now':
      return new Date(now.getTime());
    case 'today':
      return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    case 'date':
      return parseDateValue(args[0]);
    case 'duration':
      return parseDuration(String(args[0] ?? ''));
    case 'if':
      return args[0] ? args[1] : args.length >= 3 ? args[2] : null;
    case 'number':
      return Number(args[0]);
    case 'string':
      return args[0] === null || args[0] === undefined ? '' : String(args[0]);
    default:
      throw new Error(`Unknown function: ${name}()`);
  }
}

function evalAst(node: AstNode, ctx: NoteContext, now: Date): unknown {
  switch (node.type) {
    case 'literal':
      return node.value;

    case 'ident':
      if (node.name === 'file') {
        const proxy: FileObjectProxy = { [FILE_NAMESPACE]: true, ctx };
        return proxy;
      }
      if (node.name === 'note') {
        const proxy: NoteObjectProxy = { [NOTE_NAMESPACE]: true, ctx };
        return proxy;
      }
      return getPropertyCaseInsensitive(ctx.properties, node.name);

    case 'unary': {
      const val = evalAst(node.arg, ctx, now);
      if (node.op === '!') return !val;
      if (node.op === '-') return -Number(val);
      return val;
    }

    case 'binary': {
      if (node.op === '&&') {
        const left = evalAst(node.left, ctx, now);
        return left ? evalAst(node.right, ctx, now) : left;
      }
      if (node.op === '||') {
        const left = evalAst(node.left, ctx, now);
        return left ? left : evalAst(node.right, ctx, now);
      }

      const left = evalAst(node.left, ctx, now);
      const right = evalAst(node.right, ctx, now);

      switch (node.op) {
        case '==':
          return areEqual(left, right);
        case '!=':
          return !areEqual(left, right);
        case '>': {
          const cmp = compareValues(left, right);
          return cmp !== null && cmp > 0;
        }
        case '>=': {
          const cmp = compareValues(left, right);
          return cmp !== null && cmp >= 0;
        }
        case '<': {
          const cmp = compareValues(left, right);
          return cmp !== null && cmp < 0;
        }
        case '<=': {
          const cmp = compareValues(left, right);
          return cmp !== null && cmp <= 0;
        }
        case '+': {
          if (left instanceof Date) {
            const dur = isDuration(right) ? right : parseDuration(String(right));
            return new Date(left.getTime() + dur.ms);
          }
          if (typeof left === 'string' || typeof right === 'string') {
            return String(left ?? '') + String(right ?? '');
          }
          return Number(left) + Number(right);
        }
        case '-': {
          if (left instanceof Date && right instanceof Date) {
            return { __type: 'duration', ms: left.getTime() - right.getTime() } satisfies DurationValue;
          }
          if (left instanceof Date) {
            const dur = isDuration(right) ? right : parseDuration(String(right));
            return new Date(left.getTime() - dur.ms);
          }
          return Number(left) - Number(right);
        }
        case '*':
          return Number(left) * Number(right);
        case '/':
          return Number(left) / Number(right);
        default:
          return false;
      }
    }

    case 'member': {
      const obj = evalAst(node.object, ctx, now);
      return evalMember(obj, node.property);
    }

    case 'index': {
      const obj = evalAst(node.object, ctx, now);
      const idx = evalAst(node.index, ctx, now);
      if (isNoteProxy(obj)) {
        return getPropertyCaseInsensitive(obj.ctx.properties, String(idx));
      }
      if (Array.isArray(obj) && typeof idx === 'number') {
        return obj[idx];
      }
      if (obj && typeof obj === 'object') {
        return getPropertyCaseInsensitive(obj as Record<string, unknown>, String(idx));
      }
      return undefined;
    }

    case 'call': {
      const args = node.args.map((a) => evalAst(a, ctx, now));
      if (node.callee.type === 'ident') {
        return evalGlobalFunction(node.callee.name, args, now);
      }
      if (node.callee.type === 'member') {
        const obj = evalAst(node.callee.object, ctx, now);
        return evalMethodCall(obj, node.callee.property, args);
      }
      throw new Error('Invalid function call target');
    }
  }
}

const astCache = new Map<string, AstNode>();

export function parseExpression(expr: string): AstNode {
  const cached = astCache.get(expr);
  if (cached) return cached;
  const tokens = tokenize(expr);
  const ast = new Parser(tokens).parse();
  if (astCache.size > 500) {
    astCache.clear();
  }
  astCache.set(expr, ast);
  return ast;
}

export function validateExpression(expr: string): { valid: boolean; error?: string } {
  const trimmed = expr.trim();
  if (!trimmed) {
    return { valid: false, error: 'Expression cannot be empty' };
  }
  try {
    parseExpression(trimmed);
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function evaluateExpression(expr: string, ctx: NoteContext, now = new Date()): boolean {
  const trimmed = expr.trim();
  if (!trimmed) return false;
  try {
    const ast = parseExpression(trimmed);
    return Boolean(evalAst(ast, ctx, now));
  } catch {
    return false;
  }
}
