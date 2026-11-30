export const statisticalFixtures = [
  {
    name: "small totals",
    counts: Array<number>(10).fill(10),
    warnings: [],
  },
  {
    name: "round numbers at the minimum total",
    counts: Array<number>(10).fill(50),
    warnings: ["excessive_round_numbers"],
  },
  {
    name: "below the Benford sample threshold",
    counts: Array<number>(49).fill(111),
    warnings: [],
  },
  {
    name: "Benford violation",
    counts: Array<number>(50).fill(111),
    warnings: ["benfords_law_violation"],
  },
  {
    name: "exactly half round numbers",
    counts: [...Array<number>(5).fill(100), ...Array<number>(5).fill(101)],
    warnings: [],
  },
  {
    name: "both violations",
    counts: Array<number>(50).fill(100),
    warnings: ["benfords_law_violation", "excessive_round_numbers"],
  },
  {
    name: "natural leading digits",
    counts: [30, 18, 12, 10, 8, 7, 6, 5, 4].flatMap((n, i) =>
      Array<number>(n).fill((i + 1) * 101),
    ),
    warnings: [],
  },
];
