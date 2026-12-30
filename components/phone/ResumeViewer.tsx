import { RESUME_DOWNLOAD_NAME, RESUME_PDF, resumeViewerSrc } from "@/lib/resume";
import styles from "./phoneChrome.module.css";

/**
 * The resume, readable in the page, with a way to keep it. The download and new-tab links matter
 * most on phones, whose browsers often show only the first page of a PDF inside a frame.
 */
export function ResumeViewer() {
  return (
    <section aria-labelledby="resume-title" className={styles.resume}>
      <header className={styles.resumeBar}>
        <h2 id="resume-title" className={styles.resumeTitle}>
          Resume
        </h2>
        <div className={styles.resumeActions}>
          <a className={styles.resumeSecondary} href={RESUME_PDF} target="_blank" rel="noopener noreferrer">
            Open <span aria-hidden="true">↗</span>
            <span className={styles.visuallyHidden}> in a new tab</span>
          </a>
          <a className={styles.resumePrimary} href={RESUME_PDF} download={RESUME_DOWNLOAD_NAME}>
            Download PDF
          </a>
        </div>
      </header>
      <iframe className={styles.resumeFrame} src={resumeViewerSrc()} title="Ruddra Kantaria's resume (PDF)" />
    </section>
  );
}
