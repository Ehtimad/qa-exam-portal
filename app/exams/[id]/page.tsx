import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getAccess, getGradedExam, getRun, loadItems, loadSections, finalizeRun, SAVE_GRACE_MS } from "@/lib/graded-db";
import { studentView, levelOf, type Answers } from "@/lib/graded";
import GradedExamClient from "./GradedExamClient";
import StartButton from "./StartButton";

export const dynamic = "force-dynamic";

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white border-b border-gray-200 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <Link href="/exams" className="font-semibold text-gray-900">← İmtahanlarım</Link>
          <span className="text-sm text-gray-500">{title}</span>
        </div>
      </nav>
      <div className="max-w-3xl mx-auto px-4 py-10">{children}</div>
    </div>
  );
}

export default async function GradedExamPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) redirect("/auth/signin");
  const { id } = await params;

  const exam = await getGradedExam(id);
  const access = exam ? await getAccess(id, session.user.id) : null;
  // No permission → the exam does not exist for this user (no title, no questions).
  if (!exam || !access) {
    return <Shell title=""><div className="card text-center"><h1 className="text-lg font-semibold">İmtahan tapılmadı</h1>
      <p className="text-sm text-gray-500 mt-2">Bu imtahana giriş icazəniz yoxdur. Müəllimə müraciət edin.</p></div></Shell>;
  }

  const items = await loadItems(id);
  const sections = await loadSections(id);
  const minutes = exam.timeLimitMinutes ?? 90;

  if (access === "view") {
    const paper = items.map((i) => studentView(i));
    return <GradedExamClient mode="view" examId={id} title={exam.title} sections={sections} items={paper}
      answers={{}} deadline={0} serverNow={Date.now()} watermark={session.user.email ?? ""} />;
  }

  let run = await getRun(id, session.user.id);
  if (run && run.status === "in_progress" && Date.now() > run.deadlineAt.getTime() + SAVE_GRACE_MS) {
    await finalizeRun(run.id, items, "timeout", run.deadlineAt);
    run = await getRun(id, session.user.id);
  }

  if (!run) {
    return (
      <Shell title={exam.title}>
        <div className="card">
          <h1 className="text-xl font-bold text-gray-900">{exam.title}</h1>
          {!exam.isActive ? (
            <p className="mt-4 text-sm bg-amber-50 text-amber-800 rounded-lg px-4 py-3">İmtahan hələ açılmayıb. Müəllim açanda bu səhifəni yeniləyin.</p>
          ) : (
            <>
              <ul className="mt-4 space-y-2 text-sm text-gray-700 list-disc pl-5">
                <li>Müddət: <b>{minutes} dəqiqə</b>. Vaxt «Başla» düyməsini basdığınız andan serverdə sayılır və dayanmır.</li>
                <li>{items.length} sual, cəmi {items.reduce((t, i) => t + i.points, 0)} bal. Tək seçimli, çox seçimli, açıq və kod sualları var.</li>
                <li>Çox seçimli suallarda hər yanlış seçim bir doğru seçimin balını silir. Açıq suallarda bal cavabın tamlığına görə verilir.</li>
                <li>Sualları kopyalamaq, sağ klik və çap bloklanıb. Açıq suallara mətn yapışdırmaq (paste) olmur. Kod suallarında IDE-dən paste etmək olar, amma hər paste qeydə alınır.</li>
                <li>Başqa tab-a və ya proqrama keçəndə suallar gizlənir və bu qeydə alınır. Ekranda adınız su nişanı kimi görünür.</li>
                <li>Cavablar avtomatik saxlanılır. Səhifə bağlansa, yenidən açıb davam edə bilərsiniz. Vaxt bitəndə imtahan özü təhvil verilir.</li>
                <li>Yalnız bir cəhd var.</li>
              </ul>
              <div className="mt-6"><StartButton examId={id} /></div>
            </>
          )}
        </div>
      </Shell>
    );
  }

  if (run.status === "in_progress") {
    const order: string[] = JSON.parse(run.itemOrder);
    const optionOrders: Record<string, string[]> = JSON.parse(run.optionOrders);
    const byId = new Map(items.map((i) => [i.id, i]));
    const paper = order.map((iid) => byId.get(iid)).filter(Boolean).map((i) => studentView(i!, optionOrders[i!.id]));
    const answers: Answers = JSON.parse(run.answers);
    return <GradedExamClient mode="take" examId={id} title={exam.title} sections={sections} items={paper}
      answers={answers} deadline={run.deadlineAt.getTime()} serverNow={Date.now()} watermark={session.user.email ?? ""} />;
  }

  // Finished. Score is shown only after the teacher publishes it.
  const pct = run.maxScore ? Math.round(((run.totalScore ?? 0) / run.maxScore) * 1000) / 10 : 0;
  const lvl = levelOf(pct);
  return (
    <Shell title={exam.title}>
      <div className="card text-center">
        <h1 className="text-xl font-bold text-gray-900">{run.status === "timeout" ? "Vaxt bitdi" : "Cavablarınız qəbul olundu"}</h1>
        <p className="text-sm text-gray-500 mt-2">{run.status === "timeout" ? "Son saxlanılan cavablarınız müəllimə göndərildi." : "İmtahanı təhvil verdiniz."}</p>
        {run.publishedAt ? (
          <div className="mt-6">
            <div className="text-4xl font-bold text-blue-600">{run.totalScore} / {run.maxScore}</div>
            <div className="text-sm text-gray-600 mt-1">{pct}% · Səviyyə: <b>{lvl.label}</b></div>
            {run.comment && <p className="mt-4 text-sm text-gray-700 bg-gray-50 rounded-lg p-3 text-left whitespace-pre-wrap">{run.comment}</p>}
          </div>
        ) : (
          <p className="mt-6 text-sm bg-blue-50 text-blue-800 rounded-lg px-4 py-3">Müəllim yoxlayıb nəticəni açandan sonra o burada görünəcək.</p>
        )}
      </div>
    </Shell>
  );
}
