import { CalculatorIcon } from "@phosphor-icons/react/dist/ssr/Calculator";
import { ChartLineUpIcon } from "@phosphor-icons/react/dist/ssr/ChartLineUp";
import { FilmSlateIcon } from "@phosphor-icons/react/dist/ssr/FilmSlate";
import { GraduationCapIcon } from "@phosphor-icons/react/dist/ssr/GraduationCap";
import { PackageIcon } from "@phosphor-icons/react/dist/ssr/Package";
import { PiggyBankIcon } from "@phosphor-icons/react/dist/ssr/PiggyBank";
import { PlantIcon } from "@phosphor-icons/react/dist/ssr/Plant";
import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import { SuitcaseRollingIcon } from "@phosphor-icons/react/dist/ssr/SuitcaseRolling";
import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { brand } from "#src/brand/brand.stylex.ts";

const tones = stylex.create({
  studentLoan: { color: brand.studentLoan },
  movies: { color: brand.tmdb },
  buddy: { color: brand.buddy },
  agents: { color: brand.agents },
  finance: { color: brand.finance },
  fund: { color: brand.fund },
  trips: { color: brand.trips },
  calculator: { color: brand.calculator },
  designSystem: { color: color.foreground },
});

/** The icon and the colour of each project, in their order on the wheel. */
export const PROJECT_MARKS = [
  { id: "finance", icon: PiggyBankIcon, tone: tones.finance },
  { id: "trips", icon: SuitcaseRollingIcon, tone: tones.trips },
  { id: "movies", icon: FilmSlateIcon, tone: tones.movies },
  { id: "buddy", icon: PlantIcon, tone: tones.buddy },
  { id: "agents", icon: RobotIcon, tone: tones.agents },
  { id: "fund", icon: ChartLineUpIcon, tone: tones.fund },
  { id: "student-loan", icon: GraduationCapIcon, tone: tones.studentLoan },
  { id: "design-system", icon: PackageIcon, tone: tones.designSystem },
  { id: "calculator", icon: CalculatorIcon, tone: tones.calculator },
] as const;

export type ProjectId = (typeof PROJECT_MARKS)[number]["id"];
