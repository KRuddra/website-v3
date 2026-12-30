import { linkFor } from "@/lib/phoneData";
import type { LinkedinProfile } from "@/types/phone";

const DIR = "/phone/linkedin";
const FATELESS = "FATELESS Studios";

/**
 * Public LinkedIn profile as shown in the phone. Text comes from the profile
 * content brief; credential IDs, endorsements, mutual connections, contributors
 * and anything specific to the viewer are deliberately not modelled.
 */
export const LINKEDIN_PROFILE: LinkedinProfile = {
  name: "Ruddra Kantaria",
  pronouns: "He/Him",
  headline: "CS @ UWaterloo | Prev @ Amazon",
  school: "University of Waterloo",
  location: "Toronto, Ontario, Canada",
  connections: "500+ connections",
  banner: `${DIR}/banner.png`,
  avatar: `${DIR}/avatar.jpg`,
  profileUrl: linkFor("LinkedIn"),
  about:
    "Hi, I am a third-year Computer Science student at the University of Waterloo! I've previously interned at Amazon and BlueDot, as well as founded my startup, Atelier, backed by Telora. I have also won track awards at both Hack the North 2025 and Hack the Valley 2025.",
  experience: [
    {
      id: "essos",
      title: "Software Engineering Intern",
      company: "Essos",
      type: "Internship",
      dates: "Jan 2027 - Apr 2027",
      location: "New York, New York, United States · On-site",
      note: "Incoming - Winter 27'",
      current: true,
      logo: `${DIR}/essos.png`,
    },
    {
      id: "amazon",
      title: "Software Development Engineer",
      company: "Amazon",
      type: "Internship",
      dates: "May 2026 - Aug 2026 · 4 mos",
      location: "Vancouver, British Columbia, Canada · On-site",
      logo: `${DIR}/amazon.png`,
    },
    {
      id: "atelier",
      title: "Co-Founder",
      company: "Atelier",
      type: "Self-employed",
      dates: "Dec 2025 - Apr 2026 · 5 mos",
      location: "Miami, Florida, United States · Hybrid",
      note: "Telora fellowship, backed by YC alum",
      logo: `${DIR}/atelier.png`,
    },
    {
      id: "bluedot",
      title: "BlueDot",
      duration: "7 mos",
      location: "Toronto, Ontario, Canada · Remote",
      logo: `${DIR}/bluedot.png`,
      roles: [
        { title: "Data Engineer", type: "Contract Part-time", dates: "Aug 2025 - Nov 2025 · 4 mos" },
        { title: "Software Engineer", type: "Internship", dates: "May 2025 - Sep 2025 · 5 mos" },
      ],
    },
    {
      id: "quetzal",
      title: "Co-Founder",
      company: "Quetzal",
      type: "Permanent Full-time",
      dates: "Aug 2023 - Aug 2025 · 2 yrs 1 mo",
      location: "Toronto, Ontario, Canada · Hybrid",
      logo: `${DIR}/quetzal.png`,
    },
    {
      id: "uwaterloo-research",
      title: "Student Researcher",
      company: "University of Waterloo",
      dates: "Aug 2023 · 1 mo",
      location: "Ontario, Canada · On-site",
      logo: `${DIR}/uwaterloo.png`,
    },
    {
      id: "uoft-research",
      title: "Researcher",
      company: "University of Toronto",
      dates: "Jan 2023 - Aug 2023 · 8 mos",
      location: "Ontario, Canada · On-site",
    },
    {
      id: "lifeguard",
      title: "Life Guard",
      company: "City of Toronto",
      type: "Contract Part-time",
      dates: "Jun 2020 - Aug 2023 · 3 yrs 3 mos",
      location: "Ontario, Canada · On-site",
    },
  ],
  education: [
    {
      id: "uwaterloo",
      school: "University of Waterloo",
      detail: "Bachelor of Computer Science,  BCS",
      dates: "2024 – Apr 2028",
      logo: `${DIR}/uwaterloo.png`,
    },
    { id: "telora", school: "Telora", detail: "S26", logo: `${DIR}/telora.png` },
    { id: "northview", school: "Northview Heights Secondary School", dates: "2020 – 2024" },
  ],
  certifications: [
    {
      id: "qubitxqubit",
      name: "QubitXQubit",
      issuer: "Frontier Technology Institute",
      issued: "Issued Jun 2023",
      logo: `${DIR}/frontier.png`,
    },
    {
      id: "roc-a",
      name: "ROC-A",
      issuer: "Government of Canada",
      issued: "Issued Jun 2023",
      logo: `${DIR}/canada.png`,
    },
    {
      id: "lifeguard-pool",
      name: "National Lifeguard - Pool",
      issuer: "Lifesaving Society Canada",
      issued: "Issued Jul 2022 · Expired Jul 2024",
    },
    {
      id: "first-aid",
      name: "Standard First Aid and CPR-C",
      issuer: "Lifesaving Society Canada",
      issued: "Issued Feb 2023 · Expired Feb 2026",
    },
  ],
  projects: [
    {
      id: "fateless",
      title: "FATELESS Studios",
      dates: "Oct 2025 – Oct 2025",
      image: `${DIR}/fateless.png`,
      imageWidth: 480,
      imageHeight: 320,
      award: "Hack the Valley 2025 Winner",
      description:
        "Your personal no-code Game Development Studio. Create, play, and share video games with just one prompt. Powered by Gemini, ElevenLabs, and Pygame.",
      skills: "Python (Programming Language), MCP and +2 skills",
    },
    {
      id: "beyondsight",
      title: "BeyondSight: Inclusive Communication & Navigation",
      dates: "Sep 2025 – Sep 2025",
      image: `${DIR}/beyondsight.png`,
      imageWidth: 333,
      imageHeight: 222,
      award: "Hack the North 2025 Winner",
      description:
        "A full wearable ecosystem designed to empower deafblind individuals with independence, communication, and safety.",
      skills: "Algorithms, Computer Vision and +1 skill",
    },
  ],
  volunteering: [
    {
      id: "osler",
      role: "Front Lobby Volunteer",
      organisation: "William Osler Health System",
      dates: "Jan 2020 - Present · 6 yrs 11 mos",
      cause: "Social Services",
      description:
        "Supporting, assisting and providing guests with information and wayfinding, as well as signing in guests to the hospital to visit!",
      logo: `${DIR}/osler.png`,
    },
    {
      id: "greenstand",
      role: "Software Engineer",
      organisation: "Greenstand",
      dates: "Jun 2023 - Present · 3 yrs 6 mos",
      cause: "Environment",
      description: "- Working to improve upon the existing software on the cloud and GitHub sources.",
      logo: `${DIR}/greenstand.png`,
    },
  ],
  skills: [
    { name: "MCP", context: FATELESS },
    { name: "Google Gemini", context: FATELESS },
    { name: "Veo3", context: FATELESS },
    { name: "Software Design" },
    { name: "Engineering" },
    { name: "Microsoft SQL Server" },
    { name: "Microsoft Azure" },
    { name: "Educational Leadership" },
    { name: "Quantum Education" },
    { name: "Program Management" },
    { name: "Qiskit" },
    { name: "Lifeguarding" },
    { name: "Swimming" },
    { name: "Swim Instruction" },
    { name: "Quantum Information" },
    { name: "Quantum Theory" },
    { name: "Mathematical Modeling" },
    { name: "Physics" },
    { name: "Cybersecurity" },
    { name: "Quantum Key Distribution" },
  ],
  skillsTotal: 35,
};
