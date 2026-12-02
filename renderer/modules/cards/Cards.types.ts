import type { DivinationCardPageRowDTO } from "~/main/modules/divination-cards/DivinationCards.dto";

export type DivinationCardRow = Omit<
  DivinationCardPageRowDTO,
  "game" | "createdAt" | "updatedAt"
>;
