// Xojo runtime semantics for the transpiled Mauerwerker engine (engine.js).
// Mirrors tests/harness/Engine/Runtime/*.cs (XRt, XArray, XDictionary, XFormat, XSystem) function by
// function, so the web version computes exactly what the desktop app (and the .NET test harness) computes.
// Integer and Double are both JS numbers; every place where Xojo converts or truncates goes through XRt.

// ------------------------------------------------------------------ exceptions
export class XRuntimeException extends Error {
  constructor(message) { super(message ?? ""); this.name = "RuntimeException"; }
}
export class XOutOfBoundsException extends XRuntimeException {
  constructor(message) { super(message); this.name = "OutOfBoundsException"; }
}
export class XNilObjectException extends XRuntimeException {
  constructor(message) { super(message); this.name = "NilObjectException"; }
}
export class XKeyNotFoundException extends XRuntimeException {
  constructor(message) { super(message); this.name = "KeyNotFoundException"; }
}
export class XIllegalCastException extends XRuntimeException {
  constructor(message) { super(message); this.name = "IllegalCastException"; }
}
export class XUnsupportedOperationException extends XRuntimeException {
  constructor(message) { super(message); this.name = "UnsupportedOperationException"; }
}
export class XTypeMismatchException extends XRuntimeException {
  constructor(message) { super(message); this.name = "TypeMismatchException"; }
}

// ------------------------------------------------------------------ references (ByRef parameters)
class RefL {
  constructor(get, set) { this.get = get; this.set = set; }
  get v() { return this.get(); }
  set v(x) { this.set(x); }
}
class RefF {
  constructor(obj, key) { this.o = obj; this.k = key; }
  get v() { return this.o[this.k]; }
  set v(x) { this.o[this.k] = x; }
}
class RefA {
  constructor(arr, i) { this.a = arr; this.i = i; }
  get v() { return this.a[this.i]; }
  set v(x) { this.a[this.i] = x; }
}
class Box {
  constructor(v) { this.v = v; }
}

// ------------------------------------------------------------------ helpers
const MIN_LONG = -9223372036854775808;

function isNum(o) { return typeof o === "number"; }
function upper(s) { return (s ?? "").toUpperCase(); }

function cmpNum(x, y) {
  // Comparer<double>.Default: NaN sorts before everything, NaN == NaN.
  if (x < y) return -1;
  if (x > y) return 1;
  if (x === y) return 0;
  const nx = Number.isNaN(x), ny = Number.isNaN(y);
  if (nx && ny) return 0;
  return nx ? -1 : 1;
}

function cmpStrCI(a, b) {
  const A = upper(a), B = upper(b);
  return A < B ? -1 : A > B ? 1 : 0;
}

