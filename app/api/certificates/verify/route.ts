import { NextResponse } from "next/server";
import { certificatesService } from "@/lib/services/certificatesService";
import { computeDurationLabel } from "@/lib/certificates";

export interface PublicVerifiedCertificate {
    certificateId: string;
    studentId: string | null;
    studentName: string;
    collegeName: string;
    internshipProgram: string;
    domain: string;
    durationLabel: string;
    startDate: string;
    endDate: string;
    issueDate: string;
    verificationStatus: "verified" | "revoked";
    type: "completion" | "offer_letter";
    designation?: string;
    stipend?: string;
    issuingOrganization: string;
}

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const code = (searchParams.get("code") || "").trim();

        if (!code) {
            return NextResponse.json(
                {
                    status: "NOT_FOUND",
                    certificate: null,
                    message: "Verification code or certificate ID is required."
                },
                { status: 400 }
            );
        }

        const cert = await certificatesService.getByCode(code);

        if (!cert) {
            return NextResponse.json(
                {
                    status: "NOT_FOUND",
                    certificate: null
                },
                { status: 404 }
            );
        }

        const verificationStatus = cert.verificationStatus === "revoked" ? "revoked" : "verified";
        const status = verificationStatus === "verified" ? "VALID" : "REVOKED";

        const isOffer = cert.type === "offer_letter" || cert.certificateId.includes("OFF");
        const inferredProgram =
            cert.internshipProgram ||
            (cert.batchId?.toLowerCase() === "wi26" || cert.certificateId.toUpperCase().includes("WI26")
                ? "Vectonix Winter Internship 2026"
                : "Vectonix Internship Program");

        const publicCert: PublicVerifiedCertificate = {
            certificateId: cert.certificateId,
            studentId: cert.studentId || null,
            studentName: cert.studentName,
            collegeName: cert.collegeName || "",
            internshipProgram: inferredProgram,
            domain: cert.domain,
            durationLabel: computeDurationLabel(cert.startDate, cert.endDate, cert.durationLabel),
            startDate: cert.startDate,
            endDate: cert.endDate,
            issueDate: cert.issueDate,
            verificationStatus,
            type: isOffer ? "offer_letter" : "completion",
            designation: cert.designation || undefined,
            stipend: isOffer ? cert.stipend || undefined : undefined,
            issuingOrganization: "VECTONIX PRIVATE LIMITED"
        };

        return NextResponse.json({
            status,
            certificate: publicCert
        });
    } catch (err: any) {
        console.error("Certificate verify API error:", err);
        return NextResponse.json(
            {
                status: "NOT_FOUND",
                certificate: null,
                error: "Verification lookup failed."
            },
            { status: 500 }
        );
    }
}
