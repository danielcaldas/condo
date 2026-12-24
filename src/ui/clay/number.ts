const NBSP = /[\s\u00a0\u202f]/g;

/** Reads "1.234,50", "1234,5", "1 234" or "12.5"; null when it is not a number. */
export function parseNumber(text: string, decimals: number): number | null {
  const bare = text.replace(NBSP, '').replace('€', '');
  const grouped = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(bare);
  const plain = (grouped ? bare.replaceAll('.', '') : bare).replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(plain)) return null;
  const scale = 10 ** decimals;
  return Math.round(Number(plain) * scale) / scale;
}

export function formatNumber(value: number, decimals: number): string {
  return value.toLocaleString('pt-PT', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
