/** The resume PDF, served from public/. Replace the file to update the resume; the page picks it up. */
export const RESUME_PDF = "/resume.pdf";

/** The name the file downloads under, instead of the bare "resume.pdf". */
export const RESUME_DOWNLOAD_NAME = "Ruddra_Kantaria_Resume.pdf";

/**
 * What the embedded viewer opens: the PDF fitted to the frame's width, so a page reads without
 * zooming. Browsers without a built-in PDF viewer ignore the hash.
 */
export function resumeViewerSrc(pdf: string = RESUME_PDF): string {
  return `${pdf}#view=FitH`;
}
