"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import {
    CheckCircle,
    XCircle,
    Shield,
    Calendar,
    User,
    BookOpen,
    GraduationCap,
    Hash,
    Building2,
    Clock,
    Award,
    ArrowLeft
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { PublicVerifiedCertificate } from "@/app/api/certificates/verify/route";

function formatDate(iso?: string) {
    if (!iso) return "—";
    const trimmed = iso.trim();
    const d = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
        ? new Date(trimmed + "T00:00:00")
        : new Date(trimmed);
    if (isNaN(d.getTime())) return trimmed;
    return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

export default function VerifyCertificateDetailPage() {
    const params = useParams();
    const rawId = params?.certificateId;
    const certificateId = Array.isArray(rawId)
        ? rawId.map(decodeURIComponent).join("/")
        : typeof rawId === "string"
        ? decodeURIComponent(rawId)
        : "";

    const [verifyResult, setVerifyResult] = useState<{
        state: "loading" | "VALID" | "REVOKED" | "NOT_FOUND";
        cert: PublicVerifiedCertificate | null;
    }>({ state: "loading", cert: null });

    useEffect(() => {
        if (!certificateId) {
            setVerifyResult({ state: "NOT_FOUND", cert: null });
            return;
        }

        let active = true;
        fetch(`/api/certificates/verify?code=${encodeURIComponent(certificateId)}`, {
            cache: "no-store"
        })
            .then(async (res) => {
                const payload = await res.json().catch(() => null);
                if (!active) return;
                if (!payload || !payload.certificate || payload.status === "NOT_FOUND") {
                    setVerifyResult({ state: "NOT_FOUND", cert: null });
                } else if (payload.status === "REVOKED") {
                    setVerifyResult({ state: "REVOKED", cert: payload.certificate });
                } else {
                    setVerifyResult({ state: "VALID", cert: payload.certificate });
                }
            })
            .catch(() => {
                if (active) setVerifyResult({ state: "NOT_FOUND", cert: null });
            });

        return () => {
            active = false;
        };
    }, [certificateId]);

    const { state, cert } = verifyResult;

    return (
        <div className="min-h-screen bg-gradient-to-br from-white via-indigo-50/20 to-sky-50/20 flex flex-col items-center justify-center p-4 pt-24 pb-12 font-sans relative">
            {/* Background glow */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-indigo-100/40 rounded-full blur-3xl" />
                <div className="absolute bottom-1/4 left-1/3 w-[400px] h-[400px] bg-sky-100/30 rounded-full blur-3xl" />
            </div>

            <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
                className="relative z-10 w-full max-w-xl"
            >
                {/* Vectonix Logo & Header */}
                <div className="text-center mb-7">
                    <Link href="/" className="inline-block">
                        <Image
                            src="/logo.png"
                            alt="VECTONIX PRIVATE LIMITED"
                            width={68}
                            height={68}
                            className="mx-auto rounded-xl object-contain shadow-md shadow-indigo-500/10"
                        />
                    </Link>
                    <h1 className="text-2xl font-bold text-slate-900 mt-3">VECTONIX PRIVATE LIMITED</h1>
                    <p className="text-slate-500 text-sm">Official Credential Verification Portal</p>
                </div>

                {/* Loading */}
                {state === "loading" && (
                    <div className="glass-panel rounded-3xl p-10 text-center">
                        <div className="animate-spin h-12 w-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full mx-auto mb-4" />
                        <p className="text-slate-700 font-semibold">Validating credential against registry…</p>
                        <p className="text-slate-500 text-sm mt-1 font-mono">{certificateId}</p>
                    </div>
                )}

                {/* NOT FOUND */}
                {state === "NOT_FOUND" && (
                    <motion.div
                        initial={{ scale: 0.95 }}
                        animate={{ scale: 1 }}
                        className="glass-panel border-red-200 rounded-3xl p-8 text-center shadow-lg shadow-red-500/5"
                    >
                        <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-red-50 border border-red-200 mb-4">
                            <XCircle className="h-10 w-10 text-red-600" />
                        </div>
                        <div className="mb-3">
                            <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-black tracking-wider bg-red-50 text-red-700 border border-red-200">
                                <Shield className="h-3.5 w-3.5" />
                                STATUS: NOT FOUND
                            </span>
                        </div>
                        <h2 className="text-2xl font-bold text-red-600 mb-2">Certificate Not Found</h2>
                        <p className="text-slate-500 text-sm mb-4">
                            No matching certificate exists in our verified database for the supplied identifier.
                        </p>
                        <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 inline-block">
                            <span className="font-mono text-sm text-slate-700">{certificateId || "Empty ID"}</span>
                        </div>
                        <div className="mt-6">
                            <Link
                                href="/verify"
                                className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 hover:underline"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                Search Verification Portal
                            </Link>
                        </div>
                    </motion.div>
                )}

                {/* VALID or REVOKED */}
                {(state === "VALID" || state === "REVOKED") && cert && (
                    <motion.div
                        initial={{ scale: 0.96 }}
                        animate={{ scale: 1 }}
                        className="backdrop-blur-md"
                    >
                        <div
                            className={`rounded-3xl p-7 sm:p-8 shadow-xl border bg-white/90 ${
                                state === "VALID"
                                    ? "border-emerald-200 shadow-emerald-500/5"
                                    : "border-red-200 shadow-red-500/5"
                            }`}
                        >
                            {/* Status header */}
                            <div className="text-center mb-6">
                                <div
                                    className={`inline-flex items-center justify-center w-18 h-18 rounded-full border mb-3 ${
                                        state === "VALID"
                                            ? "bg-emerald-50 border-emerald-200"
                                            : "bg-red-50 border-red-200"
                                    }`}
                                >
                                    {state === "VALID" ? (
                                        <CheckCircle className="h-9 w-9 text-emerald-600" />
                                    ) : (
                                        <XCircle className="h-9 w-9 text-red-600" />
                                    )}
                                </div>

                                <div>
                                    <span
                                        className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-black tracking-wider mb-2 ${
                                            state === "VALID"
                                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                : "bg-red-50 text-red-700 border border-red-200"
                                        }`}
                                    >
                                        <Shield className="h-4 w-4" />
                                        {state === "VALID"
                                            ? cert.type === "offer_letter"
                                                ? "VALID • VERIFIED OFFER LETTER"
                                                : "VALID • VERIFIED CERTIFICATE"
                                            : "REVOKED • CERTIFICATE REVOKED"}
                                    </span>
                                </div>

                                <p className="text-slate-500 text-xs">
                                    {state === "VALID"
                                        ? "This credential is authentic, active, and verified in the official VECTONIX PRIVATE LIMITED registry."
                                        : "This credential has been revoked by VECTONIX PRIVATE LIMITED and is no longer active."}
                                </p>
                            </div>

                            <div className="border-t border-slate-200 mb-5" />

                            {/* Verified Fields Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {[
                                    {
                                        icon: User,
                                        label: "Student Name",
                                        value: cert.studentName,
                                        mono: false,
                                        color: "text-slate-900 font-bold",
                                        span2: true
                                    },
                                    {
                                        icon: Hash,
                                        label: "Certificate ID",
                                        value: cert.certificateId,
                                        mono: true,
                                        color: "text-indigo-700 font-bold",
                                        span2: false
                                    },
                                    {
                                        icon: Hash,
                                        label: "Student ID",
                                        value: cert.studentId || "—",
                                        mono: true,
                                        color: "text-slate-800 font-semibold",
                                        span2: false
                                    },
                                    {
                                        icon: Award,
                                        label: "Internship Program",
                                        value: cert.internshipProgram,
                                        mono: false,
                                        color: "text-slate-800 font-semibold",
                                        span2: true
                                    },
                                    {
                                        icon: BookOpen,
                                        label: "Internship Domain",
                                        value: cert.domain,
                                        mono: false,
                                        color: "text-indigo-700 font-semibold",
                                        span2: false
                                    },
                                    {
                                        icon: Clock,
                                        label: "Internship Duration",
                                        value: cert.durationLabel,
                                        mono: false,
                                        color: "text-slate-800 font-semibold",
                                        span2: false
                                    },
                                    {
                                        icon: Calendar,
                                        label: "Start Date",
                                        value: formatDate(cert.startDate),
                                        mono: false,
                                        color: "text-slate-700",
                                        span2: false
                                    },
                                    {
                                        icon: Calendar,
                                        label: "End Date",
                                        value: formatDate(cert.endDate),
                                        mono: false,
                                        color: "text-slate-700",
                                        span2: false
                                    },
                                    {
                                        icon: Calendar,
                                        label: "Certificate Issue Date",
                                        value: formatDate(cert.issueDate),
                                        mono: false,
                                        color: "text-slate-700",
                                        span2: false
                                    },
                                    {
                                        icon: Building2,
                                        label: "Issuing Organization",
                                        value: cert.issuingOrganization,
                                        mono: false,
                                        color: "text-slate-900 font-bold",
                                        span2: false
                                    },
                                    ...(cert.collegeName
                                        ? [
                                              {
                                                  icon: GraduationCap,
                                                  label: "Institution / College",
                                                  value: cert.collegeName,
                                                  mono: false,
                                                  color: "text-slate-700",
                                                  span2: true
                                              }
                                          ]
                                        : [])
                                ].map((item) => {
                                    const Icon = item.icon;
                                    return (
                                        <div
                                            key={item.label}
                                            className={`flex items-start gap-3 bg-slate-50 rounded-xl px-4 py-3 border border-slate-100 ${
                                                item.span2 ? "sm:col-span-2" : ""
                                            }`}
                                        >
                                            <Icon className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                                            <div className="min-w-0">
                                                <p className="text-[10px] text-slate-500 mb-0.5 font-bold uppercase tracking-wider">
                                                    {item.label}
                                                </p>
                                                <p className={`text-sm ${item.color} ${item.mono ? "font-mono" : ""} break-words`}>
                                                    {item.value}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Footer */}
                            <div className="mt-6 pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
                                <span>
                                    Verified by{" "}
                                    <strong className="text-indigo-700">VECTONIX PRIVATE LIMITED</strong>
                                </span>
                                <Link href="/verify" className="text-indigo-600 font-semibold hover:underline">
                                    Verify Another Credential &rarr;
                                </Link>
                            </div>
                        </div>
                    </motion.div>
                )}

                <p className="text-center text-slate-400 text-xs mt-6">
                    © {new Date().getFullYear()} VECTONIX PRIVATE LIMITED. All rights reserved.
                </p>
            </motion.div>
        </div>
    );
}
