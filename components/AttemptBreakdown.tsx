import { loadAttemptQuestions, scoreRows, countStatuses, type BreakdownAttempt } from "@/lib/attempt-view";

export default async function AttemptBreakdown({ attempt, viewer }: { attempt: BreakdownAttempt; viewer: "student" | "staff" }) {
  const { rows, optionOrders } = await loadAttemptQuestions(attempt);
  const answers: Record<string, number[]> = JSON.parse(attempt.answers);
  const scored = scoreRows(rows, optionOrders, answers, attempt.maxScore);
  const pickedLabel = viewer === "student" ? "✗ Seçdiniz" : "✗ Seçdi";
  const c = countStatuses(scored);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="px-3 py-1 rounded-full bg-green-100 text-green-700 font-medium">✓ Düzgün: {c.correct}</span>
        {c.partial > 0 && <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-700 font-medium">◐ Qismən: {c.partial}</span>}
        <span className="px-3 py-1 rounded-full bg-red-100 text-red-600 font-medium">✗ Səhv: {c.wrong}</span>
        <span className="px-3 py-1 rounded-full bg-gray-100 text-gray-600 font-medium">— Cavablandırılmayıb: {c.unanswered}</span>
        <span className="px-3 py-1 text-gray-500">cəmi {scored.length} sual</span>
      </div>
      {scored.map(({ q, given, earned, status }, idx) => {
        const border = status === "correct" ? "border-l-green-500" : status === "partial" ? "border-l-amber-400" : status === "unanswered" ? "border-l-gray-300" : "border-l-red-400";
        const badge = status === "correct" ? "bg-green-100 text-green-700" : status === "partial" ? "bg-amber-100 text-amber-700" : status === "unanswered" ? "bg-gray-100 text-gray-600" : "bg-red-100 text-red-600";
        return (
          <div key={q.id} className={`card border-l-4 ${border}`}>
            <div className="flex items-start justify-between gap-4 mb-3">
              <div className="flex items-start gap-2">
                <span className="text-sm font-medium text-gray-400 min-w-[1.5rem] sm:min-w-[2rem]">{idx + 1}.</span>
                <p className="text-sm font-medium text-gray-900 whitespace-pre-wrap">{q.text}</p>
              </div>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${badge}`}>
                {status === "unanswered" ? "Cavablandırılmayıb · 0 bal" : earned > 0 ? `+${earned} bal` : "0 bal"}
              </span>
            </div>

            <div className="space-y-1.5 sm:ml-8">
              {q.options.map((option, oi) => {
                const userPicked = given.includes(oi);
                const isRight = q.correctAnswers.includes(oi);
                let cls = "text-gray-600 bg-gray-50 border-gray-200";
                let label = "";
                if (isRight && userPicked) { cls = "text-green-800 bg-green-50 border-green-300"; label = "✓ Düzgün"; }
                else if (isRight) { cls = "text-green-700 bg-green-50 border-green-200"; label = "✓ Düzgün cavab"; }
                else if (userPicked) { cls = "text-red-700 bg-red-50 border-red-300"; label = pickedLabel; }
                return (
                  <div key={oi} className={`flex items-center justify-between px-3 py-2 rounded-lg border text-sm ${cls}`}>
                    <span>{option}</span>
                    {label && <span className="text-xs font-medium ml-2 flex-shrink-0">{label}</span>}
                  </div>
                );
              })}
            </div>

            {q.explanation && (status !== "correct" || viewer === "staff") && (
              <div className="sm:ml-8 mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                <p className="text-xs font-semibold text-amber-700 mb-1">İzahat:</p>
                <p className="text-sm text-amber-800 whitespace-pre-wrap">{q.explanation}</p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
