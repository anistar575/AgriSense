import React, { useState } from "react";
import {
  ArrowUpRight,
  Award,
  BadgeCheck,
  Briefcase,
  Code2,
  Cpu,
  Database,
  GraduationCap,
  Layers,
  Mail,
  MapPin,
  Sprout,
  Terminal,
  Trophy,
} from "lucide-react";
import { useLanguage } from "../lib/i18n";

interface SkillGroup {
  categoryKey:
    | "about.skillsGroup.languages"
    | "about.skillsGroup.aiml"
    | "about.skillsGroup.frontend"
    | "about.skillsGroup.backend";
  eyebrow: string;
  icon: React.ComponentType<{ className?: string }>;
  items: string[];
}

interface NotableProject {
  title: string;
  tag: string;
  description: string;
  stack: string[];
}

const SKILL_GROUPS: SkillGroup[] = [
  {
    categoryKey: "about.skillsGroup.languages",
    eyebrow: "01 · Core",
    icon: Code2,
    items: ["Python", "Java", "C", "TypeScript"],
  },
  {
    categoryKey: "about.skillsGroup.aiml",
    eyebrow: "02 · Intelligence",
    icon: Cpu,
    items: [
      "PyTorch",
      "scikit-learn",
      "XGBoost",
      "statsmodels",
      "pandas",
      "LangGraph",
      "MediaPipe",
      "Vosk",
    ],
  },
  {
    categoryKey: "about.skillsGroup.frontend",
    eyebrow: "03 · Interfaces",
    icon: Layers,
    items: ["React", "Vite", "Angular", "Flutter", "Tailwind CSS"],
  },
  {
    categoryKey: "about.skillsGroup.backend",
    eyebrow: "04 · Systems",
    icon: Database,
    items: ["FastAPI", "PostgreSQL", "MongoDB", "Redis", "Supabase", "Docker"],
  },
];

const NOTABLE_PROJECTS: NotableProject[] = [
  {
    title: "DI-Retinex Low-Light Image Enhancement",
    tag: "Research",
    description:
      "Research paper reproduction benchmarked on LOL-v1, LOL-v2 Real, and LOL-v2 Synthetic datasets (PSNR/SSIM).",
    stack: ["PyTorch", "Computer Vision", "LOL-v1/v2"],
  },
  {
    title: "Smart Parcel Tracking & Predictive Delivery System",
    tag: "Full-Stack",
    description:
      "Full-stack React, TypeScript, and Supabase platform with role-based dashboards and predictive ETA.",
    stack: ["React", "TypeScript", "Supabase"],
  },
  {
    title: "AI-Predictive-Maintenance",
    tag: "MLOps",
    description:
      "FastAPI + PostgreSQL web app with a Pruned Decision Tree model deployed on Render.",
    stack: ["FastAPI", "PostgreSQL", "Decision Tree", "Render"],
  },
];

const AGRISENSE_STACK = [
  "FastAPI",
  "React",
  "Vite",
  "Tailwind CSS",
  "LangGraph",
  "scikit-learn",
  "statsmodels",
  "Google Maps API",
  "Open-Meteo API",
  "India Post PIN API",
];

const PIPELINE_AGENTS = [
  { step: "01", name: "EDA Agent", role: "Soil IQR outliers & climate correlations" },
  { step: "02", name: "Crop Suitability", role: "Top-3 crops ranked with probabilities" },
  { step: "03", name: "Yield Prediction", role: "District & season harvest estimate (t/ha)" },
  { step: "04", name: "Market & ROI", role: "Mandi price forecast, cost & net profit" },
];

