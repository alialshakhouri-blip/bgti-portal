import { NextResponse } from "next/server";
import JSZip from "jszip";
import { isAdminAuthenticated } from "@/lib/auth";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";
import { getFileExtension, sanitizeSegment } from "@/lib/utils";
import { isStatement } from "@/lib/statements";

interface CertRow {
  course_name: string;
  file_path: string;
  file_name: string;
}

interface TraineeRow {
  national_id: string;
  trainee_name_ar: string;
  national_id_file_path: string;
  national_id_file_name: string;
  certificates: CertRow[];
}

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("trainees")
      .select("national_id, trainee_name_ar, national_id_file_path, national_id_file_name, certificates(course_name, file_path, file_name)")
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const trainees = (data || []) as TraineeRow[];
    const zip = new JSZip();

    for (const t of trainees) {
      const folder = zip.folder(t.national_id);
      if (!folder) continue;

      // Download and add National ID file
      if (t.national_id_file_path) {
        const { data: idBlob } = await supabase.storage
          .from(BUCKET_NAME)
          .download(t.national_id_file_path);

        if (idBlob) {
          const ext = getFileExtension(t.national_id_file_name);
          const idBuffer = Buffer.from(await idBlob.arrayBuffer());
          folder.file(`الهوية الوطنية - ${t.national_id}.${ext}`, idBuffer);
        }
      }

      // Download and add Certificates
      if (t.certificates && t.certificates.length > 0) {
        for (let i = 0; i < t.certificates.length; i++) {
          const cert = t.certificates[i];
          const { data: certBlob } = await supabase.storage
            .from(BUCKET_NAME)
            .download(cert.file_path);

          if (certBlob) {
            const ext = getFileExtension(cert.file_name);
            const safeCourse =
              (isStatement(cert) ? "إفادة - " : "") +
              (sanitizeSegment(cert.course_name) || `شهادة-${i + 1}`);
            const certBuffer = Buffer.from(await certBlob.arrayBuffer());
            folder.file(`${t.national_id} - ${safeCourse} - ${i + 1}.${ext}`, certBuffer);
          }
        }
      }
    }

    const zipBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="BGTI-Sinopec-Trainees-${new Date().toISOString().slice(0, 10)}.zip"`,
      },
    });
  } catch (err) {
    console.error("Export ZIP error:", err);
    return NextResponse.json(
      { error: "تعذر إنشاء الملف المضغوط." },
      { status: 500 }
    );
  }
}
