/**
 * Parses the prefix of a JSON document that is still streaming in, so the UI
 * can show walls as the model writes them. The result is the largest value
 * the prefix determines:
 *
 * - a string, number or literal cut mid-token is dropped, so a half-written
 *   id such as `"w"` (on its way to `"w12"`) never appears;
 * - open arrays and objects are closed, keeping their complete members.
 *
 * Returns `undefined` when nothing usable has arrived yet. Callers must
 * still validate the value: a partial object usually misses required fields.
 */
export function parsePartialJson(text: string): unknown {
  const parser = new PartialParser(text);
  parser.skipWs();
  if (parser.done()) return undefined;
  const result = parser.value();
  return result.ok ? result.value : undefined;
}

type Parsed = { ok: true; value: unknown; complete: boolean } | { ok: false };

class PartialParser {
  private i = 0;
  constructor(private readonly s: string) {}

  done(): boolean {
    return this.i >= this.s.length;
  }

  skipWs(): void {
    while (this.i < this.s.length && /\s/.test(this.s[this.i]!)) this.i++;
  }

  value(): Parsed {
    this.skipWs();
    if (this.done()) return { ok: false };
    const c = this.s[this.i]!;
    if (c === "{") return this.object();
    if (c === "[") return this.array();
    if (c === '"') return this.string();
    return this.scalar();
  }

  private object(): Parsed {
    this.i++;
    const out: Record<string, unknown> = {};
    for (;;) {
      this.skipWs();
      if (this.done()) return { ok: true, value: out, complete: false };
      if (this.s[this.i] === "}") {
        this.i++;
        return { ok: true, value: out, complete: true };
      }
      if (this.s[this.i] === ",") {
        this.i++;
        continue;
      }
      const key = this.string();
      if (!key.ok || !key.complete) return { ok: true, value: out, complete: false };
      this.skipWs();
      if (this.s[this.i] !== ":") return { ok: true, value: out, complete: false };
      this.i++;
      const val = this.value();
      if (val.ok && (val.complete || isContainer(val.value))) out[key.value as string] = val.value;
      if (!val.ok || !val.complete) return { ok: true, value: out, complete: false };
    }
  }

  private array(): Parsed {
    this.i++;
    const out: unknown[] = [];
    for (;;) {
      this.skipWs();
      if (this.done()) return { ok: true, value: out, complete: false };
      if (this.s[this.i] === "]") {
        this.i++;
        return { ok: true, value: out, complete: true };
      }
      if (this.s[this.i] === ",") {
        this.i++;
        continue;
      }
      const val = this.value();
      if (val.ok && (val.complete || isContainer(val.value))) out.push(val.value);
      if (!val.ok || !val.complete) return { ok: true, value: out, complete: false };
    }
  }

  private string(): Parsed {
    const start = this.i;
    this.i++;
    while (this.i < this.s.length) {
      const c = this.s[this.i]!;
      if (c === "\\") {
        this.i += 2;
        continue;
      }
      if (c === '"') {
        this.i++;
        return { ok: true, value: JSON.parse(this.s.slice(start, this.i)), complete: true };
      }
      this.i++;
    }
    return { ok: true, value: undefined, complete: false };
  }

  private scalar(): Parsed {
    const m = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(this.s.slice(this.i));
    if (!m) return { ok: false };
    const token = m[0];
    const end = this.i + token.length;
    // Complete only when a delimiter follows; at the end of the input, or
    // before a "." or "e", the token may still be growing.
    const complete = end < this.s.length && /[\s,\]}]/.test(this.s[end]!);
    this.i = end;
    return { ok: true, value: complete ? JSON.parse(token) : undefined, complete };
  }
}

function isContainer(value: unknown): boolean {
  return typeof value === "object" && value !== null;
}
