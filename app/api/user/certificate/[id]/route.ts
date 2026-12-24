import { NextRequest, NextResponse } from "next/server";
import { passPctFor } from "@/lib/pass";
import { auth } from "@/lib/auth";
import { getAttemptForPdf } from "@/lib/attempt-access";
import { pdfResponse } from "@/lib/pdf/doc";
import { drawCertificatePdf } from "@/lib/pdf/certificate";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const found = await getAttemptForPdf(id, session);
  if (!found) return NextResponse.json({ error: "Tapılmadı" }, { status: 404 });
  const { attempt } = found;

  const pct = Math.round((attempt.score / attempt.maxScore) * 100);
  const passPct = await passPctFor(attempt.examId);
  if (pct < passPct) {
    return NextResponse.json({ error: `Sertifikat yalnız keçən tələbələrə verilir (≥${passPct}%)` }, { status: 403 });
  }

  const siteUrl = (process.env.NEXTAUTH_URL ?? "https://exam-portal-nine-azure.vercel.app").replace(/\/$/, "");
  const doc = drawCertificatePdf({
    id: attempt.id,
    // the student's own name, also when staff downloads it
    studentName: found.studentName ?? "Tələbə",
    examTitle: found.examTitle ?? "QA / ISTQB Əsasları",
    groupName: found.groupName,
    completedAt: attempt.completedAt,
    score: attempt.score, maxScore: attempt.maxScore,
    siteUrl,
  });
  return pdfResponse(doc, `sertifikat-${attempt.id}.pdf`);
}
