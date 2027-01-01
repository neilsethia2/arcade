/** 1234567 becomes "1,234,567". */
export function grouped(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}
