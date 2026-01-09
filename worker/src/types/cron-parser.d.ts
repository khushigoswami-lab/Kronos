declare module "cron-parser" {
  interface CronExpression {
    next(): { toDate(): Date };
    prev(): { toDate(): Date };
    hasNext(): boolean;
    hasPrev(): boolean;
  }

  interface ParserOptions {
    currentDate?: Date;
    tz?: string;
  }

  function parseExpression(expression: string, options?: ParserOptions): CronExpression;

  export { parseExpression, CronExpression, ParserOptions };
}
