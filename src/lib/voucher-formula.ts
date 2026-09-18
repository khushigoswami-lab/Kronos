/**
 * Safe Voucher Formula Evaluator
 *
 * Evaluates custom mathematical and conditional formulas for vouchers without using eval().
 * Safe from code injection, prototype pollution, and arbitrary execution.
 *
 * Supported variables:
 * - `cartTotal` / `cart`: Subtotal amount in INR before discount.
 * - `moduleCount` / `itemCount`: Number of selected modules.
 *
 * Supported functions:
 * - `min(a, b)`, `max(a, b)`, `round(n)`, `floor(n)`, `ceil(n)`, `abs(n)`
 *
 * Supported operations:
 * - Arithmetic: `+`, `-`, `*`, `/`, `%`
 * - Comparisons: `>`, `<`, `>=`, `<=`, `===`, `==`, `!=`, `!==`
 * - Logical: `&&`, `||`, `!`
 * - Ternary: `condition ? ifTrue : ifFalse`
 * - Parentheses: `( ... )`
 */

export interface FormulaContext {
  cartTotal: number;
  moduleCount: number;
  formulaTarget?: "DISCOUNT" | "FINAL_PRICE";
}

export interface FormulaEvaluationResult {
  valid: boolean;
  computedValue: number;
  discountAmount: number;
  finalPrice: number;
  error?: string;
}

type TokenType =
  | "NUMBER"
  | "IDENTIFIER"
  | "OP"
  | "COMP"
  | "LOGIC"
  | "TERNARY_Q"
  | "TERNARY_COLON"
  | "LPAREN"
  | "RPAREN"
  | "COMMA"
  | "EOF";

interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

const ALLOWED_FUNCTIONS = new Set(["min", "max", "round", "floor", "ceil", "abs"]);

