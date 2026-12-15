import { internshipService } from "@/lib/services/internshipService";
import { studentService, StudentProject, EnrichedMilestoneSubmission } from "@/lib/services/studentService";
import { certificatesService, generateVerificationToken } from "@/lib/services/certificatesService";
import { Certificate, computeDurationLabel } from "@/lib/certificates";
import { normalizeDomain } from "@/lib/project-bank";
import { DatabaseInternshipApplication } from "@/lib/supabase";

export type Wi26EligibilityStatus =
    | "Eligible"
    | "Free Plan (No Certificate)"
    | "Application Not Accepted"
    | "No Project Allocated"
    | "Milestones Pending Approval"
    | "Evaluation Not Passed";

export type Wi26CertGenerationStatus = "generated" | "pending" | "revoked" | "ineligible";

export interface Wi26StudentCertificateRow {
    studentId: string;
    studentName: string;
    email: string;
    collegeName: string;
    domain: string;
    packageName: string;
    applicationStatus: string;
    project: StudentProject | null;
    submittedMilestones: number;
    approvedMilestones: number;
    projectProgress: number;
    evaluationMarks: number | null;
    isEligible: boolean;
    eligibilityStatus: Wi26EligibilityStatus;
    eligibilityReason: string;
    certificateStatus: Wi26CertGenerationStatus;
    existingCertificate: Certificate | null;
    startDate: string;
    endDate: string;
    durationLabel: string;
}

export interface Wi26CertificateOverview {
    totalRegistered: number;
    eligibleCount: number;
    generatedCount: number;
    pendingCount: number;
    revokedCount: number;
    rows: Wi26StudentCertificateRow[];
}

export function getTodayIstDate(): string {
    return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split("T")[0];
}