export default function AboutAuthor() {
  const { t } = useLanguage();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="space-y-5">
      {/* Author Profile Hero */}
      <section className="border border-[#E2DED5] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DED5] bg-[#F4F2EC]/60 px-6 py-3">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
            {t("about.banner")}
          </div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#15803D]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" />
            <span>{t("about.openCollab")}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 sm:p-8 md:grid-cols-[200px_1fr] md:gap-8">
          {/* Portrait Frame */}
          <div className="flex flex-col items-start gap-3">
            <div className="relative h-52 w-44 overflow-hidden rounded-lg border border-[#E2DED5] bg-[#ECE9E1] sm:h-56 sm:w-48">
              {!imgFailed ? (
                <img
                  src="/aniket.jpg"
                  alt="Aniket Singh — Author of AgriSense"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <div
                  aria-label="Aniket Singh monogram fallback"
                  className="flex h-full w-full flex-col items-center justify-center bg-[#0F241C] text-[#F4F2EC]"
                >
                  <span className="font-editorial text-[54px] leading-none tracking-[-0.03em]">
                    AS
                  </span>
                  <span className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#F4F2EC]/70">
                    Aniket Singh
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-[#6B665D]">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0F241C]" />
              <span>VIT-AP University, India</span>
            </div>
          </div>

          {/* Bio & Details */}
          <div className="flex min-w-0 flex-col justify-between gap-5">
            <div>
              <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#15803D]">
                {t("about.creatorEyebrow")}
              </div>
              <h1 className="mt-1 font-editorial text-[42px] leading-[1.02] tracking-[-0.02em] text-[#0F241C] sm:text-[48px]">
                Aniket Singh
              </h1>
              <p className="mt-1.5 text-[14px] font-medium text-[#1C1917]">
                {t("about.role")}
              </p>

              <p className="mt-4 max-w-2xl text-[13.5px] leading-[1.68] text-[#6B665D]">
                I&apos;m an Integrated M.Tech student at VIT-AP University passionate about
                building practical AI/ML and full-stack systems that solve real-world
                problems—from multi-agent agricultural intelligence and offline edge AI to
                predictive web applications.
              </p>

              {/* Academic & Competitive Highlights Strip */}
              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="flex items-start gap-2.5 rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC]/70 px-3.5 py-2.5">
                  <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-[#0F241C]" />
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#6B665D]">
                      {t("about.academicStanding")}
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-[#1C1917]">
                      VIT-AP University · Integrated M.Tech
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC]/70 px-3.5 py-2.5">
                  <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#6B665D]">
                      {t("about.competitions")}
                    </div>
                    <div className="mt-0.5 text-[12px] leading-snug text-[#1C1917]">
                      LeetCode &amp; Codeforces ·{" "}
                      <span className="font-medium text-[#0F241C]">
                        Smart India Hackathon (Team Binary Bandits)
                      </span>
                      , Hack2skill PromptWars
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Contact Actions & Kaggle Badge */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-[#E2DED5] pt-4">
              <a
                href="https://www.linkedin.com/in/aniket-singh-a04177358"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#0F241C] px-4 text-[12px] font-semibold text-white transition hover:bg-[#19382C]"
              >
                <span>LinkedIn</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>

              <a
                href="mailto:anistar575@gmail.com"
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#E2DED5] bg-[#F4F2EC] px-3.5 font-mono text-[11.5px] font-medium text-[#0F241C] transition hover:border-[#0F241C]/40 hover:bg-[#ECE9E1]"
              >
                <Mail className="h-3.5 w-3.5 text-[#0F241C]" />
                <span>anistar575@gmail.com</span>
              </a>

              <div
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#E2DED5] bg-white px-3 font-mono text-[11px] text-[#6B665D]"
                title="Kaggle Username"
              >
                <Award className="h-3.5 w-3.5 text-[#15803D]" />
                <span className="uppercase tracking-[0.08em] text-[#8C867B]">Kaggle:</span>
                <span className="font-medium text-[#0F241C]">aniketsingh24mic7080</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Experience & Certifications */}
      <section className="border border-[#E2DED5] bg-white">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#E2DED5] px-6 py-4">
          <div>
            <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
              {t("about.trackRecord")}
            </div>
            <h2 className="mt-0.5 font-editorial text-[28px] leading-[1.08] tracking-[-0.015em] text-[#0F241C]">
              {t("about.experienceTitle")}
            </h2>
          </div>
          <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C867B]">
            {t("about.industryRec")}
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-[#E2DED5] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="flex items-start justify-between gap-4 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC] text-[#0F241C]">
                <Briefcase className="h-4 w-4" />
              </div>
              <div>
                <div className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-[#6B665D]">
                  {t("about.internship")}
                </div>
                <h3 className="mt-0.5 text-[14px] font-semibold text-[#0F241C]">
                  Hindalco Industries Limited
                </h3>
                <p className="mt-1 font-mono text-[11px] text-[#6B665D]">
                  {t("about.duration")}{" "}
                  <span className="font-medium text-[#0F241C]">2 Months</span>
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-[3px] border border-[#E2DED5] bg-[#F4F2EC] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0F241C]">
              2 Months
            </span>
          </div>

          <div className="flex items-start justify-between gap-4 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC] text-[#15803D]">
                <BadgeCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-[#6B665D]">
                  {t("about.certification")}
                </div>
                <h3 className="mt-0.5 text-[14px] font-semibold text-[#0F241C]">
                  Google Developers
                </h3>
                <p className="mt-1 font-mono text-[11px] text-[#6B665D]">
                  {t("about.achievement")}{" "}
                  <span className="font-medium text-[#0F241C]">Rank 7</span>
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-[3px] border border-[#E2DED5] bg-[#ECF5EF] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#15803D]">
              Rank 7
            </span>
          </div>
        </div>
      </section>

      {/* Skills & Technical Toolkit Grid */}
      <section className="border border-[#E2DED5] bg-white">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#E2DED5] px-6 py-4">
          <div>
            <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
              {t("about.toolkitEyebrow")}
            </div>
            <h2 className="mt-0.5 font-editorial text-[28px] leading-[1.08] tracking-[-0.015em] text-[#0F241C]">
              {t("about.skillsTitle")}
            </h2>
          </div>
          <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C867B]">
            23 Core Tools · Full-Stack &amp; ML
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-[#E2DED5] sm:grid-cols-2 sm:divide-y-0">
          {SKILL_GROUPS.map((group, idx) => {
            const Icon = group.icon;
            return (
              <div
                key={group.categoryKey}
                className={`p-5 sm:p-6 ${
                  idx % 2 === 1 ? "sm:border-l sm:border-[#E2DED5]" : ""
                } ${idx >= 2 ? "sm:border-t sm:border-[#E2DED5]" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-6 w-6 items-center justify-center rounded-[4px] border border-[#E2DED5] bg-[#F4F2EC] text-[#0F241C]">
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <h3 className="text-[13.5px] font-semibold text-[#0F241C]">
                      {t(group.categoryKey)}
                    </h3>
                  </div>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#8C867B]">
                    {group.eyebrow}
                  </span>
                </div>

                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  {group.items.map((item) => (
                    <span
                      key={item}
                      className="rounded-[3px] border border-[#E2DED5] bg-[#F4F2EC] px-2.5 py-1 font-mono text-[11px] font-medium text-[#1C1917] transition hover:border-[#0F241C]/40 hover:bg-white"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Other Notable Projects Strip */}
      <section className="border border-[#E2DED5] bg-white">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#E2DED5] px-6 py-4">
          <div>
            <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
              {t("about.selectedWork")}
            </div>
            <h2 className="mt-0.5 font-editorial text-[28px] leading-[1.08] tracking-[-0.015em] text-[#0F241C]">
              {t("about.projectsTitle")}
            </h2>
          </div>
          <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C867B]">
            Research · Full-Stack · MLOps
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-3">
          {NOTABLE_PROJECTS.map((project, idx) => (
            <article
              key={project.title}
              className="flex flex-col justify-between rounded-[6px] border border-[#E2DED5] bg-[#F4F2EC]/45 p-4 transition hover:border-[#0F241C]/35 hover:bg-white"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-[#8C867B]">
                    0{idx + 1} · Project
                  </span>
                  <span className="rounded-[3px] border border-[#E2DED5] bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[#0F241C]">
                    {project.tag}
                  </span>
                </div>

                <h3 className="mt-2 text-[13.5px] font-semibold leading-snug text-[#0F241C]">
                  {project.title}
                </h3>

                <p className="mt-2 text-[12px] leading-relaxed text-[#6B665D]">
                  {project.description}
                </p>
              </div>

              <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[#E2DED5]/80 pt-3">
                {project.stack.map((tech) => (
                  <span
                    key={tech}
                    className="rounded-[3px] bg-[#ECE9E1] px-1.5 py-0.5 font-mono text-[9.5px] text-[#0F241C]"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* About AgriSense & Tech Stack Breakdown */}
      <section className="border border-[#E2DED5] bg-white">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#E2DED5] bg-[#0F241C] px-6 py-4 text-[#F4F2EC]">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#F4F2EC]/70">
              <Sprout className="h-3.5 w-3.5 text-[#4ADE80]" />
              <span>{t("about.aboutProject")}</span>
            </div>
            <h2 className="mt-0.5 font-editorial text-[30px] leading-[1.06] tracking-[-0.015em] text-white">
              {t("about.agrisenseTitle")}
            </h2>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-[3px] border border-white/15 bg-white/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#F4F2EC]">
            <Terminal className="h-3 w-3" />
            <span>{t("about.pipelineBadge")}</span>
          </div>
        </div>

        <div className="space-y-5 p-6">
          <p className="max-w-3xl text-[13.5px] leading-[1.7] text-[#6B665D]">
            {t("about.agrisenseSummary")}
          </p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {PIPELINE_AGENTS.map((agent) => (
              <div
                key={agent.step}
                className="rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC]/65 px-3.5 py-3"
              >
                <div className="font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-[#15803D]">
                  Agent {agent.step}
                </div>
                <div className="mt-0.5 text-[13px] font-semibold text-[#0F241C]">
                  {agent.name}
                </div>
                <div className="mt-0.5 text-[11.5px] leading-snug text-[#6B665D]">
                  {agent.role}
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-[#E2DED5] pt-4">
            <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
              {t("about.builtWith")}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {AGRISENSE_STACK.map((badge) => (
                <span
                  key={badge}
                  className="rounded-[3px] border border-[#E2DED5] bg-[#F4F2EC] px-2.5 py-1 font-mono text-[10.5px] font-medium text-[#0F241C]"
                >
                  {badge}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
