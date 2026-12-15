import QRCode from "qrcode";

export interface VectonixQrOptions {
    /** High-resolution pixel size of the generated QR code canvas (default 512 for print sharpness) */
    size?: number;
    /** Dark module hex color (default "#0F2243" matching Vectonix certificate navy) */
    darkColor?: string;
    /** Light background hex color (default "#ffffff") */
    lightColor?: string;
    /** Quiet zone modules around QR code (default 2) */
    margin?: number;
    /** Central symbol width ratio relative to QR width, strictly 0.15 - 0.18 (default 0.17) */
    logoRatio?: number;
    /** Optional override for symbol image path (default "/vectonix-symbol.png") */
    logoSrc?: string;
}

/**
 * Returns the canonical public verification URL encoded inside certificate QR codes.
 * Preserves existing `/verify/<certificateId>` routing compatibility.
 */
export function getCertificateVerifyUrl(certificateId: string): string {
    const cleanId = (certificateId || "").trim();
    if (!cleanId) return "https://vectonix.in/verify";

    let baseUrl = "https://vectonix.in";
    if (typeof window !== "undefined") {
        const origin = window.location.origin;
        baseUrl =
            origin.includes("localhost") || origin.includes("127.0.0.1")
                ? "https://vectonix.in"
                : origin;
    }
    return `${baseUrl}/verify/${cleanId}`;
}

function loadBrowserImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = (err) => reject(err);
        img.src = src;
    });
}

function drawRoundedRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number
) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
}

/**
 * Renders a Level-H high-resolution QR code onto a target canvas using
 * module-aligned circular clearing around the Vectonix V-symbol (no jagged
 * half-cut modules and no artificial border).
 */
export async function renderQrWithLogoToCanvas(
    canvas: HTMLCanvasElement,
    payload: string,
    options: VectonixQrOptions = {}
): Promise<void> {
    const size = Math.max(256, options.size ?? 512);
    const darkColor = options.darkColor ?? "#0F2243";
    const lightColor = options.lightColor ?? "#ffffff";
    const margin = options.margin ?? 2;
    const logoRatio = Math.min(0.18, Math.max(0.15, options.logoRatio ?? 0.17));
    const logoSrc = options.logoSrc ?? "/vectonix-symbol.png";

    const qr = QRCode.create(payload || "https://vectonix.in/verify", {
        errorCorrectionLevel: "H"
    });

    const count = qr.modules.size;
    const totalModules = count + margin * 2;
    const cell = size / totalModules;
    const center = (count - 1) / 2;

    // Clear whole modules in a natural circular zone sized cleanly for the central symbol
    const clearRadiusModules = count * 0.128;

    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Crisp quiet zone background
    ctx.fillStyle = lightColor;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = darkColor;

    for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
            if (!qr.modules.get(r, c)) continue;

            const inFinder =
                (r < 7 && c < 7) ||
                (r < 7 && c >= count - 7) ||
                (r >= count - 7 && c < 7);

            const dx = c - center;
            const dy = r - center;
            const dist = Math.hypot(dx, dy);

            if (!inFinder && dist <= clearRadiusModules) {
                continue;
            }

            const x = (c + margin) * cell;
            const y = (r + margin) * cell;

            if (inFinder) {
                ctx.fillRect(x, y, cell + 0.35, cell + 0.35);
            } else {
                const modSize = cell * 0.94;
                const modOffset = (cell - modSize) / 2;
                drawRoundedRectPath(ctx, x + modOffset, y + modOffset, modSize, modSize, cell * 0.22);
                ctx.fill();
            }
        }
    }

    try {
        const logoImg = await loadBrowserImage(logoSrc);
        const logoSize = Math.round(size * logoRatio);
        const logoX = Math.round((size - logoSize) / 2);
        const logoY = Math.round((size - logoSize) / 2);
        ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
    } catch (err) {
        console.warn("Could not overlay Vectonix symbol onto QR:", err);
    }
}

/**
 * Generates a high-resolution PNG data URL of a QR code with centered Vectonix symbol.
 */
export async function generateQrWithLogoDataUrl(
    payload: string,
    options: VectonixQrOptions = {}
): Promise<string> {
    const canvas = document.createElement("canvas");
    await renderQrWithLogoToCanvas(canvas, payload, options);
    return canvas.toDataURL("image/png", 1.0);
}
