"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import JSZip from "jszip";
import {
    Award,
    CheckCircle2,
    Clock,
    XCircle,
    Users,
    Search,
    ChevronDown,
    Eye,
    Download,
    RefreshCw,
    FileArchive,
    Sparkles,
    ShieldAlert,
    Check,
    X,
    ExternalLink,
    RotateCcw,
    Edit2
} from "lucide-react";
import CertificateCanvas, {
    CertificateCanvasRef,
    CertificateData
} from "@/components/admin/CertificateCanvas";
import {
    wi26CertificateService,
    Wi26CertificateOverview,
    Wi26StudentCertificateRow,
    getTodayIstDate
} from "@/lib/services/wi26CertificateService";
import { certificatesService } from "@/lib/services/certificatesService";
import { Certificate, computeDurationLabel } from "@/lib/certificates";

function rowToCanvasData(
    row: Wi26StudentCertificateRow,
    cert?: Certificate | null,
    issueDateOverride?: string
): CertificateData {
    const activeCert = cert || row.existingCertificate;
    return {
        studentName: row.studentName,
        collegeName: row.collegeName,
        domain: activeCert?.domain || row.domain,
        startDate: activeCert?.startDate || row.startDate,
        endDate: activeCert?.endDate || row.endDate,
        issueDate: activeCert?.issueDate || issueDateOverride || getTodayIstDate(),
        certificateId: activeCert?.certificateId || `PREVIEW-${row.studentId}`,
        studentId: row.studentId,
        studentEmail: row.email,
        internshipProgram: activeCert?.internshipProgram || "Vectonix Winter Internship 2026",
        durationLabel: activeCert?.durationLabel || row.durationLabel,
        signatureImage: activeCert?.signatureImage || "",
        type: "completion"
    };
}

