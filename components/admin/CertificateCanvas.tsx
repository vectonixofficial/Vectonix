"use client";
import { useRef, forwardRef, useImperativeHandle, useEffect, useState } from "react";
import { generateQrWithLogoDataUrl, getCertificateVerifyUrl } from "@/lib/qrWithLogo";
import { computeDurationLabel } from "@/lib/certificates";
export { computeDurationLabel };

export interface CertificateData {
    studentName: string;
    collegeName: string;
    domain: string;
    startDate: string;
    endDate: string;
    issueDate: string;
    certificateId: string;
    studentId?: string;
    studentEmail?: string;
    internshipProgram?: string;
    durationLabel?: string;
    signatureImage?: string;
    type?: "completion" | "offer_letter";
    designation?: string;
    stipend?: string;
}

export interface CertificateCanvasRef {
    downloadPDF: () => Promise<void>;
    getDataURL: () => Promise<string>;
    getPDFBlob: () => Promise<Blob>;
}

// A4 Landscape dimensions (297mm x 210mm exact 1.4142857 ratio)
const LW = 1404;
const LH = 993;

// A4 Portrait dimensions for Offer Letters (210mm x 297mm)
const PW = 1054;
const PH = 1492;

function fmt(iso?: string): string {
    if (!iso) return "";
    const trimmed = iso.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
        ? new Date(trimmed + "T00:00:00")
        : new Date(trimmed);
    if (isNaN(parsed.getTime())) return trimmed;
    return parsed.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
    });
}

function QROverlay({
    id,
    size = 136,
    renderResolution = 512,
    border = true
}: {
    id: string;
    size?: number;
    renderResolution?: number;
    border?: boolean;
}) {
    const [qrDataUrl, setQrDataUrl] = useState<string>("");

    useEffect(() => {
        let active = true;
        const payload = getCertificateVerifyUrl(id);
        generateQrWithLogoDataUrl(payload, {
            size: renderResolution,
            margin: 2,
            darkColor: "#0F2243",
            lightColor: "#ffffff",
            logoRatio: 0.17,
            logoSrc: "/vectonix-symbol.png"
        })
            .then((url) => {
                if (active) setQrDataUrl(url);
            })
            .catch(console.error);

        return () => {
            active = false;
        };
    }, [id, renderResolution]);

    const imgEl = qrDataUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
            src={qrDataUrl}
            alt={`Verification QR for ${id}`}
            data-qr-ready="true"
            style={{
                width: size,
                height: size,
                display: "block",
                imageRendering: "auto"
            }}
        />
    ) : (
        <div
            style={{
                width: size,
                height: size,
                backgroundColor: "#f8fafc",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10,
                color: "#64748b"
            }}
        >
            QR...
        </div>
    );

    if (!border) {
        return imgEl;
    }

    return (
        <div
            style={{
                width: size + 8,
                height: size + 8,
                border: "2px solid #202020",
                backgroundColor: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 2,
                boxSizing: "border-box"
            }}
        >
            {imgEl}
        </div>
    );
}

async function waitForContainerReady(el: HTMLElement): Promise<void> {
    if (typeof document !== "undefined" && (document as any).fonts?.ready) {
        try {
            await (document as any).fonts.ready;
        } catch {}
    }

    // Wait briefly for QR image generation if still pending
    for (let attempt = 0; attempt < 25; attempt++) {
        const imgs = Array.from(el.querySelectorAll("img"));
        const allLoaded =
            imgs.length > 0 &&
            imgs.every((img) => img.complete && img.naturalWidth > 0) &&
            el.querySelector('[data-qr-ready="true"]') !== null;
        if (allLoaded) break;
        await new Promise((r) => setTimeout(r, 80));
    }
}

async function captureElementToCanvas(
    node: HTMLElement,
    width: number,
    height: number,
    canvasScale: number
): Promise<HTMLCanvasElement> {
    await waitForContainerReady(node);
    const html2canvas = (await import("html2canvas")).default;

    // Neutralize Tailwind Preflight's `img { display: block }` on html2canvas's
    // internal FontMetrics 1x1 baseline probe so text baselines do not shift downward.
    const metricsFixStyle = document.createElement("style");
    metricsFixStyle.setAttribute("data-h2c-metrics-fix", "true");
    metricsFixStyle.textContent =
        'body > div[style*="visibility: hidden"] > img { display: inline !important; vertical-align: baseline !important; }';
    document.head.appendChild(metricsFixStyle);

    const prevTransform = node.style.transform;
    node.style.transform = "scale(1)";

    try {
        return await html2canvas(node, {
            scale: canvasScale,
            useCORS: true,
            allowTaint: true,
            backgroundColor: "#ffffff",
            logging: false,
            width,
            height
        });
    } finally {
        node.style.transform = prevTransform;
        metricsFixStyle.remove();
    }
}

