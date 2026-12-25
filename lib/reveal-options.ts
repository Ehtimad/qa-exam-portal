export type RevealAnswers = "submit" | "end" | "never";
export const REVEAL_OPTIONS: { value: RevealAnswers; label: string }[] = [
  { value: "end", label: "İmtahan hamı üçün bitəndən sonra" },
  { value: "submit", label: "Təhvil verən kimi" },
  { value: "never", label: "Heç vaxt (yalnız bal)" },
];
