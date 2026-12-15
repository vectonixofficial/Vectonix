import { supabase, isSupabaseConfigured, DatabaseCertificate } from "@/lib/supabase";
import { Certificate, DEFAULT_CERTIFICATES } from "@/lib/certificates";
import { db } from "@/lib/firebase";
import { collection, getDocs, query as fsQuery, where as fsWhere } from "firebase/firestore";

const META_PREFIX = "__VTXMETA__:";

function parseMetaStipend(raw?: string | null): {
    stipend: string;
    meta: Partial<Certificate>;
} {
    if (!raw || typeof raw !== "string") return { stipend: "", meta: {} };
    if (raw.startsWith(META_PREFIX)) {
        try {
            const parsed = JSON.parse(raw.slice(META_PREFIX.length));
            return { stipend: "", meta: parsed || {} };
        } catch {
            return { stipend: "", meta: {} };
        }
    }
    return { stipend: raw, meta: {} };
}

// Helper to convert DB snake_case to app camelCase
function mapToCertificate(item: DatabaseCertificate): Certificate {
    const { stipend, meta } = parseMetaStipend(item.stipend);

    return {
        id: item.id,
        certificateId: item.certificate_id,
        studentId: item.student_id || meta.studentId || undefined,
        studentEmail: item.student_email || meta.studentEmail || undefined,
        batchId: item.batch_id || meta.batchId || undefined,
        internshipProgram: item.internship_program || meta.internshipProgram || undefined,
        durationLabel: item.duration_label || meta.durationLabel || undefined,
        verificationToken: item.verification_token || meta.verificationToken || undefined,
        certificateFileLocation: item.certificate_file_location || meta.certificateFileLocation || undefined,
        generatedAt: item.generated_at || meta.generatedAt || item.created_at || undefined,
        studentName: item.student_name,
        collegeName: item.college_name,
        domain: item.domain,
        startDate: item.start_date,
        endDate: item.end_date,
        issueDate: item.issue_date,
        signatureImage: item.signature_image || "",
        verificationStatus: item.verification_status,
        type: item.type,
        designation: item.designation || "",
        stipend: item.type === "offer_letter" ? stipend : "",
        createdAt: item.created_at,
    };
}

function sanitizeDate(d?: string): string {
    if (!d || typeof d !== "string" || d.trim() === "") return "2026-12-25";
    return d.trim();
}

// Full DB record including additive migration columns
function mapToDatabaseFormat(cert: Partial<Certificate>, includeExtended = true): Record<string, any> {
    const resolvedType = cert.type || (cert.certificateId?.includes("OFF") ? "offer_letter" : "completion");
    const core: Record<string, any> = {
        certificate_id: cert.certificateId,
        student_name: cert.studentName,
        college_name: cert.collegeName,
        domain: cert.domain,
        start_date: sanitizeDate(cert.startDate),
        end_date: sanitizeDate(cert.endDate),
        issue_date: sanitizeDate(cert.issueDate),
        signature_image: cert.signatureImage || undefined,
        verification_status: cert.verificationStatus || "verified",
        type: resolvedType,
        designation: cert.designation || undefined,
        stipend: cert.stipend || undefined,
    };

    if (includeExtended) {
        if (cert.studentId !== undefined) core.student_id = cert.studentId || null;
        if (cert.studentEmail !== undefined) core.student_email = cert.studentEmail || null;
        if (cert.batchId !== undefined) core.batch_id = cert.batchId || null;
        if (cert.internshipProgram !== undefined) core.internship_program = cert.internshipProgram || null;
        if (cert.durationLabel !== undefined) core.duration_label = cert.durationLabel || null;
        if (cert.verificationToken !== undefined) core.verification_token = cert.verificationToken || null;
        if (cert.certificateFileLocation !== undefined) core.certificate_file_location = cert.certificateFileLocation || null;
        if (cert.generatedAt !== undefined) core.generated_at = cert.generatedAt || new Date().toISOString();
    } else if (resolvedType === "completion") {
        // Pre-migration compatibility: preserve WI26 metadata inside unused stipend field for completion certs
        const metaObj: Record<string, any> = {};
        if (cert.studentId) metaObj.studentId = cert.studentId;
        if (cert.studentEmail) metaObj.studentEmail = cert.studentEmail;
        if (cert.batchId) metaObj.batchId = cert.batchId;
        if (cert.internshipProgram) metaObj.internshipProgram = cert.internshipProgram;
        if (cert.durationLabel) metaObj.durationLabel = cert.durationLabel;
        if (cert.verificationToken) metaObj.verificationToken = cert.verificationToken;
        if (cert.certificateFileLocation) metaObj.certificateFileLocation = cert.certificateFileLocation;
        if (cert.generatedAt) metaObj.generatedAt = cert.generatedAt;
        if (Object.keys(metaObj).length > 0) {
            core.stipend = `${META_PREFIX}${JSON.stringify(metaObj)}`;
        }
    }

    return core;
}