function tokenize(input: string): { tokens: Token[]; error?: string } {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    // Whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(input[i + 1] || ""))) {
      const start = i;
      let hasDot = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (input[i] === "." && !hasDot))) {
        if (input[i] === ".") hasDot = true;
        i++;
      }
      tokens.push({ type: "NUMBER", value: input.slice(start, i), pos: start });
      continue;
    }

    // Identifier / Keyword
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        i++;
      }
      tokens.push({ type: "IDENTIFIER", value: input.slice(start, i), pos: start });
      continue;
    }

    // Two/Three-character operators
    const two = input.slice(i, i + 2);
    const three = input.slice(i, i + 3);

    if (three === "===" || three === "!==") {
      tokens.push({ type: "COMP", value: three, pos: i });
      i += 3;
      continue;
    }

    if (two === "==" || two === "!=" || two === ">=" || two === "<=") {
      tokens.push({ type: "COMP", value: two, pos: i });
      i += 2;
      continue;
    }

    if (two === "&&" || two === "||") {
      tokens.push({ type: "LOGIC", value: two, pos: i });
      i += 2;
      continue;
    }

    // Single character operators
    if (ch === ">" || ch === "<") {
      tokens.push({ type: "COMP", value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "%") {
      tokens.push({ type: "OP", value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === "!") {
      tokens.push({ type: "LOGIC", value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === "?") {
      tokens.push({ type: "TERNARY_Q", value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === ":") {
      tokens.push({ type: "TERNARY_COLON", value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "LPAREN", value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === ")") {
      tokens.push({ type: "RPAREN", value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === ",") {
      tokens.push({ type: "COMMA", value: ch, pos: i });
      i++;
      continue;
    }

    return { tokens: [], error: `Unexpected character '${ch}' at position ${i}` };
  }

  tokens.push({ type: "EOF", value: "", pos: i });
  return { tokens };
}

class Parser {
  private tokens: Token[];
  private current = 0;
  private context: Record<string, number>;

  constructor(tokens: Token[], context: Record<string, number>) {
    this.tokens = tokens;
    this.context = context;
  }

  private peek(): Token {
    return this.tokens[this.current] || { type: "EOF", value: "", pos: -1 };
  }

  private consume(type?: TokenType): Token {
    const tok = this.peek();
    if (type && tok.type !== type) {
      throw new Error(`Expected token ${type} but got ${tok.type} ('${tok.value}') at position ${tok.pos}`);
    }
    this.current++;
    return tok;
  }

  parse(): number {
    const val = this.parseTernary();
    if (this.peek().type !== "EOF") {
      throw new Error(`Unexpected extra content '${this.peek().value}' at position ${this.peek().pos}`);
    }
    return val;
  }

  // Ternary: condition ? expr : expr
  private parseTernary(): number {
    let cond = this.parseLogicalOr();

    if (this.peek().type === "TERNARY_Q") {
      this.consume("TERNARY_Q");
      const trueVal = this.parseTernary();
      this.consume("TERNARY_COLON");
      const falseVal = this.parseTernary();
      return cond !== 0 ? trueVal : falseVal;
    }

    return cond;
  }

  // Logical OR: expr || expr
  private parseLogicalOr(): number {
    let left = this.parseLogicalAnd();
    while (this.peek().type === "LOGIC" && this.peek().value === "||") {
      this.consume("LOGIC");
      const right = this.parseLogicalAnd();
      left = left !== 0 || right !== 0 ? 1 : 0;
    }
    return left;
  }

  // Logical AND: expr && expr
  private parseLogicalAnd(): number {
    let left = this.parseComparison();
    while (this.peek().type === "LOGIC" && this.peek().value === "&&") {
      this.consume("LOGIC");
      const right = this.parseComparison();
      left = left !== 0 && right !== 0 ? 1 : 0;
    }
    return left;
  }

  // Comparisons: >, <, >=, <=, ==, ===, !=, !==
  private parseComparison(): number {
    let left = this.parseAdditive();
    while (this.peek().type === "COMP") {
      const op = this.consume("COMP").value;
      const right = this.parseAdditive();
      switch (op) {
        case ">":
          left = left > right ? 1 : 0;
          break;
        case "<":
          left = left < right ? 1 : 0;
          break;
        case ">=":
          left = left >= right ? 1 : 0;
          break;
        case "<=":
          left = left <= right ? 1 : 0;
          break;
        case "==":
        case "===":
          left = Math.abs(left - right) < 0.000001 ? 1 : 0;
          break;
        case "!=":
        case "!==":
          left = Math.abs(left - right) >= 0.000001 ? 1 : 0;
          break;
        default:
          throw new Error(`Unknown comparison operator ${op}`);
      }
    }
    return left;
  }

  // Additive: + and -
  private parseAdditive(): number {
    let left = this.parseMultiplicative();
    while (this.peek().type === "OP" && (this.peek().value === "+" || this.peek().value === "-")) {
      const op = this.consume("OP").value;
      const right = this.parseMultiplicative();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  // Multiplicative: *, /, %
  private parseMultiplicative(): number {
    let left = this.parseUnary();
    while (this.peek().type === "OP" && (this.peek().value === "*" || this.peek().value === "/" || this.peek().value === "%")) {
      const op = this.consume("OP").value;
      const right = this.parseUnary();
      if ((op === "/" || op === "%") && right === 0) {
        throw new Error("Division by zero");
      }
      left = op === "*" ? left * right : op === "/" ? left / right : left % right;
    }
    return left;
  }

  // Unary: -x, +x, !x
  private parseUnary(): number {
    if (this.peek().type === "OP" && this.peek().value === "-") {
      this.consume("OP");
      return -this.parseUnary();
    }
    if (this.peek().type === "OP" && this.peek().value === "+") {
      this.consume("OP");
      return this.parseUnary();
    }
    if (this.peek().type === "LOGIC" && this.peek().value === "!") {
      this.consume("LOGIC");
      return this.parseUnary() === 0 ? 1 : 0;
    }
    return this.parsePrimary();
  }

  // Primary: numbers, variables, functions, parentheses
  private parsePrimary(): number {
    const tok = this.peek();

    if (tok.type === "NUMBER") {
      this.consume("NUMBER");
      const n = parseFloat(tok.value);
      if (isNaN(n)) throw new Error(`Invalid number '${tok.value}'`);
      return n;
    }

    if (tok.type === "LPAREN") {
      this.consume("LPAREN");
      const val = this.parseTernary();
      this.consume("RPAREN");
      return val;
    }

    if (tok.type === "IDENTIFIER") {
      const name = this.consume("IDENTIFIER").value;

      // Function call: min(a, b), max(a, b), round(n)...
      if (this.peek().type === "LPAREN") {
        if (!ALLOWED_FUNCTIONS.has(name)) {
          throw new Error(`Unsupported function '${name}'. Allowed: ${Array.from(ALLOWED_FUNCTIONS).join(", ")}`);
        }
        this.consume("LPAREN");
        const args: number[] = [];
        if (this.peek().type !== "RPAREN") {
          args.push(this.parseTernary());
          while (this.peek().type === "COMMA") {
            this.consume("COMMA");
            args.push(this.parseTernary());
          }
        }
        this.consume("RPAREN");

        switch (name) {
          case "min":
            if (args.length < 2) throw new Error("min() requires at least 2 arguments");
            return Math.min(...args);
          case "max":
            if (args.length < 2) throw new Error("max() requires at least 2 arguments");
            return Math.max(...args);
          case "round":
            return Math.round(args[0] || 0);
          case "floor":
            return Math.floor(args[0] || 0);
          case "ceil":
            return Math.ceil(args[0] || 0);
          case "abs":
            return Math.abs(args[0] || 0);
        }
      }

      // Variable lookup
      const normalizedName = name.toLowerCase();
      if (normalizedName === "carttotal" || normalizedName === "cart") {
        return this.context.cartTotal;
      }
      if (normalizedName === "modulecount" || normalizedName === "itemcount") {
        return this.context.moduleCount;
      }

      throw new Error(
        `Unknown variable '${name}'. Allowed variables are 'cartTotal' (or 'cart') and 'moduleCount' (or 'itemCount').`
      );
    }

    throw new Error(`Unexpected token '${tok.value || tok.type}' at position ${tok.pos}`);
  }
}

/**
 * Evaluates a voucher formula against a given context.
 */
export function evaluateVoucherFormula(
  formula: string,
  context: FormulaContext
): FormulaEvaluationResult {
  const trimmed = (formula || "").trim();
  if (!trimmed) {
    return {
      valid: false,
      computedValue: 0,
      discountAmount: 0,
      finalPrice: context.cartTotal,
      error: "Formula cannot be empty",
    };
  }

  const { tokens, error: tokenError } = tokenize(trimmed);
  if (tokenError || !tokens.length) {
    return {
      valid: false,
      computedValue: 0,
      discountAmount: 0,
      finalPrice: context.cartTotal,
      error: tokenError || "Failed to tokenize formula",
    };
  }

  try {
    const parser = new Parser(tokens, {
      cartTotal: Number(context.cartTotal) || 0,
      moduleCount: Number(context.moduleCount) || 0,
    });
    const rawVal = parser.parse();

    // Round to 2 decimal places
    const computedValue = Math.round(rawVal * 100) / 100;
    const target = context.formulaTarget || "DISCOUNT";

    let discountAmount = 0;
    let finalPrice = context.cartTotal;

    if (target === "FINAL_PRICE") {
      finalPrice = Math.max(0, computedValue);
      discountAmount = Math.max(0, context.cartTotal - finalPrice);
    } else {
      // Target is DISCOUNT
      discountAmount = Math.max(0, computedValue);
      // Ensure discount doesn't exceed cart total
      if (discountAmount > context.cartTotal) {
        discountAmount = context.cartTotal;
      }
      finalPrice = Math.max(0, context.cartTotal - discountAmount);
    }

    return {
      valid: true,
      computedValue,
      discountAmount,
      finalPrice,
    };
  } catch (err: any) {
    return {
      valid: false,
      computedValue: 0,
      discountAmount: 0,
      finalPrice: context.cartTotal,
      error: err?.message || "Invalid formula syntax",
    };
  }
}

/**
 * Validates a formula syntax without throwing.
 */
export function validateFormulaSyntax(formula: string): { valid: boolean; error?: string } {
  const testRes = evaluateVoucherFormula(formula, { cartTotal: 2500, moduleCount: 2 });
  return {
    valid: testRes.valid,
    error: testRes.error,
  };
}
