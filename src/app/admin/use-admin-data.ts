"use client";

import { useCallback, useEffect, useState } from "react";

export interface AdminFile {
  id: string;
  course_name: string;
  file_path: string;
  file_name: string;
  created_at: string;
}

export interface AdminTrainee {
  id: string;
  national_id: string;
  company_name: string;
  trainee_name_ar: string;
  phone: string | null;
  national_id_file_path: string | null;
  source?: string | null;
  status?: "pending" | "approved" | "needs_review";
  certificates: AdminFile[];
}

export interface AdminRosterItem {
  national_id: string;
  name_ar: string;
  group_name: string | null;
  company: string;
  phone: string | null;
}

export function useAdminData() {
  const [trainees, setTrainees] = useState<AdminTrainee[]>([]);
  const [roster, setRoster] = useState<AdminRosterItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/trainees");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "تعذر جلب البيانات.");
        return;
      }
      setTrainees(data.trainees || []);
      setRoster(data.roster || []);
      setLoaded(true);
    } catch {
      setError("تعذر الاتصال بالخادم.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { trainees, roster, loading, loaded, error, load };
}
