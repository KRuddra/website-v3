"use client";

import { LINKEDIN_SCREEN } from "@/lib/phoneLayout";
import type { LinkedinProfile } from "@/types/phone";
import { PhoneAppScreen } from "../appScreen/PhoneAppScreen";
import { CertificationsSection } from "./CertificationsSection";
import { EducationSection } from "./EducationSection";
import { ExperienceSection } from "./ExperienceSection";
import { LinkedInAbout } from "./LinkedInAbout";
import { LinkedInHeader } from "./LinkedInHeader";
import { LinkedInTopBar } from "./LinkedInTopBar";
import { ProjectsSection } from "./ProjectsSection";
import { SkillsSection } from "./SkillsSection";
import { VolunteeringSection } from "./VolunteeringSection";
import styles from "./linkedin.module.css";

interface LinkedInScreenProps {
  /** True from the tap on the icon until Back. The screen stays mounted while it animates out. */
  open: boolean;
  profile: LinkedinProfile;
  /** Index of the folder item it grows from. */
  originIndex: number;
  onBack: () => void;
}

/** The LinkedIn profile as a full-screen app inside the phone, on the shared app-screen shell. */
export function LinkedInScreen({ open, profile, originIndex, onBack }: LinkedInScreenProps) {
  return (
    <PhoneAppScreen
      kind="linkedin"
      open={open}
      metrics={LINKEDIN_SCREEN}
      originIndex={originIndex}
      onBack={onBack}
      label={`${profile.name}, LinkedIn profile`}
      closeLabel="Close LinkedIn"
      themeClass={styles.root ?? ""}
      topBar={({ ruled, titleVisible, backRef }) => (
        <LinkedInTopBar
          name={profile.name}
          profileUrl={profile.profileUrl}
          ruled={ruled}
          titleVisible={titleVisible}
          backRef={backRef}
          onBack={onBack}
        />
      )}
    >
      {({ nameRef }) => (
        <>
          <LinkedInHeader profile={profile} nameRef={nameRef} />
          <LinkedInAbout text={profile.about} />
          <ExperienceSection items={profile.experience} />
          <EducationSection items={profile.education} />
          <CertificationsSection items={profile.certifications} />
          <ProjectsSection items={profile.projects} />
          <VolunteeringSection items={profile.volunteering} />
          <SkillsSection skills={profile.skills} total={profile.skillsTotal} profileUrl={profile.profileUrl} />
          <div className={styles.endSpacer} />
        </>
      )}
    </PhoneAppScreen>
  );
}
