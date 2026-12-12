"use client";

import { useState, useEffect, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import * as XLSX from "xlsx";
import {
    Target,
    Search,
    ArrowLeft,
    RefreshCw,
    CheckCircle2,
    Clock,
    AlertCircle,
    ExternalLink,
    FileSpreadsheet,
    X,
    ChevronDown,
    Github,
    Globe,
    FileText,
    Layers,
    Users,
    Check,
    RotateCcw,
    Award,
    Code,
    Brain,
    Bot,
    FlaskConical,
    Shield,
    TrendingUp
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
    studentService,
    EnrichedMilestoneSubmission,
    StudentProject
} from "@/lib/services/studentService";
import { DatabaseInternshipApplication } from "@/lib/supabase";
import { normalizeDomain } from "@/lib/project-bank";

export default function AdminMilestoneSubmissionsPage() {
    const params = useParams();
    const batchId = (params?.batchId as string) || "wi26";

    const [activeTab, setActiveTab] = useState<"submissions" | "matrix">("submissions");
    const [submissions, setSubmissions] = useState<EnrichedMilestoneSubmission[]>([]);
    const [projects, setProjects] = useState<StudentProject[]>([]);
    const [applications, setApplications] = useState<DatabaseInternshipApplication[]>([]);
    const [loading, setLoading] = useState(true);

    // Filters
    const [searchTerm, setSearchTerm] = useState("");
    const [milestoneFilter, setMilestoneFilter] = useState<string>("all");
    const [domainFilter, setDomainFilter] = useState<string>("all");
    const [statusFilter, setStatusFilter] = useState<string>("all");

    // Review Modal State
    const [selectedSubmission, setSelectedSubmission] = useState<EnrichedMilestoneSubmission | null>(null);
    const [reviewStatus, setReviewStatus] = useState<"Approved" | "Under Review" | "Revision Required">("Approved");
    const [reviewMarks, setReviewMarks] = useState<string>("90");
    const [reviewFeedback, setReviewFeedback] = useState("");
    const [reviewLoading, setReviewLoading] = useState(false);

    const [toastMessage, setToastMessage] = useState<string | null>(null);

    const showToast = (msg: string) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(null), 4000);
    };

    const loadData = async () => {
        setLoading(true);
        try {
            const res = await studentService.getBatchMilestoneSubmissions(batchId);
            setSubmissions(res.submissions);
            setProjects(res.projects);
            setApplications(res.applications);
        } catch (err) {
            console.error("Failed to load milestone submissions:", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, [batchId]);

    const appMap = useMemo(() => {
        const map = new Map<string, DatabaseInternshipApplication>();
        applications.forEach((a) => {
            if (a.application_id) map.set(a.application_id.toLowerCase(), a);
            if (a.application_number) map.set(a.application_number.toLowerCase(), a);
            if (a.id) map.set(a.id.toLowerCase(), a);
        });
        return map;
    }, [applications]);

    const openReviewModal = (sub: EnrichedMilestoneSubmission) => {
        setSelectedSubmission(sub);
        setReviewStatus(sub.status === "Revision Required" ? "Revision Required" : "Approved");
        setReviewMarks(sub.marks !== null && sub.marks !== undefined ? String(sub.marks) : "90");
        setReviewFeedback(
            sub.mentor_feedback ||
                (sub.status === "Approved" ? "Approved by Technical Mentor." : "")
        );
    };

    const handleSubmitReview = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedSubmission) return;

        setReviewLoading(true);
        try {
            const parsedMarks = reviewMarks.trim() !== "" ? Math.max(0, Math.min(100, Number(reviewMarks))) : null;
            const res = await studentService.reviewMilestoneSubmission({
                submissionId: selectedSubmission.id,
                projectId: selectedSubmission.student_project_id,
                applicationId: selectedSubmission.application_id,
                milestoneIndex: selectedSubmission.milestone_index,
                milestoneTitle: selectedSubmission.milestone_title,
                status: reviewStatus,
                feedback: reviewFeedback.trim() || (reviewStatus === "Approved" ? "Approved by Technical Mentor" : ""),
                marks: Number.isFinite(parsedMarks as number) ? parsedMarks : null,
                documentationUrl: selectedSubmission.documentation_url
            });

            if (res.success) {
                showToast(
                    `Milestone ${selectedSubmission.milestone_index} marked "${reviewStatus}" for ${selectedSubmission.student_name}!`
                );
                setSelectedSubmission(null);
                await loadData();
            } else {
                alert(`Review error: ${res.error}`);
            }
        } catch (err: any) {
            alert(`Review error: ${err.message}`);
        } finally {
            setReviewLoading(false);
        }
    };

    const handleQuickApprove = async (sub: EnrichedMilestoneSubmission) => {
        if (
            !window.confirm(
                `Approve Milestone ${sub.milestone_index} for ${sub.student_name} (${sub.application_id})?`
            )
        ) {
            return;
        }
        setReviewLoading(true);
        try {
            const res = await studentService.reviewMilestoneSubmission({
                submissionId: sub.id,
                projectId: sub.student_project_id,
                applicationId: sub.application_id,
                milestoneIndex: sub.milestone_index,
                milestoneTitle: sub.milestone_title,
                status: "Approved",
                feedback: sub.mentor_feedback || "Approved by Technical Mentor",
                marks: sub.marks ?? 90,
                documentationUrl: sub.documentation_url
            });
            if (res.success) {
                showToast(`Milestone ${sub.milestone_index} approved for ${sub.student_name}!`);
                await loadData();
            } else {
                alert(`Approval error: ${res.error}`);
            }
        } finally {
            setReviewLoading(false);
        }
    };

    const handleExportExcel = () => {
        if (filteredSubmissions.length === 0) {
            alert("No milestone submissions to export.");
            return;
        }

        const rows = filteredSubmissions.map((s) => ({
            "Application ID": s.application_id,
            "Student Name": s.student_name,
            "Email": s.student_email,
            "Domain": s.domain,
            "Project Title": s.project_title,
            "Milestone": `Milestone ${s.milestone_index}`,
            "Milestone Title": s.milestone_title,
            "Deliverable URL": s.documentation_url || "",
            "GitHub URL": s.github_url || "",
            "Demo URL": s.demo_url || "",
            "Notes": s.notes || "",
            "Status": s.status,
            "Score": s.marks !== null && s.marks !== undefined ? `${s.marks}/100` : "—",
            "Mentor Feedback": s.mentor_feedback || "",
            "Submitted At": s.submitted_at ? new Date(s.submitted_at).toLocaleString() : ""
        }));

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, ws, "Milestone Submissions");
        XLSX.writeFile(
            wb,
            `Vectonix_${batchId.toUpperCase()}_Milestone_Submissions_${new Date().toISOString().split("T")[0]}.xlsx`
        );
    };

    // Filtered submissions
    const filteredSubmissions = submissions.filter((sub) => {
        if (milestoneFilter !== "all" && String(sub.milestone_index) !== milestoneFilter) return false;
        if (domainFilter !== "all" && normalizeDomain(sub.domain) !== normalizeDomain(domainFilter)) return false;

        if (statusFilter === "pending_review") {
            if (sub.status !== "Submitted" && sub.status !== "Under Review") return false;
        } else if (statusFilter !== "all" && sub.status !== statusFilter) {
            return false;
        }

        const s = searchTerm.trim().toLowerCase();
        if (s) {
            const match =
                sub.student_name.toLowerCase().includes(s) ||
                sub.student_email.toLowerCase().includes(s) ||
                sub.application_id.toLowerCase().includes(s) ||
                sub.project_title.toLowerCase().includes(s) ||
                (sub.notes || "").toLowerCase().includes(s);
            if (!match) return false;
        }
        return true;
    });

    // Filtered projects for Matrix tab
    const filteredProjects = projects.filter((proj) => {
        if (domainFilter !== "all" && normalizeDomain(proj.domain) !== normalizeDomain(domainFilter)) return false;
        const s = searchTerm.trim().toLowerCase();
        if (s) {
            const app = appMap.get((proj.application_id || "").toLowerCase());
            const match =
                (proj.application_id || "").toLowerCase().includes(s) ||
                (proj.project_title || "").toLowerCase().includes(s) ||
                (app?.full_name || "").toLowerCase().includes(s) ||
                (app?.email || "").toLowerCase().includes(s);
            if (!match) return false;
        }
        return true;
    });

    const pendingCount = submissions.filter(
        (s) => s.status === "Submitted" || s.status === "Under Review"
    ).length;
    const approvedCount = submissions.filter((s) => s.status === "Approved").length;
    const revisionCount = submissions.filter((s) => s.status === "Revision Required").length;
    const m1Count = submissions.filter((s) => s.milestone_index === 1).length;
    const m2Count = submissions.filter((s) => s.milestone_index === 2).length;
    const m3Count = submissions.filter((s) => s.milestone_index === 3).length;
    const m4Count = submissions.filter((s) => s.milestone_index === 4).length;

    const getDomainBadge = (domain: string) => {
        const norm = normalizeDomain(domain);
        if (norm === "Full Stack Development") {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
                    <Code className="h-3 w-3" />
                    Full Stack
                </span>
            );
        }
        if (norm === "AI / Machine Learning") {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-violet-50 text-violet-700 border border-violet-100">
                    <Brain className="h-3 w-3" />
                    AI / ML
                </span>
            );
        }
        if (norm === "Robotics") {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-cyan-50 text-cyan-700 border border-cyan-100">
                    <Bot className="h-3 w-3" />
                    Robotics
                </span>
            );
        }
        if (norm === "Software Testing and Automation") {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-100">
                    <FlaskConical className="h-3 w-3" />
                    Testing
                </span>
            );
        }
        if (norm === "Cybersecurity") {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100">
                    <Shield className="h-3 w-3" />
                    Security
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-100">
                <TrendingUp className="h-3 w-3" />
                Marketing
            </span>
        );
    };

    const getStatusBadge = (status: string) => {
        if (status === "Approved") {
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="h-3 w-3" />
                    Approved
                </span>
            );
        }
        if (status === "Revision Required") {
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                    <AlertCircle className="h-3 w-3" />
                    Revision Required
                </span>
            );
        }
        if (status === "Under Review") {
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    <Clock className="h-3 w-3" />
                    Under Review
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                <Clock className="h-3 w-3" />
                Submitted
            </span>
        );
    };

    return (
        <div className="space-y-8 pb-20">
            {/* Toast Notification */}
            {toastMessage && (
                <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-3 border border-slate-700 text-sm animate-in fade-in slide-in-from-bottom-3">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span>{toastMessage}</span>
                </div>
            )}

            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-6">
                <div className="flex items-center gap-3">
                    <Link
                        href={`/admin/internships/${batchId}`}
                        className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                        title="Back to Batch Overview"
                    >
                        <ArrowLeft className="h-4 w-4" />
                    </Link>
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
                                <Target className="h-5 w-5" />
                            </span>
                            <h1 className="text-2xl font-bold text-slate-900">
                                Milestone Submissions &amp; Reviews
                            </h1>
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-700">
                                {batchId.toUpperCase()}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Receive, inspect, grade, and approve intern project milestone deliverables across Milestones 1–4.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                        href={`/admin/internships/${batchId}/allocations`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 shadow-sm transition-colors"
                    >
                        <Layers className="h-3.5 w-3.5 text-indigo-600" />
                        <span>Allocations</span>
                    </Link>

                    <Button
                        onClick={handleExportExcel}
                        variant="outline"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border-slate-200 hover:bg-slate-50 text-slate-700"
                    >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Export Excel</span>
                    </Button>

                    <button
                        onClick={loadData}
                        className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 shadow-sm"
                        title="Refresh"
                    >
                        <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                    </button>
                </div>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            Total Received
                        </span>
                        <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                            <FileText className="h-4 w-4" />
                        </div>
                    </div>
                    <div className="mt-2 text-3xl font-extrabold text-slate-900">{submissions.length}</div>
                    <p className="text-[11px] text-slate-500 mt-1">
                        M1: {m1Count} • M2: {m2Count} • M3: {m3Count} • M4: {m4Count}
                    </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            Pending Review
                        </span>
                        <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                            <Clock className="h-4 w-4" />
                        </div>
                    </div>
                    <div className="mt-2 text-3xl font-extrabold text-amber-600">{pendingCount}</div>
                    <p className="text-[11px] text-slate-500 mt-1">Awaiting mentor evaluation</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            Approved
                        </span>
                        <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                            <CheckCircle2 className="h-4 w-4" />
                        </div>
                    </div>
                    <div className="mt-2 text-3xl font-extrabold text-emerald-600">{approvedCount}</div>
                    <p className="text-[11px] text-slate-500 mt-1">Verified deliverables</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            Needs Revision
                        </span>
                        <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
                            <AlertCircle className="h-4 w-4" />
                        </div>
                    </div>
                    <div className="mt-2 text-3xl font-extrabold text-rose-600">{revisionCount}</div>
                    <p className="text-[11px] text-slate-500 mt-1">Returned for updates</p>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-2 border-b border-slate-200">
                <button
                    onClick={() => setActiveTab("submissions")}
                    className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-all cursor-pointer ${
                        activeTab === "submissions"
                            ? "border-indigo-600 text-indigo-600"
                            : "border-transparent text-slate-500 hover:text-slate-900"
                    }`}
                >
                    <Target className="h-4 w-4" />
                    <span>Received Milestone Submissions</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">
                        {submissions.length}
                    </span>
                </button>

                <button
                    onClick={() => setActiveTab("matrix")}
                    className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-all cursor-pointer ${
                        activeTab === "matrix"
                            ? "border-indigo-600 text-indigo-600"
                            : "border-transparent text-slate-500 hover:text-slate-900"
                    }`}
                >
                    <Users className="h-4 w-4" />
                    <span>Intern Milestone Progress</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                        {projects.length}
                    </span>
                </button>
            </div>

            {/* Filter Bar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                <div className="relative flex-1">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                        type="text"
                        placeholder="Search intern name, application ID (VTX-WI26-...), email, or project..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl pl-10 pr-4 py-2 text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none transition-colors"
                    />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {activeTab === "submissions" && (
                        <>
                            <div className="relative">
                                <select
                                    value={milestoneFilter}
                                    onChange={(e) => setMilestoneFilter(e.target.value)}
                                    className="appearance-none bg-slate-50 border border-slate-200 hover:border-slate-300 px-3 py-2 pr-8 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                >
                                    <option value="all">All Milestones</option>
                                    <option value="1">Milestone 1 ({m1Count})</option>
                                    <option value="2">Milestone 2 ({m2Count})</option>
                                    <option value="3">Milestone 3 ({m3Count})</option>
                                    <option value="4">Milestone 4 ({m4Count})</option>
                                </select>
                                <ChevronDown className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                            </div>

                            <div className="relative">
                                <select
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                    className="appearance-none bg-slate-50 border border-slate-200 hover:border-slate-300 px-3 py-2 pr-8 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                >
                                    <option value="all">All Statuses</option>
                                    <option value="pending_review">Pending Review ({pendingCount})</option>
                                    <option value="Submitted">Submitted</option>
                                    <option value="Under Review">Under Review</option>
                                    <option value="Approved">Approved ({approvedCount})</option>
                                    <option value="Revision Required">Revision Required ({revisionCount})</option>
                                </select>
                                <ChevronDown className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                            </div>
                        </>
                    )}

                    <div className="relative">
                        <select
                            value={domainFilter}
                            onChange={(e) => setDomainFilter(e.target.value)}
                            className="appearance-none bg-slate-50 border border-slate-200 hover:border-slate-300 px-3 py-2 pr-8 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                        >
                            <option value="all">All Domains</option>
                            <option value="AI / Machine Learning">AI / Machine Learning</option>
                            <option value="Robotics">Robotics</option>
                            <option value="Software Testing and Automation">Software Testing &amp; Automation</option>
                            <option value="Full Stack Development">Full Stack Development</option>
                            <option value="Cybersecurity">Cybersecurity</option>
                            <option value="Digital Marketing">Digital Marketing</option>
                        </select>
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                    </div>
                </div>
            </div>

            {/* TAB 1: RECEIVED MILESTONE SUBMISSIONS */}
            {activeTab === "submissions" && (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs min-w-[920px]">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/75 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                                    <th className="py-3.5 px-4">Intern &amp; App ID</th>
                                    <th className="py-3.5 px-4">Milestone &amp; Project</th>
                                    <th className="py-3.5 px-4">Deliverable Links &amp; Notes</th>
                                    <th className="py-3.5 px-4">Submitted</th>
                                    <th className="py-3.5 px-4">Status</th>
                                    <th className="py-3.5 px-4">Score</th>
                                    <th className="py-3.5 px-4 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan={7} className="py-12 text-center text-slate-400">
                                            <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-600" />
                                            Loading milestone submissions...
                                        </td>
                                    </tr>
                                ) : filteredSubmissions.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="py-14 text-center text-slate-500">
                                            <Target className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                                            <p className="font-semibold text-slate-700">No milestone submissions match your filter</p>
                                            <p className="text-[11px] text-slate-400 mt-0.5">
                                                When students submit Milestones 1–4 from their workspace, their deliverable links appear here immediately.
                                            </p>
                                        </td>
                                    </tr>
                                ) : (
                                    filteredSubmissions.map((sub) => (
                                        <tr key={sub.id} className="hover:bg-slate-50/60 transition-colors align-top">
                                            <td className="py-3.5 px-4">
                                                <div className="font-mono font-bold text-indigo-700 text-[11px]">
                                                    {sub.application_id}
                                                </div>
                                                <div className="font-semibold text-slate-900 mt-0.5">
                                                    {sub.student_name}
                                                </div>
                                                <div className="text-[11px] text-slate-400">
                                                    {sub.student_email}
                                                </div>
                                                <div className="mt-1.5">{getDomainBadge(sub.domain)}</div>
                                            </td>

                                            <td className="py-3.5 px-4 max-w-[240px]">
                                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-indigo-50 text-indigo-700 border border-indigo-100">
                                                    Milestone {sub.milestone_index}
                                                </span>
                                                <div className="font-semibold text-slate-900 mt-1 line-clamp-2">
                                                    {sub.project_title}
                                                </div>
                                                <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                                                    {sub.milestone_title}
                                                </div>
                                            </td>

                                            <td className="py-3.5 px-4 max-w-[280px]">
                                                <div className="flex flex-col gap-1 text-[11px]">
                                                    {sub.documentation_url && (
                                                        <a
                                                            href={sub.documentation_url}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="text-indigo-600 hover:underline flex items-center gap-1 font-semibold"
                                                        >
                                                            <FileText className="h-3 w-3 shrink-0" />
                                                            <span className="truncate">Deliverable Link</span>
                                                            <ExternalLink className="h-3 w-3 shrink-0" />
                                                        </a>
                                                    )}
                                                    {sub.github_url && (
                                                        <a
                                                            href={sub.github_url}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="text-slate-700 hover:underline flex items-center gap-1 font-medium"
                                                        >
                                                            <Github className="h-3 w-3 shrink-0" />
                                                            <span className="truncate">GitHub Repository</span>
                                                            <ExternalLink className="h-3 w-3 shrink-0" />
                                                        </a>
                                                    )}
                                                    {sub.demo_url && (
                                                        <a
                                                            href={sub.demo_url}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="text-emerald-600 hover:underline flex items-center gap-1 font-medium"
                                                        >
                                                            <Globe className="h-3 w-3 shrink-0" />
                                                            <span className="truncate">Live Demo / Video</span>
                                                            <ExternalLink className="h-3 w-3 shrink-0" />
                                                        </a>
                                                    )}
                                                    {sub.evidence_url && (
                                                        <a
                                                            href={sub.evidence_url}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="text-blue-600 hover:underline flex items-center gap-1 font-medium"
                                                        >
                                                            <FileText className="h-3 w-3 shrink-0" />
                                                            <span className="truncate">Evidence / Report</span>
                                                            <ExternalLink className="h-3 w-3 shrink-0" />
                                                        </a>
                                                    )}
                                                </div>
                                                {sub.notes && (
                                                    <p className="text-[11px] text-slate-500 mt-1.5 line-clamp-2 bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                                                        {sub.notes}
                                                    </p>
                                                )}
                                            </td>

                                            <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                                                <div>{new Date(sub.submitted_at).toLocaleDateString()}</div>
                                                <div className="text-[10px] text-slate-400">
                                                    {new Date(sub.submitted_at).toLocaleTimeString([], {
                                                        hour: "2-digit",
                                                        minute: "2-digit"
                                                    })}
                                                </div>
                                            </td>

                                            <td className="py-3.5 px-4 whitespace-nowrap">
                                                {getStatusBadge(sub.status)}
                                            </td>

                                            <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                                                {sub.marks !== null && sub.marks !== undefined ? `${sub.marks}/100` : "—"}
                                            </td>

                                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                <div className="flex items-center justify-end gap-2">
                                                    {sub.status !== "Approved" && (
                                                        <Button
                                                            size="sm"
                                                            onClick={() => handleQuickApprove(sub)}
                                                            disabled={reviewLoading}
                                                            className="px-2.5 py-1.5 rounded-xl text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                                                            title="Quick Approve Milestone"
                                                        >
                                                            <Check className="h-3 w-3 mr-1" />
                                                            Approve
                                                        </Button>
                                                    )}
                                                    <Button
                                                        size="sm"
                                                        variant={sub.status === "Approved" ? "outline" : "default"}
                                                        onClick={() => openReviewModal(sub)}
                                                        className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold ${
                                                            sub.status === "Approved"
                                                                ? "border-slate-300 text-slate-700 hover:bg-slate-50"
                                                                : "bg-indigo-600 hover:bg-indigo-700 text-white"
                                                        }`}
                                                    >
                                                        Review &amp; Grade
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* TAB 2: INTERN MILESTONE PROGRESS MATRIX */}
            {activeTab === "matrix" && (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs min-w-[880px]">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/75 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                                    <th className="py-3.5 px-4">Intern &amp; App ID</th>
                                    <th className="py-3.5 px-4">Project &amp; Domain</th>
                                    <th className="py-3.5 px-4 text-center">M1</th>
                                    <th className="py-3.5 px-4 text-center">M2</th>
                                    <th className="py-3.5 px-4 text-center">M3</th>
                                    <th className="py-3.5 px-4 text-center">M4</th>
                                    <th className="py-3.5 px-4">Progress</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan={7} className="py-12 text-center text-slate-400">
                                            Loading intern progress...
                                        </td>
                                    </tr>
                                ) : filteredProjects.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="py-12 text-center text-slate-400">
                                            No allocated projects found for this filter.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredProjects.map((proj) => {
                                        const app = appMap.get((proj.application_id || "").toLowerCase());
                                        const milestones = proj.milestones || [];

                                        return (
                                            <tr key={proj.id} className="hover:bg-slate-50/60 transition-colors">
                                                <td className="py-3.5 px-4">
                                                    <div className="font-mono font-bold text-indigo-700 text-[11px]">
                                                        {proj.application_id}
                                                    </div>
                                                    <div className="font-semibold text-slate-900">
                                                        {app?.full_name || "Enrolled Intern"}
                                                    </div>
                                                    <div className="text-[11px] text-slate-400">
                                                        {app?.email || ""}
                                                    </div>
                                                </td>

                                                <td className="py-3.5 px-4 max-w-[260px]">
                                                    <div className="font-semibold text-slate-900 line-clamp-1">
                                                        {proj.project_title}
                                                    </div>
                                                    <div className="mt-1 flex items-center gap-2">
                                                        {getDomainBadge(proj.domain)}
                                                    </div>
                                                </td>

                                                {[1, 2, 3, 4].map((mIdx) => {
                                                    const mData = milestones[mIdx - 1];
                                                    const st =
                                                        mData?.completed || mData?.status === "Approved"
                                                            ? "Approved"
                                                            : mData?.status || "Not Started";
                                                    const matchedSub = submissions.find(
                                                        (s) =>
                                                            s.application_id.toLowerCase() ===
                                                                (proj.application_id || "").toLowerCase() &&
                                                            s.milestone_index === mIdx
                                                    );

                                                    const pillClass =
                                                        st === "Approved"
                                                            ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                                            : st === "Under Review" || st === "Submitted"
                                                            ? "bg-blue-100 text-blue-800 border-blue-200"
                                                            : st === "Revision Required"
                                                            ? "bg-rose-100 text-rose-800 border-rose-200"
                                                            : "bg-slate-100 text-slate-500 border-slate-200";

                                                    return (
                                                        <td key={mIdx} className="py-3.5 px-3 text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    openReviewModal(
                                                                        matchedSub || {
                                                                            id: `proj-${proj.id}-m${mIdx}`,
                                                                            student_project_id: proj.id,
                                                                            application_id: proj.application_id,
                                                                            milestone_index: mIdx,
                                                                            milestone_title:
                                                                                mData?.title || `Milestone ${mIdx}`,
                                                                            github_url: mData?.githubUrl || proj.github_url,
                                                                            demo_url: mData?.demoUrl || proj.project_url,
                                                                            documentation_url:
                                                                                mData?.submissionUrl || proj.documentation_url,
                                                                            evidence_url: proj.evidence_url,
                                                                            notes: mData?.notes || "",
                                                                            status:
                                                                                st === "Approved"
                                                                                    ? "Approved"
                                                                                    : st === "Revision Required"
                                                                                    ? "Revision Required"
                                                                                    : "Under Review",
                                                                            mentor_feedback: mData?.feedback || "",
                                                                            marks: mData?.marks ?? null,
                                                                            submitted_at:
                                                                                mData?.submittedAt || new Date().toISOString(),
                                                                            student_name: app?.full_name || "Enrolled Intern",
                                                                            student_email: app?.email || "",
                                                                            domain: normalizeDomain(proj.domain),
                                                                            project_title: proj.project_title,
                                                                            assigned_mentor_name: proj.assigned_mentor_name,
                                                                            source: "project_json"
                                                                        }
                                                                    );
                                                                }}
                                                                className={`px-2 py-1 rounded-full text-[10px] font-bold border cursor-pointer hover:opacity-85 transition-opacity ${pillClass}`}
                                                                title={`Click to review or approve Milestone ${mIdx}`}
                                                            >
                                                                {st === "Approved"
                                                                    ? "Approved"
                                                                    : st === "Under Review" || st === "Submitted"
                                                                    ? "Submitted"
                                                                    : st === "Revision Required"
                                                                    ? "Revision"
                                                                    : "Open / Review"}
                                                            </button>
                                                        </td>
                                                    );
                                                })}

                                                <td className="py-3.5 px-4 whitespace-nowrap">
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-20 h-2 bg-slate-200 rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full bg-indigo-600 rounded-full"
                                                                style={{ width: `${proj.progress_percent || 0}%` }}
                                                            />
                                                        </div>
                                                        <span className="font-bold text-slate-800">
                                                            {proj.progress_percent || 0}%
                                                        </span>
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
            )}

            {/* REVIEW & EVALUATION MODAL */}
            <AnimatePresence>
                {selectedSubmission && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-xl w-full p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto"
                        >
                            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                                <div>
                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-50 text-indigo-700">
                                        Milestone {selectedSubmission.milestone_index} Review
                                    </span>
                                    <h3 className="text-lg font-bold text-slate-900 mt-1">
                                        {selectedSubmission.student_name}
                                    </h3>
                                    <p className="text-xs text-slate-500">
                                        <span className="font-mono font-semibold text-slate-700">
                                            {selectedSubmission.application_id}
                                        </span>{" "}
                                        • {selectedSubmission.project_title}
                                    </p>
                                </div>
                                <button
                                    onClick={() => setSelectedSubmission(null)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>

                            {/* Submitted Links & Notes */}
                            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2.5 text-xs">
                                <div className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">
                                    Submitted Deliverables
                                </div>
                                {selectedSubmission.documentation_url && (
                                    <a
                                        href={selectedSubmission.documentation_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex items-center gap-2 text-indigo-600 hover:underline font-medium break-all"
                                    >
                                        <FileText className="h-3.5 w-3.5 shrink-0" />
                                        <span>{selectedSubmission.documentation_url}</span>
                                        <ExternalLink className="h-3 w-3 shrink-0" />
                                    </a>
                                )}
                                {selectedSubmission.github_url && (
                                    <a
                                        href={selectedSubmission.github_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex items-center gap-2 text-slate-700 hover:underline font-medium break-all"
                                    >
                                        <Github className="h-3.5 w-3.5 shrink-0" />
                                        <span>{selectedSubmission.github_url}</span>
                                        <ExternalLink className="h-3 w-3 shrink-0" />
                                    </a>
                                )}
                                {selectedSubmission.demo_url && (
                                    <a
                                        href={selectedSubmission.demo_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex items-center gap-2 text-emerald-600 hover:underline font-medium break-all"
                                    >
                                        <Globe className="h-3.5 w-3.5 shrink-0" />
                                        <span>{selectedSubmission.demo_url}</span>
                                        <ExternalLink className="h-3 w-3 shrink-0" />
                                    </a>
                                )}
                                {!selectedSubmission.documentation_url &&
                                    !selectedSubmission.github_url &&
                                    !selectedSubmission.demo_url && (
                                        <p className="text-slate-400 italic">
                                            No direct links attached to this milestone yet.
                                        </p>
                                    )}

                                {selectedSubmission.notes && (
                                    <div className="pt-2 border-t border-slate-200/70">
                                        <span className="font-semibold text-slate-700 block mb-0.5">
                                            Student Notes:
                                        </span>
                                        <p className="text-slate-600 whitespace-pre-wrap">
                                            {selectedSubmission.notes}
                                        </p>
                                    </div>
                                )}
                            </div>

                            <form onSubmit={handleSubmitReview} className="space-y-4 text-xs">
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block font-semibold text-slate-700 mb-1">
                                            Evaluation Decision
                                        </label>
                                        <select
                                            value={reviewStatus}
                                            onChange={(e) => setReviewStatus(e.target.value as any)}
                                            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-500 focus:outline-none bg-white font-semibold"
                                        >
                                            <option value="Approved">Approved (Unlock Next)</option>
                                            <option value="Under Review">Under Review</option>
                                            <option value="Revision Required">Revision Required</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block font-semibold text-slate-700 mb-1">
                                            Score (0 - 100)
                                        </label>
                                        <input
                                            type="number"
                                            min={0}
                                            max={100}
                                            value={reviewMarks}
                                            onChange={(e) => setReviewMarks(e.target.value)}
                                            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-500 focus:outline-none"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">
                                        Mentor Feedback (Visible to Student)
                                    </label>
                                    <textarea
                                        rows={4}
                                        value={reviewFeedback}
                                        onChange={(e) => setReviewFeedback(e.target.value)}
                                        placeholder="Write review remarks, code quality notes, or revision instructions..."
                                        className="w-full p-3 rounded-xl border border-slate-200 focus:border-indigo-500 focus:outline-none"
                                    />
                                </div>

                                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => setSelectedSubmission(null)}
                                        className="text-xs"
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={reviewLoading}
                                        className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-5 py-2"
                                    >
                                        {reviewLoading ? "Saving..." : "Save Evaluation"}
                                    </Button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