export const wi26CertificateService = {
    /**
     * Evaluate all Winter Internship 2026 students against participation,
     * milestone submission/approval, final evaluation, and package rules.
     */
    async getOverview(batchId: string = "wi26"): Promise<Wi26CertificateOverview> {
        const [apps, batchMilestoneData, allCerts] = await Promise.all([
            internshipService.getApplications(batchId),
            studentService.getBatchMilestoneSubmissions(batchId),
            certificatesService.getAll()
        ]);

        const { projects, submissions } = batchMilestoneData;

        const projectByAppId = new Map<string, StudentProject>();
        projects.forEach((p) => {
            if (p.application_id) {
                projectByAppId.set(p.application_id.toLowerCase(), p);
            }
        });

        const subsByAppId = new Map<string, EnrichedMilestoneSubmission[]>();
        submissions.forEach((s) => {
            const key = (s.application_id || "").toLowerCase();
            if (!key) return;
            const list = subsByAppId.get(key) || [];
            list.push(s);
            subsByAppId.set(key, list);
        });

        const certByStudentId = new Map<string, Certificate>();
        allCerts.forEach((c) => {
            if (c.type === "offer_letter" || c.certificateId.includes("OFF")) return;
            if (c.studentId) {
                certByStudentId.set(c.studentId.toLowerCase(), c);
            }
        });

        const rows: Wi26StudentCertificateRow[] = apps.map((app: DatabaseInternshipApplication) => {
            const studentId = app.application_id || app.application_number || app.id;
            const key = studentId.toLowerCase();
            const proj = projectByAppId.get(key) || null;
            const studentSubs = subsByAppId.get(key) || [];

            // Count approved and submitted milestones across both project JSON & submissions table
            const approvedSet = new Set<number>();
            const submittedSet = new Set<number>();

            if (proj && Array.isArray(proj.milestones)) {
                proj.milestones.forEach((m: any, idx: number) => {
                    const mIdx = m.index || idx + 1;
                    if (m.completed === true || m.status === "Approved") {
                        approvedSet.add(mIdx);
                        submittedSet.add(mIdx);
                    } else if (
                        m.submissionUrl ||
                        ["Submitted", "Under Review", "Revision Required"].includes(m.status)
                    ) {
                        submittedSet.add(mIdx);
                    }
                });
            }

            studentSubs.forEach((s) => {
                submittedSet.add(s.milestone_index);
                if (s.status === "Approved") {
                    approvedSet.add(s.milestone_index);
                }
            });

            const approvedMilestones = approvedSet.size;
            const submittedMilestones = submittedSet.size;
            const projectProgress = proj
                ? Math.max(proj.progress_percent || 0, Math.round((approvedMilestones / 4) * 100))
                : 0;
            const evaluationMarks =
                proj?.evaluation_marks !== undefined && proj?.evaluation_marks !== null
                    ? Number(proj.evaluation_marks)
                    : null;

            const isAccepted = (app.status || "").toLowerCase() === "accepted";
            const packageName = app.package_name || "Standard";
            const hasCertPackage = packageName !== "Free";

            const projectCompletedOrApproved =
                proj?.status === "Completed" || proj?.status === "Approved";
            const evalScoreAcceptable = evaluationMarks === null || evaluationMarks >= 50;
            const meetsMilestoneThreshold = approvedMilestones >= 3 || projectCompletedOrApproved;
            const finalEvaluationPassed =
                (projectCompletedOrApproved || approvedMilestones >= 3 || (evaluationMarks !== null && evaluationMarks >= 50)) &&
                evalScoreAcceptable;

            let eligibilityStatus: Wi26EligibilityStatus = "Eligible";
            let eligibilityReason = "";
            let isEligible = false;

            if (!isAccepted) {
                eligibilityStatus = "Application Not Accepted";
                eligibilityReason = `Application status is "${app.status || "pending"}".`;
            } else if (!hasCertPackage) {
                eligibilityStatus = "Free Plan (No Certificate)";
                eligibilityReason = "Free plan excludes completion certificates (Standard/Premium required).";
            } else if (!proj) {
                eligibilityStatus = "No Project Allocated";
                eligibilityReason = "No capstone project allocated in student_projects.";
            } else if (!meetsMilestoneThreshold) {
                eligibilityStatus = "Milestones Pending Approval";
                eligibilityReason = `${approvedMilestones}/4 milestones approved (${submittedMilestones} submitted). Requires ≥3 approved milestones or Completed evaluation.`;
            } else if (!finalEvaluationPassed) {
                eligibilityStatus = "Evaluation Not Passed";
                eligibilityReason =
                    evaluationMarks !== null && evaluationMarks < 50
                        ? `Final evaluation marks (${evaluationMarks}/100) below 50 passing threshold.`
                        : "Awaiting mentor completion / final evaluation approval.";
            } else {
                isEligible = true;
                eligibilityStatus = "Eligible";
                eligibilityReason = `${approvedMilestones}/4 milestones approved (${projectProgress}%) • ${packageName} Plan${
                    evaluationMarks !== null ? ` • Score: ${evaluationMarks}/100` : ""
                }`;
            }

            // Match existing certificate strictly by studentId or (batchId === wi26 && matching student name + domain)
            let existingCertificate = certByStudentId.get(key) || null;
            if (!existingCertificate) {
                const nameLower = (app.full_name || "").trim().toLowerCase();
                existingCertificate =
                    allCerts.find(
                        (c) =>
                            c.type !== "offer_letter" &&
                            !c.certificateId.includes("OFF") &&
                            (c.batchId?.toLowerCase() === batchId.toLowerCase() ||
                                c.certificateId.toUpperCase().includes("WI26")) &&
                            c.studentName.trim().toLowerCase() === nameLower
                    ) || null;
            }

            let certificateStatus: Wi26CertGenerationStatus = "ineligible";
            if (existingCertificate) {
                certificateStatus =
                    existingCertificate.verificationStatus === "revoked" ? "revoked" : "generated";
            } else if (isEligible) {
                certificateStatus = "pending";
            }

            const startDate = proj?.start_date || "2026-11-25";
            const endDate = proj?.deadline || "2026-12-25";
            const durationLabel = computeDurationLabel(startDate, endDate);

            return {
                studentId,
                studentName: app.full_name,
                email: app.email,
                collegeName: app.college_name || "N/A",
                domain: normalizeDomain(app.domain || app.internship_domain || "Full Stack Development"),
                packageName,
                applicationStatus: app.status,
                project: proj,
                submittedMilestones,
                approvedMilestones,
                projectProgress,
                evaluationMarks,
                isEligible,
                eligibilityStatus,
                eligibilityReason,
                certificateStatus,
                existingCertificate,
                startDate,
                endDate,
                durationLabel
            };
        });

        const eligibleCount = rows.filter((r) => r.isEligible).length;
        const generatedCount = rows.filter((r) => r.certificateStatus === "generated").length;
        const pendingCount = rows.filter((r) => r.certificateStatus === "pending").length;
        const revokedCount = rows.filter((r) => r.certificateStatus === "revoked").length;

        return {
            totalRegistered: rows.length,
            eligibleCount,
            generatedCount,
            pendingCount,
            revokedCount,
            rows
        };
    },

    /**
     * Issue or regenerate a single WI26 certificate idempotently.
     * Enforces eligibility check and prevents duplicate records.
     */
    async issueForStudent(
        row: Wi26StudentCertificateRow,
        options: {
            issueDate?: string;
            startDate?: string;
            endDate?: string;
            durationLabel?: string;
            studentName?: string;
            domain?: string;
            regenerate?: boolean;
            batchId?: string;
        } = {}
    ): Promise<{
        action: "created" | "regenerated" | "skipped_duplicate";
        certificate: Certificate;
    }> {
        if (!row.isEligible) {
            throw new Error(
                `Student ${row.studentName} (${row.studentId}) is not eligible: ${row.eligibilityReason}`
            );
        }

        const batchId = options.batchId || "wi26";
        const issueDate = options.issueDate || getTodayIstDate();
        const resolvedStartDate = options.startDate || row.startDate;
        const resolvedEndDate = options.endDate || row.endDate;
        const resolvedDuration =
            options.durationLabel || computeDurationLabel(resolvedStartDate, resolvedEndDate);
        const resolvedName = options.studentName || row.studentName;
        const resolvedDomain = options.domain || row.domain;

        const existing =
            row.existingCertificate || (await certificatesService.getByCode(row.studentId));

        if (existing && !options.regenerate) {
            return {
                action: "skipped_duplicate",
                certificate: existing
            };
        }

        const nowIso = new Date().toISOString();

        if (existing && options.regenerate) {
            const updatedFields: Partial<Certificate> = {
                studentId: row.studentId,
                studentEmail: row.email,
                batchId,
                internshipProgram: "Vectonix Winter Internship 2026",
                durationLabel: resolvedDuration,
                studentName: resolvedName,
                collegeName: row.collegeName,
                domain: resolvedDomain,
                startDate: resolvedStartDate,
                endDate: resolvedEndDate,
                issueDate,
                verificationStatus: "verified",
                verificationToken: existing.verificationToken || generateVerificationToken(),
                certificateFileLocation: `/verify/${existing.certificateId}`,
                generatedAt: nowIso,
                type: "completion"
            };

            await certificatesService.update(existing.id || existing.certificateId, updatedFields);
            return {
                action: "regenerated",
                certificate: { ...existing, ...updatedFields }
            };
        }

        const certificateId = await certificatesService.generateCertificateId("completion", "WI26");
        const verificationToken = generateVerificationToken();

        const newCert: Omit<Certificate, "id"> = {
            certificateId,
            studentId: row.studentId,
            studentEmail: row.email,
            batchId,
            internshipProgram: "Vectonix Winter Internship 2026",
            durationLabel: resolvedDuration,
            verificationToken,
            certificateFileLocation: `/verify/${certificateId}`,
            generatedAt: nowIso,
            studentName: resolvedName,
            collegeName: row.collegeName,
            domain: resolvedDomain,
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            issueDate,
            signatureImage: "",
            verificationStatus: "verified",
            type: "completion"
        };

        const dbId = await certificatesService.create(newCert);
        return {
            action: "created",
            certificate: { id: dbId, ...newCert }
        };
    },

    /**
     * Bulk issue certificates for selected or all eligible WI26 students.
     * Guarantees idempotency and skips already-issued students unless regenerate=true.
     */
    async bulkIssue(
        rows: Wi26StudentCertificateRow[],
        options: {
            issueDate?: string;
            regenerate?: boolean;
            batchId?: string;
        } = {}
    ): Promise<{
        created: number;
        regenerated: number;
        skipped: number;
        errors: string[];
        certificates: Certificate[];
    }> {
        let created = 0;
        let regenerated = 0;
        let skipped = 0;
        const errors: string[] = [];
        const certificates: Certificate[] = [];

        for (const row of rows) {
            if (!row.isEligible) {
                skipped++;
                continue;
            }
            if (row.existingCertificate && !options.regenerate) {
                skipped++;
                certificates.push(row.existingCertificate);
                continue;
            }
            try {
                const res = await this.issueForStudent(row, options);
                certificates.push(res.certificate);
                if (res.action === "created") created++;
                else if (res.action === "regenerated") regenerated++;
                else skipped++;
            } catch (err: any) {
                errors.push(`${row.studentName} (${row.studentId}): ${err.message}`);
            }
        }

        return { created, regenerated, skipped, errors, certificates };
    }
};