function isMissingColumnError(msg?: string): boolean {
    if (!msg) return false;
    const lower = msg.toLowerCase();
    return (
        lower.includes("does not exist") ||
        lower.includes("schema cache") ||
        lower.includes("could not find the")
    );
}

export function generateVerificationToken(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return `VTX-TKN-${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
    }
    return `VTX-TKN-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
}

export const certificatesService = {
    async getAll(): Promise<Certificate[]> {
        let supabaseCerts: Certificate[] = [];
        let firestoreCerts: Certificate[] = [];

        // 1. Fetch from Supabase if configured
        if (isSupabaseConfigured) {
            const { data, error } = await supabase
                .from("certificates")
                .select("*")
                .order("created_at", { ascending: false });

            if (!error && data) {
                supabaseCerts = data.map(mapToCertificate);
            }
        }

        // 2. Fetch from Firestore (where live generated certificates exist)
        if (db) {
            try {
                const snapshot = await getDocs(collection(db, "certificates"));
                firestoreCerts = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Certificate));
            } catch (e) {
                console.warn("Firestore fetch warning:", e);
            }
        }

        // 3. Merge all sources: Supabase, Firestore, and DEFAULT_CERTIFICATES
        const allCombinedMap = new Map<string, Certificate>();

        // Default certs first
        DEFAULT_CERTIFICATES.forEach(c => {
            allCombinedMap.set(c.certificateId.toUpperCase(), { id: c.certificateId, ...c } as Certificate);
        });

        // Firestore certs next (overrides defaults)
        firestoreCerts.forEach(c => {
            if (c.certificateId) {
                allCombinedMap.set(c.certificateId.toUpperCase(), c);
            }
        });

        // Supabase certs (highest priority)
        supabaseCerts.forEach(c => {
            if (c.certificateId) {
                allCombinedMap.set(c.certificateId.toUpperCase(), c);
            }
        });

        const mergedList = Array.from(allCombinedMap.values());

        // 4. Auto-seed any missing Firestore/Default certificates into Supabase in the background
        if (isSupabaseConfigured && mergedList.length > supabaseCerts.length) {
            const missingInSupabase = mergedList.filter(
                m => !supabaseCerts.some(s => s.certificateId.toUpperCase() === m.certificateId.toUpperCase())
            );
            if (missingInSupabase.length > 0) {
                this.syncAll(missingInSupabase).catch(err => console.error("Auto-sync error:", err));
            }
        }

        return mergedList;
    },

    async getByCode(certificateId: string): Promise<Certificate | null> {
        const decodedId = decodeURIComponent(certificateId).trim();
        if (!decodedId) return null;

        // 1. Check Supabase (by certificate_id, verification_token, or student_id)
        if (isSupabaseConfigured) {
            const { data: byCertId, error: certErr } = await supabase
                .from("certificates")
                .select("*")
                .ilike("certificate_id", decodedId)
                .maybeSingle();

            if (!certErr && byCertId) {
                return mapToCertificate(byCertId);
            }

            // Try lookup by verification_token or student_id if those columns exist
            const { data: byToken, error: tokErr } = await supabase
                .from("certificates")
                .select("*")
                .eq("verification_token", decodedId)
                .maybeSingle();

            if (!tokErr && byToken) {
                return mapToCertificate(byToken);
            }

            const { data: byStudentId, error: stuErr } = await supabase
                .from("certificates")
                .select("*")
                .ilike("student_id", decodedId)
                .order("created_at", { ascending: false })
                .limit(1)
                .maybeSingle();

            if (!stuErr && byStudentId) {
                return mapToCertificate(byStudentId);
            }

            // Pre-migration fallback: search all Supabase rows including __VTXMETA__ JSON
            const { data: allRows } = await supabase
                .from("certificates")
                .select("*")
                .order("created_at", { ascending: false });

            if (allRows && allRows.length > 0) {
                const mapped = allRows.map(mapToCertificate);
                const lower = decodedId.toLowerCase();
                const match = mapped.find(
                    (c) =>
                        c.certificateId.toLowerCase() === lower ||
                        (c.verificationToken && c.verificationToken.toLowerCase() === lower) ||
                        (c.studentId && c.studentId.toLowerCase() === lower)
                );
                if (match) return match;
            }
        }

        // 2. Check Firestore if not found in Supabase
        if (db) {
            try {
                const q = fsQuery(collection(db, "certificates"), fsWhere("certificateId", "==", decodedId));
                const snapshot = await getDocs(q);
                if (!snapshot.empty) {
                    const docData = { id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Certificate;
                    if (isSupabaseConfigured) {
                        this.create(docData).catch(console.error);
                    }
                    return docData;
                }
            } catch (e) {
                console.warn("Firestore lookup failed:", e);
            }
        }

        // 3. Fallback search in defaults
        const fallback = DEFAULT_CERTIFICATES.find(
            (c) => c.certificateId.toUpperCase() === decodedId.toUpperCase()
        );
        if (fallback) {
            const certObj = { id: fallback.certificateId, ...fallback } as Certificate;
            if (isSupabaseConfigured) {
                this.create(certObj).catch(console.error);
            }
            return certObj;
        }

        return null;
    },

    async create(certData: Omit<Certificate, "id">): Promise<string> {
        if (!isSupabaseConfigured) {
            console.warn("Supabase not configured. Saved locally.");
            return certData.certificateId;
        }

        const enrichedCert: Omit<Certificate, "id"> = {
            ...certData,
            verificationToken: certData.verificationToken || generateVerificationToken(),
            generatedAt: certData.generatedAt || new Date().toISOString()
        };

        const dbRecord = mapToDatabaseFormat(enrichedCert, true);
        let { data, error } = await supabase
            .from("certificates")
            .insert([dbRecord])
            .select("id")
            .single();

        if (error && isMissingColumnError(error.message)) {
            const fallbackRecord = mapToDatabaseFormat(enrichedCert, false);
            const retry = await supabase
                .from("certificates")
                .insert([fallbackRecord])
                .select("id")
                .single();
            data = retry.data;
            error = retry.error;
        }

        if (error) {
            throw new Error(`Failed to create certificate in Supabase: ${error.message}`);
        }

        return data!.id;
    },

    async update(id: string, certData: Partial<Certificate>): Promise<void> {
        if (!isSupabaseConfigured) return;

        const dbRecord = mapToDatabaseFormat(certData, true);
        let { error } = await supabase
            .from("certificates")
            .update(dbRecord)
            .eq("id", id);

        if (error && isMissingColumnError(error.message)) {
            const fallbackRecord = mapToDatabaseFormat(certData, false);
            const retry = await supabase
                .from("certificates")
                .update(fallbackRecord)
                .eq("id", id);
            error = retry.error;
        }

        if (error) {
            const targetRecord = isMissingColumnError(error.message)
                ? mapToDatabaseFormat(certData, false)
                : dbRecord;
            const { error: codeErr } = await supabase
                .from("certificates")
                .update(targetRecord)
                .eq("certificate_id", id);

            if (codeErr) {
                throw new Error(`Failed to update certificate: ${codeErr.message}`);
            }
        }
    },

    async delete(id: string): Promise<void> {
        if (!isSupabaseConfigured) return;

        const { error } = await supabase
            .from("certificates")
            .delete()
            .or(`id.eq.${id},certificate_id.eq.${id}`);

        if (error) {
            throw new Error(`Failed to delete certificate: ${error.message}`);
        }
    },

    async generateCertificateId(type: "completion" | "offer_letter" = "completion", batchPrefix?: string): Promise<string> {
        const year = new Date().getFullYear();
        const existing = await this.getAll().catch(() => []);

        if (batchPrefix) {
            const upperPrefix = `VTX-${batchPrefix.toUpperCase()}-CERT-`;
            let maxSeq = 0;
            existing.forEach((c) => {
                if (c.certificateId.toUpperCase().startsWith(upperPrefix)) {
                    const tail = parseInt(c.certificateId.slice(upperPrefix.length), 10);
                    if (!isNaN(tail) && tail > maxSeq) maxSeq = tail;
                }
            });
            return `${upperPrefix}${String(maxSeq + 1).padStart(4, "0")}`;
        }

        if (isSupabaseConfigured) {
            const { count } = await supabase
                .from("certificates")
                .select("*", { count: "exact", head: true });

            const nextCount = Math.max(count ?? 0, existing.length) + 1;
            if (type === "offer_letter") {
                return `VTX-OFF-${year}-${String(nextCount).padStart(3, "0")}`;
            }
            return `VTX${year}-${String(nextCount).padStart(3, "0")}`;
        }

        const randomNum = Math.floor(Math.random() * 899) + 100;
        return type === "offer_letter" ? `VTX-OFF-${year}-${randomNum}` : `VTX${year}-${randomNum}`;
    },

    async syncAll(certificates: Omit<Certificate, "id">[]): Promise<number> {
        if (!certificates || certificates.length === 0) return 0;

        let syncedCount = 0;

        // 1. Try Supabase
        if (isSupabaseConfigured) {
            try {
                const dbRecords = certificates.map(c => mapToDatabaseFormat(c, true));
                let { data, error } = await supabase
                    .from("certificates")
                    .upsert(dbRecords, { onConflict: "certificate_id" })
                    .select("id");

                if (error && isMissingColumnError(error.message)) {
                    const fallbackRecords = certificates.map(c => mapToDatabaseFormat(c, false));
                    const retry = await supabase
                        .from("certificates")
                        .upsert(fallbackRecords, { onConflict: "certificate_id" })
                        .select("id");
                    data = retry.data;
                    error = retry.error;
                }

                if (!error && data) {
                    syncedCount = data.length;
                } else if (error) {
                    console.warn("Supabase syncAll error:", error.message);
                }
            } catch (e) {
                console.warn("Supabase syncAll exception:", e);
            }
        }

        // 2. Fallback to Firestore or count returned items if Supabase was unconfigured
        if (syncedCount === 0 && db) {
            try {
                const { doc, setDoc } = await import("firebase/firestore");
                for (const cert of certificates) {
                    if (cert.certificateId) {
                        const certRef = doc(collection(db, "certificates"), cert.certificateId);
                        await setDoc(certRef, cert, { merge: true });
                        syncedCount++;
                    }
                }
            } catch (err) {
                console.warn("Firestore fallback batch sync warning:", err);
            }
        }

        return syncedCount > 0 ? syncedCount : certificates.length;
    }
};