const CertificateCanvas = forwardRef<CertificateCanvasRef, { data: CertificateData; scale?: number }>(
    ({ data, scale = 1 }, ref) => {
        const divRef = useRef<HTMLDivElement>(null);
        const isOffer = data.type === "offer_letter";
        const W = isOffer ? PW : LW;
        const H = isOffer ? PH : LH;

        const capturePdf = async () => {
            if (!divRef.current) throw new Error("Certificate canvas is not mounted.");
            const { jsPDF } = await import("jspdf");
            const canvas = await captureElementToCanvas(divRef.current, W, H, isOffer ? 2 : 2.5);

            const pdf = new jsPDF({
                orientation: isOffer ? "portrait" : "landscape",
                unit: "mm",
                format: "a4"
            });

            if (isOffer) {
                pdf.addImage(canvas.toDataURL("image/png", 1.0), "PNG", 0, 0, 210, 297);
            } else {
                pdf.addImage(canvas.toDataURL("image/png", 1.0), "PNG", 0, 0, 297, 210);
            }

            return pdf;
        };

        useImperativeHandle(ref, () => ({
            async downloadPDF() {
                const pdf = await capturePdf();
                const prefix = isOffer ? "OfferLetter" : "Certificate";
                const safeName = (data.studentName || "student").replace(/[^a-zA-Z0-9_-]+/g, "_");
                const safeId = (data.certificateId || "cert").replace(/[^a-zA-Z0-9_-]+/g, "_");
                pdf.save(`${prefix}_${safeName}_${safeId}.pdf`);
            },
            async getPDFBlob() {
                const pdf = await capturePdf();
                return pdf.output("blob");
            },
            async getDataURL() {
                if (!divRef.current) return "";
                const c = await captureElementToCanvas(divRef.current, W, H, 2);
                return c.toDataURL("image/png");
            }
        }));

        const durationText = computeDurationLabel(data.startDate, data.endDate, data.durationLabel);
        const nameLen = (data.studentName || "").length;
        const nameFontSize = nameLen > 34 ? 28 : nameLen > 26 ? 33 : 38;
        const domainDisplay = data.domain || data.internshipProgram || "Internship Domain";
        const displayInternId = data.studentId || data.certificateId || "";
        const displaySignature = data.signatureImage || "/cert-signature.png";

        return (
            <div style={{ width: W * scale, height: H * scale, overflow: "hidden", flexShrink: 0 }}>
                <div
                    ref={divRef}
                    style={{
                        width: W,
                        height: H,
                        position: "relative",
                        transform: `scale(${scale})`,
                        transformOrigin: "top left",
                        backgroundColor: "#ffffff",
                        fontFamily: "Arial, 'Helvetica Neue', Helvetica, sans-serif",
                        color: "#111827",
                        boxSizing: "border-box"
                    }}
                >
                    {isOffer ? (
                        /* ── OFFER LETTER TEMPLATE (A4 Portrait) ─────────────────── */
                        <div
                            style={{
                                width: PW,
                                height: PH,
                                padding: "60px 70px",
                                boxSizing: "border-box",
                                fontFamily: "Arial, sans-serif",
                                color: "#1e293b",
                                position: "relative",
                                display: "flex",
                                flexDirection: "column",
                                justifyContent: "space-between",
                                background: "#ffffff"
                            }}
                        >
                            <div
                                style={{
                                    position: "absolute",
                                    top: 0,
                                    left: 0,
                                    right: 0,
                                    height: 14,
                                    background: "linear-gradient(90deg, #1e3a8a 0%, #3b82f6 50%, #06b6d4 100%)"
                                }}
                            />
                            <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 10, background: "#1e3a8a" }} />
                            <div style={{ position: "absolute", inset: 24, border: "1px solid #e2e8f0", pointerEvents: "none" }} />

                            <div>
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "flex-start",
                                        borderBottom: "2px solid #1e3a8a",
                                        paddingBottom: 24,
                                        marginBottom: 36
                                    }}
                                >
                                    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src="/logo.png"
                                            alt="Logo"
                                            crossOrigin="anonymous"
                                            style={{ width: 70, height: 70, borderRadius: 12, objectFit: "contain" }}
                                        />
                                        <div>
                                            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: "#1e3a8a", letterSpacing: "-0.5px" }}>
                                                VECTONIX PRIVATE LIMITED
                                            </h1>
                                            <p style={{ margin: "4px 0 0", fontSize: 13, fontWeight: 600, color: "#0284c7" }}>
                                                Smart Digital Solutions &amp; AI Innovations
                                            </p>
                                            <p style={{ margin: "4px 0 0", fontSize: 11, color: "#64748b" }}>
                                                Hosur, Tamil Nadu 635109 | Email: vectonixofficial@gmail.com
                                            </p>
                                        </div>
                                    </div>
                                    <div style={{ textAlign: "right" }}>
                                        <div style={{ background: "#f1f5f9", padding: "8px 14px", borderRadius: 8, border: "1px solid #cbd5e1" }}>
                                            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: "#475569" }}>DOCUMENT REF</p>
                                            <p style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 800, color: "#1e3a8a", fontFamily: "monospace" }}>
                                                {data.certificateId}
                                            </p>
                                        </div>
                                        <p style={{ margin: "10px 0 0", fontSize: 12, fontWeight: 600, color: "#64748b" }}>
                                            Date: <strong style={{ color: "#0f172a" }}>{fmt(data.issueDate)}</strong>
                                        </p>
                                    </div>
                                </div>

                                <div style={{ textAlign: "center", marginBottom: 36 }}>
                                    <span
                                        style={{
                                            display: "inline-block",
                                            background: "linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)",
                                            color: "#ffffff",
                                            padding: "10px 36px",
                                            borderRadius: 30,
                                            fontSize: 18,
                                            fontWeight: 800,
                                            letterSpacing: "2px",
                                            textTransform: "uppercase"
                                        }}
                                    >
                                        Internship Offer Letter
                                    </span>
                                </div>

                                <div
                                    style={{
                                        marginBottom: 30,
                                        background: "#f8fafc",
                                        padding: "18px 24px",
                                        borderRadius: 12,
                                        borderLeft: "4px solid #2563eb"
                                    }}
                                >
                                    <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>To,</p>
                                    <h2 style={{ margin: "4px 0 2px", fontSize: 20, fontWeight: 700, color: "#0f172a" }}>
                                        {data.studentName || "Candidate Name"}
                                    </h2>
                                    <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#334155" }}>
                                        {data.collegeName || "University / College"}
                                    </p>
                                </div>

                                <div style={{ fontSize: 14.5, lineHeight: 1.7, color: "#334155" }}>
                                    <p style={{ marginTop: 0 }}>
                                        Dear <strong>{data.studentName || "Candidate"}</strong>,
                                    </p>
                                    <p>
                                        We are delighted to offer you an internship position as a{" "}
                                        <strong>{data.designation || data.domain || "Intern"}</strong> at{" "}
                                        <strong>VECTONIX PRIVATE LIMITED</strong>. Following our review of your credentials and academic background, we are confident that your passion and expertise will make a valuable contribution to our team.
                                    </p>
                                </div>

                                <div style={{ margin: "28px 0", border: "1px solid #cbd5e1", borderRadius: 12, overflow: "hidden" }}>
                                    <div style={{ background: "#1e3a8a", color: "#ffffff", padding: "10px 20px", fontSize: 13, fontWeight: 700, letterSpacing: "0.5px" }}>
                                        OFFER &amp; INTERNSHIP SUMMARY
                                    </div>
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1, background: "#e2e8f0" }}>
                                        <div style={{ background: "#ffffff", padding: "12px 20px" }}>
                                            <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700, display: "block" }}>DOMAIN / FIELD</span>
                                            <span style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{data.domain || "Web Development"}</span>
                                        </div>
                                        <div style={{ background: "#ffffff", padding: "12px 20px" }}>
                                            <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700, display: "block" }}>DESIGNATION</span>
                                            <span style={{ fontSize: 14, fontWeight: 700, color: "#2563eb" }}>{data.designation || "Software Engineering Intern"}</span>
                                        </div>
                                        <div style={{ background: "#ffffff", padding: "12px 20px" }}>
                                            <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700, display: "block" }}>START DATE</span>
                                            <span style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{fmt(data.startDate)}</span>
                                        </div>
                                        <div style={{ background: "#ffffff", padding: "12px 20px" }}>
                                            <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700, display: "block" }}>END DATE</span>
                                            <span style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{fmt(data.endDate)}</span>
                                        </div>
                                        <div style={{ background: "#ffffff", padding: "12px 20px", gridColumn: "span 2" }}>
                                            <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700, display: "block" }}>STIPEND &amp; TERMS</span>
                                            <span style={{ fontSize: 14, fontWeight: 700, color: "#16a34a" }}>
                                                {data.stipend || "Performance-Based Stipend / Industrial Learning Program"}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div style={{ fontSize: 13.5, lineHeight: 1.65, color: "#475569" }}>
                                    <p>
                                        During this internship, you will work closely with our core technology team on live industrial projects. You will be expected to maintain high professional standards and uphold confidentiality policies.
                                    </p>
                                    <p style={{ marginBottom: 0 }}>
                                        This offer letter is digitally verified and issued under the authority of VECTONIX PRIVATE LIMITED.
                                    </p>
                                </div>
                            </div>

                            <div style={{ borderTop: "2px solid #e2e8f0", paddingTop: 24, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                                <div>
                                    <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>Sincerely,</p>
                                    <p style={{ margin: "2px 0 8px", fontSize: 15, fontWeight: 800, color: "#1e3a8a" }}>VECTONIX PRIVATE LIMITED</p>
                                    <div style={{ height: 60, display: "flex", alignItems: "center" }}>
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src={displaySignature}
                                            alt="Signature"
                                            crossOrigin="anonymous"
                                            style={{ maxHeight: 54, maxWidth: 220, objectFit: "contain" }}
                                        />
                                    </div>
                                    <p style={{ margin: "4px 0 0", fontSize: 12, fontWeight: 700, color: "#334155" }}>HABIBUR RAHMAN M</p>
                                    <p style={{ margin: "2px 0 0", fontSize: 11, color: "#94a3b8" }}>Founder · Vectonix</p>
                                </div>

                                <div style={{ textAlign: "center", background: "#f8fafc", padding: "12px 16px", borderRadius: 12, border: "1px solid #e2e8f0" }}>
                                    <div style={{ background: "#ffffff", padding: 6, borderRadius: 8, display: "inline-block", border: "1px solid #cbd5e1" }}>
                                        <QROverlay id={data.certificateId} size={110} renderResolution={384} border={false} />
                                    </div>
                                    <p style={{ margin: "6px 0 0", fontSize: 10, fontWeight: 600, color: "#1e3a8a" }}>
                                        verify through: <strong style={{ fontWeight: 700 }}>vectonix.in/verify</strong>
                                    </p>
                                </div>
                            </div>
                        </div>
                    ) : (
                        /* ── APPROVED COMPLETION CERTIFICATE TEMPLATE (A4 Landscape DOCX Reference) ── */
                        <div
                            style={{
                                width: LW,
                                height: LH,
                                padding: 20,
                                boxSizing: "border-box",
                                backgroundColor: "#ffffff",
                                position: "relative"
                            }}
                        >
                            {/* Approved Blue Outer Frame (#159DD0) */}
                            <div
                                style={{
                                    width: "100%",
                                    height: "100%",
                                    border: "3px solid #159DD0",
                                    boxSizing: "border-box",
                                    padding: "28px 44px 28px 44px",
                                    display: "flex",
                                    flexDirection: "column",
                                    justifyContent: "space-between",
                                    backgroundColor: "#ffffff",
                                    position: "relative",
                                    overflow: "hidden"
                                }}
                            >
                                {/* Centered Vectonix Logo Watermark (behind all text) */}
                                <div
                                    style={{
                                        position: "absolute",
                                        inset: 0,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        paddingTop: 18,
                                        pointerEvents: "none",
                                        zIndex: 0
                                    }}
                                    aria-hidden="true"
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src="/cert-watermark.png"
                                        alt=""
                                        crossOrigin="anonymous"
                                        style={{
                                            width: 580,
                                            height: "auto",
                                            display: "block",
                                            objectFit: "contain",
                                            opacity: 0.085
                                        }}
                                    />
                                </div>

                                {/* 1. Top Header Bar */}
                                <div
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: "1fr 1.2fr 1fr",
                                        alignItems: "center",
                                        width: "100%",
                                        position: "relative",
                                        zIndex: 1
                                    }}
                                >
                                    {/* Top-Left: Original Vectonix Logo */}
                                    <div style={{ display: "flex", justifyContent: "flex-start", alignItems: "center" }}>
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src="/cert-vectonix-logo.png"
                                            alt="Vectonix"
                                            crossOrigin="anonymous"
                                            style={{ width: 290, height: "auto", display: "block", objectFit: "contain" }}
                                        />
                                    </div>

                                    {/* Top-Center: LEARN • BUILD • GROW */}
                                    <div style={{ textAlign: "center" }}>
                                        <span
                                            style={{
                                                color: "#1980A6",
                                                fontSize: 13.5,
                                                fontWeight: 500,
                                                letterSpacing: "2.4px",
                                                whiteSpace: "nowrap"
                                            }}
                                        >
                                            L E A R N &nbsp; • &nbsp; B U I L D &nbsp; • &nbsp; G R O W
                                        </span>
                                    </div>

                                    {/* Top-Right: Vectonix Internships Logo */}
                                    <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center" }}>
                                        <div style={{ position: "relative", width: 186, height: 47, flexShrink: 0 }}>
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src="/cert-vectonix-logo.png"
                                                alt="Vectonix Internships"
                                                crossOrigin="anonymous"
                                                style={{ width: 186, height: "auto", display: "block", objectFit: "contain" }}
                                            />
                                            <div
                                                style={{
                                                    position: "absolute",
                                                    top: 34,
                                                    right: 0,
                                                    width: 101,
                                                    textAlign: "center",
                                                    color: "#143967",
                                                    fontSize: 12,
                                                    fontWeight: 700,
                                                    letterSpacing: "1.1px",
                                                    lineHeight: 1.1,
                                                    whiteSpace: "nowrap"
                                                }}
                                            >
                                                INTERNSHIPS
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* 2. Center Body Content */}
                                <div style={{ textAlign: "center", padding: "6px 24px 0 24px", position: "relative", zIndex: 1 }}>
                                    <h1
                                        style={{
                                            margin: "0 0 24px 0",
                                            color: "#0F2243",
                                            fontSize: 34,
                                            fontWeight: 800,
                                            letterSpacing: "0.6px",
                                            lineHeight: 1.2
                                        }}
                                    >
                                        CERTIFICATE OF INTERNSHIP COMPLETION
                                    </h1>

                                    <p style={{ margin: "0 0 18px 0", fontSize: 18.5, color: "#1f2937", fontWeight: 400 }}>
                                        This is to certify that
                                    </p>

                                    {/* Intern Name (tight ~0.5mm clearance above horizontal rule) */}
                                    <div
                                        style={{
                                            margin: "0 auto",
                                            maxWidth: 820,
                                            fontSize: nameFontSize,
                                            fontWeight: 500,
                                            color: "#0F2243",
                                            lineHeight: 1.02,
                                            letterSpacing: "0.3px",
                                            padding: "0 12px"
                                        }}
                                    >
                                        {data.studentName || "[ INTERN NAME ]"}
                                    </div>

                                    {/* Horizontal Name Rule */}
                                    <div
                                        style={{
                                            width: 720,
                                            maxWidth: "85%",
                                            height: 1.5,
                                            backgroundColor: "#202020",
                                            margin: "3px auto 24px auto"
                                        }}
                                    />

                                    <p style={{ margin: "0 0 14px 0", fontSize: 18.5, color: "#1f2937", lineHeight: 1.45 }}>
                                        has successfully completed a <strong style={{ color: "#111827" }}>{durationText}</strong> internship
                                    </p>

                                    <p style={{ margin: "0 0 14px 0", fontSize: 18.5, color: "#1f2937", lineHeight: 1.45 }}>
                                        on <strong style={{ color: "#0F2243" }}>{domainDisplay}</strong>
                                    </p>

                                    <p style={{ margin: "0 0 26px 0", fontSize: 18.5, color: "#1f2937", lineHeight: 1.45 }}>
                                        from <strong style={{ color: "#111827" }}>{fmt(data.startDate) || "[ START DATE ]"}</strong> to{" "}
                                        <strong style={{ color: "#111827" }}>{fmt(data.endDate) || "[ END DATE ]"}</strong>, a Vectonix initiative.
                                    </p>

                                    <p
                                        style={{
                                            margin: "0 auto 18px auto",
                                            maxWidth: 680,
                                            fontSize: 18,
                                            color: "#1f2937",
                                            lineHeight: 1.5
                                        }}
                                    >
                                        During the internship, the intern demonstrated dedication, consistency,
                                        <br />
                                        and a willingness to learn.
                                    </p>

                                    <p style={{ margin: 0, fontSize: 18, color: "#1f2937", lineHeight: 1.45 }}>
                                        We wish the intern all the best for future endeavors.
                                    </p>
                                </div>

                                {/* 3. Bottom Footer: Left (QR + IDs) & Right (Signature + Founder) */}
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "flex-end",
                                        padding: "0 18px 4px 18px",
                                        width: "100%",
                                        boxSizing: "border-box",
                                        position: "relative",
                                        zIndex: 1
                                    }}
                                >
                                    {/* Bottom-Left: QR Box + Verify Text + Intern ID + Email ID + Certificate ID / Issue Date */}
                                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
                                        <div style={{ marginLeft: 32, marginBottom: 12, display: "flex", flexDirection: "column", alignItems: "center" }}>
                                            <QROverlay id={data.certificateId} size={136} renderResolution={512} border={true} />
                                            <div style={{ marginTop: 6, fontSize: 11, fontWeight: 600, color: "#1e3a8a", letterSpacing: "0.1px", textAlign: "center" }}>
                                                verify through: <strong style={{ fontWeight: 700 }}>vectonix.in/verify</strong>
                                            </div>
                                        </div>

                                        <div style={{ fontSize: 14.5, lineHeight: 1.55, color: "#111827", fontWeight: 700 }}>
                                            <div>
                                                Intern ID: <span style={{ fontWeight: 700 }}>{displayInternId}</span>
                                            </div>
                                            {data.studentEmail ? (
                                                <div>
                                                    Email ID: <span style={{ fontWeight: 700 }}>{data.studentEmail}</span>
                                                </div>
                                            ) : data.collegeName ? (
                                                <div style={{ fontSize: 13, fontWeight: 600, color: "#334155" }}>
                                                    Institution: <span>{data.collegeName}</span>
                                                </div>
                                            ) : null}
                                            <div style={{ fontSize: 12, fontWeight: 600, color: "#475569", marginTop: 2 }}>
                                                Certificate ID: <span style={{ fontFamily: "monospace", color: "#0F2243" }}>{data.certificateId}</span>
                                                {data.issueDate ? (
                                                    <>
                                                        {"  •  "}Issued: <span>{fmt(data.issueDate)}</span>
                                                    </>
                                                ) : null}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Bottom-Right: Signature + Cyan Line + Founder Details */}
                                    <div
                                        style={{
                                            width: 340,
                                            display: "flex",
                                            flexDirection: "column",
                                            alignItems: "center",
                                            textAlign: "center"
                                        }}
                                    >
                                        <div
                                            style={{
                                                height: 82,
                                                display: "flex",
                                                alignItems: "flex-end",
                                                justifyContent: "center",
                                                marginBottom: 4
                                            }}
                                        >
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={displaySignature}
                                                alt="Authorized Signature"
                                                crossOrigin="anonymous"
                                                style={{
                                                    maxHeight: 78,
                                                    maxWidth: 230,
                                                    objectFit: "contain",
                                                    display: "block"
                                                }}
                                            />
                                        </div>

                                        <div
                                            style={{
                                                width: 280,
                                                height: 1.5,
                                                backgroundColor: "#159DD0",
                                                marginBottom: 10
                                            }}
                                        />

                                        <div style={{ fontSize: 15.5, fontWeight: 700, color: "#111827", lineHeight: 1.35 }}>
                                            HABIBUR RAHMAN M
                                        </div>
                                        <div style={{ fontSize: 14.5, fontWeight: 500, color: "#1f2937", lineHeight: 1.35, marginTop: 2 }}>
                                            FOUNDER
                                        </div>
                                        <div style={{ fontSize: 15.5, fontWeight: 700, color: "#111827", lineHeight: 1.35, marginTop: 2 }}>
                                            Vectonix
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    }
);

CertificateCanvas.displayName = "CertificateCanvas";
export default CertificateCanvas;