// ------------------------------------------------------------------ XRt
export const XRt = {
  // numbers
  D2I(d) {
    if (Number.isNaN(d) || d >= 9223372036854775808 || d < -9223372036854775808) {
      XDiagnostics.DoubleToIntegerOutOfRange++;
      return MIN_LONG;
    }
    return Math.trunc(d) + 0;
  },
  /** Xojo Round: half away from zero. */
  Round(d) {
    if (!Number.isFinite(d)) return d;
    const r = Math.round(Math.abs(d));
    return d < 0 ? -r : r;
  },
  IntDiv(a, b) {
    if (b === 0) throw new XRuntimeException("Integer division by zero");
    if (b === -1) return -a + 0;
    return Math.trunc(a / b) + 0;
  },
  IntMod(a, b) {
    if (b === 0) throw new XRuntimeException("Mod by zero");
    if (b === -1) return 0;
    return (a % b) + 0;
  },
  Max(...v) { let m = v[0]; for (let i = 1; i < v.length; i++) if (v[i] > m) m = v[i]; return m; },
  Min(...v) { let m = v[0]; for (let i = 1; i < v.length; i++) if (v[i] < m) m = v[i]; return m; },
  Sign(d) { return d > 0 ? 1 : d < 0 ? -1 : 0; },

  StrInt(v) { return String(v + 0); },
  /** Xojo Str(Double): up to 7 significant digits (same approximation as the C# runtime, "G7"). */
  StrDbl(d) {
    if (Number.isNaN(d)) return "NaN";
    if (d === Infinity) return "INF";
    if (d === -Infinity) return "-INF";
    if (d === Math.floor(d) && Math.abs(d) < 1e15) return String(Math.trunc(d) + 0);
    const ex = d.toExponential(6); // d.dddddde±x, exact rounding like .NET G7
    const eIdx = ex.indexOf("e");
    const exp = parseInt(ex.substring(eIdx + 1), 10);
    if (exp >= 7 || exp < -5) {
      let mant = ex.substring(0, eIdx);
      if (mant.indexOf(".") >= 0) mant = mant.replace(/0+$/, "").replace(/\.$/, "");
      return mant + "e" + (exp >= 0 ? "+" : "-") + Math.abs(exp);
    }
    let s = d.toPrecision(7);
    if (s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, "");
    return s;
  },
  StrBool(b) { return b ? "True" : "False"; },

  /** Xojo Val: parses a leading number ("." decimal separator), 0 if none. */
  Val(s) {
    if (s == null || s.length === 0) return 0.0;
    let i = 0;
    while (i < s.length && (s[i] === " " || s[i] === "\t")) i++;
    if (i + 1 < s.length && s[i] === "&" && (s[i + 1] === "h" || s[i + 1] === "H")) {
      let j = i + 2, v = 0;
      while (j < s.length && /[0-9a-fA-F]/.test(s[j])) { v = v * 16 + parseInt(s[j], 16); j++; }
      return v;
    }
    const start = i;
    if (i < s.length && (s[i] === "+" || s[i] === "-")) i++;
    let digits = 0;
    while (i < s.length && s[i] >= "0" && s[i] <= "9") { i++; digits++; }
    if (i < s.length && s[i] === ".") { i++; while (i < s.length && s[i] >= "0" && s[i] <= "9") { i++; digits++; } }
    if (digits === 0) return 0.0;
    let end = i;
    if (i < s.length && (s[i] === "e" || s[i] === "E")) {
      let k = i + 1;
      if (k < s.length && (s[k] === "+" || s[k] === "-")) k++;
      let ed = 0;
      while (k < s.length && s[k] >= "0" && s[k] <= "9") { k++; ed++; }
      if (ed > 0) end = k;
    }
    return parseFloat(s.substring(start, end));
  },
  ToInteger(s) { return XRt.D2I(XRt.Val(s)); },
  IsNumeric(o) {
    if (typeof o === "number") return true;
    if (typeof o === "string") { const t = o.trim(); return t.length > 0 && /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t); }
    return false;
  },

  // strings (Xojo: case-insensitive)
  StrEq(a, b) {
    a = a ?? ""; b = b ?? "";
    if (a === b) return true;
    if (a.length !== b.length) return false;
    return a.toUpperCase() === b.toUpperCase();
  },
  StrCmp(a, b) { return cmpStrCI(a, b); },
  Trim(s) { return (s ?? "").trim(); },
  TrimLeft(s) { return (s ?? "").trimStart(); },
  TrimRight(s) { return (s ?? "").trimEnd(); },
  Lowercase(s) { return (s ?? "").toLowerCase(); },
  Uppercase(s) { return (s ?? "").toUpperCase(); },
  Titlecase(s) { return (s ?? "").toLowerCase().replace(/(^|[^\p{L}\p{N}'])(\p{L})/gu, (m, p, c) => p + c.toUpperCase()); },
  Length(s) { return (s ?? "").length; },
  Bytes(s) { return new TextEncoder().encode(s ?? "").length; },
  Middle(s, start, length) {
    s = s ?? "";
    if (start < 0) start = 0;
    if (start >= s.length) return "";
    const avail = s.length - start;
    if (length < 0 || length > avail) length = avail;
    return s.substr(start, length);
  },
  Mid1(s, start, length) { return XRt.Middle(s, start - 1, length); },
  Left(s, n) { s = s ?? ""; if (n <= 0) return ""; return n >= s.length ? s : s.substring(0, n); },
  Right(s, n) { s = s ?? ""; if (n <= 0) return ""; return n >= s.length ? s : s.substring(s.length - n); },
  IndexOf(s, find) { return XRt.IndexOf3(s, 0, find); },
  IndexOf3(s, start, find) {
    s = s ?? ""; find = find ?? "";
    if (find.length === 0) return -1;
    if (start < 0) start = 0;
    if (start >= s.length) return -1;
    return upper(s).indexOf(upper(find), start);
  },
  BeginsWith(s, x) { return upper(s).startsWith(upper(x)); },
  EndsWith(s, x) { return upper(s).endsWith(upper(x)); },
  Contains(s, x) { return upper(s).indexOf(upper(x)) >= 0; },
  Replace(s, oldValue, newValue) {
    s = s ?? "";
    if (!oldValue) return s;
    const i = upper(s).indexOf(upper(oldValue));
    if (i < 0) return s;
    return s.substring(0, i) + (newValue ?? "") + s.substring(i + oldValue.length);
  },
  ReplaceAll(s, oldValue, newValue) {
    s = s ?? "";
    if (!oldValue) return s;
    const U = upper(s), O = upper(oldValue);
    let out = "", pos = 0;
    for (;;) {
      const i = U.indexOf(O, pos);
      if (i < 0) { out += s.substring(pos); break; }
      out += s.substring(pos, i) + (newValue ?? "");
      pos = i + oldValue.length;
    }
    return out;
  },
  Split(s, sep) {
    s = s ?? "";
    const r = new XArray("s");
    if (!sep) { for (const c of s) r.a.push(c); return r; }
    const U = upper(s), S = upper(sep);
    let pos = 0;
    for (;;) {
      const i = U.indexOf(S, pos);
      if (i < 0) { r.a.push(s.substring(pos)); break; }
      r.a.push(s.substring(pos, i));
      pos = i + sep.length;
    }
    return r;
  },
  Join(parts, sep) { return parts.a.join(sep ?? ""); },
  CountFields(s, sep) { return XRt.Split(s, sep).Count; },
  NthField(s, sep, n) {
    const parts = XRt.Split(s, sep);
    if (n < 1 || n > parts.Count) return "";
    return parts.a[n - 1];
  },
  Chr(cp) { return String.fromCodePoint(cp); },
  Asc(s) { return s ? s.codePointAt(0) : 0; },

  // variants
  VarToDouble(o) {
    if (o == null) return 0.0;
    if (typeof o === "number") return o;
    if (typeof o === "boolean") return o ? 1.0 : 0.0;
    if (typeof o === "string") return XRt.Val(o);
    throw new XTypeMismatchException("Variant cannot be converted to Double");
  },
  VarToLong(o) {
    if (o == null) return 0;
    if (typeof o === "number") return XRt.D2I(o);
    if (typeof o === "boolean") return o ? 1 : 0;
    if (typeof o === "string") return XRt.D2I(XRt.Val(o));
    throw new XTypeMismatchException("Variant cannot be converted to Integer");
  },
  VarToStr(o) {
    if (o == null) return "";
    if (typeof o === "string") return o;
    if (typeof o === "number") return Number.isInteger(o) ? XRt.StrInt(o) : XRt.StrDbl(o);
    if (typeof o === "boolean") return XRt.StrBool(o);
    throw new XTypeMismatchException("Variant cannot be converted to String");
  },
  VarToBool(o) {
    if (o == null) return false;
    if (typeof o === "boolean") return o;
    if (typeof o === "number") return o !== 0;
    if (typeof o === "string") return XRt.StrEq(o.trim(), "true") || (XRt.IsNumeric(o) && XRt.Val(o) !== 0.0);
    throw new XTypeMismatchException("Variant cannot be converted to Boolean");
  },
  VarCompare(a, b) {
    if (a == null && b == null) return 0;
    if (isNum(a) && isNum(b)) return cmpNum(a, b);
    if (typeof a === "string" && typeof b === "string") return cmpStrCI(a, b);
    if (typeof a === "string" && isNum(b)) return cmpNum(XRt.VarToDouble(a), b);
    if (isNum(a) && typeof b === "string") return cmpNum(a, XRt.VarToDouble(b));
    if (typeof a === "boolean" && typeof b === "boolean") return a === b ? 0 : (a ? 1 : -1);
    return a === b ? 0 : 1;
  },
  VarAdd(a, b) {
    if (typeof a === "string" && typeof b === "string") return a + b;
    if (isNum(a) && isNum(b)) return a + b;
    if (typeof a === "string" || typeof b === "string") return XRt.VarToStr(a) + XRt.VarToStr(b);
    throw new XTypeMismatchException("Variant + on incompatible types");
  },

  // exceptions / misc
  ExceptionMessage(e) { return e ? (e.message ?? "") : ""; },
  ExceptionErrorNumber(e) { return 0; },
  TranspileError(message) { throw new XRuntimeException("Transpile error: " + message); },
  Cast(v, cls) {
    if (v == null) return null;
    if (!(v instanceof cls)) throw new XIllegalCastException("Cannot cast to " + cls.name);
    return v;
  },

  // ByRef support
  Ref(get, set) { return new RefL(get, set); },
  RefF(obj, key) {
    if (obj == null) throw new XNilObjectException("ByRef field of Nil");
    return new RefF(obj, key);
  },
  Box(v) { return new Box(v); },
};

// ------------------------------------------------------------------ XArray
const DEFAULTS = { n: 0, b: false, s: "", v: null, o: null };

/** Xojo array: reference type, zero based, bounds checked. kind: n number, b boolean, s string, v variant, o object. */
export class XArray {
  constructor(kind, items) {
    this.k = kind;
    this.a = items ?? [];
  }
  static Sized(kind, lastIndex) {
    const x = new XArray(kind);
    x.ResizeTo(lastIndex);
    return x;
  }
  static Of(kind, items) { return new XArray(kind, items); }

  get Count() { return this.a.length; }
  get LastIndex() { return this.a.length - 1; }

  oob(i) { return new XOutOfBoundsException("Array index " + i + " out of bounds (LastIndex " + (this.a.length - 1) + ")"); }
  g(i) {
    const a = this.a;
    if (i >= 0 && i < a.length) return a[i];
    throw this.oob(i);
  }
  s(i, v) {
    const a = this.a;
    if (i >= 0 && i < a.length) { a[i] = v; return; }
    throw this.oob(i);
  }
  ref(i) {
    if (!(i >= 0 && i < this.a.length)) throw this.oob(i);
    return new RefA(this.a, i);
  }
  Add(v) { this.a.push(v); }
  AddAt(i, v) {
    if (i < 0 || i > this.a.length) throw new XOutOfBoundsException("AddAt index " + i + " out of bounds (Count " + this.a.length + ")");
    this.a.splice(i, 0, v);
  }
  RemoveAt(i) {
    if (!(i >= 0 && i < this.a.length)) throw this.oob(i);
    this.a.splice(i, 1);
  }
  ResizeTo(newLastIndex) {
    if (newLastIndex < -1) throw new XOutOfBoundsException("ResizeTo(" + newLastIndex + ")");
    const a = this.a;
    const newCount = newLastIndex + 1;
    if (newCount > a.length) {
      const d = DEFAULTS[this.k];
      for (let k = a.length; k < newCount; k++) a.push(d);
    } else a.length = newCount;
  }
  RemoveAll() { this.a.length = 0; }
  Pop() {
    if (this.a.length === 0) throw new XOutOfBoundsException("Pop on empty array");
    return this.a.pop();
  }
  IndexOf(value, startIndex = 0) {
    const a = this.a;
    if (startIndex < 0) startIndex = 0;
    switch (this.k) {
      case "s":
        for (let i = startIndex; i < a.length; i++) if (XRt.StrEq(a[i], value)) return i;
        return -1;
      case "v":
        for (let i = startIndex; i < a.length; i++) if (XRt.VarCompare(a[i], value) === 0) return i;
        return -1;
      default:
        for (let i = startIndex; i < a.length; i++) if (a[i] === value) return i;
        return -1;
    }
  }
  comparer() { return this.k === "s" ? cmpStrCI : cmpNum; }
  Sort() { this.a.sort(this.comparer()); }
  SortWith(...others) {
    const a = this.a;
    const cmp = this.comparer();
    const idx = a.map((_, i) => i);
    idx.sort((x, y) => cmp(a[x], a[y]) || (x - y)); // stable like OrderBy
    this.ApplyPermutation(idx);
    for (const o of others) o.ApplyPermutation(idx);
  }
  ApplyPermutation(order) {
    const a = this.a;
    const n = Math.min(a.length, order.length);
    const copy = new Array(n);
    for (let i = 0; i < n; i++) {
      if (order[i] >= a.length) throw new XOutOfBoundsException("SortWith: arrays of different length");
      copy[i] = a[order[i]];
    }
    for (let i = 0; i < n; i++) a[i] = copy[i];
  }
  ToArray() { return this.a.slice(); }
  [Symbol.iterator]() { return this.a[Symbol.iterator](); }
}

// ------------------------------------------------------------------ XDictionary
const NIL_KEY = { nil: true };
function normKey(k) {
  if (k == null) return NIL_KEY;
  switch (typeof k) {
    case "string": return "s:" + k.toUpperCase();
    case "number": return "n:" + String(k + 0);
    case "boolean": return k ? "b:1" : "b:0";
    default: return k; // objects by identity
  }
}

/** Xojo Dictionary: String keys case-insensitive, numeric keys by value, insertion order kept. */
export class XDictionary {
  constructor() { this.map = new Map(); }
  Value(key) {
    const e = this.map.get(normKey(key));
    if (e === undefined) throw new XKeyNotFoundException("Dictionary key not found: " + key);
    return e.v;
  }
  SetValue(key, value) {
    const nk = normKey(key);
    const e = this.map.get(nk);
    if (e === undefined) this.map.set(nk, { k: key ?? null, v: value });
    else e.v = value;
  }
  HasKey(key) { return this.map.has(normKey(key)); }
  Lookup(key, defaultValue) {
    const e = this.map.get(normKey(key));
    return e === undefined ? defaultValue : e.v;
  }
  Remove(key) {
    if (!this.map.delete(normKey(key))) throw new XKeyNotFoundException("Dictionary key not found: " + key);
  }
  get KeyCount() { return this.map.size; }
  Keys() { return new XArray("v", Array.from(this.map.values(), (e) => e.k)); }
  Values() { return new XArray("v", Array.from(this.map.values(), (e) => e.v)); }
  Key(index) {
    let i = 0;
    for (const e of this.map.values()) { if (i === index) return e.k; i++; }
    throw new XOutOfBoundsException("Dictionary.Key(" + index + ")");
  }
  RemoveAll() { this.map.clear(); }
}

// ------------------------------------------------------------------ XFormat
/**
 * Xojo Format(value, mask), same rules as tests/harness/Engine/Runtime/XFormat.cs: # 0 . , % + - \x and
 * literal text, up to three ';' sections; exact binary value rounded ties away from zero; a minus sign only
 * with a sign placeholder; a '.' in the mask is always printed.
 */
export const XFormat = {
  SignWithoutPlaceholder: false,
  KeepTrailingDecimalPoint: true,
  DecimalSeparator: ".",
  ThousandsSeparator: ",",
  cache: new Map(),

  Format(value, mask) {
    mask = mask ?? "";
    if (Number.isNaN(value)) return "NaN";
    if (!Number.isFinite(value)) return value > 0 ? "INF" : "-INF";
    const sections = XFormat.splitSections(mask);
    let sec = sections[0];
    let explicitNegative = false;
    if (value < 0 && sections.length >= 2 && sections[1].length > 0) { sec = sections[1]; explicitNegative = true; }
    else if (value === 0 && sections.length >= 3 && sections[2].length > 0) sec = sections[2];
    return XFormat.formatSection(value, sec, explicitNegative);
  },

  splitSections(mask) {
    const list = [];
    let sb = "";
    for (let i = 0; i < mask.length; i++) {
      const c = mask[i];
      if (c === "\\" && i + 1 < mask.length) { sb += c + mask[i + 1]; i++; continue; }
      if (c === ";") { list.push(sb); sb = ""; continue; }
      sb += c;
    }
    list.push(sb);
    return list;
  },

  parse(sec) {
    let p = XFormat.cache.get(sec);
    if (p) return p;
    const toks = [];
    let seenDot = false, comma = false, percent = false, hasSign = false;
    let fracPlaceholders = 0, minInt = 0, minFrac = 0, intZeroSeen = false;
    for (let i = 0; i < sec.length; i++) {
      const c = sec[i];
      switch (c) {
        case "\\":
          if (i + 1 < sec.length) { toks.push({ k: "L", c: sec[i + 1] }); i++; }
          break;
        case "0":
        case "#":
          toks.push({ k: c === "0" ? "0" : "#" });
          if (!seenDot) {
            if (c === "0") intZeroSeen = true;
            if (intZeroSeen) minInt++;
          } else {
            fracPlaceholders++;
            if (c === "0") minFrac = fracPlaceholders;
          }
          break;
        case ".":
          if (!seenDot) { seenDot = true; toks.push({ k: "." }); } else toks.push({ k: "L", c });
          break;
        case ",":
          if (!seenDot) { comma = true; toks.push({ k: "," }); } else toks.push({ k: "L", c });
          break;
        case "%": percent = true; toks.push({ k: "%" }); break;
        case "+": hasSign = true; toks.push({ k: "+" }); break;
        case "-": hasSign = true; toks.push({ k: "-" }); break;
        default: toks.push({ k: "L", c }); break;
      }
    }
    p = { toks, comma, percent, hasSign, fracPlaceholders, minInt, minFrac };
    XFormat.cache.set(sec, p);
    return p;
  },

  formatSection(value, sec, explicitNegative) {
    const p = XFormat.parse(sec);
    let v = Math.abs(value);
    if (p.percent) v *= 100.0;
    const negative = value < 0 && !explicitNegative;
    const fixedStr = XFormat.RoundToFixed(v, p.fracPlaceholders);
    let intStr, fracStr;
    const dot = fixedStr.indexOf(".");
    if (dot >= 0) { intStr = fixedStr.substring(0, dot); fracStr = fixedStr.substring(dot + 1); }
    else { intStr = fixedStr; fracStr = ""; }
    intStr = intStr.replace(/^0+/, "");
    if (intStr.length < p.minInt) intStr = "0".repeat(p.minInt - intStr.length) + intStr;
    if (p.comma && intStr.length > 3) {
      let g = "";
      const lead = intStr.length % 3;
      if (lead > 0) g += intStr.substring(0, lead);
      for (let i = lead; i < intStr.length; i += 3) {
        if (g.length > 0) g += XFormat.ThousandsSeparator;
        g += intStr.substring(i, i + 3);
      }
      intStr = g;
    }
    let fracLen = fracStr.length;
    while (fracLen > p.minFrac && fracStr[fracLen - 1] === "0") fracLen--;
    fracStr = fracStr.substring(0, fracLen);
    let sb = "";
    let intEmitted = false, pastDot = false;
    const autoSign = negative && !p.hasSign && XFormat.SignWithoutPlaceholder ? "-" : "";
    for (const t of p.toks) {
      switch (t.k) {
        case "0":
        case "#":
          if (!intEmitted && !pastDot) { sb += autoSign + intStr; intEmitted = true; }
          break;
        case ".":
          if (!intEmitted) { sb += autoSign + intStr; intEmitted = true; }
          if (fracStr.length > 0 || XFormat.KeepTrailingDecimalPoint) sb += XFormat.DecimalSeparator;
          sb += fracStr;
          pastDot = true;
          break;
        case ",": break;
        case "%": sb += "%"; break;
        case "+": sb += value < 0 ? "-" : "+"; break;
        case "-": if (value < 0 && !explicitNegative) sb += "-"; break;
        case "L": sb += t.c; break;
      }
    }
    return sb;
  },

  /** |v| rounded to the given number of decimals; exact binary value, ties away from zero (= Number.toFixed). */
  RoundToFixed(v, decimals) {
    if (v < 0) v = -v;
    if (v === 0) return decimals > 0 ? "0." + "0".repeat(decimals) : "0";
    if (v < 1e21 && decimals <= 100) return v.toFixed(decimals);
    // Very large values: exact digits via BigInt.
    const buf = new DataView(new ArrayBuffer(8));
    buf.setFloat64(0, v);
    const bits = buf.getBigUint64(0);
    const exp = Number((bits >> 52n) & 0x7ffn);
    const frac = bits & 0xfffffffffffffn;
    let mant, e2;
    if (exp === 0) { mant = frac; e2 = -1074; } else { mant = frac | (1n << 52n); e2 = exp - 1075; }
    let scaled = mant * 10n ** BigInt(decimals);
    let q;
    if (e2 >= 0) q = scaled << BigInt(e2);
    else {
      const den = 1n << BigInt(-e2);
      q = scaled / den;
      const rem = scaled % den;
      if (rem * 2n >= den) q += 1n;
    }
    let digits = q.toString();
    if (decimals === 0) return digits;
    if (digits.length <= decimals) digits = "0".repeat(decimals - digits.length + 1) + digits;
    return digits.substring(0, digits.length - decimals) + "." + digits.substring(digits.length - decimals);
  },
};

// ------------------------------------------------------------------ XSystem / diagnostics / file stubs
const perf = typeof performance !== "undefined" ? performance : { now: () => Date.now() };
const t0 = perf.now();

export const XSystem = {
  /** Optional clock override (microseconds) for deterministic tests. */
  ClockOverride: null,
  get Microseconds() {
    const o = XSystem.ClockOverride;
    if (o) return o();
    return (perf.now() - t0) * 1000.0 + 1000.0;
  },
  get Ticks() { return Math.trunc(XSystem.Microseconds / 1000000.0 * 60.0); },
  YieldHook: null,
  YieldCount: 0,
  YieldToNext() {
    XSystem.YieldCount++;
    if (XSystem.YieldHook) XSystem.YieldHook();
  },
  DebugLogHook: null,
  DebugLog(message) { if (XSystem.DebugLogHook) XSystem.DebugLogHook(message); },
};

export const XDiagnostics = { DoubleToIntegerOutOfRange: 0 };

export class FolderItem {
  static PathModes = { Native: 0, Shell: 1, URL: 2 };
  constructor(path = "", mode = 0) { this.NativePath = path ?? ""; }
  get Exists() { return false; }
  Remove() {}
}

export class TextOutputStream {
  static WriteHook = null;
  constructor(path) { this.path = path; }
  static Create(f) { return new TextOutputStream(f ? f.NativePath : ""); }
  WriteLine(s) { if (TextOutputStream.WriteHook) TextOutputStream.WriteHook(this.path, s); }
  Write(s) { if (TextOutputStream.WriteHook) TextOutputStream.WriteHook(this.path, s); }
  Close() {}
  Flush() {}
}