export default function Wi26CertificateManager({
    onCertificatesChanged
}: {
    onCertificatesChanged?: () => void;
}) {
    const [overview, setOverview] = useState<Wi26CertificateOverview>({
        totalRegistered: 0,
        eligibleCount: 0,
        generatedCount: 0,
        pendingCount: 0,
        revokedCount: 0,
        rows: []
    });
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [domainFilter, setDomainFilter] = useState("all");
    const [eligibilityFilter, setEligibilityFilter] = useState<
        "all" | "eligible" | "ineligible" | "generated" | "pending" | "revoked"
    >("all");

    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [issueDate, setIssueDate] = useState<string>(getTodayIstDate());

    // Confirmation Summary Modal for Bulk Generation
    const [confirmBulkModal, setConfirmBulkModal] = useState<{
        rows: Wi26StudentCertificateRow[];
        mode: "all_eligible" | "selected";
    } | null>(null);

    const [actionBusy, setActionBusy] = useState(false);
    const [zipProgress, setZipProgress] = useState<{
        current: number;
        total: number;
        label: string;
    } | null>(null);

    // Preview Modal
    const [previewModalRow, setPreviewModalRow] = useState<Wi26StudentCertificateRow | null>(null);
    const previewCanvasRef = useRef<CertificateCanvasRef>(null);

    // Individual Custom Edit / Issue Modal
    const [editModalRow, setEditModalRow] = useState<Wi26StudentCertificateRow | null>(null);
    const [editForm, setEditForm] = useState({
        studentName: "",
        domain: "",
        startDate: "",
        endDate: "",
        durationLabel: "",
        issueDate: ""
    });

    // Offscreen renderer for bulk PDF / ZIP generation
    const [offscreenData, setOffscreenData] = useState<CertificateData | null>(null);
    const offscreenCanvasRef = useRef<CertificateCanvasRef>(null);

    const [toast, setToast] = useState<{ type: "success" | "error" | "info"; text: string } | null>(
        null
    );

    const showToast = (text: string, type: "success" | "error" | "info" = "success") => {
        setToast({ type, text });
        setTimeout(() => setToast(null), 5000);
    };

    const loadOverview = async () => {
        setLoading(true);
        try {
            const data = await wi26CertificateService.getOverview("wi26");
            setOverview(data);
        } catch (err: any) {
            console.error("WI26 overview load error:", err);
            showToast(`Failed to load WI26 data: ${err.message}`, "error");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadOverview();
    }, []);

    const filteredRows = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return overview.rows.filter((r) => {
            if (domainFilter !== "all" && r.domain.toLowerCase() !== domainFilter.toLowerCase()) {
                return false;
            }
            if (eligibilityFilter === "eligible" && !r.isEligible) return false;
            if (eligibilityFilter === "ineligible" && r.isEligible) return false;
            if (eligibilityFilter === "generated" && r.certificateStatus !== "generated") return false;
            if (eligibilityFilter === "pending" && r.certificateStatus !== "pending") return false;
            if (eligibilityFilter === "revoked" && r.certificateStatus !== "revoked") return false;

            if (q) {
                const match =
                    r.studentName.toLowerCase().includes(q) ||
                    r.studentId.toLowerCase().includes(q) ||
                    r.email.toLowerCase().includes(q) ||
                    r.domain.toLowerCase().includes(q) ||
                    (r.existingCertificate?.certificateId || "").toLowerCase().includes(q);
                if (!match) return false;
            }
            return true;
        });
    }, [overview.rows, searchTerm, domainFilter, eligibilityFilter]);

    const selectedRows = useMemo(
        () => overview.rows.filter((r) => selectedIds.includes(r.studentId)),
        [overview.rows, selectedIds]
    );

    const pendingEligibleRows = useMemo(
        () => overview.rows.filter((r) => r.isEligible && !r.existingCertificate),
        [overview.rows]
    );

    const generatedRows = useMemo(
        () =>
            overview.rows.filter(
                (r) => r.existingCertificate && r.existingCertificate.verificationStatus === "verified"
            ),
        [overview.rows]
    );

    const toggleSelectAllFiltered = (checked: boolean) => {
        if (checked) {
            setSelectedIds(filteredRows.map((r) => r.studentId));
        } else {
            setSelectedIds([]);
        }
    };

    const toggleSelectOne = (studentId: string) => {
        setSelectedIds((prev) =>
            prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
        );
    };

    // Render any CertificateData offscreen into a high-resolution A4 landscape PDF Blob
    const renderRowToPdfBlob = async (data: CertificateData): Promise<Blob> => {
        setOffscreenData(data);
        await new Promise((r) => setTimeout(r, 220));
        if (!offscreenCanvasRef.current) {
            throw new Error("Offscreen certificate renderer is not ready.");
        }
        return offscreenCanvasRef.current.getPDFBlob();
    };

    const handleSingleGenerate = async (row: Wi26StudentCertificateRow, regenerate = false) => {
        if (!row.isEligible) {
            showToast(`Cannot issue: ${row.eligibilityReason}`, "error");
            return;
        }
        if (
            regenerate &&
            !window.confirm(
                `Regenerate certificate for ${row.studentName} (${row.studentId})? This updates the existing Certificate ID ${row.existingCertificate?.certificateId} without creating duplicates.`
            )
        ) {
            return;
        }

        setActionBusy(true);
        try {
            const res = await wi26CertificateService.issueForStudent(row, {
                issueDate,
                regenerate
            });
            showToast(
                res.action === "created"
                    ? `Issued ${res.certificate.certificateId} for ${row.studentName}!`
                    : res.action === "regenerated"
                    ? `Regenerated ${res.certificate.certificateId} for ${row.studentName}!`
                    : `Certificate ${res.certificate.certificateId} already exists (duplicate prevented).`
            );
            await loadOverview();
            onCertificatesChanged?.();
        } catch (err: any) {
            showToast(`Generation error: ${err.message}`, "error");
        } finally {
            setActionBusy(false);
        }
    };

    const handleConfirmBulkGenerate = async () => {
        if (!confirmBulkModal) return;
        const targetRows = confirmBulkModal.rows.filter((r) => r.isEligible && !r.existingCertificate);
        setActionBusy(true);
        try {
            const res = await wi26CertificateService.bulkIssue(targetRows, {
                issueDate,
                regenerate: false
            });
            setConfirmBulkModal(null);
            setSelectedIds([]);
            await loadOverview();
            onCertificatesChanged?.();

            if (res.errors.length > 0) {
                showToast(
                    `Generated ${res.created}, skipped ${res.skipped}. ${res.errors.length} error(s): ${res.errors[0]}`,
                    "error"
                );
            } else {
                showToast(
                    `Bulk issuance complete: ${res.created} certificates generated, ${res.skipped} skipped.`,
                    "success"
                );
            }
        } catch (err: any) {
            showToast(`Bulk issuance failed: ${err.message}`, "error");
        } finally {
            setActionBusy(false);
        }
    };

    const handleDownloadSinglePdf = async (row: Wi26StudentCertificateRow) => {
        if (!row.existingCertificate) return;
        setActionBusy(true);
        try {
            const data = rowToCanvasData(row, row.existingCertificate);
            const blob = await renderRowToPdfBlob(data);
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `Certificate_${row.studentName.replace(/[^a-zA-Z0-9_-]+/g, "_")}_${
                row.existingCertificate.certificateId
            }.pdf`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        } catch (err: any) {
            showToast(`PDF download failed: ${err.message}`, "error");
        } finally {
            setOffscreenData(null);
            setActionBusy(false);
        }
    };

    const handleDownloadZip = async (rowsToExport: Wi26StudentCertificateRow[], zipFilename: string) => {
        const validRows = rowsToExport.filter((r) => r.existingCertificate);
        if (validRows.length === 0) {
            showToast("No generated certificates selected for download.", "error");
            return;
        }

        if (validRows.length === 1) {
            await handleDownloadSinglePdf(validRows[0]);
            return;
        }

        setActionBusy(true);
        setZipProgress({ current: 0, total: validRows.length, label: "Preparing PDFs..." });

        try {
            const zip = new JSZip();
            for (let i = 0; i < validRows.length; i++) {
                const row = validRows[i];
                const cert = row.existingCertificate!;
                setZipProgress({
                    current: i + 1,
                    total: validRows.length,
                    label: `Rendering ${row.studentName} (${cert.certificateId})...`
                });
                const blob = await renderRowToPdfBlob(rowToCanvasData(row, cert));
                const safeName = row.studentName.replace(/[^a-zA-Z0-9_-]+/g, "_");
                const safeId = cert.certificateId.replace(/[^a-zA-Z0-9_-]+/g, "_");
                zip.file(`${safeName}_${safeId}.pdf`, blob);
            }

            setZipProgress({
                current: validRows.length,
                total: validRows.length,
                label: "Compressing ZIP archive..."
            });
            const zipBlob = await zip.generateAsync({ type: "blob" });
            const url = URL.createObjectURL(zipBlob);
            const link = document.createElement("a");
            link.href = url;
            link.download = zipFilename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);

            showToast(`Downloaded ${validRows.length} certificates in ${zipFilename}!`, "success");
        } catch (err: any) {
            showToast(`ZIP export error: ${err.message}`, "error");
        } finally {
            setOffscreenData(null);
            setZipProgress(null);
            setActionBusy(false);
        }
    };

    const handleToggleRevoke = async (row: Wi26StudentCertificateRow) => {
        const cert = row.existingCertificate;
        if (!cert) return;
        const nextStatus = cert.verificationStatus === "verified" ? "revoked" : "verified";
        if (
            !window.confirm(
                nextStatus === "revoked"
                    ? `Revoke certificate ${cert.certificateId} for ${row.studentName}?`
                    : `Restore certificate ${cert.certificateId} to VALID status?`
            )
        ) {
            return;
        }
        setActionBusy(true);
        try {
            await certificatesService.update(cert.id || cert.certificateId, {
                verificationStatus: nextStatus
            });
            showToast(
                `Certificate ${cert.certificateId} status set to ${nextStatus.toUpperCase()}.`,
                nextStatus === "revoked" ? "info" : "success"
            );
            await loadOverview();
            onCertificatesChanged?.();
        } catch (err: any) {
            showToast(`Status update error: ${err.message}`, "error");
        } finally {
            setActionBusy(false);
        }
    };

    const domainsList = useMemo(() => {
        const s = new Set(overview.rows.map((r) => r.domain));
        return Array.from(s).sort();
    }, [overview.rows]);

    const selectedEligiblePending = selectedRows.filter(
        (r) => r.isEligible && !r.existingCertificate
    );
    const selectedGenerated = selectedRows.filter((r) => !!r.existingCertificate);

    return (
        <div className="space-y-6">
            {/* Hidden Offscreen Renderer for Bulk PDF/ZIP */}
            <div
                style={{
                    position: "fixed",
                    left: "-99999px",
                    top: 0,
                    pointerEvents: "none",
                    opacity: 0
                }}
                aria-hidden="true"
            >
                {offscreenData && (
                    <CertificateCanvas ref={offscreenCanvasRef} data={offscreenData} scale={1} />
                )}
            </div>

            {/* Toast Notification */}
            {toast && (
                <div
                    className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-xl shadow-xl flex items-center gap-3 border text-sm font-medium ${
                        toast.type === "error"
                            ? "bg-red-900 text-white border-red-700"
                            : toast.type === "info"
                            ? "bg-slate-900 text-white border-slate-700"
                            : "bg-emerald-900 text-white border-emerald-700"
                    }`}
                >
                    {toast.type === "error" ? (
                        <XCircle className="h-4 w-4 text-red-300 shrink-0" />
                    ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
                    )}
                    <span>{toast.text}</span>
                </div>
            )}

            {/* Section Header */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-100">
                                CERTIFICATE MANAGEMENT
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-100">
                                25 Nov 2026 – 25 Dec 2026
                            </span>
                        </div>
                        <h2 className="text-xl font-bold text-slate-900 mt-1.5">
                            A. Winter Internship 2026 (WI26)
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Strict eligibility gating: Accepted cohort participants • Standard/Premium tier • ≥3 approved milestones &amp; final mentor evaluation.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                            <span className="text-[11px] font-semibold text-slate-500">Issue Date:</span>
                            <input
                                type="date"
                                value={issueDate}
                                onChange={(e) => setIssueDate(e.target.value)}
                                className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none"
                            />
                        </div>

                        <button
                            type="button"
                            onClick={loadOverview}
                            disabled={loading || actionBusy}
                            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                            title="Refresh WI26 Eligibility & Certificates"
                        >
                            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                        </button>
                    </div>
                </div>

                {/* A. KPI Summary Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                        {
                            label: "Total Registered",
                            value: overview.totalRegistered,
                            color: "text-slate-900",
                            bg: "bg-slate-50 border-slate-200"
                        },
                        {
                            label: "Eligible Students",
                            value: overview.eligibleCount,
                            color: "text-indigo-700",
                            bg: "bg-indigo-50/70 border-indigo-200"
                        },
                        {
                            label: "Generated",
                            value: overview.generatedCount,
                            color: "text-emerald-700",
                            bg: "bg-emerald-50/70 border-emerald-200"
                        },
                        {
                            label: "Pending",
                            value: overview.pendingCount,
                            color: "text-amber-700",
                            bg: "bg-amber-50/70 border-amber-200"
                        },
                        {
                            label: "Revoked",
                            value: overview.revokedCount,
                            color: "text-rose-700",
                            bg: "bg-rose-50/70 border-rose-200"
                        }
                    ].map((stat) => (
                        <div key={stat.label} className={`p-4 rounded-xl border ${stat.bg}`}>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                {stat.label}
                            </p>
                            <p className={`text-2xl font-extrabold mt-1 ${stat.color}`}>{stat.value}</p>
                        </div>
                    ))}
                </div>

                {/* C. Generation & Download Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <button
                            type="button"
                            disabled={actionBusy || pendingEligibleRows.length === 0}
                            onClick={() =>
                                setConfirmBulkModal({
                                    rows: pendingEligibleRows,
                                    mode: "all_eligible"
                                })
                            }
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white shadow-sm cursor-pointer transition-colors"
                        >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Generate All Eligible ({pendingEligibleRows.length})</span>
                        </button>

                        {selectedIds.length > 0 && (
                            <>
                                <button
                                    type="button"
                                    disabled={actionBusy || selectedEligiblePending.length === 0}
                                    onClick={() =>
                                        setConfirmBulkModal({
                                            rows: selectedEligiblePending,
                                            mode: "selected"
                                        })
                                    }
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white shadow-sm cursor-pointer"
                                >
                                    <Award className="h-3.5 w-3.5" />
                                    <span>Generate Selected Eligible ({selectedEligiblePending.length})</span>
                                </button>

                                <button
                                    type="button"
                                    disabled={actionBusy || selectedGenerated.length === 0}
                                    onClick={() =>
                                        handleDownloadZip(
                                            selectedGenerated,
                                            `Vectonix_WI26_Selected_Certificates_${issueDate}.zip`
                                        )
                                    }
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-900 disabled:opacity-45 text-white shadow-sm cursor-pointer"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    <span>Download Selected ({selectedGenerated.length})</span>
                                </button>
                            </>
                        )}
                    </div>

                    <button
                        type="button"
                        disabled={actionBusy || generatedRows.length === 0}
                        onClick={() =>
                            handleDownloadZip(
                                generatedRows,
                                `Vectonix_WI26_All_Certificates_${issueDate}.zip`
                            )
                        }
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-45 text-slate-800 shadow-sm cursor-pointer"
                    >
                        <FileArchive className="h-4 w-4 text-indigo-600" />
                        <span>Download All Generated as ZIP ({generatedRows.length})</span>
                    </button>
                </div>

                {zipProgress && (
                    <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-between text-xs text-indigo-900">
                        <div className="flex items-center gap-2 font-semibold">
                            <RefreshCw className="h-4 w-4 animate-spin text-indigo-600" />
                            <span>{zipProgress.label}</span>
                        </div>
                        <span className="font-mono font-bold">
                            {zipProgress.current} / {zipProgress.total}
                        </span>
                    </div>
                )}
            </div>

            {/* Filter Bar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                <div className="relative flex-1">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                        type="text"
                        placeholder="Search student name, ID (VTX-WI26-...), email, or Certificate ID..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl pl-10 pr-4 py-2 text-xs font-medium text-slate-800"
                    />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative">
                        <select
                            value={domainFilter}
                            onChange={(e) => setDomainFilter(e.target.value)}
                            className="appearance-none bg-slate-50 border border-slate-200 px-3 py-2 pr-8 rounded-xl text-xs font-medium text-slate-700 cursor-pointer"
                        >
                            <option value="all">All Domains</option>
                            {domainsList.map((d) => (
                                <option key={d} value={d}>
                                    {d}
                                </option>
                            ))}
                        </select>
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                    </div>

                    <div className="relative">
                        <select
                            value={eligibilityFilter}
                            onChange={(e) => setEligibilityFilter(e.target.value as any)}
                            className="appearance-none bg-slate-50 border border-slate-200 px-3 py-2 pr-8 rounded-xl text-xs font-medium text-slate-700 cursor-pointer"
                        >
                            <option value="all">All Students ({overview.totalRegistered})</option>
                            <option value="eligible">Eligible ({overview.eligibleCount})</option>
                            <option value="pending">Pending Generation ({overview.pendingCount})</option>
                            <option value="generated">Generated ({overview.generatedCount})</option>
                            <option value="revoked">Revoked ({overview.revokedCount})</option>
                            <option value="ineligible">Not Eligible</option>
                        </select>
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                    </div>
                </div>
            </div>

            {/* B. Student List Table */}
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs min-w-[980px]">
                        <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                                <th className="py-3.5 px-4 w-10">
                                    <input
                                        type="checkbox"
                                        checked={
                                            filteredRows.length > 0 &&
                                            filteredRows.every((r) => selectedIds.includes(r.studentId))
                                        }
                                        onChange={(e) => toggleSelectAllFiltered(e.target.checked)}
                                        className="rounded border-slate-300"
                                    />
                                </th>
                                <th className="py-3.5 px-4">Student &amp; ID</th>
                                <th className="py-3.5 px-4">Email</th>
                                <th className="py-3.5 px-4">Domain &amp; Tier</th>
                                <th className="py-3.5 px-4">Eligibility Status</th>
                                <th className="py-3.5 px-4">Certificate Status</th>
                                <th className="py-3.5 px-4">Certificate ID</th>
                                <th className="py-3.5 px-4 text-right">Controls</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {loading ? (
                                <tr>
                                    <td colSpan={8} className="py-12 text-center text-slate-400">
                                        <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-600" />
                                        Evaluating WI26 student records &amp; eligibility...
                                    </td>
                                </tr>
                            ) : filteredRows.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="py-12 text-center text-slate-400">
                                        No WI26 candidates match your filter.
                                    </td>
                                </tr>
                            ) : (
                                filteredRows.map((row) => {
                                    const cert = row.existingCertificate;
                                    const isChecked = selectedIds.includes(row.studentId);

                                    return (
                                        <tr key={row.studentId} className="hover:bg-slate-50/70 transition-colors">
                                            <td className="py-3.5 px-4">
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => toggleSelectOne(row.studentId)}
                                                    className="rounded border-slate-300"
                                                />
                                            </td>
                                            <td className="py-3.5 px-4">
                                                <div className="font-semibold text-slate-900">{row.studentName}</div>
                                                <div className="font-mono text-[11px] text-indigo-600 font-bold">
                                                    {row.studentId}
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4 text-slate-600">{row.email}</td>
                                            <td className="py-3.5 px-4">
                                                <div className="font-medium text-slate-900">{row.domain}</div>
                                                <span
                                                    className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                                                        row.packageName === "Premium"
                                                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                                                            : row.packageName === "Standard"
                                                            ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                                            : "bg-slate-100 text-slate-600 border border-slate-200"
                                                    }`}
                                                >
                                                    {row.packageName}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 max-w-[230px]">
                                                <span
                                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                                        row.isEligible
                                                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                            : "bg-slate-100 text-slate-600 border border-slate-200"
                                                    }`}
                                                >
                                                    {row.isEligible ? (
                                                        <CheckCircle2 className="h-3 w-3" />
                                                    ) : (
                                                        <ShieldAlert className="h-3 w-3" />
                                                    )}
                                                    {row.eligibilityStatus}
                                                </span>
                                                <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                                                    {row.eligibilityReason}
                                                </p>
                                            </td>
                                            <td className="py-3.5 px-4 whitespace-nowrap">
                                                {row.certificateStatus === "generated" ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                        <CheckCircle2 className="h-3 w-3" />
                                                        Generated (Valid)
                                                    </span>
                                                ) : row.certificateStatus === "revoked" ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                                        <XCircle className="h-3 w-3" />
                                                        Revoked
                                                    </span>
                                                ) : row.certificateStatus === "pending" ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                                        <Clock className="h-3 w-3" />
                                                        Pending Issuance
                                                    </span>
                                                ) : (
                                                    <span className="text-[11px] text-slate-400 italic">Not Eligible</span>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                                                {cert ? (
                                                    <Link
                                                        href={`/verify/${cert.certificateId}`}
                                                        target="_blank"
                                                        className="inline-flex items-center gap-1 text-indigo-600 font-bold hover:underline"
                                                    >
                                                        <span>{cert.certificateId}</span>
                                                        <ExternalLink className="h-3 w-3" />
                                                    </Link>
                                                ) : (
                                                    <span className="text-slate-400">—</span>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setPreviewModalRow(row)}
                                                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-indigo-50 text-indigo-600 cursor-pointer"
                                                        title="Preview A4 Certificate"
                                                    >
                                                        <Eye className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={!row.isEligible || actionBusy}
                                                        onClick={() => {
                                                            const activeCert = row.existingCertificate;
                                                            const sDate = activeCert?.startDate || row.startDate;
                                                            const eDate = activeCert?.endDate || row.endDate;
                                                            setEditForm({
                                                                studentName: activeCert?.studentName || row.studentName,
                                                                domain: activeCert?.domain || row.domain,
                                                                startDate: sDate,
                                                                endDate: eDate,
                                                                durationLabel:
                                                                    activeCert?.durationLabel ||
                                                                    computeDurationLabel(sDate, eDate),
                                                                issueDate: activeCert?.issueDate || issueDate
                                                            });
                                                            setEditModalRow(row);
                                                        }}
                                                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40 text-slate-700 cursor-pointer disabled:cursor-not-allowed"
                                                        title="Customize Dates / Duration & Issue"
                                                    >
                                                        <Edit2 className="h-3.5 w-3.5" />
                                                    </button>

                                                    {!cert ? (
                                                        <button
                                                            type="button"
                                                            disabled={!row.isEligible || actionBusy}
                                                            onClick={() => handleSingleGenerate(row, false)}
                                                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-100 disabled:text-slate-400 text-white cursor-pointer disabled:cursor-not-allowed"
                                                            title={
                                                                row.isEligible
                                                                    ? "Generate Certificate"
                                                                    : row.eligibilityReason
                                                            }
                                                        >
                                                            Generate
                                                        </button>
                                                    ) : (
                                                        <>
                                                            <button
                                                                type="button"
                                                                disabled={actionBusy}
                                                                onClick={() => handleDownloadSinglePdf(row)}
                                                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                                                                title="Download Print-Ready PDF"
                                                            >
                                                                <Download className="h-3.5 w-3.5" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={!row.isEligible || actionBusy}
                                                                onClick={() => handleSingleGenerate(row, true)}
                                                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-700 cursor-pointer"
                                                                title="Regenerate Certificate"
                                                            >
                                                                <RotateCcw className="h-3.5 w-3.5" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={actionBusy}
                                                                onClick={() => handleToggleRevoke(row)}
                                                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                                                    cert.verificationStatus === "verified"
                                                                        ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                                                                        : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                                                }`}
                                                            >
                                                                {cert.verificationStatus === "verified" ? "Revoke" : "Restore"}
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Individual Custom Details & Issue Modal */}
            <AnimatePresence>
                {editModalRow && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-4"
                        >
                            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                                <div>
                                    <h3 className="text-base font-bold text-slate-900">
                                        {editModalRow.existingCertificate
                                            ? "Edit & Regenerate Certificate"
                                            : "Customize & Issue Certificate"}
                                    </h3>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        {editModalRow.studentId} • {editModalRow.email}
                                    </p>
                                </div>
                                <button
                                    onClick={() => setEditModalRow(null)}
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>

                            <form
                                onSubmit={async (e) => {
                                    e.preventDefault();
                                    setActionBusy(true);
                                    try {
                                        const res = await wi26CertificateService.issueForStudent(editModalRow, {
                                            studentName: editForm.studentName.trim(),
                                            domain: editForm.domain.trim(),
                                            startDate: editForm.startDate,
                                            endDate: editForm.endDate,
                                            durationLabel: editForm.durationLabel.trim(),
                                            issueDate: editForm.issueDate,
                                            regenerate: !!editModalRow.existingCertificate
                                        });
                                        showToast(
                                            res.action === "regenerated"
                                                ? `Updated ${res.certificate.certificateId} for ${editForm.studentName}!`
                                                : `Issued ${res.certificate.certificateId} for ${editForm.studentName}!`
                                        );
                                        setEditModalRow(null);
                                        await loadOverview();
                                        onCertificatesChanged?.();
                                    } catch (err: any) {
                                        showToast(`Error: ${err.message}`, "error");
                                    } finally {
                                        setActionBusy(false);
                                    }
                                }}
                                className="space-y-3.5 text-xs"
                            >
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">Student Name</label>
                                    <input
                                        type="text"
                                        required
                                        value={editForm.studentName}
                                        onChange={(e) => setEditForm({ ...editForm, studentName: e.target.value })}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-indigo-500 focus:outline-none"
                                    />
                                </div>

                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">Internship Domain</label>
                                    <input
                                        type="text"
                                        required
                                        value={editForm.domain}
                                        onChange={(e) => setEditForm({ ...editForm, domain: e.target.value })}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-indigo-500 focus:outline-none"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block font-semibold text-slate-700 mb-1">Start Date</label>
                                        <input
                                            type="date"
                                            required
                                            value={editForm.startDate}
                                            onChange={(e) => {
                                                const newStart = e.target.value;
                                                setEditForm((prev) => ({
                                                    ...prev,
                                                    startDate: newStart,
                                                    durationLabel: computeDurationLabel(newStart, prev.endDate)
                                                }));
                                            }}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-indigo-500 focus:outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block font-semibold text-slate-700 mb-1">End Date</label>
                                        <input
                                            type="date"
                                            required
                                            value={editForm.endDate}
                                            onChange={(e) => {
                                                const newEnd = e.target.value;
                                                setEditForm((prev) => ({
                                                    ...prev,
                                                    endDate: newEnd,
                                                    durationLabel: computeDurationLabel(prev.startDate, newEnd)
                                                }));
                                            }}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-indigo-500 focus:outline-none"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block font-semibold text-slate-700 mb-1">Duration Label</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="e.g. 1-week or 4-week"
                                            value={editForm.durationLabel}
                                            onChange={(e) => setEditForm({ ...editForm, durationLabel: e.target.value })}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-indigo-500 focus:outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block font-semibold text-slate-700 mb-1">Issue Date</label>
                                        <input
                                            type="date"
                                            required
                                            value={editForm.issueDate}
                                            onChange={(e) => setEditForm({ ...editForm, issueDate: e.target.value })}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-indigo-500 focus:outline-none"
                                        />
                                    </div>
                                </div>

                                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                    <button
                                        type="button"
                                        onClick={() => setEditModalRow(null)}
                                        className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={actionBusy}
                                        className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-sm cursor-pointer"
                                    >
                                        {actionBusy
                                            ? "Saving..."
                                            : editModalRow.existingCertificate
                                            ? "Update & Regenerate"
                                            : "Save & Issue Certificate"}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Bulk Confirmation Summary Modal */}
            <AnimatePresence>
                {confirmBulkModal && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4"
                        >
                            <div className="flex items-start justify-between">
                                <div>
                                    <h3 className="text-lg font-bold text-slate-900">
                                        Confirm Certificate Generation
                                    </h3>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Review eligibility summary before issuing official credentials.
                                    </p>
                                </div>
                                <button
                                    onClick={() => setConfirmBulkModal(null)}
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>

                            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
                                <div className="flex justify-between">
                                    <span className="text-slate-600">Eligible Students Selected:</span>
                                    <strong className="text-indigo-700 text-sm">
                                        {confirmBulkModal.rows.length}
                                    </strong>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-600">Program:</span>
                                    <strong className="text-slate-900">Winter Internship 2026</strong>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-600">Issue Date:</span>
                                    <strong className="text-slate-900">{issueDate}</strong>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-600">Duplicate Protection:</span>
                                    <strong className="text-emerald-700">Enabled (Idempotent)</strong>
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setConfirmBulkModal(null)}
                                    className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={handleConfirmBulkGenerate}
                                    className="px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer flex items-center gap-1.5"
                                >
                                    <Check className="h-3.5 w-3.5" />
                                    <span>
                                        {actionBusy
                                            ? "Generating..."
                                            : `Issue ${confirmBulkModal.rows.length} Certificate(s)`}
                                    </span>
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Preview Modal (Before or After Generation) */}
            <AnimatePresence>
                {previewModalRow && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-sm">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[95vh] overflow-y-auto"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200">
                                <div>
                                    <h3 className="text-base font-bold text-slate-900">
                                        A4 Landscape Preview — {previewModalRow.studentName}
                                    </h3>
                                    <p className="text-xs text-slate-500">
                                        {previewModalRow.existingCertificate
                                            ? `Issued ID: ${previewModalRow.existingCertificate.certificateId}`
                                            : "Pre-generation preview (not yet issued)"}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    {previewModalRow.existingCertificate ? (
                                        <button
                                            type="button"
                                            onClick={() => previewCanvasRef.current?.downloadPDF()}
                                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                                        >
                                            <Download className="h-4 w-4" />
                                            <span>Download A4 PDF</span>
                                        </button>
                                    ) : previewModalRow.isEligible ? (
                                        <button
                                            type="button"
                                            disabled={actionBusy}
                                            onClick={async () => {
                                                await handleSingleGenerate(previewModalRow, false);
                                                setPreviewModalRow(null);
                                            }}
                                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                        >
                                            <Award className="h-4 w-4" />
                                            <span>Issue Official Certificate</span>
                                        </button>
                                    ) : null}
                                    <button
                                        onClick={() => setPreviewModalRow(null)}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                                    >
                                        <X className="h-5 w-5" />
                                    </button>
                                </div>
                            </div>

                            <div className="p-4 sm:p-6 bg-slate-100 flex justify-center overflow-x-auto">
                                <CertificateCanvas
                                    ref={previewCanvasRef}
                                    data={rowToCanvasData(
                                        previewModalRow,
                                        previewModalRow.existingCertificate,
                                        issueDate
                                    )}
                                    scale={0.62}
                                />
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
