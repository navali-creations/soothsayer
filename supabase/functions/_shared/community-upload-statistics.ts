/** Pure checks shared by the app-upload endpoint and the operator preview. */
export function statisticalWarnings(counts: readonly number[], total: number) {
  if (total < 500) return [];
  const warnings: string[] = [];
  if (counts.length >= 50) {
    const expected = [
      0.301, 0.176, 0.125, 0.097, 0.079, 0.067, 0.058, 0.051, 0.046,
    ];
    const digits = new Array<number>(9).fill(0);
    for (const count of counts) digits[Number(String(count)[0]) - 1]++;
    const chi = expected.reduce((sum, probability, index) => {
      const n = counts.length * probability;
      return sum + (digits[index] - n) ** 2 / n;
    }, 0);
    if (chi >= 20.09) warnings.push("benfords_law_violation");
  }
  if (
    counts.length >= 10 &&
    counts.filter((count) => count % 10 === 0).length / counts.length > 0.5
  ) {
    warnings.push("excessive_round_numbers");
  }
  return warnings;
}
